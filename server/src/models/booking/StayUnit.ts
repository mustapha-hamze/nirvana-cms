import mongoose from "mongoose";
import { UNIT_STATUS_VALUES } from "../../constants/bookingTypes.js";
import { softDeletePlugin } from "../../utils/softDeletePlugin.js";

export interface StayUnitDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  property: mongoose.Types.ObjectId;
  unitType: mongoose.Types.ObjectId;
  // Short operational identifier (e.g. "101", "VILLA-A") — not translated,
  // not a public URL slug; staff-facing only. The public-facing copy lives
  // entirely on the parent StayUnitType.
  code: string;
  name: string;
  status: string;
  notes: string;
  isDeleted: boolean;
}

const stayUnitSchema = new mongoose.Schema<StayUnitDoc>(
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
    unitType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StayUnitType",
      required: true,
    },
    code: { type: String, required: true, trim: true },
    name: { type: String, trim: true, default: "" },
    status: { type: String, enum: UNIT_STATUS_VALUES, default: "active" },
    notes: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

stayUnitSchema.index({ application: 1, unitType: 1 });
stayUnitSchema.index({ application: 1, unitType: 1, code: 1 }, { unique: true });

stayUnitSchema.plugin(softDeletePlugin);

export default mongoose.model<StayUnitDoc>("StayUnit", stayUnitSchema);
