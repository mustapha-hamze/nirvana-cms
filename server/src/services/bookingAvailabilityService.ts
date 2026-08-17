import mongoose from "mongoose";
import AvailabilityBlock from "../models/booking/AvailabilityBlock.js";
import Reservation from "../models/booking/Reservation.js";
import StayUnit from "../models/booking/StayUnit.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import { ACTIVE_RESERVATION_STATUSES, INVENTORY_MODES } from "../constants/bookingTypes.js";
import { enumerateStayNights, toDateOnlyKey } from "../utils/dateRange.js";

// Half-open interval overlap test shared by every "does X collide with
// [checkIn, checkOut)" query below — startA < endB && startB < endA.
function overlapsRange(startField: string, endField: string, checkIn: Date, checkOut: Date) {
  return { [startField]: { $lt: checkOut }, [endField]: { $gt: checkIn } };
}

interface AvailabilityQuery {
  unitType: mongoose.Types.ObjectId | string;
  checkIn: Date;
  checkOut: Date;
  // Excluded from the "does this collide" count — used when re-checking
  // availability for a reservation that already exists (approve/edit flows)
  // so it doesn't collide with itself.
  excludeReservationId?: mongoose.Types.ObjectId | string;
  // Threaded through by bookingReservationService's submit/approve flows so
  // the recheck-then-insert/update sequence reads and writes inside the same
  // transaction when the deployment's Mongo supports one (see
  // runWithOptionalTransaction) — undefined everywhere else (quote preview,
  // admin calendar reads), which is just a plain unsessioned read.
  session?: mongoose.ClientSession;
}

async function getBlockingUnitLevelBlockNights(query: AvailabilityQuery): Promise<Set<string>> {
  const blocks = await AvailabilityBlock.find({
    unitType: query.unitType,
    stayUnit: null,
    ...overlapsRange("startDate", "endDate", query.checkIn, query.checkOut),
  })
    .select("startDate endDate")
    .session(query.session ?? null);

  const blockedNights = new Set<string>();
  for (const block of blocks) {
    for (const night of enumerateStayNights(block.startDate, block.endDate)) {
      blockedNights.add(night);
    }
  }
  return blockedNights;
}

async function getActiveReservations(query: AvailabilityQuery, stayUnitId?: mongoose.Types.ObjectId | string) {
  const filter: Record<string, unknown> = {
    unitType: query.unitType,
    status: { $in: ACTIVE_RESERVATION_STATUSES },
    ...overlapsRange("checkIn", "checkOut", query.checkIn, query.checkOut),
  };
  if (query.excludeReservationId) filter._id = { $ne: query.excludeReservationId };
  if (stayUnitId) filter.stayUnit = stayUnitId;
  return Reservation.find(filter).select("checkIn checkOut stayUnit").session(query.session ?? null);
}

export interface AvailabilityResult {
  available: boolean;
  // Nights in the requested range that are NOT available, with why —
  // surfaced back to the caller (quote/submit rejection message, admin
  // availability calendar).
  unavailableNights: { date: string; reason: "blocked" | "reserved" }[];
}

// Strict availability check for a 'quantity'-mode unit type: a night is
// unavailable if a unit-level AvailabilityBlock covers it, or if the count
// of overlapping active reservations for that night has reached `quantity`.
// Blocks/reservations are range documents, not per-night rows, so nights are
// enumerated only where a per-night count actually needs comparing.
async function checkQuantityModeAvailability(
  query: AvailabilityQuery,
  quantity: number,
): Promise<AvailabilityResult> {
  const blockedNights = await getBlockingUnitLevelBlockNights(query);
  const reservations = await getActiveReservations(query);

  const requestedNights = enumerateStayNights(query.checkIn, query.checkOut);
  const unavailableNights: AvailabilityResult["unavailableNights"] = [];

  for (const night of requestedNights) {
    if (blockedNights.has(night)) {
      unavailableNights.push({ date: night, reason: "blocked" });
      continue;
    }
    const nightDate = new Date(`${night}T00:00:00.000Z`);
    const overlappingCount = reservations.filter(
      (r) => r.checkIn.getTime() <= nightDate.getTime() && r.checkOut.getTime() > nightDate.getTime(),
    ).length;
    if (overlappingCount >= quantity) {
      unavailableNights.push({ date: night, reason: "reserved" });
    }
  }

  return { available: unavailableNights.length === 0, unavailableNights };
}

// Strict availability check for one specific physical StayUnit: unavailable
// if a unit-level block, a block scoped to this exact stayUnit, or an active
// reservation already assigned to this stayUnit overlaps the range.
export async function isStayUnitAvailable(
  query: AvailabilityQuery & { stayUnit: mongoose.Types.ObjectId | string },
): Promise<AvailabilityResult> {
  const [unitLevelBlocked, unitSpecificBlocks, reservations] = await Promise.all([
    getBlockingUnitLevelBlockNights(query),
    AvailabilityBlock.find({
      unitType: query.unitType,
      stayUnit: query.stayUnit,
      ...overlapsRange("startDate", "endDate", query.checkIn, query.checkOut),
    })
      .select("startDate endDate")
      .session(query.session ?? null),
    getActiveReservations(query, query.stayUnit),
  ]);

  const blockedNights = new Set(unitLevelBlocked);
  for (const block of unitSpecificBlocks) {
    for (const night of enumerateStayNights(block.startDate, block.endDate)) {
      blockedNights.add(night);
    }
  }

  const requestedNights = enumerateStayNights(query.checkIn, query.checkOut);
  const unavailableNights: AvailabilityResult["unavailableNights"] = [];
  for (const night of requestedNights) {
    if (blockedNights.has(night)) {
      unavailableNights.push({ date: night, reason: "blocked" });
      continue;
    }
    const nightDate = new Date(`${night}T00:00:00.000Z`);
    const reserved = reservations.some(
      (r) => r.checkIn.getTime() <= nightDate.getTime() && r.checkOut.getTime() > nightDate.getTime(),
    );
    if (reserved) unavailableNights.push({ date: night, reason: "reserved" });
  }

  return { available: unavailableNights.length === 0, unavailableNights };
}

// Finds one free physical StayUnit for a 'physical_units'-mode unit type, or
// null if every active unit collides somewhere in the range. Deterministic
// (sorted by code) so retries/logs are reproducible rather than picking a
// different unit each time under identical inputs.
export async function findAvailableStayUnit(
  query: AvailabilityQuery,
): Promise<mongoose.Types.ObjectId | null> {
  const units = await StayUnit.find({ unitType: query.unitType, status: "active" })
    .sort({ code: 1 })
    .select("_id")
    .session(query.session ?? null);

  for (const unit of units) {
    const result = await isStayUnitAvailable({ ...query, stayUnit: unit._id });
    if (result.available) return unit._id as mongoose.Types.ObjectId;
  }
  return null;
}

// Single entry point used by the quote/submit/approve services — dispatches
// on the unit type's inventoryMode. For 'physical_units' with no specific
// stayUnit requested, availability means "at least one unit is free";
// callers that need to actually assign a unit should call
// findAvailableStayUnit separately (bookingReservationService does this at
// submit time).
export async function checkAvailability(
  query: AvailabilityQuery & { stayUnit?: mongoose.Types.ObjectId | string },
): Promise<AvailabilityResult> {
  if (query.stayUnit) {
    return isStayUnitAvailable({ ...query, stayUnit: query.stayUnit });
  }

  const unitType = await StayUnitType.findById(query.unitType)
    .select("inventoryMode quantity")
    .session(query.session ?? null);
  if (!unitType) return { available: false, unavailableNights: [] };

  if (unitType.inventoryMode === INVENTORY_MODES.PHYSICAL_UNITS) {
    const availableUnit = await findAvailableStayUnit(query);
    if (availableUnit) return { available: true, unavailableNights: [] };
    // No specific unit's nights are surfaced when none are free at all —
    // the caller only needs to know the type-level result here.
    const requestedNights = enumerateStayNights(query.checkIn, query.checkOut);
    return {
      available: false,
      unavailableNights: requestedNights.map((date) => ({ date, reason: "reserved" as const })),
    };
  }

  return checkQuantityModeAvailability(query, unitType.quantity);
}

export interface CalendarNight {
  date: string;
  status: "available" | "reserved" | "blocked";
  reason?: string;
}

// Per-night status for the admin availability calendar UI, across a date
// range for one unit type.
export async function getAvailabilityCalendar({
  unitType,
  startDate,
  endDate,
}: {
  unitType: mongoose.Types.ObjectId | string;
  startDate: Date;
  endDate: Date;
}): Promise<CalendarNight[]> {
  const unitTypeDoc = await StayUnitType.findById(unitType).select("inventoryMode quantity");
  if (!unitTypeDoc) return [];

  const nights = enumerateStayNights(startDate, endDate);

  if (unitTypeDoc.inventoryMode !== INVENTORY_MODES.PHYSICAL_UNITS) {
    const result = await checkQuantityModeAvailability(
      { unitType, checkIn: startDate, checkOut: endDate },
      unitTypeDoc.quantity,
    );
    const unavailableByNight = new Map(result.unavailableNights.map((n) => [n.date, n.reason]));
    return nights.map((date) => {
      const reason = unavailableByNight.get(date);
      return { date, status: reason ? (reason === "blocked" ? "blocked" : "reserved") : "available" };
    });
  }

  // physical_units: recompute per-night so the calendar can distinguish a
  // fully-booked night from a partially-booked one, rather than the coarse
  // whole-range verdict checkAvailability gives for this mode.
  const calendar: CalendarNight[] = [];
  for (const night of nights) {
    const nightDate = new Date(`${night}T00:00:00.000Z`);
    const nextDay = new Date(nightDate);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const nightResult = await checkAvailability({ unitType, checkIn: nightDate, checkOut: nextDay });
    calendar.push({
      date: night,
      status: nightResult.available ? "available" : (nightResult.unavailableNights[0]?.reason ?? "reserved"),
    });
  }
  return calendar;
}

export { toDateOnlyKey };
