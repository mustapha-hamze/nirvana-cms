import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  getStayUnitTypes,
  getStayUnitType,
  createStayUnitType,
  updateStayUnitType,
  updateStayUnitTypeStatus,
  deleteStayUnitType,
} from "../controllers/stayUnitTypeController.js";

const router = Router();

router.use(authenticate, requireStaff);

router.get("/", getStayUnitTypes);
router.get("/:id", getStayUnitType);
router.post("/", createStayUnitType);
router.put("/:id", updateStayUnitType);
router.patch("/:id/status", updateStayUnitTypeStatus);
router.delete("/:id", deleteStayUnitType);

export default router;
