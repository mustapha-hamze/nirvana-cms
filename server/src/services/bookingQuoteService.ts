import mongoose from "mongoose";
import StayUnitType from "../models/booking/StayUnitType.js";
import AccommodationProperty from "../models/booking/AccommodationProperty.js";
import { validateDateRange, calculateNights, InvalidDateRangeError } from "../utils/dateRange.js";
import { checkAvailability, findAvailableStayUnit } from "./bookingAvailabilityService.js";
import { getNightlyPrices, calculateSubtotal, validateNightsConstraints, NightsConstraintError } from "./bookingPricingService.js";
import { INVENTORY_MODES } from "../constants/bookingTypes.js";

// Thrown with an HTTP status baked in so controllers can just let it
// propagate — Express 5 forwards a rejected async handler's error to
// app.ts's error middleware automatically, which formats any error below
// 500 using `err.status`/`err.message` (see aiTranslationService.ts for the
// same convention).
export class BookingQuoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BookingQuoteError";
    this.status = status;
  }
}

export interface QuoteInput {
  application: mongoose.Types.ObjectId | string;
  unitTypeId: string;
  checkIn: unknown;
  checkOut: unknown;
  guests: { adults: unknown; children?: unknown };
  // Present only when the caller (submit flow) already knows which physical
  // unit it wants checked — search/quote from the public site never passes
  // this, since the guest doesn't pick a specific physical unit up front.
  stayUnitId?: string;
}

export interface Quote {
  property: mongoose.Types.ObjectId;
  unitType: mongoose.Types.ObjectId;
  stayUnit: mongoose.Types.ObjectId | null;
  checkIn: Date;
  checkOut: Date;
  nights: number;
  guests: { adults: number; children: number; total: number };
  nightlyPrices: { date: string; price: number }[];
  subtotal: number;
  taxes: number;
  fees: number;
  discount: number;
  total: number;
  currency: string;
  available: boolean;
  unavailableNights: { date: string; reason: string }[];
}

// Builds a full price + availability breakdown without writing anything —
// shared by the public quote endpoint (read-only preview) and the
// reservation service's submit/approve flows, which call this again right
// before committing so a stale client-side quote can never be trusted for
// the actual charge. Availability here can be eventually stale (documented
// in the public API) since nothing is reserved yet; submit/approve re-run
// it immediately before writing.
export async function buildQuote(input: QuoteInput): Promise<Quote> {
  let checkIn: Date;
  let checkOut: Date;
  try {
    ({ checkIn, checkOut } = validateDateRange(input.checkIn, input.checkOut));
  } catch (err) {
    if (err instanceof InvalidDateRangeError) throw new BookingQuoteError(err.message, 400);
    throw err;
  }

  const unitType = await StayUnitType.findOne({
    _id: input.unitTypeId,
    application: input.application,
    status: "active",
  });
  if (!unitType) throw new BookingQuoteError("Accommodation type not found", 404);

  const property = await AccommodationProperty.findOne({
    _id: unitType.property,
    application: input.application,
    status: "active",
  });
  if (!property) throw new BookingQuoteError("Accommodation property not found", 404);

  const adults = Number(input.guests?.adults);
  const children = input.guests?.children != null ? Number(input.guests.children) : 0;
  if (!Number.isInteger(adults) || adults < 1) {
    throw new BookingQuoteError("guests.adults must be a positive integer");
  }
  if (!Number.isInteger(children) || children < 0) {
    throw new BookingQuoteError("guests.children must be a non-negative integer");
  }
  const total = adults + children;
  if (total > unitType.maxGuests) {
    throw new BookingQuoteError(`This accommodation sleeps at most ${unitType.maxGuests} guests`);
  }

  const nights = calculateNights(checkIn, checkOut);

  try {
    await validateNightsConstraints({ unitType: unitType._id, checkIn, checkOut, nights });
  } catch (err) {
    if (err instanceof NightsConstraintError) throw new BookingQuoteError(err.message, 400);
    throw err;
  }

  if (input.stayUnitId && unitType.inventoryMode !== INVENTORY_MODES.PHYSICAL_UNITS) {
    throw new BookingQuoteError("This accommodation type does not book specific physical units");
  }

  const availability = await checkAvailability({
    unitType: unitType._id,
    checkIn,
    checkOut,
    stayUnit: input.stayUnitId,
  });

  // For 'physical_units' types, resolve which specific unit the quote
  // reflects (informational only at quote time — submit re-resolves this
  // itself rather than trusting a quote that may be minutes stale) so the
  // response can tell the guest a unit was found without requiring the
  // caller to pick one.
  let resolvedStayUnit: mongoose.Types.ObjectId | null = null;
  if (input.stayUnitId) {
    resolvedStayUnit = new mongoose.Types.ObjectId(input.stayUnitId);
  } else if (unitType.inventoryMode === INVENTORY_MODES.PHYSICAL_UNITS && availability.available) {
    resolvedStayUnit = await findAvailableStayUnit({ unitType: unitType._id, checkIn, checkOut });
  }

  const nightlyPrices = await getNightlyPrices({ unitType, checkIn, checkOut });
  const subtotal = calculateSubtotal(nightlyPrices);
  const taxes = 0;
  const fees = 0;
  const discount = 0;
  const grandTotal = Math.round((subtotal + taxes + fees - discount) * 100) / 100;

  return {
    property: property._id as mongoose.Types.ObjectId,
    unitType: unitType._id as mongoose.Types.ObjectId,
    stayUnit: resolvedStayUnit,
    checkIn,
    checkOut,
    nights,
    guests: { adults, children, total },
    nightlyPrices,
    subtotal,
    taxes,
    fees,
    discount,
    total: grandTotal,
    currency: unitType.currency,
    available: availability.available,
    unavailableNights: availability.unavailableNights,
  };
}
