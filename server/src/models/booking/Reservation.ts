import mongoose from "mongoose";
import { RESERVATION_STATUS_VALUES, RESERVATION_STATUSES } from "../../constants/bookingTypes.js";
import { softDeletePlugin } from "../../utils/softDeletePlugin.js";

export interface ReservationGuestCount {
  adults: number;
  children: number;
  total: number;
}

export interface NightlyPriceSnapshot {
  date: Date;
  price: number;
}

export interface ReservationDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  property: mongoose.Types.ObjectId;
  guest: mongoose.Types.ObjectId;
  unitType: mongoose.Types.ObjectId;
  stayUnit: mongoose.Types.ObjectId | null;
  checkIn: Date;
  checkOut: Date;
  nights: number;
  guests: ReservationGuestCount;
  status: string;
  // Per-night price at the moment of quote/submit — RateCalendar edits made
  // afterward must never change what an existing reservation owes. subtotal
  // is derived from this array, not recomputed from live rates.
  nightlyPrices: mongoose.Types.DocumentArray<NightlyPriceSnapshot>;
  subtotal: number;
  taxes: number;
  fees: number;
  discount: number;
  total: number;
  currency: string;
  customerNote: string;
  adminNote: string;
  approvedBy: mongoose.Types.ObjectId | null;
  rejectedBy: mongoose.Types.ObjectId | null;
  cancelledBy: mongoose.Types.ObjectId | null;
  isDeleted: boolean;
}

const guestsSchema = new mongoose.Schema(
  {
    adults: { type: Number, required: true, min: 1 },
    children: { type: Number, min: 0, default: 0 },
    total: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const nightlyPriceSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const reservationSchema = new mongoose.Schema<ReservationDoc>(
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
    guest: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    unitType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StayUnitType",
      required: true,
    },
    stayUnit: { type: mongoose.Schema.Types.ObjectId, ref: "StayUnit", default: null },
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, required: true },
    nights: { type: Number, required: true, min: 1 },
    guests: { type: guestsSchema, required: true },
    status: {
      type: String,
      enum: RESERVATION_STATUS_VALUES,
      default: RESERVATION_STATUSES.PENDING_APPROVAL,
    },
    nightlyPrices: { type: [nightlyPriceSchema], default: [] },
    subtotal: { type: Number, required: true, min: 0 },
    taxes: { type: Number, min: 0, default: 0 },
    fees: { type: Number, min: 0, default: 0 },
    discount: { type: Number, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, trim: true },
    customerNote: { type: String, trim: true, default: "" },
    adminNote: { type: String, trim: true, default: "" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

reservationSchema.index({ application: 1, property: 1, status: 1 });
reservationSchema.index({ application: 1, guest: 1 });
reservationSchema.index({ application: 1, unitType: 1, checkIn: 1, checkOut: 1 });

reservationSchema.plugin(softDeletePlugin);

export default mongoose.model<ReservationDoc>("Reservation", reservationSchema);
