import type { Request, Response } from "express";
import RateCalendar from "../models/booking/RateCalendar.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { isValidObjectIdString, validateNonNegativeNumber } from "../validators/bookingValidators.js";
import { normalizeDateOnly, InvalidDateRangeError, toDateOnlyKey, enumerateStayNights } from "../utils/dateRange.js";
import { RATE_SOURCE_VALUES, RATE_SOURCES } from "../constants/bookingTypes.js";

async function loadUnitTypeForRequest(req: Request, res: Response, unitTypeId: unknown) {
  if (!unitTypeId || !isValidObjectIdString(unitTypeId)) {
    res.status(400).json({ message: "unitType must be a valid id" });
    return null;
  }
  const unitType = await StayUnitType.findById(unitTypeId);
  if (!unitType) {
    res.status(404).json({ message: "Accommodation type not found" });
    return null;
  }
  return unitType;
}

// Merged view: every date in [startDate, endDate) with its effective price
// (RateCalendar override, falling back to the unit type's basePrice) and
// min/max night constraints — what the admin rate calendar UI renders.
export async function getRateCalendar(req: Request, res: Response) {
  const { application, unitType, startDate, endDate } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  const unitTypeDoc = await loadUnitTypeForRequest(req, res, unitType);
  if (!unitTypeDoc) return;
  if (unitTypeDoc.application.toString() !== application.toString()) {
    return res.status(404).json({ message: "Accommodation type not found" });
  }

  let rangeStart: Date;
  let rangeEnd: Date;
  try {
    rangeStart = normalizeDateOnly(startDate);
    rangeEnd = normalizeDateOnly(endDate);
  } catch (err) {
    if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
    throw err;
  }
  if (rangeEnd.getTime() <= rangeStart.getTime()) {
    return res.status(400).json({ message: "endDate must be after startDate" });
  }

  const overrides = await RateCalendar.find({
    unitType: unitTypeDoc._id,
    date: { $gte: rangeStart, $lt: rangeEnd },
  }).sort({ date: 1 });
  const overrideByDate = new Map(overrides.map((row) => [toDateOnlyKey(row.date), row]));

  const days = enumerateStayNights(rangeStart, rangeEnd).map((date) => {
    const override = overrideByDate.get(date);
    return {
      date,
      price: override ? override.price : unitTypeDoc.basePrice,
      currency: override ? override.currency : unitTypeDoc.currency,
      minNights: override?.minNights ?? null,
      maxNights: override?.maxNights ?? null,
      source: override ? override.source : RATE_SOURCES.BASE,
      isOverride: Boolean(override),
    };
  });

  res.json({ unitType: unitTypeDoc._id, basePrice: unitTypeDoc.basePrice, currency: unitTypeDoc.currency, days });
}

interface DateRateInput {
  date: unknown;
  price: unknown;
  minNights?: unknown;
  maxNights?: unknown;
  source?: unknown;
}

// Batch upsert — one call sets/overwrites the override for every date given
// (a single row is just a one-element `dates` array). Each row is upserted
// on the (unitType, date) unique key, never appended, matching
// RateCalendar's "current row per date" model (see BOOKING_MODULE.md).
export async function putRateCalendar(req: Request, res: Response) {
  const { application, unitType, dates } = req.body;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  const unitTypeDoc = await loadUnitTypeForRequest(req, res, unitType);
  if (!unitTypeDoc) return;
  if (unitTypeDoc.application.toString() !== application.toString()) {
    return res.status(404).json({ message: "Accommodation type not found" });
  }
  if (!Array.isArray(dates) || dates.length === 0) {
    return res.status(400).json({ message: "dates must be a non-empty array" });
  }

  const operations = [];
  for (const row of dates as DateRateInput[]) {
    let date: Date;
    try {
      date = normalizeDateOnly(row.date);
    } catch (err) {
      if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
      throw err;
    }
    const priceError = validateNonNegativeNumber(row.price, "price", { required: true });
    if (priceError) return res.status(400).json({ message: priceError });
    if (row.minNights != null) {
      const err = validateNonNegativeNumber(row.minNights, "minNights");
      if (err || Number(row.minNights) < 1) return res.status(400).json({ message: "minNights must be a positive integer" });
    }
    if (row.maxNights != null) {
      const err = validateNonNegativeNumber(row.maxNights, "maxNights");
      if (err || Number(row.maxNights) < 1) return res.status(400).json({ message: "maxNights must be a positive integer" });
    }
    if (row.source !== undefined && !RATE_SOURCE_VALUES.includes(row.source as any)) {
      return res.status(400).json({ message: `source must be one of: ${RATE_SOURCE_VALUES.join(", ")}` });
    }

    operations.push({
      updateOne: {
        filter: { application, unitType: unitTypeDoc._id, date },
        update: {
          $set: {
            price: Number(row.price),
            currency: unitTypeDoc.currency,
            minNights: row.minNights != null ? Number(row.minNights) : null,
            maxNights: row.maxNights != null ? Number(row.maxNights) : null,
            source: (row.source as string | undefined) || RATE_SOURCES.MANUAL,
            changedBy: req.user!._id,
          },
        },
        upsert: true,
      },
    });
  }

  await RateCalendar.bulkWrite(operations);

  const updated = await RateCalendar.find({
    unitType: unitTypeDoc._id,
    date: { $in: (dates as DateRateInput[]).map((row) => normalizeDateOnly(row.date)) },
  }).sort({ date: 1 });
  res.json(updated);
}

// Raw stored overrides only (not merged with basePrice) — "price history" is
// simply this collection queried across a date range, sorted; see
// BOOKING_MODULE.md's model design notes.
export async function getRateCalendarHistory(req: Request, res: Response) {
  const { application, unitType, startDate, endDate } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  const unitTypeDoc = await loadUnitTypeForRequest(req, res, unitType);
  if (!unitTypeDoc) return;
  if (unitTypeDoc.application.toString() !== application.toString()) {
    return res.status(404).json({ message: "Accommodation type not found" });
  }

  const filter: Record<string, unknown> = { unitType: unitTypeDoc._id };
  if (startDate || endDate) {
    const range: Record<string, Date> = {};
    try {
      if (startDate) range.$gte = normalizeDateOnly(startDate);
      if (endDate) range.$lt = normalizeDateOnly(endDate);
    } catch (err) {
      if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
      throw err;
    }
    filter.date = range;
  }

  const history = await RateCalendar.find(filter).sort({ date: -1 }).populate("changedBy", "name email");
  res.json(history);
}
