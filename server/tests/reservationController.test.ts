import { jest } from "@jest/globals";

const Reservation: any = { find: jest.fn(), findById: jest.fn(), countDocuments: jest.fn() };
const ReservationEvent: any = { find: jest.fn() };
const userCanAccessApplication = jest.fn();
const userIsAppAdmin = jest.fn();
const approveReservation = jest.fn();
const rejectReservation = jest.fn();
const cancelReservation = jest.fn();

jest.unstable_mockModule("../src/models/booking/Reservation.js", () => ({ default: Reservation }));
jest.unstable_mockModule("../src/models/booking/ReservationEvent.js", () => ({ default: ReservationEvent }));
jest.unstable_mockModule("../src/middleware/auth.js", () => ({ userCanAccessApplication, userIsAppAdmin }));
jest.unstable_mockModule("../src/services/bookingReservationService.js", () => ({
  approveReservation,
  rejectReservation,
  cancelReservation,
}));

const {
  getReservations,
  getReservation,
  approveReservationHandler,
  rejectReservationHandler,
  cancelReservationHandler,
} = (await import("../src/controllers/reservationController.js")) as any;

function mockResponse() {
  const res: any = { status: jest.fn(), json: jest.fn(), send: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

function mockUser(applications = ["app-1"], role = "WebSiteAdmin") {
  return { _id: "admin-1", role, applications: applications.map((_id) => ({ _id })) };
}

// Chainable query mock covering every method reservationController chains:
// .sort/.skip/.limit/.populate/.select — resolves to `value` on await.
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

describe("reservationController", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    userCanAccessApplication.mockReturnValue(true);
    userIsAppAdmin.mockReturnValue(true);
    Reservation.find.mockReturnValue(queryChain([]));
    Reservation.countDocuments.mockResolvedValue(0);
    ReservationEvent.find.mockReturnValue(queryChain([]));
  });

  describe("getReservations — application scoping", () => {
    test("requires an application query parameter", async () => {
      const res = mockResponse();

      await getReservations({ query: {}, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(Reservation.find).not.toHaveBeenCalled();
    });

    test("rejects a staff user without access to the requested application", async () => {
      userCanAccessApplication.mockReturnValue(false);
      const res = mockResponse();

      await getReservations({ query: { application: "app-1" }, user: mockUser(["app-2"]) }, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });

    test("scopes the filter to the requested application and status", async () => {
      const res = mockResponse();

      await getReservations({ query: { application: "app-1", status: "pending_approval" }, user: mockUser() }, res);

      expect(Reservation.find).toHaveBeenCalledWith({ application: "app-1", status: "pending_approval" });
    });

    test("rejects an unknown status filter", async () => {
      const res = mockResponse();

      await getReservations({ query: { application: "app-1", status: "made-up" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(Reservation.find).not.toHaveBeenCalled();
    });
  });

  describe("getReservation", () => {
    test("404s for a nonexistent reservation", async () => {
      Reservation.findById.mockReturnValue(queryChain(null));
      const res = mockResponse();

      await getReservation({ params: { id: "missing" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test("rejects a staff user without access to the reservation's application", async () => {
      Reservation.findById.mockReturnValue(
        queryChain({ application: "app-2", toObject: () => ({ application: "app-2" }) }),
      );
      userCanAccessApplication.mockReturnValue(false);
      const res = mockResponse();

      await getReservation({ params: { id: "res-1" }, user: mockUser(["app-1"]) }, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  describe("approve / reject / cancel — admin-only, not just app-scoped staff", () => {
    test("approveReservationHandler 404s when the reservation doesn't exist", async () => {
      Reservation.findById.mockReturnValue(queryChain(null));
      const res = mockResponse();

      await approveReservationHandler({ params: { id: "missing" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(approveReservation).not.toHaveBeenCalled();
    });

    test("approveReservationHandler rejects a ContentCreator (app-scoped staff but not app-admin)", async () => {
      Reservation.findById.mockReturnValue(queryChain({ application: "app-1" }));
      userIsAppAdmin.mockReturnValue(false);
      const res = mockResponse();

      await approveReservationHandler({ params: { id: "res-1" }, user: mockUser([], "WebSiteContentCreator") }, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(approveReservation).not.toHaveBeenCalled();
    });

    test("approveReservationHandler delegates to the service for an app-admin", async () => {
      Reservation.findById.mockReturnValue(queryChain({ application: "app-1" }));
      approveReservation.mockResolvedValue({ _id: "res-1", status: "approved" });
      const res = mockResponse();

      await approveReservationHandler({ params: { id: "res-1" }, user: mockUser() }, res);

      expect(approveReservation).toHaveBeenCalledWith({ reservationId: "res-1", application: "app-1", actor: "admin-1" });
      expect(res.json).toHaveBeenCalledWith({ _id: "res-1", status: "approved" });
    });

    test("rejectReservationHandler passes the admin's message through to the service", async () => {
      Reservation.findById.mockReturnValue(queryChain({ application: "app-1" }));
      rejectReservation.mockResolvedValue({ _id: "res-1", status: "rejected" });
      const res = mockResponse();

      await rejectReservationHandler({ params: { id: "res-1" }, body: { message: "No availability" }, user: mockUser() }, res);

      expect(rejectReservation).toHaveBeenCalledWith({
        reservationId: "res-1",
        application: "app-1",
        actor: "admin-1",
        message: "No availability",
      });
    });

    test("cancelReservationHandler requires app-admin", async () => {
      Reservation.findById.mockReturnValue(queryChain({ application: "app-1" }));
      userIsAppAdmin.mockReturnValue(false);
      const res = mockResponse();

      await cancelReservationHandler({ params: { id: "res-1" }, body: {}, user: mockUser([], "WebSiteContentCreator") }, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(cancelReservation).not.toHaveBeenCalled();
    });
  });
});
