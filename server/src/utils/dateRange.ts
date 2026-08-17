// Booking dates (check-in/check-out, RateCalendar/AvailabilityBlock dates)
// are date-only concepts — a guest picks "March 5th", not a timestamp. Every
// date in this module is normalized to a UTC midnight Date so two different
// callers' server-local timezones can never make the same calendar day
// compare as different Date values, and so `date.toISOString().slice(0,10)`
// round-trips predictably for storage/comparison keys.

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export class InvalidDateRangeError extends Error {}

// Accepts a "YYYY-MM-DD" string, or a Date/anything Date-constructible, and
// returns a UTC-midnight Date for that calendar day. Throws
// InvalidDateRangeError rather than returning an Invalid Date, so callers
// don't need a separate isNaN check on every call site.
export function normalizeDateOnly(value: unknown): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new InvalidDateRangeError('Invalid date')
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()))
  }

  if (typeof value !== 'string' || !DATE_ONLY_PATTERN.test(value)) {
    throw new InvalidDateRangeError('Date must be a YYYY-MM-DD string')
  }

  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  // Rejects e.g. "2026-02-30" — Date.UTC silently rolls it over to March 2nd
  // instead of throwing, so the round-trip check below catches it.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new InvalidDateRangeError('Invalid calendar date')
  }
  return date
}

export function toDateOnlyKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export interface DateRange {
  checkIn: Date
  checkOut: Date
}

// Normalizes and validates a check-in/check-out pair: both must be valid
// date-only values, checkOut strictly after checkIn (rejects zero-night and
// inverted ranges), and neither may be a raw Date carrying a sub-day
// component that would silently round in a surprising direction.
export function validateDateRange(checkInInput: unknown, checkOutInput: unknown): DateRange {
  const checkIn = normalizeDateOnly(checkInInput)
  const checkOut = normalizeDateOnly(checkOutInput)

  if (checkOut.getTime() <= checkIn.getTime()) {
    throw new InvalidDateRangeError('checkOut must be after checkIn')
  }

  return { checkIn, checkOut }
}

export function calculateNights(checkIn: Date, checkOut: Date): number {
  const MS_PER_NIGHT = 24 * 60 * 60 * 1000
  return Math.round((checkOut.getTime() - checkIn.getTime()) / MS_PER_NIGHT)
}

// Enumerates every night of the stay as its date-only key, i.e. [checkIn,
// checkOut) — checkout day itself is not a booked night, matching standard
// hotel semantics (a 1-night stay checking in the 5th checks out the 6th).
export function enumerateStayNights(checkIn: Date, checkOut: Date): string[] {
  const nights: string[] = []
  const cursor = new Date(checkIn)
  while (cursor.getTime() < checkOut.getTime()) {
    nights.push(toDateOnlyKey(cursor))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return nights
}
