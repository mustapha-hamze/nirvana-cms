import type { Request, Response } from "express";
import AccommodationProperty from "../models/booking/AccommodationProperty.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import Amenity from "../models/booking/Amenity.js";
import Reservation from "../models/booking/Reservation.js";
import ReservationEvent from "../models/booking/ReservationEvent.js";
import { normalizePaging } from "../utils/paginateList.js";
import { validateDateRange, InvalidDateRangeError } from "../utils/dateRange.js";
import { checkAvailability } from "../services/bookingAvailabilityService.js";
import { buildQuote, BookingQuoteError } from "../services/bookingQuoteService.js";
import { submitReservation } from "../services/bookingReservationService.js";
import { ACCOMMODATION_TYPE_VALUES } from "../constants/bookingTypes.js";
import { shapeAccommodationProperty, shapeStayUnitType } from "../services/frontendShapeService.js";

const EMPTY_PAGE = (limit: unknown) => ({ items: [], total: 0, page: 1, limit: Number(limit) || 20, totalPages: 1 });

// Public reservation shape — excludes adminNote, approvedBy/rejectedBy/
// cancelledBy, and isDeleted, none of which a guest has any business seeing
// about their own booking (see server/docs/frontend-api.txt's conventions).
function shapePublicReservation(reservation: any, langKey: string) {
  return {
    id: reservation._id,
    property:
      reservation.property && reservation.property.translations
        ? shapeAccommodationProperty(reservation.property, langKey)
        : null,
    unitType:
      reservation.unitType && reservation.unitType.translations
        ? shapeStayUnitType(reservation.unitType, langKey)
        : null,
    checkIn: reservation.checkIn,
    checkOut: reservation.checkOut,
    nights: reservation.nights,
    guests: reservation.guests,
    status: reservation.status,
    nightlyPrices: reservation.nightlyPrices,
    subtotal: reservation.subtotal,
    taxes: reservation.taxes,
    fees: reservation.fees,
    discount: reservation.discount,
    total: reservation.total,
    currency: reservation.currency,
    customerNote: reservation.customerNote,
    createdAt: reservation.createdAt,
  };
}

// ── Accommodations ──────────────────────────────────────────────────────────

export async function getFrontendAccommodations(req: Request, res: Response) {
  const application = req.frontendApp!;
  const langKey = req.langKey!;
  const { page = "1", limit = "20" } = req.query;
  const { page: pageNum, limit: limitNum } = normalizePaging(page, limit);

  const properties = await AccommodationProperty.find({ application: application._id, status: "active" }).sort({
    createdAt: -1,
  });

  const total = properties.length;
  const start = (pageNum - 1) * limitNum;
  const items = properties
    .slice(start, start + limitNum)
    .map((property) => shapeAccommodationProperty(property, langKey));

  res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.max(1, Math.ceil(total / limitNum)) });
}

export async function getFrontendAccommodation(req: Request, res: Response) {
  const application = req.frontendApp!;
  const langKey = req.langKey!;
  const { slugOrPublicId } = req.params;

  const property = await AccommodationProperty.findOne({
    application: application._id,
    status: "active",
    $or: [{ publicId: slugOrPublicId }, { slug: slugOrPublicId }],
  });
  if (!property) return res.status(404).json({ message: "Accommodation not found" });

  const unitTypes = await StayUnitType.find({
    application: application._id,
    property: property._id,
    status: "active",
  })
    .sort({ sortOrder: 1, createdAt: 1 })
    .populate({ path: "amenities", match: { status: "active" } });

  res.json({
    ...shapeAccommodationProperty(property, langKey, { detail: true }),
    unitTypes: unitTypes.map((u) => shapeStayUnitType(u as any, langKey, { detail: true })),
  });
}

// ── Search ───────────────────────────────────────────────────────────────────

// Read-only and, per server/docs/frontend-api.txt's convention for search
// endpoints, allowed to be eventually stale — a unit type shown as available
// here can still lose the race to another guest before quote/submit, which
// both re-check strictly (see bookingQuoteService/bookingReservationService).
export async function searchFrontendBooking(req: Request, res: Response) {
  const application = req.frontendApp!;
  const langKey = req.langKey!;
  const {
    checkIn,
    checkOut,
    adults,
    children,
    type,
    amenities,
    minPrice,
    maxPrice,
    property,
    page = "1",
    limit = "20",
  } = req.query;

  if (type !== undefined && !ACCOMMODATION_TYPE_VALUES.includes(type as any)) {
    return res.status(400).json({ message: `type must be one of: ${ACCOMMODATION_TYPE_VALUES.join(", ")}` });
  }

  let range: { checkIn: Date; checkOut: Date } | null = null;
  if (checkIn || checkOut) {
    try {
      range = validateDateRange(checkIn, checkOut);
    } catch (err) {
      if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
      throw err;
    }
  }

  const filter: Record<string, unknown> = { application: application._id, status: "active" };
  if (type) filter.type = type;

  if (property) {
    const propertyRef = String(property);
    const propertyDoc = await AccommodationProperty.findOne({
      application: application._id,
      status: "active",
      $or: [{ publicId: propertyRef }, { slug: propertyRef }],
    }).select("_id");
    if (!propertyDoc) return res.json(EMPTY_PAGE(limit));
    filter.property = propertyDoc._id;
  }

  const totalGuests = (Number(adults) || 0) + (Number(children) || 0);
  if (totalGuests > 0) filter.maxGuests = { $gte: totalGuests };

  if (minPrice !== undefined || maxPrice !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (minPrice !== undefined) priceFilter.$gte = Number(minPrice);
    if (maxPrice !== undefined) priceFilter.$lte = Number(maxPrice);
    filter.basePrice = priceFilter;
  }

  if (amenities) {
    const amenityPublicIds = (Array.isArray(amenities) ? amenities : [amenities]).map(String);
    const amenityDocs = await Amenity.find({
      application: application._id,
      status: "active",
      publicId: { $in: amenityPublicIds },
    }).select("_id");
    if (amenityDocs.length !== amenityPublicIds.length) return res.json(EMPTY_PAGE(limit));
    filter.amenities = { $all: amenityDocs.map((a) => a._id) };
  }

  let unitTypes = await StayUnitType.find(filter)
    .sort({ createdAt: -1 })
    .populate({ path: "property", match: { status: "active" } })
    .populate({ path: "amenities", match: { status: "active" } });
  unitTypes = unitTypes.filter((u) => u.property);

  if (range) {
    const available = [];
    for (const unitType of unitTypes) {
      const result = await checkAvailability({ unitType: unitType._id, checkIn: range.checkIn, checkOut: range.checkOut });
      if (result.available) available.push(unitType);
    }
    unitTypes = available;
  }

  const { page: pageNum, limit: limitNum } = normalizePaging(page, limit);
  const total = unitTypes.length;
  const start = (pageNum - 1) * limitNum;
  const items = unitTypes.slice(start, start + limitNum).map((u) => ({
    ...shapeStayUnitType(u as any, langKey),
    property: shapeAccommodationProperty(u.property as any, langKey),
  }));

  res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.max(1, Math.ceil(total / limitNum)) });
}

// ── Quote & reservations ─────────────────────────────────────────────────────

async function resolveActiveUnitType(applicationId: any, unitTypePublicId: unknown) {
  if (!unitTypePublicId || typeof unitTypePublicId !== "string") return null;
  return StayUnitType.findOne({ application: applicationId, publicId: unitTypePublicId, status: "active" });
}

// Read-only preview — never writes a Reservation. Guests don't need an
// account to preview an invoice, only to submit (see submitFrontendReservation).
export async function quoteFrontendBooking(req: Request, res: Response) {
  const application = req.frontendApp!;
  const { unitType: unitTypePublicId, checkIn, checkOut, guests } = req.body;

  const unitTypeDoc = await resolveActiveUnitType(application._id, unitTypePublicId);
  if (!unitTypeDoc) return res.status(404).json({ message: "Accommodation type not found" });

  try {
    const quote = await buildQuote({
      application: application._id,
      unitTypeId: (unitTypeDoc._id as any).toString(),
      checkIn,
      checkOut,
      guests,
    });
    res.json({
      checkIn: quote.checkIn,
      checkOut: quote.checkOut,
      nights: quote.nights,
      guests: quote.guests,
      nightlyPrices: quote.nightlyPrices,
      subtotal: quote.subtotal,
      taxes: quote.taxes,
      fees: quote.fees,
      discount: quote.discount,
      total: quote.total,
      currency: quote.currency,
      available: quote.available,
      unavailableNights: quote.unavailableNights,
    });
  } catch (err) {
    if (err instanceof BookingQuoteError) return res.status(err.status).json({ message: err.message });
    throw err;
  }
}

// Requires a logged-in guest (authenticateFrontendUser) — always lands as
// pending_approval regardless of anything in the request body.
export async function submitFrontendReservation(req: Request, res: Response) {
  const application = req.frontendApp!;
  const guest = req.frontendUser!;
  const { unitType: unitTypePublicId, checkIn, checkOut, guests, customerNote } = req.body;

  const unitTypeDoc = await resolveActiveUnitType(application._id, unitTypePublicId);
  if (!unitTypeDoc) return res.status(404).json({ message: "Accommodation type not found" });

  try {
    const reservation = await submitReservation({
      application: application._id,
      guest: guest._id,
      unitTypeId: (unitTypeDoc._id as any).toString(),
      checkIn,
      checkOut,
      guests,
      customerNote,
    });
    const populated = await Reservation.findById(reservation._id).populate("unitType").populate("property");
    res.status(201).json(shapePublicReservation(populated, req.langKey!));
  } catch (err) {
    if (err instanceof BookingQuoteError) return res.status(err.status).json({ message: err.message });
    throw err;
  }
}

export async function getMyReservations(req: Request, res: Response) {
  const application = req.frontendApp!;
  const guest = req.frontendUser!;
  const { page = "1", limit = "20" } = req.query;
  const { page: pageNum, limit: limitNum } = normalizePaging(page, limit);

  const filter = { application: application._id, guest: guest._id };
  const [items, total] = await Promise.all([
    Reservation.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .populate("unitType")
      .populate("property"),
    Reservation.countDocuments(filter),
  ]);

  res.json({
    items: items.map((r) => shapePublicReservation(r, req.langKey!)),
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.max(1, Math.ceil(total / limitNum)),
  });
}

export async function getMyReservation(req: Request, res: Response) {
  const application = req.frontendApp!;
  const guest = req.frontendUser!;

  const reservation = await Reservation.findOne({
    _id: req.params.id,
    application: application._id,
    guest: guest._id,
  })
    .populate("unitType")
    .populate("property");
  if (!reservation) return res.status(404).json({ message: "Reservation not found" });

  // Guest-facing timeline: status/message/timestamp only — never the
  // internal actor id or metadata an admin-side event may carry.
  const events = await ReservationEvent.find({ reservation: reservation._id })
    .sort({ createdAt: 1 })
    .select("eventType message createdAt");

  res.json({
    ...shapePublicReservation(reservation, req.langKey!),
    events: events.map((e) => ({ eventType: e.eventType, message: e.message, createdAt: (e as any).createdAt })),
  });
}
