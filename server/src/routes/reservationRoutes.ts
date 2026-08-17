import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  getReservations,
  getReservation,
  approveReservationHandler,
  rejectReservationHandler,
  cancelReservationHandler,
} from "../controllers/reservationController.js";

const router = Router();

router.use(authenticate, requireStaff);

router.get("/", getReservations);
router.get("/:id", getReservation);
router.patch("/:id/approve", approveReservationHandler);
router.patch("/:id/reject", rejectReservationHandler);
router.patch("/:id/cancel", cancelReservationHandler);

export default router;
