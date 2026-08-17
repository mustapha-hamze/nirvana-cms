export const ACCOMMODATION_TYPES = Object.freeze({
  ROOM: 'room',
  SUITE: 'suite',
  VILLA: 'villa',
  CABIN: 'cabin',
  TENT: 'tent',
  APARTMENT: 'apartment',
  OTHER: 'other',
} as const)

export type AccommodationType = (typeof ACCOMMODATION_TYPES)[keyof typeof ACCOMMODATION_TYPES]

export const ACCOMMODATION_TYPE_VALUES = Object.values(ACCOMMODATION_TYPES)

export const RESERVATION_STATUSES = Object.freeze({
  PENDING_APPROVAL: 'pending_approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
} as const)

export type ReservationStatus = (typeof RESERVATION_STATUSES)[keyof typeof RESERVATION_STATUSES]

export const RESERVATION_STATUS_VALUES = Object.values(RESERVATION_STATUSES)

// Statuses that still hold a claim on inventory for a given night — used by
// the availability service to decide whether a reservation blocks other
// guests from booking the same unit/night. Rejected/cancelled/expired
// reservations release their nights back into availability.
export const ACTIVE_RESERVATION_STATUSES: ReservationStatus[] = [
  RESERVATION_STATUSES.PENDING_APPROVAL,
  RESERVATION_STATUSES.APPROVED,
]

export const UNIT_STATUSES = Object.freeze({
  ACTIVE: 'active',
  MAINTENANCE: 'maintenance',
  INACTIVE: 'inactive',
} as const)

export type UnitStatus = (typeof UNIT_STATUSES)[keyof typeof UNIT_STATUSES]

export const UNIT_STATUS_VALUES = Object.values(UNIT_STATUSES)

export const PROPERTY_STATUSES = Object.freeze({
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const)

export const PROPERTY_STATUS_VALUES = Object.values(PROPERTY_STATUSES)

export const AMENITY_STATUSES = Object.freeze({
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const)

export const AMENITY_STATUS_VALUES = Object.values(AMENITY_STATUSES)

export const STAY_UNIT_TYPE_STATUSES = Object.freeze({
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const)

export const STAY_UNIT_TYPE_STATUS_VALUES = Object.values(STAY_UNIT_TYPE_STATUSES)

// Whether a StayUnitType's inventory is tracked as a bare count ('quantity',
// e.g. "12 Standard Rooms" with no per-room identity) or as named physical
// StayUnit documents ('physical_units', e.g. "Villa A"/"Villa B" that guests
// or staff may care to distinguish). Availability math differs per mode —
// see bookingAvailabilityService.ts.
export const INVENTORY_MODES = Object.freeze({
  QUANTITY: 'quantity',
  PHYSICAL_UNITS: 'physical_units',
} as const)

export type InventoryMode = (typeof INVENTORY_MODES)[keyof typeof INVENTORY_MODES]

export const INVENTORY_MODE_VALUES = Object.values(INVENTORY_MODES)

// Why a date range is unavailable — surfaced to admin UI (availability
// calendar legend) and, for blocks, stored as AvailabilityBlock.reason.
export const AVAILABILITY_BLOCK_REASONS = Object.freeze({
  MAINTENANCE: 'maintenance',
  OWNER_BOOKING: 'owner_booking',
  SEASONAL_CLOSURE: 'seasonal_closure',
  OTHER: 'other',
} as const)

export type AvailabilityBlockReason =
  (typeof AVAILABILITY_BLOCK_REASONS)[keyof typeof AVAILABILITY_BLOCK_REASONS]

export const AVAILABILITY_BLOCK_REASON_VALUES = Object.values(AVAILABILITY_BLOCK_REASONS)

// Per-night status the availability calendar reports for a given
// unitType/date — a superset of AVAILABILITY_BLOCK_REASONS that also covers
// the "reserved" case (no manual block, just sold out for that night).
export const AVAILABILITY_STATUSES = Object.freeze({
  AVAILABLE: 'available',
  RESERVED: 'reserved',
  BLOCKED: 'blocked',
} as const)

export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[keyof typeof AVAILABILITY_STATUSES]

// RateCalendar.source — where a given date's price came from, kept for
// price-history display so staff can tell a seasonal rate plan apart from a
// one-off manual override.
export const RATE_SOURCES = Object.freeze({
  BASE: 'base',
  MANUAL: 'manual',
  SEASONAL: 'seasonal',
  PROMOTION: 'promotion',
} as const)

export type RateSource = (typeof RATE_SOURCES)[keyof typeof RATE_SOURCES]

export const RATE_SOURCE_VALUES = Object.values(RATE_SOURCES)

export const DEFAULT_CURRENCY = 'USD'

// Not exhaustive — just the currencies the admin UI offers as quick picks;
// StayUnitType.currency/Reservation.currency remain a free-form string so a
// property can use one Context7-documented-nowhere-else currency without a
// code change (mirrors how AccommodationProperty.currency isn't enum-typed).
export const SUPPORTED_CURRENCIES = Object.freeze([
  'USD',
  'EUR',
  'GBP',
  'AED',
  'IRR',
] as const)

export const DEFAULT_CHECK_IN_TIME = '14:00'
export const DEFAULT_CHECK_OUT_TIME = '11:00'

export const RESERVATION_EVENT_TYPES = Object.freeze({
  CREATED: 'created',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
  NOTE_ADDED: 'note_added',
} as const)

export type ReservationEventType =
  (typeof RESERVATION_EVENT_TYPES)[keyof typeof RESERVATION_EVENT_TYPES]
