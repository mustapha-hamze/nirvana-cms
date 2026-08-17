import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import User from "../models/User.js";
import { ROLES } from "../constants/roles.js";

// Deliberately simpler than staff auth (authController.ts): one long-lived
// access token, no refresh-token rotation/RefreshToken record — an accepted,
// documented trade-off for a guest booking session (see BOOKING_MODULE.md's
// "Guest identity" section). Guests are never issued a short-lived token
// that would need silent refreshing during a booking flow.
const FRONTEND_TOKEN_EXPIRES_IN = "30d";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signFrontendToken(userId: unknown) {
  return jwt.sign(
    { sub: userId, role: ROLES.WEBSITE_USER },
    process.env.JWT_SECRET as string,
    { expiresIn: FRONTEND_TOKEN_EXPIRES_IN },
  );
}

// WebsiteUser rows share the same globally-unique User.email field as staff,
// so a guest's login email is namespaced per application (see User.ts's
// comment on the field) — a guest can register with the same email under
// two different tenant applications without colliding.
function buildTenantEmailKey(applicationId: unknown, email: string) {
  return `${applicationId}-${email.toLowerCase().trim()}`;
}

function formatFrontendUser(user: any) {
  const obj = user.toObject ? user.toObject() : { ...user };
  delete obj.password;
  delete obj.email; // internal tenant-namespaced key — the guest never supplied or sees this form
  return obj;
}

export async function registerFrontendUser(req: Request, res: Response) {
  const { email, password, name } = req.body;
  const application = req.frontendApp!;

  if (!email || !EMAIL_PATTERN.test(email.toString().trim())) {
    return res.status(400).json({ message: "A valid email is required" });
  }
  if (!password || password.toString().length < 8) {
    return res.status(400).json({ message: "password must be at least 8 characters" });
  }
  if (!name || !name.toString().trim()) {
    return res.status(400).json({ message: "name is required" });
  }

  const tenantEmail = buildTenantEmailKey(application._id, email.toString());
  if (await User.exists({ email: tenantEmail })) {
    return res.status(409).json({ message: "An account with this email already exists" });
  }

  const user = await User.create({
    email: tenantEmail,
    contactEmail: email.toString().toLowerCase().trim(),
    password: password.toString(),
    name: name.toString().trim(),
    role: ROLES.WEBSITE_USER,
    applications: [application._id],
  });

  const token = signFrontendToken(user._id);
  res.status(201).json({ token, user: formatFrontendUser(user) });
}

export async function loginFrontendUser(req: Request, res: Response) {
  const { email, password } = req.body;
  const application = req.frontendApp!;

  if (!email || !password) {
    return res.status(400).json({ message: "email and password are required" });
  }

  const tenantEmail = buildTenantEmailKey(application._id, email.toString());
  const user = await User.findOne({ email: tenantEmail, role: ROLES.WEBSITE_USER }).select("+password");
  if (!user) return res.status(401).json({ message: "Invalid credentials" });
  if (user.status === "inactive") return res.status(403).json({ message: "Account is inactive" });

  const valid = await user.comparePassword(password.toString());
  if (!valid) return res.status(401).json({ message: "Invalid credentials" });

  const token = signFrontendToken(user._id);
  res.json({ token, user: formatFrontendUser(user) });
}

export async function getFrontendUserMe(req: Request, res: Response) {
  res.json(formatFrontendUser(req.frontendUser));
}
