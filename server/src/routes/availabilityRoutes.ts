import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  getAvailabilityCalendarHandler,
  getAvailabilityBlocks,
  createAvailabilityBlock,
  deleteAvailabilityBlock,
} from "../controllers/availabilityController.js";

// Two small routers, mounted at their own top-level paths in app.ts
// (/api/availability-calendar, /api/availability-blocks) to match the
// spec's exact endpoint shape rather than nesting both under one prefix.
export const availabilityCalendarRouter = Router();
availabilityCalendarRouter.use(authenticate, requireStaff);
availabilityCalendarRouter.get("/", getAvailabilityCalendarHandler);

export const availabilityBlockRouter = Router();
availabilityBlockRouter.use(authenticate, requireStaff);
availabilityBlockRouter.get("/", getAvailabilityBlocks);
availabilityBlockRouter.post("/", createAvailabilityBlock);
availabilityBlockRouter.delete("/:id", deleteAvailabilityBlock);
