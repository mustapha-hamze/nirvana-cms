import type { Request, Response } from "express";
import Reservation from "../models/booking/Reservation.js";
import ReservationEvent from "../models/booking/ReservationEvent.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { isValidObjectIdString } from "../validators/bookingValidators.js";
import { RESERVATION_STATUS_VALUES } from "../constants/bookingTypes.js";
import { approveReservation, rejectReservation, cancelReservation } from "../services/bookingReservationService.js";
import { normalizeDateOnly, InvalidDateRangeError } from "../utils/dateRange.js";

export async function getReservations(req: Request, res: Response) {
  const { application, property, unitType, status, checkInFrom, checkInTo, page = "1", limit = "20" } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (status && !RESERVATION_STATUS_VALUES.includes(status as any)) {
    return res.status(400).json({ message: `status must be one of: ${RESERVATION_STATUS_VALUES.join(", ")}` });
  }
  if (property !== undefined && !isValidObjectIdString(property)) {
    return res.status(400).json({ message: "property must be a valid id" });
  }
  if (unitType !== undefined && !isValidObjectIdString(unitType)) {
    return res.status(400).json({ message: "unitType must be a valid id" });
  }

  const filter: Record<string, unknown> = { application };
  if (property) filter.property = property;
  if (unitType) filter.unitType = unitType;
  if (status) filter.status = status;
  // Filters by the guest's check-in date — the "date" a reservation shows
  // up under in the admin list, distinct from when it was submitted.
  if (checkInFrom || checkInTo) {
    const range: Record<string, Date> = {};
    try {
      if (checkInFrom) range.$gte = normalizeDateOnly(checkInFrom);
      if (checkInTo) range.$lte = normalizeDateOnly(checkInTo);
    } catch (err) {
      if (err instanceof InvalidDateRangeError) return res.status(400).json({ message: err.message });
      throw err;
    }
    filter.checkIn = range;
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));

  const [items, total] = await Promise.all([
    Reservation.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .populate("guest", "name contactEmail")
      .populate("unitType", "translations slug")
      .populate("property", "translations slug"),
    Reservation.countDocuments(filter),
  ]);

  res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
}

export async function getReservation(req: Request, res: Response) {
  const reservation = await Reservation.findById(req.params.id)
    .populate("guest", "name contactEmail")
    .populate("unitType")
    .populate("property")
    .populate("stayUnit");
  if (!reservation) return res.status(404).json({ message: "Reservation not found" });
  if (!userCanAccessApplication(req.user!, reservation.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  const events = await ReservationEvent.find({ reservation: reservation._id })
    .sort({ createdAt: 1 })
    .populate("actor", "name email");

  res.json({ ...reservation.toObject(), events });
}

// Returns the reservation's `application` id when the caller is authorized
// to act on it, having already written the 404/403 response otherwise — the
// service functions re-fetch the full reservation themselves, so only the
// application id (needed to scope that fetch) is looked up here.
async function assertAdminAccess(req: Request, res: Response): Promise<unknown | null> {
  const reservation = await Reservation.findById(req.params.id).select("application");
  if (!reservation) {
    res.status(404).json({ message: "Reservation not found" });
    return null;
  }
  if (!userIsAppAdmin(req.user!, reservation.application)) {
    res.status(403).json({ message: "Insufficient permissions" });
    return null;
  }
  return reservation.application;
}

export async function approveReservationHandler(req: Request, res: Response) {
  const application = await assertAdminAccess(req, res);
  if (!application) return;
  const reservation = await approveReservation({
    reservationId: String(req.params.id),
    application,
    actor: req.user!._id,
  });
  res.json(reservation);
}

export async function rejectReservationHandler(req: Request, res: Response) {
  const application = await assertAdminAccess(req, res);
  if (!application) return;
  const reservation = await rejectReservation({
    reservationId: String(req.params.id),
    application,
    actor: req.user!._id,
    message: req.body?.message,
  });
  res.json(reservation);
}

export async function cancelReservationHandler(req: Request, res: Response) {
  const application = await assertAdminAccess(req, res);
  if (!application) return;
  const reservation = await cancelReservation({
    reservationId: String(req.params.id),
    application,
    actor: req.user!._id,
    message: req.body?.message,
  });
  res.json(reservation);
}
