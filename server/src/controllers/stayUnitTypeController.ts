import type { Request, Response } from "express";
import StayUnitType from "../models/booking/StayUnitType.js";
import Application from "../models/application/Application.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { generatePublicId } from "../utils/publicId.js";
import { slugify } from "../utils/slugify.js";
import { getAllowedLanguages } from "../services/applicationSettingsService.js";
import {
  isValidObjectIdString,
  assertPropertyInApplication,
  assertAmenitiesInApplication,
  validateTranslationsInput,
  resolveTranslationsWithSlug,
  findAvailableTopLevelSlug,
  validateNonNegativeNumber,
  validateNonNegativeInteger,
} from "../validators/bookingValidators.js";
import { ACCOMMODATION_TYPE_VALUES, INVENTORY_MODE_VALUES } from "../constants/bookingTypes.js";
import { saveStayUnitTypeImage } from "../utils/bookingImageUpload.js";

const STATUS_VALUES = StayUnitType.schema.path("status").enumValues as string[];
const MAX_PUBLIC_ID_ATTEMPTS = 5;

function isValidStatus(status: unknown): status is string {
  return typeof status === "string" && STATUS_VALUES.includes(status);
}

async function createUnitTypeWithPublicId(data: Record<string, unknown>) {
  for (let attempt = 0; attempt < MAX_PUBLIC_ID_ATTEMPTS; attempt++) {
    try {
      return await StayUnitType.create({ ...data, publicId: generatePublicId() });
    } catch (err: any) {
      if (err.code !== 11000 || !err.keyPattern?.publicId) throw err;
    }
  }
  throw new Error("Failed to generate a unique publicId after several attempts");
}

// Shared by create/update — validates every non-translation field this model
// carries and returns a message string on the first failure, or null.
function validateCoreFields(body: Record<string, unknown>, { partial }: { partial: boolean }): string | null {
  if (!partial || body.type !== undefined) {
    if (!ACCOMMODATION_TYPE_VALUES.includes(body.type as any)) {
      return `type must be one of: ${ACCOMMODATION_TYPE_VALUES.join(", ")}`;
    }
  }
  if (body.inventoryMode !== undefined && !INVENTORY_MODE_VALUES.includes(body.inventoryMode as any)) {
    return `inventoryMode must be one of: ${INVENTORY_MODE_VALUES.join(", ")}`;
  }
  if (!partial || body.basePrice !== undefined) {
    const err = validateNonNegativeNumber(body.basePrice, "basePrice", { required: true });
    if (err) return err;
  }
  if (!partial || body.currency !== undefined) {
    if (!body.currency || !body.currency.toString().trim()) return "currency is required";
  }
  if (!partial || body.maxGuests !== undefined) {
    const num = Number(body.maxGuests);
    if (!Number.isInteger(num) || num < 1) return "maxGuests must be a positive integer";
  }
  for (const field of ["quantity", "adults", "children", "bedrooms", "bathrooms", "beds", "sortOrder"]) {
    const err = validateNonNegativeInteger(body[field], field);
    if (err) return err;
  }
  if (body.images !== undefined && !Array.isArray(body.images)) return "images must be an array";
  if (body.amenities !== undefined) {
    if (!Array.isArray(body.amenities) || !body.amenities.every(isValidObjectIdString)) {
      return "amenities must be an array of valid ids";
    }
  }
  return null;
}

export async function getStayUnitTypes(req: Request, res: Response) {
  const { application, property, status } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (property !== undefined && !isValidObjectIdString(property)) {
    return res.status(400).json({ message: "property must be a valid id" });
  }
  if (status && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const filter: Record<string, unknown> = { application };
  if (property) filter.property = property;
  if (status) filter.status = status;

  const unitTypes = await StayUnitType.find(filter).sort({ sortOrder: 1, createdAt: 1 });
  res.json(unitTypes);
}

export async function getStayUnitType(req: Request, res: Response) {
  const unitType = await StayUnitType.findById(req.params.id).populate("amenities");
  if (!unitType) return res.status(404).json({ message: "Accommodation type not found" });
  if (!userCanAccessApplication(req.user!, unitType.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  res.json(unitType);
}

export async function createStayUnitType(req: Request, res: Response) {
  const { application, property, translations, status, amenities = [] } = req.body;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!(await Application.exists({ _id: application }))) {
    return res.status(404).json({ message: "Application not found" });
  }
  if (!property || !isValidObjectIdString(property)) {
    return res.status(400).json({ message: "property must be a valid id" });
  }
  if (!(await assertPropertyInApplication(property, application))) {
    return res.status(400).json({ message: "property must reference a property in the same application" });
  }

  const fieldError = validateCoreFields(req.body, { partial: false });
  if (fieldError) return res.status(400).json({ message: fieldError });

  if (amenities.length && !(await assertAmenitiesInApplication(amenities, application))) {
    return res.status(400).json({ message: "amenities must all belong to the same application" });
  }

  const allowedLanguages = await getAllowedLanguages(application);
  const translationsError = validateTranslationsInput(translations, allowedLanguages);
  if (translationsError) return res.status(400).json({ message: translationsError });
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const resolvedTranslations = await resolveTranslationsWithSlug({
    Model: StayUnitType,
    scope: { application, property },
    translations,
    extraFields: ["description", "rules"],
  });
  const baseTitle = resolvedTranslations.find((t) => t.langKey === allowedLanguages[0])!.title;
  const slug = await findAvailableTopLevelSlug({
    Model: StayUnitType,
    scope: { application, property },
    baseSlug: slugify(baseTitle),
  });

  const unitType = await createUnitTypeWithPublicId({
    application,
    property,
    slug,
    type: req.body.type,
    inventoryMode: req.body.inventoryMode,
    quantity: req.body.quantity,
    basePrice: req.body.basePrice,
    currency: req.body.currency.toString().trim(),
    maxGuests: req.body.maxGuests,
    adults: req.body.adults,
    children: req.body.children,
    bedrooms: req.body.bedrooms,
    bathrooms: req.body.bathrooms,
    beds: req.body.beds,
    images: req.body.images || [],
    amenities,
    sortOrder: req.body.sortOrder,
    translations: resolvedTranslations,
    status,
  });
  res.status(201).json(unitType);
}

export async function updateStayUnitType(req: Request, res: Response) {
  const { translations, status, amenities } = req.body;

  const unitType = await StayUnitType.findById(req.params.id);
  if (!unitType) return res.status(404).json({ message: "Accommodation type not found" });
  if (!userIsAppAdmin(req.user!, unitType.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  const fieldError = validateCoreFields(req.body, { partial: true });
  if (fieldError) return res.status(400).json({ message: fieldError });

  if (amenities !== undefined) {
    if (amenities.length && !(await assertAmenitiesInApplication(amenities, unitType.application))) {
      return res.status(400).json({ message: "amenities must all belong to the same application" });
    }
    unitType.amenities = amenities;
  }
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  if (translations !== undefined) {
    const allowedLanguages = await getAllowedLanguages(unitType.application);
    const translationsError = validateTranslationsInput(translations, allowedLanguages);
    if (translationsError) return res.status(400).json({ message: translationsError });
    unitType.translations = (await resolveTranslationsWithSlug({
      Model: StayUnitType,
      scope: { application: unitType.application, property: unitType.property },
      translations,
      existing: unitType.translations,
      excludeId: unitType._id,
      extraFields: ["description", "rules"],
    })) as any;
  }

  for (const field of [
    "type",
    "inventoryMode",
    "quantity",
    "basePrice",
    "maxGuests",
    "adults",
    "children",
    "bedrooms",
    "bathrooms",
    "beds",
    "images",
    "sortOrder",
  ] as const) {
    if (req.body[field] !== undefined) (unitType as any)[field] = req.body[field];
  }
  if (req.body.currency !== undefined) unitType.currency = req.body.currency.toString().trim();
  if (status !== undefined) unitType.status = status;

  await unitType.save();
  res.json(unitType);
}

export async function updateStayUnitTypeStatus(req: Request, res: Response) {
  const { status } = req.body;
  if (!status || !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const unitType = await StayUnitType.findById(req.params.id);
  if (!unitType) return res.status(404).json({ message: "Accommodation type not found" });
  if (!userIsAppAdmin(req.user!, unitType.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  unitType.status = status;
  await unitType.save();
  res.json(unitType);
}

export async function deleteStayUnitType(req: Request, res: Response) {
  const unitType = await StayUnitType.findById(req.params.id);
  if (!unitType) return res.status(404).json({ message: "Accommodation type not found" });
  if (!userIsAppAdmin(req.user!, unitType.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  unitType.isDeleted = true;
  await unitType.save();
  res.status(204).send();
}

// Not scoped to a specific unit type id — mirrors uploadContentImage: a
// gallery image can be attached mid-form, before the unit type doc exists
// yet, then included by filename in the create/update body's `images` array.
export async function uploadStayUnitTypeImage(req: Request, res: Response) {
  const { application } = req.body;
  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!req.file) return res.status(400).json({ message: "image is required" });

  const filename = await saveStayUnitTypeImage(req.file.buffer, req.file.mimetype);
  res.status(201).json({ filename });
}
