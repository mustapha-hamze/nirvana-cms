import mongoose from "mongoose";
import Reservation, { type ReservationDoc } from "../models/booking/Reservation.js";
import ReservationEvent from "../models/booking/ReservationEvent.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import {
  RESERVATION_STATUSES,
  RESERVATION_STATUS_VALUES,
  RESERVATION_EVENT_TYPES,
  INVENTORY_MODES,
} from "../constants/bookingTypes.js";
import { buildQuote, BookingQuoteError, type QuoteInput } from "./bookingQuoteService.js";
import { checkAvailability, findAvailableStayUnit } from "./bookingAvailabilityService.js";
import { normalizeDateOnly } from "../utils/dateRange.js";

export class ReservationStateError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.name = "ReservationStateError";
    this.status = status;
  }
}

// Runs `fn` inside a Mongo transaction when the connected deployment
// supports one (a replica set or mongos — e.g. MongoDB Atlas). Standalone
// mongod (this repo's default local/docker-compose setup, see DOCKER.md)
// rejects starting a transaction before `fn` performs any write, so falling
// back to running `fn` once more without a session is safe — nothing from
// the failed attempt was ever applied. This makes the recheck-then-write
// race in submit/approve airtight only on transaction-capable deployments;
// see BOOKING_MODULE.md's "Concurrency" section for why that gap is an
// accepted, documented trade-off rather than a silent bug.
async function runWithOptionalTransaction<T>(
  fn: (session: mongoose.ClientSession | undefined) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    try {
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result as T;
    } catch (err: any) {
      const message = String(err?.message || "");
      const transactionsUnsupported =
        message.includes("Transaction numbers") ||
        message.includes("IllegalOperation") ||
        err?.code === 20;
      if (!transactionsUnsupported) throw err;
      return await fn(undefined);
    }
  } finally {
    await session.endSession();
  }
}

export interface SubmitReservationInput extends QuoteInput {
  application: mongoose.Types.ObjectId | string;
  guest: mongoose.Types.ObjectId | string;
  customerNote?: string;
}

// Re-runs the full quote (price + availability) and, immediately before
// writing, re-checks availability again inside a transaction (where
// supported) so a quote that was accurate when the guest saw it can't be
// used to double-book a night that another guest claimed in the meantime.
export async function submitReservation(input: SubmitReservationInput): Promise<ReservationDoc> {
  const quote = await buildQuote(input);
  if (!quote.available) {
    throw new BookingQuoteError("Selected dates are no longer available for this accommodation", 409);
  }

  return runWithOptionalTransaction(async (session) => {
    const recheck = await checkAvailability({
      unitType: quote.unitType,
      checkIn: quote.checkIn,
      checkOut: quote.checkOut,
      stayUnit: quote.stayUnit ?? undefined,
      session,
    });
    if (!recheck.available) {
      throw new BookingQuoteError("Selected dates are no longer available for this accommodation", 409);
    }

    const unitType = await StayUnitType.findById(quote.unitType)
      .select("inventoryMode")
      .session(session ?? null);

    let stayUnit = quote.stayUnit;
    if (unitType?.inventoryMode === INVENTORY_MODES.PHYSICAL_UNITS && !stayUnit) {
      stayUnit = await findAvailableStayUnit({
        unitType: quote.unitType,
        checkIn: quote.checkIn,
        checkOut: quote.checkOut,
        session,
      });
      if (!stayUnit) {
        throw new BookingQuoteError("Selected dates are no longer available for this accommodation", 409);
      }
    }

    const [reservation] = await Reservation.create(
      [
        {
          application: input.application,
          property: quote.property,
          guest: input.guest,
          unitType: quote.unitType,
          stayUnit,
          checkIn: quote.checkIn,
          checkOut: quote.checkOut,
          nights: quote.nights,
          guests: quote.guests,
          status: RESERVATION_STATUSES.PENDING_APPROVAL,
          nightlyPrices: quote.nightlyPrices.map((n) => ({
            date: normalizeDateOnly(n.date),
            price: n.price,
          })),
          subtotal: quote.subtotal,
          taxes: quote.taxes,
          fees: quote.fees,
          discount: quote.discount,
          total: quote.total,
          currency: quote.currency,
          customerNote: input.customerNote?.toString().trim() || "",
        },
      ],
      { session },
    );

    await ReservationEvent.create(
      [
        {
          application: input.application,
          reservation: reservation._id,
          actor: input.guest,
          eventType: RESERVATION_EVENT_TYPES.CREATED,
          message: "Reservation submitted by guest",
        },
      ],
      { session },
    );

    return reservation;
  });
}

async function loadPendingReservation(reservationId: string, application: any, session?: mongoose.ClientSession) {
  const reservation = await Reservation.findOne({ _id: reservationId, application }).session(session ?? null);
  if (!reservation) throw new ReservationStateError("Reservation not found", 404);
  if (reservation.status !== RESERVATION_STATUSES.PENDING_APPROVAL) {
    throw new ReservationStateError(
      `Cannot act on a reservation with status "${reservation.status}" (must be pending_approval)`,
      409,
    );
  }
  return reservation;
}

// Re-checks availability one last time before committing — two overlapping
// pending_approval reservations for the same last unit can coexist by
// design (that's what approval is for); only one of them can win here.
export async function approveReservation({
  reservationId,
  application,
  actor,
}: {
  reservationId: string;
  application: any;
  actor: mongoose.Types.ObjectId | string;
}): Promise<ReservationDoc> {
  return runWithOptionalTransaction(async (session) => {
    const reservation = await loadPendingReservation(reservationId, application, session);

    const recheck = await checkAvailability({
      unitType: reservation.unitType,
      checkIn: reservation.checkIn,
      checkOut: reservation.checkOut,
      stayUnit: reservation.stayUnit ?? undefined,
      excludeReservationId: reservation._id as mongoose.Types.ObjectId,
      session,
    });
    if (!recheck.available) {
      throw new ReservationStateError(
        "Another reservation already claims these dates — reject or ask the guest to change dates before approving",
        409,
      );
    }

    reservation.status = RESERVATION_STATUSES.APPROVED;
    reservation.approvedBy = actor as mongoose.Types.ObjectId;
    await reservation.save({ session });

    await ReservationEvent.create(
      [
        {
          application,
          reservation: reservation._id,
          actor,
          eventType: RESERVATION_EVENT_TYPES.APPROVED,
          message: "Reservation approved",
        },
      ],
      { session },
    );

    return reservation;
  });
}

export async function rejectReservation({
  reservationId,
  application,
  actor,
  message,
}: {
  reservationId: string;
  application: any;
  actor: mongoose.Types.ObjectId | string;
  message?: string;
}): Promise<ReservationDoc> {
  const reservation = await loadPendingReservation(reservationId, application);

  reservation.status = RESERVATION_STATUSES.REJECTED;
  reservation.rejectedBy = actor as mongoose.Types.ObjectId;
  if (message) reservation.adminNote = message.toString().trim();
  await reservation.save();

  await ReservationEvent.create({
    application,
    reservation: reservation._id,
    actor,
    eventType: RESERVATION_EVENT_TYPES.REJECTED,
    message: message?.toString().trim() || "Reservation rejected",
  });

  return reservation;
}

const CANCELLABLE_STATUSES: string[] = [
  RESERVATION_STATUSES.PENDING_APPROVAL,
  RESERVATION_STATUSES.APPROVED,
];

// Shared by the admin cancel action and (via frontendBookingController) a
// guest cancelling their own reservation — callers are responsible for
// authorizing *who* may cancel a given reservation; this only enforces
// *when* a cancellation is state-valid.
export async function cancelReservation({
  reservationId,
  application,
  actor,
  message,
}: {
  reservationId: string;
  application: any;
  actor: mongoose.Types.ObjectId | string;
  message?: string;
}): Promise<ReservationDoc> {
  const reservation = await Reservation.findOne({ _id: reservationId, application });
  if (!reservation) throw new ReservationStateError("Reservation not found", 404);
  if (!CANCELLABLE_STATUSES.includes(reservation.status)) {
    throw new ReservationStateError(
      `Cannot cancel a reservation with status "${reservation.status}"`,
      409,
    );
  }

  reservation.status = RESERVATION_STATUSES.CANCELLED;
  reservation.cancelledBy = actor as mongoose.Types.ObjectId;
  if (message) reservation.adminNote = message.toString().trim();
  await reservation.save();

  await ReservationEvent.create({
    application,
    reservation: reservation._id,
    actor,
    eventType: RESERVATION_EVENT_TYPES.CANCELLED,
    message: message?.toString().trim() || "Reservation cancelled",
  });

  return reservation;
}

export { RESERVATION_STATUS_VALUES };
