import type { Request, Response } from "express";
import AvailabilityBlock from "../models/booking/AvailabilityBlock.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import StayUnit from "../models/booking/StayUnit.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { isValidObjectIdString } from "../validators/bookingValidators.js";
import { normalizeDateOnly, InvalidDateRangeError, validateDateRange } from "../utils/dateRange.js";
import { getAvailabilityCalendar } from "../services/bookingAvailabilityService.js";
import { AVAILABILITY_BLOCK_REASON_VALUES } from "../constants/bookingTypes.js";

export async function getAvailabilityCalendarHandler(req: Request, res: Response) {
  const { application, unitType, startDate, endDate } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!unitType || !isValidObjectIdString(unitType)) {
    return res.status(400).json({ message: "unitType must be a valid id" });
  }
  const unitTypeDoc = await StayUnitType.findOne({ _id: String(unitType), application: String(application) });
  if (!unitTypeDoc) return res.status(404).json({ message: "Accommodation type not found" });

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

  const calendar = await getAvailabilityCalendar({ unitType: unitTypeDoc._id, startDate: rangeStart, endDate: rangeEnd });
  res.json({ unitType: unitTypeDoc._id, days: calendar });
}

// Not in the original endpoint list, but needed for the admin UI to know
// which blocks exist (with their ids) so it can offer to remove one — the
// calendar endpoint only reports a per-night status, never a block id.
export async function getAvailabilityBlocks(req: Request, res: Response) {
  const { application, unitType, startDate, endDate } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!unitType || !isValidObjectIdString(unitType)) {
    return res.status(400).json({ message: "unitType must be a valid id" });
  }

  const filter: Record<string, unknown> = { application: String(application), unitType: String(unitType) };
  try {
    // A block overlaps the requested window if it starts before the window
    // ends and ends after the window starts — same half-open interval test
    // bookingAvailabilityService uses.
    if (endDate) filter.startDate = { $lt: normalizeDateOnly(endDate) };
    if (startDate) filter.endDate = { $gt: normalizeDateOnly(startDate) };
  } catch (err) {
    if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
    throw err;
  }

  const blocks = await AvailabilityBlock.find(filter).sort({ startDate: 1 });
  res.json(blocks);
}

export async function createAvailabilityBlock(req: Request, res: Response) {
  const { application, unitType, stayUnit, startDate, endDate, reason, notes } = req.body;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!unitType || !isValidObjectIdString(unitType)) {
    return res.status(400).json({ message: "unitType must be a valid id" });
  }
  const unitTypeDoc = await StayUnitType.findOne({ _id: unitType, application });
  if (!unitTypeDoc) {
    return res.status(400).json({ message: "unitType must reference an accommodation type in the same application" });
  }
  if (stayUnit !== undefined && stayUnit !== null) {
    if (!isValidObjectIdString(stayUnit)) return res.status(400).json({ message: "stayUnit must be a valid id" });
    const stayUnitDoc = await StayUnit.exists({ _id: stayUnit, unitType, application });
    if (!stayUnitDoc) {
      return res.status(400).json({ message: "stayUnit must reference a unit of the given unitType" });
    }
  }
  if (reason !== undefined && !AVAILABILITY_BLOCK_REASON_VALUES.includes(reason)) {
    return res.status(400).json({ message: `reason must be one of: ${AVAILABILITY_BLOCK_REASON_VALUES.join(", ")}` });
  }

  let range;
  try {
    range = validateDateRange(startDate, endDate);
  } catch (err) {
    if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
    throw err;
  }

  const block = await AvailabilityBlock.create({
    application,
    property: unitTypeDoc.property,
    unitType,
    stayUnit: stayUnit || null,
    startDate: range.checkIn,
    endDate: range.checkOut,
    reason,
    notes: notes?.toString().trim() || "",
  });
  res.status(201).json(block);
}

export async function deleteAvailabilityBlock(req: Request, res: Response) {
  const block = await AvailabilityBlock.findById(req.params.id);
  if (!block) return res.status(404).json({ message: "Availability block not found" });
  if (!userIsAppAdmin(req.user!, block.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  await AvailabilityBlock.deleteOne({ _id: block._id });
  res.status(204).send();
}
