import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import User from "../models/User.js";
import { ROLES } from "../constants/roles.js";

// A distinct guest identity from middleware/auth.js's `authenticate` — verifies
// the same JWT_SECRET-signed token (sharing the secret is safe: a WebsiteUser
// token reaching a staff route still gets rejected by that route's
// `requireStaff`/`requireAdmin` role gate, and a staff token reaching this
// middleware gets rejected by the role check below), but additionally
// requires the resolved role to be exactly WebsiteUser *and* that the user
// belongs to the application resolveFrontendApp already resolved from
// ?appKey= — so a guest of tenant A can never act on tenant B's bookings
// even by replaying a valid token cross-tenant. Must run after
// resolveFrontendApp (see frontendRoutes.ts's route order).
export async function authenticateFrontendUser(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Authentication required" });
  }

  const token = header.slice(7);

  let payload: jwt.JwtPayload | string;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET as string);
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  const sub = typeof payload === "string" ? payload : payload.sub;
  const user = await User.findById(sub);
  if (!user) return res.status(401).json({ message: "User no longer exists" });
  if (user.status === "inactive") return res.status(401).json({ message: "Account is inactive" });
  if (user.role !== ROLES.WEBSITE_USER) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  const belongsToApp = user.applications.some(
    (appId: any) => (appId._id ?? appId).toString() === req.frontendApp!._id!.toString(),
  );
  if (!belongsToApp) return res.status(403).json({ message: "Insufficient permissions" });

  req.frontendUser = user;
  next();
}
