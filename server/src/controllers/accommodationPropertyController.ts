import type { Request, Response } from "express";
import AccommodationProperty from "../models/booking/AccommodationProperty.js";
import Application from "../models/application/Application.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { generatePublicId } from "../utils/publicId.js";
import { slugify } from "../utils/slugify.js";
import { getAllowedLanguages } from "../services/applicationSettingsService.js";
import {
  validateTranslationsInput,
  resolveTranslationsWithoutSlug,
  findAvailableTopLevelSlug,
} from "../validators/bookingValidators.js";

const STATUS_VALUES = AccommodationProperty.schema.path("status").enumValues as string[];
const MAX_PUBLIC_ID_ATTEMPTS = 5;

function isValidStatus(status: unknown): status is string {
  return typeof status === "string" && STATUS_VALUES.includes(status);
}

async function createPropertyWithPublicId(data: Record<string, unknown>) {
  for (let attempt = 0; attempt < MAX_PUBLIC_ID_ATTEMPTS; attempt++) {
    try {
      return await AccommodationProperty.create({ ...data, publicId: generatePublicId() });
    } catch (err: any) {
      if (err.code !== 11000 || !err.keyPattern?.publicId) throw err;
    }
  }
  throw new Error("Failed to generate a unique publicId after several attempts");
}

export async function getProperties(req: Request, res: Response) {
  const { application, status } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (status && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const filter: Record<string, unknown> = { application };
  if (status) filter.status = status;

  const properties = await AccommodationProperty.find(filter).sort({ createdAt: 1 });
  res.json(properties);
}

export async function getProperty(req: Request, res: Response) {
  const property = await AccommodationProperty.findById(req.params.id);
  if (!property) return res.status(404).json({ message: "Property not found" });
  if (!userCanAccessApplication(req.user!, property.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  res.json(property);
}

export async function createProperty(req: Request, res: Response) {
  const { application, translations, currency, checkInTime, checkOutTime, address, location, settings, status } =
    req.body;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!(await Application.exists({ _id: application }))) {
    return res.status(404).json({ message: "Application not found" });
  }
  if (!currency || !currency.toString().trim()) {
    return res.status(400).json({ message: "currency is required" });
  }

  const allowedLanguages = await getAllowedLanguages(application);
  const translationsError = validateTranslationsInput(translations, allowedLanguages);
  if (translationsError) return res.status(400).json({ message: translationsError });
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const resolvedTranslations = resolveTranslationsWithoutSlug(translations, [
    "description",
    "houseRules",
    "cancellationPolicy",
  ]);
  const baseTitle = resolvedTranslations.find((t) => t.langKey === allowedLanguages[0])!.title;
  const slug = await findAvailableTopLevelSlug({
    Model: AccommodationProperty,
    scope: { application },
    baseSlug: slugify(baseTitle),
  });

  const property = await createPropertyWithPublicId({
    application,
    slug,
    translations: resolvedTranslations,
    currency: currency.toString().trim(),
    checkInTime,
    checkOutTime,
    address,
    location,
    settings,
    status,
  });
  res.status(201).json(property);
}

export async function updateProperty(req: Request, res: Response) {
  const { translations, currency, checkInTime, checkOutTime, address, location, settings, status } = req.body;

  const property = await AccommodationProperty.findById(req.params.id);
  if (!property) return res.status(404).json({ message: "Property not found" });
  if (!userIsAppAdmin(req.user!, property.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  if (translations !== undefined) {
    const allowedLanguages = await getAllowedLanguages(property.application);
    const translationsError = validateTranslationsInput(translations, allowedLanguages);
    if (translationsError) return res.status(400).json({ message: translationsError });
    property.translations = resolveTranslationsWithoutSlug(translations, [
      "description",
      "houseRules",
      "cancellationPolicy",
    ]) as any;
  }
  if (currency !== undefined) {
    if (!currency || !currency.toString().trim()) {
      return res.status(400).json({ message: "currency is required" });
    }
    property.currency = currency.toString().trim();
  }
  if (checkInTime !== undefined) property.checkInTime = checkInTime;
  if (checkOutTime !== undefined) property.checkOutTime = checkOutTime;
  if (address !== undefined) property.address = address;
  if (location !== undefined) property.location = location;
  if (settings !== undefined) property.settings = settings;
  if (status !== undefined) property.status = status;

  await property.save();
  res.json(property);
}

export async function updatePropertyStatus(req: Request, res: Response) {
  const { status } = req.body;
  if (!status || !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const property = await AccommodationProperty.findById(req.params.id);
  if (!property) return res.status(404).json({ message: "Property not found" });
  if (!userIsAppAdmin(req.user!, property.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  property.status = status;
  await property.save();
  res.json(property);
}

export async function deleteProperty(req: Request, res: Response) {
  const property = await AccommodationProperty.findById(req.params.id);
  if (!property) return res.status(404).json({ message: "Property not found" });
  if (!userIsAppAdmin(req.user!, property.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  property.isDeleted = true;
  await property.save();
  res.status(204).send();
}
