import mongoose from "mongoose";
import { LANGUAGE_VALUES } from "../../constants/languages.js";
import {
  ACCOMMODATION_TYPE_VALUES,
  STAY_UNIT_TYPE_STATUS_VALUES,
  INVENTORY_MODE_VALUES,
  INVENTORY_MODES,
} from "../../constants/bookingTypes.js";
import { softDeletePlugin } from "../../utils/softDeletePlugin.js";

export interface StayUnitTypeTranslation {
  langKey: string;
  title: string;
  description: string;
  rules: string;
  // Auto-derived from title (see stayUnitTypeController), never client-supplied.
  slug: string;
}

export interface StayUnitTypeDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  property: mongoose.Types.ObjectId;
  publicId: string;
  // Denormalized default-language slug — a stable identifier for the unit
  // type independent of which language a caller is browsing in, distinct
  // from translations[].slug which is the per-language public URL slug
  // (same two-slug split as MenuCategory would need if it had one canonical
  // non-language-specific reference; StayUnitType needs both).
  slug: string;
  type: string;
  status: string;
  inventoryMode: string;
  // Only meaningful when inventoryMode === 'quantity'; ignored (but still
  // stored) for 'physical_units', where availability is derived from the
  // count of active StayUnit documents instead.
  quantity: number;
  basePrice: number;
  currency: string;
  maxGuests: number;
  adults: number;
  children: number;
  bedrooms: number;
  bathrooms: number;
  beds: number;
  images: string[];
  amenities: mongoose.Types.ObjectId[];
  sortOrder: number;
  translations: mongoose.Types.DocumentArray<StayUnitTypeTranslation>;
  isDeleted: boolean;
}

const translationSchema = new mongoose.Schema(
  {
    langKey: { type: String, enum: LANGUAGE_VALUES, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    rules: { type: String, trim: true, default: "" },
    slug: { type: String, required: true, trim: true, lowercase: true },
  },
  { _id: false },
);

const stayUnitTypeSchema = new mongoose.Schema<StayUnitTypeDoc>(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      required: true,
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AccommodationProperty",
      required: true,
    },
    publicId: { type: String, required: true, unique: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    type: { type: String, enum: ACCOMMODATION_TYPE_VALUES, required: true },
    status: { type: String, enum: STAY_UNIT_TYPE_STATUS_VALUES, default: "active" },
    inventoryMode: {
      type: String,
      enum: INVENTORY_MODE_VALUES,
      default: INVENTORY_MODES.QUANTITY,
    },
    quantity: { type: Number, min: 0, default: 1 },
    basePrice: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, trim: true },
    maxGuests: { type: Number, required: true, min: 1 },
    adults: { type: Number, min: 0, default: 1 },
    children: { type: Number, min: 0, default: 0 },
    bedrooms: { type: Number, min: 0, default: 0 },
    bathrooms: { type: Number, min: 0, default: 0 },
    beds: { type: Number, min: 0, default: 1 },
    images: { type: [String], default: [] },
    amenities: [{ type: mongoose.Schema.Types.ObjectId, ref: "Amenity" }],
    sortOrder: { type: Number, default: 0 },
    translations: {
      type: [translationSchema],
      validate: {
        validator: (arr: StayUnitTypeTranslation[]) =>
          arr.length > 0 && new Set(arr.map((t) => t.langKey)).size === arr.length,
        message: "At least one language translation is required, with no duplicate langKey",
      },
    },
  },
  { timestamps: true },
);

stayUnitTypeSchema.index({ application: 1, property: 1 });
stayUnitTypeSchema.index({ application: 1, property: 1, slug: 1 }, { unique: true });
// Multikey index: enforces one slug per (property, language) across every
// unit type's translations array.
stayUnitTypeSchema.index(
  { application: 1, property: 1, "translations.langKey": 1, "translations.slug": 1 },
  { unique: true },
);

stayUnitTypeSchema.plugin(softDeletePlugin);

export default mongoose.model<StayUnitTypeDoc>("StayUnitType", stayUnitTypeSchema);
