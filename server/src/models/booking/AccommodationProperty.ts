import mongoose from "mongoose";
import { LANGUAGE_VALUES } from "../../constants/languages.js";
import { PROPERTY_STATUS_VALUES, DEFAULT_CHECK_IN_TIME, DEFAULT_CHECK_OUT_TIME } from "../../constants/bookingTypes.js";
import { softDeletePlugin } from "../../utils/softDeletePlugin.js";

export interface AccommodationPropertyTranslation {
  langKey: string;
  title: string;
  description: string;
  houseRules: string;
  cancellationPolicy: string;
}

export interface AccommodationPropertyAddress {
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
}

export interface AccommodationPropertyLocation {
  lat: number | null;
  lng: number | null;
}

export interface AccommodationPropertySettings {
  autoApprove: boolean;
  minAdvanceNoticeHours: number;
}

export interface AccommodationPropertyDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  publicId: string;
  // Denormalized from the default-language translation's title — a single,
  // application-wide-unique slug for the property (a guesthouse only has one
  // "front door" URL regardless of how many languages describe it), unlike
  // StayUnitType, which also carries a per-language slug for room/suite URLs.
  slug: string;
  status: string;
  currency: string;
  checkInTime: string;
  checkOutTime: string;
  address: AccommodationPropertyAddress;
  location: AccommodationPropertyLocation;
  settings: AccommodationPropertySettings;
  translations: mongoose.Types.DocumentArray<AccommodationPropertyTranslation>;
  isDeleted: boolean;
}

const translationSchema = new mongoose.Schema(
  {
    langKey: { type: String, enum: LANGUAGE_VALUES, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    houseRules: { type: String, trim: true, default: "" },
    cancellationPolicy: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, trim: true, default: "" },
    line2: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    country: { type: String, trim: true, default: "" },
    postalCode: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

const locationSchema = new mongoose.Schema(
  {
    lat: { type: Number, min: -90, max: 90, default: null },
    lng: { type: Number, min: -180, max: 180, default: null },
  },
  { _id: false },
);

const settingsSchema = new mongoose.Schema(
  {
    // When true, a submitted reservation may be surfaced to guests as
    // provisionally confirmed rather than strictly pending — the reservation
    // service still always creates it as pending_approval; this only flags
    // intent for the admin UI/future automation, it is not itself an
    // auto-approval implementation.
    autoApprove: { type: Boolean, default: false },
    minAdvanceNoticeHours: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const accommodationPropertySchema = new mongoose.Schema<AccommodationPropertyDoc>(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      required: true,
    },
    publicId: { type: String, required: true, unique: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    status: { type: String, enum: PROPERTY_STATUS_VALUES, default: "active" },
    currency: { type: String, required: true, trim: true },
    checkInTime: { type: String, default: DEFAULT_CHECK_IN_TIME },
    checkOutTime: { type: String, default: DEFAULT_CHECK_OUT_TIME },
    address: { type: addressSchema, default: () => ({}) },
    location: { type: locationSchema, default: () => ({}) },
    settings: { type: settingsSchema, default: () => ({}) },
    translations: {
      type: [translationSchema],
      validate: {
        validator: (arr: AccommodationPropertyTranslation[]) =>
          arr.length > 0 && new Set(arr.map((t) => t.langKey)).size === arr.length,
        message: "At least one language translation is required, with no duplicate langKey",
      },
    },
  },
  { timestamps: true },
);

accommodationPropertySchema.index({ application: 1, slug: 1 }, { unique: true });

accommodationPropertySchema.plugin(softDeletePlugin);

export default mongoose.model<AccommodationPropertyDoc>(
  "AccommodationProperty",
  accommodationPropertySchema,
);
