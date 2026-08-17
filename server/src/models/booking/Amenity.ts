import mongoose from "mongoose";
import { LANGUAGE_VALUES } from "../../constants/languages.js";
import { AMENITY_STATUS_VALUES } from "../../constants/bookingTypes.js";
import { softDeletePlugin } from "../../utils/softDeletePlugin.js";

export interface AmenityTranslation {
  langKey: string;
  title: string;
}

export interface AmenityDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  publicId: string;
  // Name of an icon in the admin/public icon set (e.g. "wifi", "pool") — not
  // an uploaded file, so it doesn't go through imageStorage.ts.
  icon: string;
  status: string;
  translations: mongoose.Types.DocumentArray<AmenityTranslation>;
  isDeleted: boolean;
}

// Flat, Tag-like shape — an amenity is a pure taxonomy label attached to
// StayUnitType.amenities, with no slug/URL of its own to resolve publicly.
const translationSchema = new mongoose.Schema(
  {
    langKey: { type: String, enum: LANGUAGE_VALUES, required: true },
    title: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const amenitySchema = new mongoose.Schema<AmenityDoc>(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      required: true,
    },
    publicId: { type: String, required: true, unique: true },
    icon: { type: String, trim: true, default: "" },
    status: { type: String, enum: AMENITY_STATUS_VALUES, default: "active" },
    translations: {
      type: [translationSchema],
      validate: {
        validator: (arr: AmenityTranslation[]) =>
          arr.length > 0 && new Set(arr.map((t) => t.langKey)).size === arr.length,
        message: "At least one language translation is required, with no duplicate langKey",
      },
    },
  },
  { timestamps: true },
);

amenitySchema.index({ application: 1 });

amenitySchema.plugin(softDeletePlugin);

export default mongoose.model<AmenityDoc>("Amenity", amenitySchema);
