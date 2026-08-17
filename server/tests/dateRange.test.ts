import {
  normalizeDateOnly,
  validateDateRange,
  calculateNights,
  enumerateStayNights,
  toDateOnlyKey,
  InvalidDateRangeError,
} from "../src/utils/dateRange.js";

describe("normalizeDateOnly", () => {
  test("parses a YYYY-MM-DD string to UTC midnight", () => {
    const date = normalizeDateOnly("2026-03-05");
    expect(date.toISOString()).toBe("2026-03-05T00:00:00.000Z");
  });

  test("strips a time-of-day component off a Date input", () => {
    const date = normalizeDateOnly(new Date("2026-03-05T18:45:00.000Z"));
    expect(date.toISOString()).toBe("2026-03-05T00:00:00.000Z");
  });

  test("rejects a non-date-only string", () => {
    expect(() => normalizeDateOnly("03/05/2026")).toThrow(InvalidDateRangeError);
  });

  test("rejects a calendar date that doesn't exist", () => {
    expect(() => normalizeDateOnly("2026-02-30")).toThrow(InvalidDateRangeError);
  });

  test("rejects undefined/missing input", () => {
    expect(() => normalizeDateOnly(undefined)).toThrow(InvalidDateRangeError);
  });
});

describe("validateDateRange", () => {
  test("accepts a valid forward-moving range", () => {
    const { checkIn, checkOut } = validateDateRange("2026-03-05", "2026-03-08");
    expect(toDateOnlyKey(checkIn)).toBe("2026-03-05");
    expect(toDateOnlyKey(checkOut)).toBe("2026-03-08");
  });

  test("rejects a zero-night range (checkOut === checkIn)", () => {
    expect(() => validateDateRange("2026-03-05", "2026-03-05")).toThrow(InvalidDateRangeError);
  });

  test("rejects an inverted range (checkOut before checkIn)", () => {
    expect(() => validateDateRange("2026-03-08", "2026-03-05")).toThrow(InvalidDateRangeError);
  });
});

describe("calculateNights", () => {
  test("counts the number of nights between two dates", () => {
    const { checkIn, checkOut } = validateDateRange("2026-03-05", "2026-03-08");
    expect(calculateNights(checkIn, checkOut)).toBe(3);
  });

  test("counts a single night", () => {
    const { checkIn, checkOut } = validateDateRange("2026-03-05", "2026-03-06");
    expect(calculateNights(checkIn, checkOut)).toBe(1);
  });
});

describe("enumerateStayNights", () => {
  test("enumerates every night in [checkIn, checkOut) — checkout day is excluded", () => {
    const { checkIn, checkOut } = validateDateRange("2026-03-05", "2026-03-08");
    expect(enumerateStayNights(checkIn, checkOut)).toEqual(["2026-03-05", "2026-03-06", "2026-03-07"]);
  });

  test("a one-night stay enumerates exactly the check-in date", () => {
    const { checkIn, checkOut } = validateDateRange("2026-03-05", "2026-03-06");
    expect(enumerateStayNights(checkIn, checkOut)).toEqual(["2026-03-05"]);
  });
});
