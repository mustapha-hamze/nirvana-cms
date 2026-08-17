import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  getAmenities,
  createAmenity,
  updateAmenity,
  updateAmenityStatus,
  deleteAmenity,
} from "../controllers/amenityController.js";

const router = Router();

router.use(authenticate, requireStaff);

router.get("/", getAmenities);
router.post("/", createAmenity);
router.put("/:id", updateAmenity);
router.patch("/:id/status", updateAmenityStatus);
router.delete("/:id", deleteAmenity);

export default router;
