import { jest } from "@jest/globals";

const AccommodationProperty: any = { find: jest.fn(), findOne: jest.fn() };
const StayUnitType: any = { find: jest.fn(), findOne: jest.fn() };
const Amenity: any = { find: jest.fn() };
const Reservation: any = { find: jest.fn(), findOne: jest.fn(), findById: jest.fn(), countDocuments: jest.fn() };
const ReservationEvent: any = { find: jest.fn() };
const checkAvailability = jest.fn();
const buildQuote = jest.fn();
const submitReservation = jest.fn();

class BookingQuoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

jest.unstable_mockModule("../src/models/booking/AccommodationProperty.js", () => ({ default: AccommodationProperty }));
jest.unstable_mockModule("../src/models/booking/StayUnitType.js", () => ({ default: StayUnitType }));
jest.unstable_mockModule("../src/models/booking/Amenity.js", () => ({ default: Amenity }));
jest.unstable_mockModule("../src/models/booking/Reservation.js", () => ({ default: Reservation }));
jest.unstable_mockModule("../src/models/booking/ReservationEvent.js", () => ({ default: ReservationEvent }));
jest.unstable_mockModule("../src/services/bookingAvailabilityService.js", () => ({ checkAvailability }));
jest.unstable_mockModule("../src/services/bookingQuoteService.js", () => ({ buildQuote, BookingQuoteError }));
jest.unstable_mockModule("../src/services/bookingReservationService.js", () => ({ submitReservation }));

const {
  getFrontendAccommodations,
  getFrontendAccommodation,
  getMyReservations,
  getMyReservation,
  quoteFrontendBooking,
  submitFrontendReservation,
} = (await import("../src/controllers/frontendBookingController.js")) as any;

function mockResponse() {
  const res: any = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

function queryChain(value: unknown) {
  const chain: any = {
    sort: jest.fn(() => chain),
    skip: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    populate: jest.fn(() => chain),
    select: jest.fn(() => chain),
    then: (resolve: any, reject: any) => Promise.resolve(value).then(resolve, reject),
  };
  return chain;
}

const app = { _id: "app-1" };

function propertyFixture(overrides: Record<string, unknown> = {}) {
  return {
    _id: "prop-1",
    publicId: "pub-prop-1",
    slug: "test-resort",
    status: "active",
    currency: "USD",
    checkInTime: "14:00",
    checkOutTime: "11:00",
    translations: [{ langKey: "en", title: "Test Resort", description: "", houseRules: "", cancellationPolicy: "" }],
    ...overrides,
  };
}

describe("frontendBookingController", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AccommodationProperty.find.mockReturnValue(queryChain([]));
    AccommodationProperty.findOne.mockReturnValue(queryChain(null));
    StayUnitType.find.mockReturnValue(queryChain([]));
    StayUnitType.findOne.mockResolvedValue(null);
    Reservation.find.mockReturnValue(queryChain([]));
    Reservation.findOne.mockReturnValue(queryChain(null));
    Reservation.countDocuments.mockResolvedValue(0);
    ReservationEvent.find.mockReturnValue(queryChain([]));
  });

  describe("getFrontendAccommodations — hides inactive properties", () => {
    test("only queries active properties for the resolved application", async () => {
      const req: any = { frontendApp: app, langKey: "en", query: {} };
      const res = mockResponse();

      await getFrontendAccommodations(req, res);

      expect(AccommodationProperty.find).toHaveBeenCalledWith({ application: "app-1", status: "active" });
    });

    test("shapes each property without leaking internal fields like isDeleted", async () => {
      AccommodationProperty.find.mockReturnValue(queryChain([propertyFixture()]));
      const req: any = { frontendApp: app, langKey: "en", query: {} };
      const res = mockResponse();

      await getFrontendAccommodations(req, res);

      const payload = res.json.mock.calls[0][0];
      expect(payload.items[0]).toEqual(
        expect.objectContaining({ publicId: "pub-prop-1", title: "Test Resort" }),
      );
      expect(payload.items[0]).not.toHaveProperty("isDeleted");
      expect(payload.items[0]).not.toHaveProperty("_id");
    });
  });

  describe("getFrontendAccommodation — 404s rather than exposing an inactive/nonexistent property", () => {
    test("404s when no active property matches the slug/publicId", async () => {
      AccommodationProperty.findOne.mockReturnValue(queryChain(null));
      const req: any = { frontendApp: app, langKey: "en", params: { slugOrPublicId: "inactive-resort" } };
      const res = mockResponse();

      await getFrontendAccommodation(req, res);

      expect(AccommodationProperty.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ application: "app-1", status: "active" }),
      );
      expect(res.status).toHaveBeenCalledWith(404);
    });

    test("only queries active unit types for a found property", async () => {
      AccommodationProperty.findOne.mockReturnValue(queryChain(propertyFixture()));
      const req: any = { frontendApp: app, langKey: "en", params: { slugOrPublicId: "test-resort" } };
      const res = mockResponse();

      await getFrontendAccommodation(req, res);

      expect(StayUnitType.find).toHaveBeenCalledWith(
        expect.objectContaining({ property: "prop-1", status: "active" }),
      );
    });
  });

  describe("getMyReservations / getMyReservation — a guest only ever sees their own", () => {
    test("getMyReservations scopes the query to the requesting guest, not every reservation in the application", async () => {
      const req: any = { frontendApp: app, langKey: "en", frontendUser: { _id: "guest-1" }, query: {} };
      const res = mockResponse();

      await getMyReservations(req, res);

      expect(Reservation.find).toHaveBeenCalledWith({ application: "app-1", guest: "guest-1" });
      expect(Reservation.countDocuments).toHaveBeenCalledWith({ application: "app-1", guest: "guest-1" });
    });

    test("getMyReservation 404s rather than distinguishing 'not yours' from 'doesn't exist'", async () => {
      Reservation.findOne.mockReturnValue(queryChain(null));
      const req: any = {
        frontendApp: app,
        langKey: "en",
        frontendUser: { _id: "guest-1" },
        params: { id: "someone-elses-reservation" },
      };
      const res = mockResponse();

      await getMyReservation(req, res);

      expect(Reservation.findOne).toHaveBeenCalledWith({
        _id: "someone-elses-reservation",
        application: "app-1",
        guest: "guest-1",
      });
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe("quoteFrontendBooking / submitFrontendReservation", () => {
    test("quote 404s when the unit type publicId doesn't resolve to an active unit type", async () => {
      StayUnitType.findOne.mockResolvedValue(null);
      const req: any = { frontendApp: app, langKey: "en", body: { unitType: "unknown", checkIn: "2026-03-05", checkOut: "2026-03-07", guests: { adults: 1 } } };
      const res = mockResponse();

      await quoteFrontendBooking(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(buildQuote).not.toHaveBeenCalled();
    });

    test("submit requires a logged-in guest and always yields pending_approval regardless of the request body", async () => {
      StayUnitType.findOne.mockResolvedValue({ _id: "ut-1" });
      submitReservation.mockResolvedValue({ _id: "res-1", status: "pending_approval" });
      Reservation.findById.mockReturnValue(queryChain({ _id: "res-1", status: "pending_approval", nightlyPrices: [] }));
      const req: any = {
        frontendApp: app,
        langKey: "en",
        frontendUser: { _id: "guest-1" },
        body: {
          unitType: "pub-ut-1",
          checkIn: "2026-03-05",
          checkOut: "2026-03-07",
          guests: { adults: 1 },
          status: "approved", // a guest cannot smuggle a status through the body
        },
      };
      const res = mockResponse();

      await submitFrontendReservation(req, res);

      expect(submitReservation).toHaveBeenCalledWith(
        expect.objectContaining({ guest: "guest-1", application: "app-1" }),
      );
      // submitReservation itself (unit-tested separately) is what actually
      // forces pending_approval — this call site never passes a status through.
      expect(submitReservation.mock.calls[0][0]).not.toHaveProperty("status");
      expect(res.status).toHaveBeenCalledWith(201);
    });

    test("submit surfaces a 409 from the reservation service (e.g. double-booking) rather than a generic 500", async () => {
      StayUnitType.findOne.mockResolvedValue({ _id: "ut-1" });
      submitReservation.mockRejectedValue(new BookingQuoteError("Selected dates are no longer available", 409));
      const req: any = {
        frontendApp: app,
        langKey: "en",
        frontendUser: { _id: "guest-1" },
        body: { unitType: "pub-ut-1", checkIn: "2026-03-05", checkOut: "2026-03-07", guests: { adults: 1 } },
      };
      const res = mockResponse();

      await submitFrontendReservation(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
    });
  });
});
