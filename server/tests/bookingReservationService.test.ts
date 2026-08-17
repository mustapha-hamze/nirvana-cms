import { jest } from "@jest/globals";

const Reservation: any = { create: jest.fn(), findOne: jest.fn() };
const ReservationEvent: any = { create: jest.fn() };
const StayUnitType: any = { findById: jest.fn() };
const checkAvailability = jest.fn();
const findAvailableStayUnit = jest.fn();
const buildQuote = jest.fn();

class BookingQuoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// A session that just runs the callback inline — exercises the
// "transactions supported" path through runWithOptionalTransaction without
// needing a real replica set.
function fakeSession() {
  return {
    withTransaction: async (fn: () => Promise<void>) => {
      await fn();
    },
    endSession: jest.fn(),
  };
}

const startSession = jest.fn(() => Promise.resolve(fakeSession()));

jest.unstable_mockModule("mongoose", () => ({
  default: { startSession, Types: { ObjectId: class {} } },
}));
jest.unstable_mockModule("../src/models/booking/Reservation.js", () => ({ default: Reservation }));
jest.unstable_mockModule("../src/models/booking/ReservationEvent.js", () => ({ default: ReservationEvent }));
jest.unstable_mockModule("../src/models/booking/StayUnitType.js", () => ({ default: StayUnitType }));
jest.unstable_mockModule("../src/services/bookingAvailabilityService.js", () => ({ checkAvailability, findAvailableStayUnit }));
jest.unstable_mockModule("../src/services/bookingQuoteService.js", () => ({ buildQuote, BookingQuoteError }));

const { submitReservation, approveReservation, rejectReservation, cancelReservation, ReservationStateError } = (await import(
  "../src/services/bookingReservationService.js"
)) as any;

function queryChain(value: unknown) {
  const chain: any = {
    session: jest.fn(() => chain),
    select: jest.fn(() => chain),
    then: (resolve: any, reject: any) => Promise.resolve(value).then(resolve, reject),
  };
  return chain;
}

function quoteFixture(overrides: Record<string, unknown> = {}) {
  return {
    property: "prop-1",
    unitType: "ut-1",
    stayUnit: null,
    checkIn: new Date("2026-03-05T00:00:00.000Z"),
    checkOut: new Date("2026-03-07T00:00:00.000Z"),
    nights: 2,
    guests: { adults: 2, children: 0, total: 2 },
    nightlyPrices: [
      { date: "2026-03-05", price: 100 },
      { date: "2026-03-06", price: 100 },
    ],
    subtotal: 200,
    taxes: 0,
    fees: 0,
    discount: 0,
    total: 200,
    currency: "USD",
    available: true,
    unavailableNights: [],
    ...overrides,
  };
}

describe("bookingReservationService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    buildQuote.mockResolvedValue(quoteFixture());
    checkAvailability.mockResolvedValue({ available: true, unavailableNights: [] });
    StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "quantity" }));
    Reservation.create.mockResolvedValue([{ _id: "res-1", status: "pending_approval" }]);
    ReservationEvent.create.mockResolvedValue([{}]);
  });

  describe("submitReservation", () => {
    const input = {
      application: "app-1",
      guest: "guest-1",
      unitTypeId: "ut-1",
      checkIn: "2026-03-05",
      checkOut: "2026-03-07",
      guests: { adults: 2, children: 0 },
    };

    test("creates a pending_approval reservation and a 'created' audit event when the quote is available", async () => {
      const reservation = await submitReservation(input);

      expect(Reservation.create).toHaveBeenCalledWith(
        [expect.objectContaining({ status: "pending_approval", subtotal: 200, total: 200 })],
        expect.anything(),
      );
      expect(ReservationEvent.create).toHaveBeenCalledWith(
        [expect.objectContaining({ eventType: "created", actor: "guest-1" })],
        expect.anything(),
      );
      expect(reservation).toEqual({ _id: "res-1", status: "pending_approval" });
    });

    test("rejects with 409 when the initial quote reports the dates unavailable", async () => {
      buildQuote.mockResolvedValue(quoteFixture({ available: false }));

      await expect(submitReservation(input)).rejects.toMatchObject({ status: 409 });
      expect(Reservation.create).not.toHaveBeenCalled();
    });

    test("re-checks availability immediately before writing and rejects if it changed since the quote (double-booking guard)", async () => {
      // Quote said available, but a concurrent booking claimed the dates
      // between quote and submit — this is exactly the race the recheck
      // exists to close.
      checkAvailability.mockResolvedValue({ available: false, unavailableNights: [{ date: "2026-03-05", reason: "reserved" }] });

      await expect(submitReservation(input)).rejects.toMatchObject({ status: 409 });
      expect(Reservation.create).not.toHaveBeenCalled();
    });

    test("resolves a physical unit at submit time for physical_units-mode types rather than trusting the quote's", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "physical_units" }));
      findAvailableStayUnit.mockResolvedValue("unit-fresh");

      await submitReservation(input);

      expect(Reservation.create).toHaveBeenCalledWith(
        [expect.objectContaining({ stayUnit: "unit-fresh" })],
        expect.anything(),
      );
    });

    test("409s when no physical unit is free at submit time even though the quote resolved one", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "physical_units" }));
      findAvailableStayUnit.mockResolvedValue(null);

      await expect(submitReservation(input)).rejects.toMatchObject({ status: 409 });
    });
  });

  describe("approveReservation", () => {
    function pendingReservation(overrides: Record<string, unknown> = {}) {
      return {
        _id: "res-1",
        status: "pending_approval",
        unitType: "ut-1",
        checkIn: new Date("2026-03-05T00:00:00.000Z"),
        checkOut: new Date("2026-03-07T00:00:00.000Z"),
        stayUnit: null,
        save: jest.fn().mockResolvedValue(undefined),
        ...overrides,
      };
    }

    test("approves a pending reservation after re-checking availability", async () => {
      const reservation = pendingReservation();
      Reservation.findOne.mockReturnValue(queryChain(reservation));

      const result = await approveReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1" });

      expect(result.status).toBe("approved");
      expect(result.approvedBy).toBe("admin-1");
      expect(reservation.save).toHaveBeenCalled();
      expect(ReservationEvent.create).toHaveBeenCalledWith(
        [expect.objectContaining({ eventType: "approved" })],
        expect.anything(),
      );
    });

    test("404s when the reservation doesn't exist", async () => {
      Reservation.findOne.mockReturnValue(queryChain(null));

      await expect(approveReservation({ reservationId: "missing", application: "app-1", actor: "admin-1" })).rejects.toMatchObject({
        status: 404,
      });
    });

    test("409s when the reservation isn't pending_approval (e.g. already approved)", async () => {
      Reservation.findOne.mockReturnValue(queryChain(pendingReservation({ status: "approved" })));

      await expect(approveReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1" })).rejects.toMatchObject({
        status: 409,
      });
    });

    test("409s when a competing reservation has since claimed the same dates (double-booking guard on approve)", async () => {
      Reservation.findOne.mockReturnValue(queryChain(pendingReservation()));
      checkAvailability.mockResolvedValue({ available: false, unavailableNights: [{ date: "2026-03-05", reason: "reserved" }] });

      const reservation = pendingReservation();
      await expect(approveReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1" })).rejects.toBeInstanceOf(
        ReservationStateError,
      );
      expect(reservation.save).not.toHaveBeenCalled();
    });
  });

  describe("rejectReservation / cancelReservation", () => {
    function reservationFixture(overrides: Record<string, unknown> = {}) {
      return {
        _id: "res-1",
        status: "pending_approval",
        save: jest.fn().mockResolvedValue(undefined),
        ...overrides,
      };
    }

    test("rejectReservation sets status to rejected and records the admin's message", async () => {
      const reservation = reservationFixture();
      Reservation.findOne.mockReturnValue(queryChain(reservation));

      const result = await rejectReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1", message: "Fully booked" });

      expect(result.status).toBe("rejected");
      expect(result.adminNote).toBe("Fully booked");
      expect(result.rejectedBy).toBe("admin-1");
    });

    test("rejectReservation 409s on a non-pending reservation", async () => {
      Reservation.findOne.mockReturnValue(queryChain(reservationFixture({ status: "approved" })));

      await expect(rejectReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1" })).rejects.toMatchObject({
        status: 409,
      });
    });

    test("cancelReservation allows cancelling an approved reservation", async () => {
      Reservation.findOne.mockReturnValue(queryChain(reservationFixture({ status: "approved" })));

      const result = await cancelReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1" });

      expect(result.status).toBe("cancelled");
      expect(result.cancelledBy).toBe("admin-1");
    });

    test("cancelReservation 409s on an already-terminal reservation", async () => {
      Reservation.findOne.mockReturnValue(queryChain(reservationFixture({ status: "rejected" })));

      await expect(cancelReservation({ reservationId: "res-1", application: "app-1", actor: "admin-1" })).rejects.toMatchObject({
        status: 409,
      });
    });
  });
});
