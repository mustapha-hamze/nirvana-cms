import { jest } from "@jest/globals";
import jwt from "jsonwebtoken";

const User = { findById: jest.fn() };

jest.unstable_mockModule("../src/models/User.js", () => ({ default: User }));

const { authenticateFrontendUser } = (await import("../src/middleware/frontendAuth.js")) as any;

function mockResponse() {
  const res: any = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

const JWT_SECRET = "test-jwt-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function tokenFor(userId: string, role: string) {
  return jwt.sign({ sub: userId, role }, JWT_SECRET, { expiresIn: "30d" });
}

describe("authenticateFrontendUser middleware", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_SECRET = JWT_SECRET;
  });

  test("rejects a request with no Authorization header", async () => {
    const req: any = { headers: {}, frontendApp: { _id: "app-1" } };
    const res = mockResponse();
    const next = jest.fn();

    await authenticateFrontendUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  // This is the guarantee that lets a guest register/login token and a staff
  // admin-panel token share one JWT_SECRET safely — a staff token (any
  // non-WebsiteUser role) must never authenticate a booking self-service
  // route, which is exactly what would let a WebsiteUser-only exploit work
  // in reverse (see also authMiddleware's `requireStaff`, which is the other
  // half of this same guarantee for admin routes).
  test("rejects a valid token for a non-WebsiteUser role (e.g. staff SuperAdmin)", async () => {
    User.findById.mockResolvedValue({ _id: "user-1", role: "SuperAdmin", status: "active", applications: [] });
    const req: any = {
      headers: { authorization: `Bearer ${tokenFor("user-1", "SuperAdmin")}` },
      frontendApp: { _id: "app-1" },
    };
    const res = mockResponse();
    const next = jest.fn();

    await authenticateFrontendUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  test("rejects a WebsiteUser belonging to a different application (tenant isolation)", async () => {
    User.findById.mockResolvedValue({
      _id: "guest-1",
      role: "WebsiteUser",
      status: "active",
      applications: [{ _id: "app-2" }],
    });
    const req: any = {
      headers: { authorization: `Bearer ${tokenFor("guest-1", "WebsiteUser")}` },
      frontendApp: { _id: "app-1" },
    };
    const res = mockResponse();
    const next = jest.fn();

    await authenticateFrontendUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  test("rejects an inactive guest account", async () => {
    User.findById.mockResolvedValue({
      _id: "guest-1",
      role: "WebsiteUser",
      status: "inactive",
      applications: [{ _id: "app-1" }],
    });
    const req: any = {
      headers: { authorization: `Bearer ${tokenFor("guest-1", "WebsiteUser")}` },
      frontendApp: { _id: "app-1" },
    };
    const res = mockResponse();
    const next = jest.fn();

    await authenticateFrontendUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test("accepts a WebsiteUser belonging to the resolved frontendApp", async () => {
    const user = { _id: "guest-1", role: "WebsiteUser", status: "active", applications: [{ _id: "app-1" }] };
    User.findById.mockResolvedValue(user);
    const req: any = {
      headers: { authorization: `Bearer ${tokenFor("guest-1", "WebsiteUser")}` },
      frontendApp: { _id: "app-1" },
    };
    const res = mockResponse();
    const next = jest.fn();

    await authenticateFrontendUser(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.frontendUser).toBe(user);
  });
});
