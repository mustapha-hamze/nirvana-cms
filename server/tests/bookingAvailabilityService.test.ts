import { jest } from "@jest/globals";

const AvailabilityBlock = { find: jest.fn() };
const Reservation = { find: jest.fn() };
const StayUnit = { find: jest.fn() };
const StayUnitType = { findById: jest.fn() };

jest.unstable_mockModule("../src/models/booking/AvailabilityBlock.js", () => ({ default: AvailabilityBlock }));
jest.unstable_mockModule("../src/models/booking/Reservation.js", () => ({ default: Reservation }));
jest.unstable_mockModule("../src/models/booking/StayUnit.js", () => ({ default: StayUnit }));
jest.unstable_mockModule("../src/models/booking/StayUnitType.js", () => ({ default: StayUnitType }));

const { checkAvailability, isStayUnitAvailable, findAvailableStayUnit } = (await import(
  "../src/services/bookingAvailabilityService.js"
)) as any;

// Mimics a real Mongoose Query: every chain method (.select/.session/.sort)
// returns itself and it resolves to `value` regardless of how many chain
// calls preceded the await — same helper shape as frontendMenuController.test.ts.
function queryChain(value: unknown) {
  const chain: any = {
    select: jest.fn(() => chain),
    session: jest.fn(() => chain),
    sort: jest.fn(() => chain),
    then: (resolve: any, reject: any) => Promise.resolve(value).then(resolve, reject),
  };
  return chain;
}

function d(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`);
}

describe("bookingAvailabilityService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AvailabilityBlock.find.mockReturnValue(queryChain([]));
    Reservation.find.mockReturnValue(queryChain([]));
    StayUnit.find.mockReturnValue(queryChain([]));
  });

  describe("checkAvailability — quantity mode", () => {
    test("available when quantity is not exhausted", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "quantity", quantity: 3 }));
      Reservation.find.mockReturnValue(
        queryChain([{ checkIn: d("2026-03-05"), checkOut: d("2026-03-08"), stayUnit: null }]),
      );

      const result = await checkAvailability({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(true);
      expect(result.unavailableNights).toEqual([]);
    });

    test("unavailable once active reservations for a night reach quantity", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "quantity", quantity: 1 }));
      Reservation.find.mockReturnValue(
        queryChain([{ checkIn: d("2026-03-05"), checkOut: d("2026-03-08"), stayUnit: null }]),
      );

      // Same dates as the existing reservation — this is the double-booking
      // scenario: a second guest requesting the last unit for the same nights.
      const result = await checkAvailability({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(false);
      expect(result.unavailableNights).toEqual([
        { date: "2026-03-05", reason: "reserved" },
        { date: "2026-03-06", reason: "reserved" },
        { date: "2026-03-07", reason: "reserved" },
      ]);
    });

    test("a rejected/cancelled reservation does not count against quantity (ACTIVE_RESERVATION_STATUSES filter is applied in the query itself)", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "quantity", quantity: 1 }));
      // The query filter excludes rejected/cancelled at the DB level, so the
      // mocked find() simply returns none for this scenario.
      Reservation.find.mockReturnValue(queryChain([]));

      const result = await checkAvailability({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(true);
    });

    test("a unit-level AvailabilityBlock makes every covered night unavailable regardless of quantity", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "quantity", quantity: 5 }));
      AvailabilityBlock.find.mockReturnValue(queryChain([{ startDate: d("2026-03-06"), endDate: d("2026-03-07") }]));

      const result = await checkAvailability({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(false);
      expect(result.unavailableNights).toEqual([{ date: "2026-03-06", reason: "blocked" }]);
    });

    test("unknown unit type is reported unavailable rather than throwing", async () => {
      StayUnitType.findById.mockReturnValue(queryChain(null));

      const result = await checkAvailability({ unitType: "missing", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(false);
    });
  });

  describe("isStayUnitAvailable — physical_units mode", () => {
    test("a physical unit already reserved for overlapping nights is unavailable", async () => {
      Reservation.find.mockReturnValue(
        queryChain([{ checkIn: d("2026-03-05"), checkOut: d("2026-03-08"), stayUnit: "unit-a" }]),
      );

      const result = await isStayUnitAvailable({
        unitType: "ut-1",
        stayUnit: "unit-a",
        checkIn: d("2026-03-06"),
        checkOut: d("2026-03-09"),
      });

      expect(result.available).toBe(false);
    });

    test("a physical unit with no colliding reservation/block is available", async () => {
      const result = await isStayUnitAvailable({
        unitType: "ut-1",
        stayUnit: "unit-b",
        checkIn: d("2026-03-06"),
        checkOut: d("2026-03-09"),
      });

      expect(result.available).toBe(true);
    });
  });

  describe("findAvailableStayUnit", () => {
    test("skips a busy unit and returns the next free one", async () => {
      StayUnit.find.mockReturnValue(queryChain([{ _id: "unit-a" }, { _id: "unit-b" }]));
      // unit-a is busy: an overlapping reservation assigned to it.
      Reservation.find.mockImplementation((filter: any) =>
        queryChain(filter.stayUnit === "unit-a" ? [{ checkIn: d("2026-03-05"), checkOut: d("2026-03-08") }] : []),
      );

      const result = await findAvailableStayUnit({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result).toBe("unit-b");
    });

    test("returns null when every physical unit collides", async () => {
      StayUnit.find.mockReturnValue(queryChain([{ _id: "unit-a" }]));
      Reservation.find.mockReturnValue(queryChain([{ checkIn: d("2026-03-05"), checkOut: d("2026-03-08") }]));

      const result = await findAvailableStayUnit({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result).toBeNull();
    });
  });

  describe("checkAvailability — physical_units mode dispatch", () => {
    test("available when at least one physical unit is free", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "physical_units", quantity: 0 }));
      StayUnit.find.mockReturnValue(queryChain([{ _id: "unit-a" }]));

      const result = await checkAvailability({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(true);
    });

    test("unavailable when every physical unit is booked", async () => {
      StayUnitType.findById.mockReturnValue(queryChain({ inventoryMode: "physical_units", quantity: 0 }));
      StayUnit.find.mockReturnValue(queryChain([{ _id: "unit-a" }]));
      Reservation.find.mockReturnValue(queryChain([{ checkIn: d("2026-03-05"), checkOut: d("2026-03-08") }]));

      const result = await checkAvailability({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-08") });

      expect(result.available).toBe(false);
    });
  });
});
