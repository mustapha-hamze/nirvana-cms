import { Router } from "express";
import { authenticate, requireStaff } from "../middleware/auth.js";
import {
  getProperties,
  getProperty,
  createProperty,
  updateProperty,
  updatePropertyStatus,
  deleteProperty,
} from "../controllers/accommodationPropertyController.js";

const router = Router();

// requireStaff lets ContentCreator through to read endpoints; write
// endpoints re-check with userIsAppAdmin inside the controller (properties
// are admin-only to mutate, same split as contentRoutes.ts's per-field gate).
router.use(authenticate, requireStaff);

router.get("/", getProperties);
router.get("/:id", getProperty);
router.post("/", createProperty);
router.put("/:id", updateProperty);
router.patch("/:id/status", updatePropertyStatus);
router.delete("/:id", deleteProperty);

export default router;
