import mongoose from "mongoose";
import RateCalendar from "../models/booking/RateCalendar.js";
import type { StayUnitTypeDoc } from "../models/booking/StayUnitType.js";
import { enumerateStayNights, normalizeDateOnly } from "../utils/dateRange.js";

export interface NightlyPrice {
  date: string;
  price: number;
}

export class NightsConstraintError extends Error {}

// Resolves the price for every night of a stay: a RateCalendar row for that
// exact (unitType, date) overrides the type's basePrice; nights without an
// override fall back to basePrice. Never mutates RateCalendar — this is a
// read used at quote/submit time to build the reservation's price snapshot.
export async function getNightlyPrices({
  unitType,
  checkIn,
  checkOut,
}: {
  unitType: Pick<StayUnitTypeDoc, "_id" | "basePrice">;
  checkIn: Date;
  checkOut: Date;
}): Promise<NightlyPrice[]> {
  const nights = enumerateStayNights(checkIn, checkOut);
  const overrides = await RateCalendar.find({
    unitType: unitType._id,
    date: { $gte: checkIn, $lt: checkOut },
  }).select("date price");

  const overrideByNight = new Map(overrides.map((row) => [normalizeDateOnly(row.date).toISOString().slice(0, 10), row.price]));

  return nights.map((date) => ({
    date,
    price: overrideByNight.has(date) ? (overrideByNight.get(date) as number) : unitType.basePrice,
  }));
}

export function calculateSubtotal(nightlyPrices: NightlyPrice[]): number {
  return Math.round(nightlyPrices.reduce((sum, n) => sum + n.price, 0) * 100) / 100
}

// Every night in the stay may carry its own minNights/maxNights (e.g. a
// weekend seasonal rate requiring a 2-night minimum) — the binding
// constraint across the whole stay is the strictest one any single night in
// the range imposes. Throws rather than returning a message so quote/submit
// can propagate it as a 400 the same way validateDateRange's errors do.
export async function validateNightsConstraints({
  unitType,
  checkIn,
  checkOut,
  nights,
}: {
  unitType: mongoose.Types.ObjectId | string;
  checkIn: Date;
  checkOut: Date;
  nights: number;
}): Promise<void> {
  const overrides = await RateCalendar.find({
    unitType,
    date: { $gte: checkIn, $lt: checkOut },
    $or: [{ minNights: { $ne: null } }, { maxNights: { $ne: null } }],
  }).select("date minNights maxNights");

  for (const row of overrides) {
    if (row.minNights != null && nights < row.minNights) {
      throw new NightsConstraintError(
        `Minimum stay of ${row.minNights} nights required (rate in effect ${normalizeDateOnly(row.date).toISOString().slice(0, 10)})`,
      );
    }
    if (row.maxNights != null && nights > row.maxNights) {
      throw new NightsConstraintError(
        `Maximum stay of ${row.maxNights} nights exceeded (rate in effect ${normalizeDateOnly(row.date).toISOString().slice(0, 10)})`,
      );
    }
  }
}
