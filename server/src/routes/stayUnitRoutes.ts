import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  getStayUnits,
  createStayUnit,
  updateStayUnit,
  updateStayUnitStatus,
  deleteStayUnit,
} from "../controllers/stayUnitController.js";

const router = Router();

router.use(authenticate, requireStaff);

router.get("/", getStayUnits);
router.post("/", createStayUnit);
router.put("/:id", updateStayUnit);
router.patch("/:id/status", updateStayUnitStatus);
router.delete("/:id", deleteStayUnit);

export default router;
