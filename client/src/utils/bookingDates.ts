// Date-only (YYYY-MM-DD) helpers for the rate/availability calendar panels —
// mirrors the server's date-only convention (see server/src/utils/dateRange.ts)
// without pulling in a date library for what's just two small functions.
export function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

export function addDaysISO(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function formatDateLabel(iso: string): string {
  return new Date(`${iso}T00:00:00.000Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
