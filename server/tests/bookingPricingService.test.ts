import { jest } from "@jest/globals";

const RateCalendar = { find: jest.fn() };

jest.unstable_mockModule("../src/models/booking/RateCalendar.js", () => ({ default: RateCalendar }));

const { getNightlyPrices, calculateSubtotal, validateNightsConstraints, NightsConstraintError } = (await import(
  "../src/services/bookingPricingService.js"
)) as any;

function queryChain(value: unknown) {
  const chain: any = {
    select: jest.fn(() => chain),
    then: (resolve: any, reject: any) => Promise.resolve(value).then(resolve, reject),
  };
  return chain;
}

function d(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`);
}

describe("bookingPricingService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    RateCalendar.find.mockReturnValue(queryChain([]));
  });

  describe("getNightlyPrices", () => {
    test("falls back to basePrice for nights without a RateCalendar override", async () => {
      const prices = await getNightlyPrices({
        unitType: { _id: "ut-1", basePrice: 100 },
        checkIn: d("2026-03-05"),
        checkOut: d("2026-03-07"),
      });

      expect(prices).toEqual([
        { date: "2026-03-05", price: 100 },
        { date: "2026-03-06", price: 100 },
      ]);
    });

    test("uses the RateCalendar override price for the matching night only", async () => {
      RateCalendar.find.mockReturnValue(queryChain([{ date: d("2026-03-06"), price: 250 }]));

      const prices = await getNightlyPrices({
        unitType: { _id: "ut-1", basePrice: 100 },
        checkIn: d("2026-03-05"),
        checkOut: d("2026-03-07"),
      });

      expect(prices).toEqual([
        { date: "2026-03-05", price: 100 },
        { date: "2026-03-06", price: 250 },
      ]);
    });
  });

  describe("calculateSubtotal", () => {
    test("sums nightly prices", () => {
      expect(
        calculateSubtotal([
          { date: "2026-03-05", price: 100 },
          { date: "2026-03-06", price: 250 },
        ]),
      ).toBe(350);
    });

    test("rounds to two decimal places", () => {
      expect(
        calculateSubtotal([
          { date: "2026-03-05", price: 10.005 },
          { date: "2026-03-06", price: 10.001 },
        ]),
      ).toBe(20.01);
    });
  });

  describe("validateNightsConstraints", () => {
    test("passes when no override in range carries a min/max nights constraint", async () => {
      await expect(
        validateNightsConstraints({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-07"), nights: 2 }),
      ).resolves.toBeUndefined();
    });

    test("rejects a stay shorter than a night's minNights", async () => {
      RateCalendar.find.mockReturnValue(queryChain([{ date: d("2026-03-05"), minNights: 3, maxNights: null }]));

      await expect(
        validateNightsConstraints({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-07"), nights: 2 }),
      ).rejects.toThrow(NightsConstraintError);
    });

    test("rejects a stay longer than a night's maxNights", async () => {
      RateCalendar.find.mockReturnValue(queryChain([{ date: d("2026-03-05"), minNights: null, maxNights: 1 }]));

      await expect(
        validateNightsConstraints({ unitType: "ut-1", checkIn: d("2026-03-05"), checkOut: d("2026-03-07"), nights: 2 }),
      ).rejects.toThrow(NightsConstraintError);
    });
  });
});
