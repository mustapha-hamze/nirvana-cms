import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import { getRateCalendar, putRateCalendar, getRateCalendarHistory } from "../controllers/rateCalendarController.js";

const router = Router();

router.use(authenticate, requireStaff);

// Registered before "/" so the literal "history" segment is never treated
// as a query on the base collection.
router.get("/history", getRateCalendarHistory);
router.get("/", getRateCalendar);
router.put("/", putRateCalendar);

export default router;
