import mongoose from "mongoose";
import AccommodationProperty from "../models/booking/AccommodationProperty.js";
import Amenity from "../models/booking/Amenity.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import StayUnit from "../models/booking/StayUnit.js";
import { slugify } from "../utils/slugify.js";

// Reject anything that isn't a plain ObjectId string before it reaches a
// query — a client-supplied id can otherwise carry a query-operator shape
// (e.g. {"$ne": null}) into a Mongo filter. Hand-duplicated per module, same
// as categoryController/menuValidators — see CLAUDE.md on there being no
// shared client/server package; the same "no shared misc-utils package"
// convention holds module-to-module on the server too.
export function isValidObjectIdString(value: unknown): value is string {
  return typeof value === "string" && mongoose.isValidObjectId(value);
}

export function assertPropertyInApplication(propertyId: any, application: any) {
  return AccommodationProperty.exists({ _id: propertyId, application });
}

// A StayUnitType's property must belong to the same application as the type
// itself, not just exist — otherwise a unit type could be pointed at another
// tenant's property.
export function assertUnitTypeInProperty(unitTypeId: any, propertyId: any, application: any) {
  return StayUnitType.exists({ _id: unitTypeId, property: propertyId, application });
}

export function assertUnitTypeInApplication(unitTypeId: any, application: any) {
  return StayUnitType.exists({ _id: unitTypeId, application });
}

// A physical StayUnit must belong to the same unit type as the reservation/
// block referencing it, not just the same application.
export function assertStayUnitInUnitType(stayUnitId: any, unitTypeId: any, application: any) {
  return StayUnit.exists({ _id: stayUnitId, unitType: unitTypeId, application });
}

// Amenities attached to a StayUnitType must all belong to the same
// application — prevents cross-tenant amenity references leaking a label
// from one client's site onto another's.
export async function assertAmenitiesInApplication(
  amenityIds: any[],
  application: any,
): Promise<boolean> {
  if (amenityIds.length === 0) return true;
  const count = await Amenity.countDocuments({ _id: { $in: amenityIds }, application });
  return count === amenityIds.length;
}

interface TranslationInput {
  langKey?: unknown;
  title?: unknown;
  description?: unknown;
  rules?: unknown;
  houseRules?: unknown;
  cancellationPolicy?: unknown;
}

// Validates shape only (langKey is one of the app's allowed languages, title
// non-empty, the app's base language is present) — slugs are never accepted
// from the client. `requiredFields` lets each booking model opt into
// requiring its own extra non-empty text fields (StayUnitType has none
// required beyond title; Amenity has only title to begin with).
export function validateTranslationsInput(
  translations: unknown,
  allowedLanguages: readonly string[],
  requiredFields: string[] = [],
): string | null {
  if (!Array.isArray(translations) || translations.length === 0) {
    return "translations must include at least one language with a title";
  }
  const baseLanguage = allowedLanguages[0];
  const seen = new Set<string>();
  let hasBaseLanguage = false;
  for (const t of translations as TranslationInput[]) {
    if (!t || typeof t !== "object") return "each translation must be an object";
    if (!allowedLanguages.includes(t.langKey as string)) {
      return `translations.langKey must be one of: ${allowedLanguages.join(", ")}`;
    }
    if (!t.title || !t.title.toString().trim()) {
      return "each translation requires a non-empty title";
    }
    for (const field of requiredFields) {
      const value = (t as Record<string, unknown>)[field];
      if (!value || !value.toString().trim()) {
        return `each translation requires a non-empty ${field}`;
      }
    }
    if (seen.has(t.langKey as string)) return "each language may only appear once in translations";
    seen.add(t.langKey as string);
    if (t.langKey === baseLanguage) hasBaseLanguage = true;
  }
  if (!hasBaseLanguage) {
    return `translations must include the application's base language (${baseLanguage})`;
  }
  return null;
}

// Auto-derives a top-level, application(+scope)-unique slug from the base
// language's title — same disambiguation-on-collision behavior as
// Category/Menu ("suite" -> "suite-2"), checking soft-deleted rows too since
// they still occupy the unique index. Used for AccommodationProperty.slug
// and StayUnitType.slug (the denormalized, non-per-language identifiers).
export async function findAvailableTopLevelSlug({
  Model,
  scope,
  baseSlug,
  excludeId,
}: {
  Model: mongoose.Model<any>;
  scope: Record<string, unknown>;
  baseSlug: string;
  excludeId?: any;
}): Promise<string> {
  let slug = baseSlug;
  let suffix = 2;
  while (
    await Model.exists({
      ...scope,
      isDeleted: { $in: [true, false] },
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
      slug,
    })
  ) {
    slug = `${baseSlug}-${suffix++}`;
  }
  return slug;
}

// Same disambiguation, scoped to one language within the embedded
// translations array (StayUnitType's per-language public slug).
async function findAvailableTranslationSlug({
  Model,
  scope,
  langKey,
  baseSlug,
  excludeId,
}: {
  Model: mongoose.Model<any>;
  scope: Record<string, unknown>;
  langKey: string;
  baseSlug: string;
  excludeId?: any;
}): Promise<string> {
  let slug = baseSlug;
  let suffix = 2;
  while (
    await Model.exists({
      ...scope,
      isDeleted: { $in: [true, false] },
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
      translations: { $elemMatch: { langKey, slug } },
    })
  ) {
    slug = `${baseSlug}-${suffix++}`;
  }
  return slug;
}

// Resolves a client-supplied translations array into stored shape for
// models whose translations carry their own per-language slug
// (StayUnitType). Reuses an existing slug when a language's title hasn't
// changed, derives a fresh one otherwise. `extraFields` carries through
// whatever additional text fields the caller's translation objects have
// (StayUnitType: description/rules; AccommodationProperty handled by
// resolveTranslationsWithoutSlug below since its translations don't carry a
// slug at all).
export async function resolveTranslationsWithSlug({
  Model,
  scope,
  translations,
  existing = [],
  excludeId,
  extraFields = [],
}: {
  Model: mongoose.Model<any>;
  scope: Record<string, unknown>;
  translations: TranslationInput[];
  existing?: any[];
  excludeId?: any;
  extraFields?: string[];
}) {
  const existingByLang = new Map(existing.map((t) => [t.langKey, t]));
  const resolved = [];
  for (const t of translations) {
    const title = (t.title as string).toString().trim();
    const extras: Record<string, string> = {};
    for (const field of extraFields) {
      const raw = (t as Record<string, unknown>)[field];
      extras[field] = raw != null ? raw.toString().trim() : "";
    }
    const prior = existingByLang.get(t.langKey as string);
    if (prior && prior.title === title) {
      resolved.push({ langKey: t.langKey, title, ...extras, slug: prior.slug });
      continue;
    }
    const slug = await findAvailableTranslationSlug({
      Model,
      scope,
      langKey: t.langKey as string,
      baseSlug: slugify(title),
      excludeId,
    });
    resolved.push({ langKey: t.langKey, title, ...extras, slug });
  }
  return resolved;
}

// Resolves translations for models without a per-language slug
// (AccommodationProperty, Amenity) — just normalizes title/extraFields text.
export function resolveTranslationsWithoutSlug(
  translations: TranslationInput[],
  extraFields: string[] = [],
) {
  return translations.map((t) => {
    const title = (t.title as string).toString().trim();
    const extras: Record<string, string> = {};
    for (const field of extraFields) {
      const raw = (t as Record<string, unknown>)[field];
      extras[field] = raw != null ? raw.toString().trim() : "";
    }
    return { langKey: t.langKey, title, ...extras };
  });
}

export { findAvailableTranslationSlug };

export function validateNonNegativeNumber(
  value: unknown,
  field: string,
  { required = false }: { required?: boolean } = {},
): string | null {
  if (value === undefined || value === null || value === "") {
    return required ? `${field} is required` : null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return `${field} must be a non-negative number`;
  }
  return null;
}

export function validateNonNegativeInteger(
  value: unknown,
  field: string,
  { required = false }: { required?: boolean } = {},
): string | null {
  if (value === undefined || value === null || value === "") {
    return required ? `${field} is required` : null;
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    return `${field} must be a non-negative integer`;
  }
  return null;
}
