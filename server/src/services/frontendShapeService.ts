import { LANGUAGE_VALUES } from "../constants/languages.js";

interface Translation {
  langKey: string;
  title: string;
  slug: string;
}

// Picks the translation/detail matching the resolved language, falling back
// to whichever language comes first in LANGUAGE_VALUES order — same
// fallback convention as utils/previewTitle.js's getPreviewTitle, but
// returning the whole matched object (title + slug) rather than just a title.
function pickTranslation<T extends { langKey: string }>(items: T[], langKey: string): T | null {
  return (
    items.find((t) => t.langKey === langKey) ??
    LANGUAGE_VALUES.map((l) => items.find((t) => t.langKey === l)).find(Boolean) ??
    null
  );
}

// Shared shape for a Tag, or a Category referenced from a Content item —
// {publicId, title, slug} is all either needs once we're not building the
// category tree itself (see shapeCategory for that).
export function shapeTaxonomyRef(item: { publicId: string; translations: Translation[] }, langKey: string) {
  const translation = pickTranslation(item.translations, langKey);
  return { publicId: item.publicId, title: translation?.title ?? "", slug: translation?.slug ?? "" };
}

interface AuthorTranslation {
  langKey: string;
  bio: string;
}

interface AuthorLike {
  publicId: string;
  slug: string;
  displayName: string;
  avatar: string;
  jobTitle: string;
  websiteUrl: string;
  translations: AuthorTranslation[];
}

// Public byline shape embedded in a shaped Content item, or returned by the
// author list/profile endpoints — deliberately excludes admin-only fields
// (email, firstName/lastName, status) that the public API has no reason to
// leak.
export function shapeAuthorRef(author: AuthorLike, langKey: string) {
  const translation = pickTranslation(author.translations ?? [], langKey);
  return {
    publicId: author.publicId,
    slug: author.slug,
    displayName: author.displayName,
    avatar: author.avatar || null,
    jobTitle: author.jobTitle || "",
    bio: translation?.bio ?? "",
    websiteUrl: author.websiteUrl || "",
  };
}

// Fuller shape for the standalone author profile endpoint — adds social
// links, which a content item's embedded byline doesn't need.
export function shapeAuthorProfile(
  author: AuthorLike & { socialLinks?: { linkedin?: string; x?: string; instagram?: string } },
  langKey: string,
) {
  return {
    ...shapeAuthorRef(author, langKey),
    socialLinks: {
      linkedin: author.socialLinks?.linkedin || "",
      x: author.socialLinks?.x || "",
      instagram: author.socialLinks?.instagram || "",
    },
  };
}

export function shapeCategory(
  category: { publicId: string; translations: Translation[]; parentId: unknown },
  langKey: string,
  publicIdByMongoId: Map<string, string>,
) {
  return {
    ...shapeTaxonomyRef(category, langKey),
    parentPublicId: category.parentId
      ? (publicIdByMongoId.get((category.parentId as { toString(): string }).toString()) ?? null)
      : null,
  };
}

export function shapeContent(
  content: any,
  detail: any,
  langKey: string,
  { detail: includeDetail = false }: { detail?: boolean } = {},
) {
  const shaped: Record<string, unknown> = {
    id: content._id,
    slug: detail.slug,
    title: detail.title,
    headline: detail.headline,
    abstract: detail.abstract,
    publishedAt: detail.publishedAt,
    categories: (content.categories ?? [])
      .filter((c: any) => c.status === "active")
      .map((c: any) => shapeTaxonomyRef(c, langKey)),
    tags: (content.tags ?? []).filter((t: any) => t.status === "active").map((t: any) => shapeTaxonomyRef(t, langKey)),
    // An inactive (or soft-deleted, which never survives populate() at all —
    // see softDeletePlugin) author is hidden entirely rather than shown as a
    // minimal/non-clickable byline — a simpler, unambiguous contract for
    // frontend consumers than two different "author present" shapes.
    author: content.author && content.author.status === "active" ? shapeAuthorRef(content.author, langKey) : null,
  };
  if (includeDetail) {
    shaped.metadata = detail.metadata;
    shaped.sections = detail.sections;
  }
  return shaped;
}

interface MenuCategoryTranslation {
  langKey: string;
  title: string;
  description: string;
  slug: string;
}

interface MenuCategoryLike {
  publicId: string;
  image: string;
  translations: MenuCategoryTranslation[];
}

export function shapeMenuCategory(
  category: MenuCategoryLike,
  langKey: string,
  { showImages = true }: { showImages?: boolean } = {},
) {
  const translation = pickTranslation(category.translations, langKey);
  const shaped: Record<string, unknown> = {
    publicId: category.publicId,
    title: translation?.title ?? "",
    description: (translation as MenuCategoryTranslation | null)?.description ?? "",
    slug: translation?.slug ?? "",
  };
  if (showImages) shaped.image = category.image || null;
  return shaped;
}

interface MenuItemTranslation {
  langKey: string;
  title: string;
  description: string;
}

interface MenuItemLike {
  publicId: string;
  image: string;
  price: number;
  calories?: number;
  availability: string;
  ingredients: string[];
  allergens: string[];
  isVegetarian: boolean;
  isVegan: boolean;
  isSpicy: boolean;
  spicyLevel: number;
  translations: MenuItemTranslation[];
}

// `menuSettings` controls whether image/calories are included at all —
// distinct from availability filtering, which happens once in the
// controller (see frontendController.ts) before any item reaches this
// shaping step, shared by both the grouped menu endpoint and the flat items
// listing.
export function shapeMenuItem(
  item: MenuItemLike,
  langKey: string,
  menuSettings: { showImages?: boolean; showCalories?: boolean } = {},
) {
  const translation = pickTranslation(item.translations, langKey);
  const shaped: Record<string, unknown> = {
    publicId: item.publicId,
    title: translation?.title ?? "",
    description: translation?.description ?? "",
    price: item.price,
    availability: item.availability,
    ingredients: item.ingredients ?? [],
    allergens: item.allergens ?? [],
    isVegetarian: item.isVegetarian,
    isVegan: item.isVegan,
    isSpicy: item.isSpicy,
    spicyLevel: item.spicyLevel,
  };
  if (menuSettings.showImages !== false) shaped.image = item.image || null;
  if (menuSettings.showCalories !== false) shaped.calories = item.calories ?? null;
  return shaped;
}

interface AccommodationPropertyTranslation {
  langKey: string;
  title: string;
  description: string;
  houseRules: string;
  cancellationPolicy: string;
}

interface AccommodationPropertyLike {
  publicId: string;
  slug: string;
  currency: string;
  checkInTime: string;
  checkOutTime: string;
  address: unknown;
  location: unknown;
  translations: AccommodationPropertyTranslation[];
}

// `detail` adds houseRules/cancellationPolicy — long-form text only the
// property detail page needs, kept off the list endpoint's response.
export function shapeAccommodationProperty(
  property: AccommodationPropertyLike,
  langKey: string,
  { detail = false }: { detail?: boolean } = {},
) {
  const translation = pickTranslation(property.translations, langKey);
  const shaped: Record<string, unknown> = {
    publicId: property.publicId,
    slug: property.slug,
    title: translation?.title ?? "",
    description: translation?.description ?? "",
    currency: property.currency,
    checkInTime: property.checkInTime,
    checkOutTime: property.checkOutTime,
    address: property.address,
    location: property.location,
  };
  if (detail) {
    shaped.houseRules = translation?.houseRules ?? "";
    shaped.cancellationPolicy = translation?.cancellationPolicy ?? "";
  }
  return shaped;
}

interface AmenityTranslation {
  langKey: string;
  title: string;
}

interface AmenityLike {
  publicId: string;
  icon: string;
  translations: AmenityTranslation[];
}

export function shapeAmenity(amenity: AmenityLike, langKey: string) {
  const translation = pickTranslation(amenity.translations, langKey);
  return { publicId: amenity.publicId, icon: amenity.icon || "", title: translation?.title ?? "" };
}

interface StayUnitTypeTranslation {
  langKey: string;
  title: string;
  description: string;
  rules: string;
  slug: string;
}

interface StayUnitTypeLike {
  publicId: string;
  slug: string;
  type: string;
  basePrice: number;
  currency: string;
  maxGuests: number;
  adults: number;
  children: number;
  bedrooms: number;
  bathrooms: number;
  beds: number;
  images: string[];
  amenities: AmenityLike[];
  translations: StayUnitTypeTranslation[];
}

// `detail` adds `rules` — kept off the search/list shape the same way
// AccommodationProperty's long-form fields are.
export function shapeStayUnitType(
  unitType: StayUnitTypeLike,
  langKey: string,
  { detail = false }: { detail?: boolean } = {},
) {
  const translation = pickTranslation(unitType.translations, langKey);
  const shaped: Record<string, unknown> = {
    publicId: unitType.publicId,
    // Falls back to the top-level denormalized slug if this language has no
    // translation (shouldn't happen — every translation carries its own
    // slug — but keeps the response well-formed if data predates a schema
    // change rather than surfacing an empty string URL segment).
    slug: translation?.slug ?? unitType.slug,
    title: translation?.title ?? "",
    description: translation?.description ?? "",
    type: unitType.type,
    basePrice: unitType.basePrice,
    currency: unitType.currency,
    maxGuests: unitType.maxGuests,
    adults: unitType.adults,
    children: unitType.children,
    bedrooms: unitType.bedrooms,
    bathrooms: unitType.bathrooms,
    beds: unitType.beds,
    images: unitType.images ?? [],
    amenities: (unitType.amenities ?? []).map((a) => shapeAmenity(a, langKey)),
  };
  if (detail) shaped.rules = translation?.rules ?? "";
  return shaped;
}

export function shapePage(
  page: any,
  detail: any,
  { detail: includeDetail = false }: { detail?: boolean } = {},
) {
  const shaped: Record<string, unknown> = {
    id: page._id,
    slug: detail.slug,
    title: detail.title,
    isHomepage: page.isHomepage,
    publishedAt: detail.publishedAt,
  };
  if (includeDetail) {
    shaped.metadata = detail.metadata;
    // The admin API (pageController) returns every section, including ones
    // an editor has hidden as a draft — but this is the public content
    // delivery surface, so anything not meant to render on the live site is
    // filtered out here rather than leaving that up to every frontend
    // consumer to remember. `!== false` (not `=== true`) so a section saved
    // before `isVisible` existed defaults to visible.
    shaped.sections = (detail.sections ?? []).filter((s: any) => s.isVisible !== false);
  }
  return shaped;
}
