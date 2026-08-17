# Booking / Accommodation Module — Implementation Note

Internal design note for the Booking/Accommodation module (resorts, ecolodges, villas,
suites, hotels, guesthouses). Written before implementation to lock down file structure
and the handful of decisions that don't have a direct precedent elsewhere in the codebase.
See `CLAUDE.md` for the general architecture this follows.

## Guest identity: reuse `WebsiteUser`

`User.ts` already has a `WebsiteUser` role that is app-scoped to **exactly one**
application (enforced by its `pre('validate')` hook) and its `email` field's own comment
documents the intended tenant-unique key: `"[applicationId]-[email]"`. Nothing about the
schema needs to change — it was already shaped for this.

What's missing is a login path: `authController#login` explicitly 403s the
`WebsiteUser` role (staff login only). Rather than touching that admin-panel auth flow,
booking guests get their own, separate, `/api/frontend/auth` register/login pair
(`frontendAuthController.ts`) that:
- signs the composite email as `` `${applicationId}-${email.toLowerCase().trim()}` ``,
- issues a JWT scoped only to frontend booking self-service routes, verified by a new
  `authenticateFrontendUser` middleware (`middleware/frontendAuth.ts`) distinct from the
  staff `authenticate` — it checks `role === WebsiteUser` **and** that the token's user
  belongs to `req.frontendApp`, so a guest of tenant A can never touch tenant B's data
  even if both use the same CMS instance.
- Deliberately simplified vs. staff auth: a single long-lived access token, no refresh
  token rotation (`RefreshToken` model stays staff-only). Acceptable for a guest booking
  session; documented as a deferred hardening item.
- stores the guest's real, unprefixed address separately on `User.contactEmail` —
  `email` (the composite key) is unusable as a human-facing contact address, and the
  admin reservation views need to show staff a real email, not the login key. Discovered
  during manual verification of the admin reservations UI (Task 12) showing the raw
  composite string; `reservationController`'s `guest` populate selects `contactEmail`,
  not `email`.

Guests never gain access to any `/api/*` admin route — `authenticate`/`requireStaff`
only ever accept a token that resolves to a non-`WebsiteUser` role in practice today, and
`authenticateFrontendUser` is the only middleware that accepts one.

## File structure

Server (mirrors the Menu module's model/controller/route split):
```
server/src/constants/bookingTypes.ts        accommodation types, reservation/unit statuses, availability reasons, currency defaults
server/src/utils/dateRange.ts               check-in/out validation, nights calc, night enumeration, date normalization
server/src/models/booking/
  AccommodationProperty.ts
  Amenity.ts
  StayUnitType.ts
  StayUnit.ts
  RateCalendar.ts
  AvailabilityBlock.ts
  Reservation.ts
  ReservationEvent.ts
server/src/validators/bookingValidators.ts   cross-model scoping + translation + capacity/price rules (mirrors menuValidators.ts)
server/src/services/
  bookingAvailabilityService.ts             per-night availability checks, block/reservation overlap
  bookingPricingService.ts                  nightly price resolution (RateCalendar override -> basePrice)
  bookingQuoteService.ts                    quote = pricing + availability, no writes
  bookingReservationService.ts              submit/approve/reject/cancel with re-validated availability
server/src/controllers/
  accommodationPropertyController.ts
  amenityController.ts
  stayUnitTypeController.ts
  stayUnitController.ts
  rateCalendarController.ts
  availabilityController.ts
  reservationController.ts
  frontendBookingController.ts              public read/search/quote/reservation-self-service handlers
  frontendAuthController.ts                 guest register/login/me
server/src/routes/
  accommodationPropertyRoutes.ts
  amenityRoutes.ts
  stayUnitTypeRoutes.ts
  stayUnitRoutes.ts
  rateCalendarRoutes.ts
  availabilityRoutes.ts
  reservationRoutes.ts
server/src/middleware/frontendAuth.ts        authenticateFrontendUser
```
`frontendRoutes.ts` gains new routes (still one flat router, same as today) pointing at
the two new frontend controllers, and `frontendController.ts`/`frontendShapeService.ts`
gain booking-shaping helpers only where genuinely shared (public accommodation shaping
lives in `frontendBookingController.ts` itself since it's booking-specific, not reused
elsewhere, unlike `shapeContent`).

Client:
```
client/src/types/booking.ts
client/src/api/booking.ts (or additions to api/client.ts, matching existing convention)
client/src/pages/booking/{BookingDashboard,Properties,Amenities,StayUnitTypes,StayUnits,RateCalendar,AvailabilityCalendar,Reservations,ReservationDetail}.tsx
client/src/components/booking/*  (modals, calendar grid, invoice breakdown, status badges)
```
Nav: one new top-level `SidebarLink` (like Menus), gated by staff role per-route the same
way Menus splits list (admin-only) vs detail (admin+ContentCreator).

## Model design notes

- All eight models are **application-scoped** (`application: ObjectId ref Application,
  required`) and use `softDeletePlugin` except `RateCalendar`/`ReservationEvent`, which
  are append-mostly history/audit rows — soft-delete on those would just hide history,
  so they're hard-delete-only (in practice never deleted).
- `AccommodationProperty`/`Amenity` use `Category`/`Tag`'s embedded-`translations[]` +
  `publicId` shape (no per-language publish lifecycle needed).
- `StayUnitType` also uses embedded translations (title/description/rules/slug per
  language) rather than a separate Details collection — price/capacity/images aren't
  per-language, so there's no draft/publish state to justify Content's heavier split.
- `StayUnit` (physical unit) has no translations — it's identified by an operational
  `code`/`name`, not shown distinctly per language on the public site (the parent
  `StayUnitType` carries the public-facing copy).
- `RateCalendar` is one row per `(unitType, date)` — a compound unique index enforces
  that; "history" is served by keeping every write (never overwritten in place) with
  `source`/`changedBy`/`createdAt`, so price history is just a sorted query, not a
  separate audit table.
- `Reservation.nightlyPrices` is a snapshot array (`{date, price}[]`) taken at quote/submit
  time — later `RateCalendar` edits must never retroactively change an existing
  reservation's total.
- Availability is derived, not stored as a per-night table: a night is available for a
  unit type/unit iff no overlapping `AvailabilityBlock` and no overlapping
  non-terminal (`pending_approval`/`approved`) `Reservation` claims that inventory slot.
  For `inventoryMode: 'quantity'` types, a night is available while
  `(overlapping reservations count) < quantity`; for `'physical_units'`, availability is
  checked per concrete `StayUnit`.

## Concurrency

`quote` never writes and can be eventually stale (documented in the API). `submit` and
`approve` re-run the same availability check performed at quote time immediately before
writing, and reservation creation for `quantity`-mode types uses a Mongo transaction
(`mongoose.startSession()`) wrapping the "recount overlapping reservations, then insert"
sequence to close the race between two guests submitting for the last unit at once. This
is best-effort single-replica-set optimistic protection, not a hard inventory lock — an
`AvailabilityBlock`/quantity check still needs to be the source of truth `approve` reads
again, since two `pending_approval` requests for the same last unit can both exist
simultaneously by design (that's what approval is for) and only one can be approved.

## Public booking flow — manual verification

This repo has no separate public-facing website to drive end-to-end (see `SCOPE.md`) —
`server/docs/frontend-api.txt`'s `#B1`–`#B10` section is the integration contract a
future one builds against. In lieu of that site, the full guest flow was driven directly
against the running dev server (`curl`) end-to-end and passed: register a guest
(`#B1`) → list accommodations (`#B4`) → quote (`#B7`, `available:true`) → submit
(`#B8`, lands `pending_approval`) → guest's `my-reservations` (`#B9`) shows it → staff
sees it in the admin Reservations list/detail with the guest's real `contactEmail` →
approve/reject each exercised from the admin UI and reflected immediately in the
reservation's status and timeline. No step required a workaround or manual DB edit.

## Testing

Follows `menuController.test.ts`'s `jest.unstable_mockModule` + dynamic-import pattern
exactly (see `CLAUDE.md`'s "Testing conventions (server)" section).
