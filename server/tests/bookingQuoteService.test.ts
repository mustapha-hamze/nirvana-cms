import { jest } from "@jest/globals";

const StayUnitType = { findOne: jest.fn() };
const AccommodationProperty = { findOne: jest.fn() };
const checkAvailability = jest.fn();
const findAvailableStayUnit = jest.fn();
const getNightlyPrices = jest.fn();

jest.unstable_mockModule("../src/models/booking/StayUnitType.js", () => ({ default: StayUnitType }));
jest.unstable_mockModule("../src/models/booking/AccommodationProperty.js", () => ({ default: AccommodationProperty }));
jest.unstable_mockModule("../src/services/bookingAvailabilityService.js", () => ({ checkAvailability, findAvailableStayUnit }));
jest.unstable_mockModule("../src/services/bookingPricingService.js", () => {
  class NightsConstraintError extends Error {}
  return { getNightlyPrices, calculateSubtotal: (prices: any[]) => prices.reduce((s, p) => s + p.price, 0), validateNightsConstraints: jest.fn(), NightsConstraintError };
});

const { buildQuote, BookingQuoteError } = (await import("../src/services/bookingQuoteService.js")) as any;

function unitTypeFixture(overrides: Record<string, unknown> = {}) {
  return {
    _id: "ut-1",
    property: "prop-1",
    maxGuests: 4,
    inventoryMode: "quantity",
    basePrice: 100,
    currency: "USD",
    ...overrides,
  };
}

describe("bookingQuoteService.buildQuote", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    StayUnitType.findOne.mockResolvedValue(unitTypeFixture());
    AccommodationProperty.findOne.mockResolvedValue({ _id: "prop-1", status: "active" });
    checkAvailability.mockResolvedValue({ available: true, unavailableNights: [] });
    getNightlyPrices.mockResolvedValue([
      { date: "2026-03-05", price: 100 },
      { date: "2026-03-06", price: 100 },
    ]);
  });

  const baseInput = {
    application: "app-1",
    unitTypeId: "ut-1",
    checkIn: "2026-03-05",
    checkOut: "2026-03-07",
    guests: { adults: 2, children: 0 },
  };

  test("rejects an invalid date range", async () => {
    await expect(buildQuote({ ...baseInput, checkIn: "2026-03-07", checkOut: "2026-03-05" })).rejects.toThrow(BookingQuoteError);
  });

  test("404s when the unit type doesn't exist (or isn't active/in this application)", async () => {
    StayUnitType.findOne.mockResolvedValue(null);

    await expect(buildQuote(baseInput)).rejects.toMatchObject({ status: 404 });
  });

  test("404s when the property doesn't exist (or isn't active)", async () => {
    AccommodationProperty.findOne.mockResolvedValue(null);

    await expect(buildQuote(baseInput)).rejects.toMatchObject({ status: 404 });
  });

  test("rejects a guest count exceeding maxGuests", async () => {
    StayUnitType.findOne.mockResolvedValue(unitTypeFixture({ maxGuests: 2 }));

    await expect(buildQuote({ ...baseInput, guests: { adults: 3, children: 0 } })).rejects.toThrow(
      /sleeps at most 2 guests/,
    );
  });

  test("rejects a non-integer adults value", async () => {
    await expect(buildQuote({ ...baseInput, guests: { adults: "two" } })).rejects.toThrow(BookingQuoteError);
  });

  test("computes nights, subtotal, and total for a valid, available request", async () => {
    const quote = await buildQuote(baseInput);

    expect(quote.nights).toBe(2);
    expect(quote.subtotal).toBe(200);
    expect(quote.total).toBe(200);
    expect(quote.available).toBe(true);
    expect(quote.currency).toBe("USD");
  });

  test("reflects an unavailable range without throwing — callers decide how to handle it", async () => {
    checkAvailability.mockResolvedValue({
      available: false,
      unavailableNights: [{ date: "2026-03-05", reason: "reserved" }],
    });

    const quote = await buildQuote(baseInput);

    expect(quote.available).toBe(false);
    expect(quote.unavailableNights).toEqual([{ date: "2026-03-05", reason: "reserved" }]);
  });

  test("resolves a specific physical unit for physical_units-mode types once available", async () => {
    StayUnitType.findOne.mockResolvedValue(unitTypeFixture({ inventoryMode: "physical_units" }));
    findAvailableStayUnit.mockResolvedValue("unit-a");

    const quote = await buildQuote(baseInput);

    expect(quote.stayUnit).toBe("unit-a");
  });

  test("rejects a stayUnitId passed for a quantity-mode unit type", async () => {
    await expect(buildQuote({ ...baseInput, stayUnitId: "unit-a" })).rejects.toThrow(
      /does not book specific physical units/,
    );
  });
});
