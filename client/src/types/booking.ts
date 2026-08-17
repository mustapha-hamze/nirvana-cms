import type { LangKey } from './content'

export type AccommodationType = 'room' | 'suite' | 'villa' | 'cabin' | 'tent' | 'apartment' | 'other'
export type ReservationStatus = 'pending_approval' | 'approved' | 'rejected' | 'cancelled' | 'expired'
export type UnitStatus = 'active' | 'maintenance' | 'inactive'
export type ActiveStatus = 'active' | 'inactive'
export type InventoryMode = 'quantity' | 'physical_units'
export type AvailabilityBlockReason = 'maintenance' | 'owner_booking' | 'seasonal_closure' | 'other'
export type AvailabilityStatus = 'available' | 'reserved' | 'blocked'
export type RateSource = 'base' | 'manual' | 'seasonal' | 'promotion'
export type ReservationEventType = 'created' | 'approved' | 'rejected' | 'cancelled' | 'note_added'

export const ACCOMMODATION_TYPES: AccommodationType[] = [
  'room',
  'suite',
  'villa',
  'cabin',
  'tent',
  'apartment',
  'other',
]
export const RESERVATION_STATUSES: ReservationStatus[] = [
  'pending_approval',
  'approved',
  'rejected',
  'cancelled',
  'expired',
]
export const UNIT_STATUSES: UnitStatus[] = ['active', 'maintenance', 'inactive']
export const AVAILABILITY_BLOCK_REASONS: AvailabilityBlockReason[] = [
  'maintenance',
  'owner_booking',
  'seasonal_closure',
  'other',
]

export type AccommodationPropertyTranslation = {
  langKey: LangKey
  title: string
  description: string
  houseRules: string
  cancellationPolicy: string
}

export type AccommodationPropertyAddress = {
  line1: string
  line2: string
  city: string
  state: string
  country: string
  postalCode: string
}

export type AccommodationPropertyLocation = { lat: number | null; lng: number | null }

export type AccommodationPropertySettings = { autoApprove: boolean; minAdvanceNoticeHours: number }

export type AccommodationProperty = {
  _id: string
  application: string
  publicId: string
  slug: string
  status: ActiveStatus
  currency: string
  checkInTime: string
  checkOutTime: string
  address: AccommodationPropertyAddress
  location: AccommodationPropertyLocation
  settings: AccommodationPropertySettings
  translations: AccommodationPropertyTranslation[]
  createdAt: string
  updatedAt: string
}

export type AmenityTranslation = { langKey: LangKey; title: string }

export type Amenity = {
  _id: string
  application: string
  publicId: string
  icon: string
  status: ActiveStatus
  translations: AmenityTranslation[]
  createdAt: string
  updatedAt: string
}

export type StayUnitTypeTranslation = {
  langKey: LangKey
  title: string
  description: string
  rules: string
  slug: string
}

export type StayUnitType = {
  _id: string
  application: string
  property: string
  publicId: string
  slug: string
  type: AccommodationType
  status: ActiveStatus
  inventoryMode: InventoryMode
  quantity: number
  basePrice: number
  currency: string
  maxGuests: number
  adults: number
  children: number
  bedrooms: number
  bathrooms: number
  beds: number
  images: string[]
  // Array of ids on create/update payloads; populated Amenity objects when
  // the admin API returns a single unit type (getStayUnitType populates it).
  amenities: string[] | Amenity[]
  sortOrder: number
  translations: StayUnitTypeTranslation[]
  createdAt: string
  updatedAt: string
}

export type StayUnit = {
  _id: string
  application: string
  property: string
  unitType: string
  code: string
  name: string
  status: UnitStatus
  notes: string
  createdAt: string
  updatedAt: string
}

export type RateCalendarDay = {
  date: string
  price: number
  currency: string
  minNights: number | null
  maxNights: number | null
  source: RateSource
  isOverride: boolean
}

export type RateCalendarResponse = {
  unitType: string
  basePrice: number
  currency: string
  days: RateCalendarDay[]
}

export type RateCalendarEntry = {
  _id: string
  application: string
  property: string
  unitType: string
  date: string
  price: number
  currency: string
  minNights: number | null
  maxNights: number | null
  source: RateSource
  changedBy: string | { _id: string; name: string; email: string } | null
  createdAt: string
  updatedAt: string
}

export type AvailabilityBlock = {
  _id: string
  application: string
  property: string
  unitType: string
  stayUnit: string | null
  startDate: string
  endDate: string
  reason: AvailabilityBlockReason
  notes: string
  createdAt: string
  updatedAt: string
}

export type AvailabilityCalendarDay = { date: string; status: AvailabilityStatus; reason?: string }

export type AvailabilityCalendarResponse = { unitType: string; days: AvailabilityCalendarDay[] }

export type ReservationGuestCount = { adults: number; children: number; total: number }

export type NightlyPriceSnapshot = { date: string; price: number }

// A populated ref shows the fields the admin list/detail actually selects
// (see reservationController.ts) — never the full document.
export type ReservationPropertyRef = { _id: string; translations?: AccommodationPropertyTranslation[]; slug?: string }
export type ReservationUnitTypeRef = { _id: string; translations?: StayUnitTypeTranslation[]; slug?: string }
export type ReservationGuestRef = { _id: string; name: string; contactEmail?: string }

export type Reservation = {
  _id: string
  application: string
  property: string | ReservationPropertyRef
  guest: string | ReservationGuestRef
  unitType: string | ReservationUnitTypeRef
  stayUnit: string | null
  checkIn: string
  checkOut: string
  nights: number
  guests: ReservationGuestCount
  status: ReservationStatus
  nightlyPrices: NightlyPriceSnapshot[]
  subtotal: number
  taxes: number
  fees: number
  discount: number
  total: number
  currency: string
  customerNote: string
  adminNote: string
  approvedBy: string | null
  rejectedBy: string | null
  cancelledBy: string | null
  createdAt: string
  updatedAt: string
}

export type ReservationEvent = {
  _id: string
  application: string
  reservation: string
  actor: string | { _id: string; name: string; email: string } | null
  eventType: ReservationEventType
  message: string
  metadata: Record<string, unknown>
  createdAt: string
}

// Returned alongside a single reservation by GET /api/reservations/:id.
export type ReservationDetail = Reservation & { events: ReservationEvent[] }
