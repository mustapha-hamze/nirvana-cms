import mongoose from "mongoose";
import { RATE_SOURCE_VALUES, RATE_SOURCES } from "../../constants/bookingTypes.js";

export interface RateCalendarDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  property: mongoose.Types.ObjectId;
  unitType: mongoose.Types.ObjectId;
  // Date-only (UTC midnight) — see utils/dateRange.ts's normalizeDateOnly,
  // which every write in rateCalendarController/bookingPricingService goes
  // through before touching this field.
  date: Date;
  price: number;
  currency: string;
  minNights: number | null;
  maxNights: number | null;
  source: string;
  changedBy: mongoose.Types.ObjectId | null;
}

// One row per (unitType, date) — there is no separate audit-of-edits table;
// "price history" is simply this collection queried across a date range
// (see rateCalendarController's GET /history), so a write here is an upsert
// on the (unitType, date) key, not an append. No soft-delete: an
// unnecessary row is truly deleted, not hidden, since it carries no
// standalone meaning once superseded.
const rateCalendarSchema = new mongoose.Schema<RateCalendarDoc>(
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
    date: { type: Date, required: true },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, trim: true },
    minNights: { type: Number, min: 1, default: null },
    maxNights: { type: Number, min: 1, default: null },
    source: { type: String, enum: RATE_SOURCE_VALUES, default: RATE_SOURCES.MANUAL },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

rateCalendarSchema.index({ application: 1, unitType: 1, date: 1 }, { unique: true });

export default mongoose.model<RateCalendarDoc>("RateCalendar", rateCalendarSchema);
