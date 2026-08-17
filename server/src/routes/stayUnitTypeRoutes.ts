import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import { stayUnitTypeImageUploadMiddleware } from "../utils/bookingImageUpload.js";
import {
  getStayUnitTypes,
  getStayUnitType,
  createStayUnitType,
  updateStayUnitType,
  updateStayUnitTypeStatus,
  deleteStayUnitType,
  uploadStayUnitTypeImage,
} from "../controllers/stayUnitTypeController.js";

const router = Router();

router.use(authenticate, requireStaff);

// Registered before "/:id" so the literal "images" segment isn't swallowed
// as an id (same ordering precedent as contentRoutes.ts's "/images").
router.post("/images", stayUnitTypeImageUploadMiddleware, uploadStayUnitTypeImage);

router.get("/", getStayUnitTypes);
router.get("/:id", getStayUnitType);
router.post("/", createStayUnitType);
router.put("/:id", updateStayUnitType);
router.patch("/:id/status", updateStayUnitTypeStatus);
router.delete("/:id", deleteStayUnitType);

export default router;
