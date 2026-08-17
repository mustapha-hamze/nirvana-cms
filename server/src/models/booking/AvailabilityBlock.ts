import mongoose from "mongoose";
import { AVAILABILITY_BLOCK_REASON_VALUES, AVAILABILITY_BLOCK_REASONS } from "../../constants/bookingTypes.js";

export interface AvailabilityBlockDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  property: mongoose.Types.ObjectId;
  unitType: mongoose.Types.ObjectId;
  // When set, the block applies to one specific physical StayUnit only
  // (inventoryMode: 'physical_units'); when absent, it applies to the whole
  // unit type's inventory (meaningful for either inventory mode — e.g.
  // closing all rooms of a type for renovation).
  stayUnit: mongoose.Types.ObjectId | null;
  // Date-only (UTC midnight), half-open [startDate, endDate) — mirrors
  // Reservation.checkIn/checkOut so the same enumerateStayNights helper
  // covers both.
  startDate: Date;
  endDate: Date;
  reason: string;
  notes: string;
}

const availabilityBlockSchema = new mongoose.Schema<AvailabilityBlockDoc>(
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
    stayUnit: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StayUnit",
      default: null,
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    reason: {
      type: String,
      enum: AVAILABILITY_BLOCK_REASON_VALUES,
      default: AVAILABILITY_BLOCK_REASONS.OTHER,
    },
    notes: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

availabilityBlockSchema.index({ application: 1, unitType: 1, startDate: 1, endDate: 1 });

export default mongoose.model<AvailabilityBlockDoc>("AvailabilityBlock", availabilityBlockSchema);
