import type { Request, Response } from "express";
import Amenity from "../models/booking/Amenity.js";
import Application from "../models/application/Application.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { generatePublicId } from "../utils/publicId.js";
import { getAllowedLanguages } from "../services/applicationSettingsService.js";
import { validateTranslationsInput, resolveTranslationsWithoutSlug } from "../validators/bookingValidators.js";

const STATUS_VALUES = Amenity.schema.path("status").enumValues as string[];
const MAX_PUBLIC_ID_ATTEMPTS = 5;

function isValidStatus(status: unknown): status is string {
  return typeof status === "string" && STATUS_VALUES.includes(status);
}

async function createAmenityWithPublicId(data: Record<string, unknown>) {
  for (let attempt = 0; attempt < MAX_PUBLIC_ID_ATTEMPTS; attempt++) {
    try {
      return await Amenity.create({ ...data, publicId: generatePublicId() });
    } catch (err: any) {
      if (err.code !== 11000 || !err.keyPattern?.publicId) throw err;
    }
  }
  throw new Error("Failed to generate a unique publicId after several attempts");
}

export async function getAmenities(req: Request, res: Response) {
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

  const amenities = await Amenity.find(filter).sort({ createdAt: 1 });
  res.json(amenities);
}

export async function createAmenity(req: Request, res: Response) {
  const { application, translations, icon, status } = req.body;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!(await Application.exists({ _id: application }))) {
    return res.status(404).json({ message: "Application not found" });
  }

  const allowedLanguages = await getAllowedLanguages(application);
  const translationsError = validateTranslationsInput(translations, allowedLanguages);
  if (translationsError) return res.status(400).json({ message: translationsError });
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const amenity = await createAmenityWithPublicId({
    application,
    translations: resolveTranslationsWithoutSlug(translations),
    icon: icon?.toString().trim() || "",
    status,
  });
  res.status(201).json(amenity);
}

export async function updateAmenity(req: Request, res: Response) {
  const { translations, icon, status } = req.body;

  const amenity = await Amenity.findById(req.params.id);
  if (!amenity) return res.status(404).json({ message: "Amenity not found" });
  if (!userIsAppAdmin(req.user!, amenity.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  if (translations !== undefined) {
    const allowedLanguages = await getAllowedLanguages(amenity.application);
    const translationsError = validateTranslationsInput(translations, allowedLanguages);
    if (translationsError) return res.status(400).json({ message: translationsError });
    amenity.translations = resolveTranslationsWithoutSlug(translations) as any;
  }
  if (icon !== undefined) amenity.icon = icon.toString().trim();
  if (status !== undefined) amenity.status = status;

  await amenity.save();
  res.json(amenity);
}

export async function updateAmenityStatus(req: Request, res: Response) {
  const { status } = req.body;
  if (!status || !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${STATUS_VALUES.join(", ")}` });
  }

  const amenity = await Amenity.findById(req.params.id);
  if (!amenity) return res.status(404).json({ message: "Amenity not found" });
  if (!userIsAppAdmin(req.user!, amenity.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  amenity.status = status;
  await amenity.save();
  res.json(amenity);
}

export async function deleteAmenity(req: Request, res: Response) {
  const amenity = await Amenity.findById(req.params.id);
  if (!amenity) return res.status(404).json({ message: "Amenity not found" });
  if (!userIsAppAdmin(req.user!, amenity.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  amenity.isDeleted = true;
  await amenity.save();
  res.status(204).send();
}
