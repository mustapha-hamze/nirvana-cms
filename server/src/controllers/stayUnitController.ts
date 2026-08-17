import type { Request, Response } from "express";
import StayUnit from "../models/booking/StayUnit.js";
import StayUnitType from "../models/booking/StayUnitType.js";
import { userCanAccessApplication, userIsAppAdmin } from "../middleware/auth.js";
import { isValidObjectIdString } from "../validators/bookingValidators.js";
import { UNIT_STATUS_VALUES } from "../constants/bookingTypes.js";

function isValidStatus(status: unknown): status is string {
  return typeof status === "string" && UNIT_STATUS_VALUES.includes(status as any);
}

export async function getStayUnits(req: Request, res: Response) {
  const { application, unitType, status } = req.query;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userCanAccessApplication(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (unitType !== undefined && !isValidObjectIdString(unitType)) {
    return res.status(400).json({ message: "unitType must be a valid id" });
  }
  if (status && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${UNIT_STATUS_VALUES.join(", ")}` });
  }

  const filter: Record<string, unknown> = { application };
  if (unitType) filter.unitType = unitType;
  if (status) filter.status = status;

  const units = await StayUnit.find(filter).sort({ code: 1 });
  res.json(units);
}

export async function createStayUnit(req: Request, res: Response) {
  const { application, unitType, code, name, status, notes } = req.body;

  if (!application) return res.status(400).json({ message: "application is required" });
  if (!userIsAppAdmin(req.user!, application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (!unitType || !isValidObjectIdString(unitType)) {
    return res.status(400).json({ message: "unitType must be a valid id" });
  }
  const unitTypeDoc = await StayUnitType.findOne({ _id: unitType, application });
  if (!unitTypeDoc) {
    return res.status(400).json({ message: "unitType must reference an accommodation type in the same application" });
  }
  if (!code || !code.toString().trim()) {
    return res.status(400).json({ message: "code is required" });
  }
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${UNIT_STATUS_VALUES.join(", ")}` });
  }

  const unit = await StayUnit.create({
    application,
    property: unitTypeDoc.property,
    unitType,
    code: code.toString().trim(),
    name: name?.toString().trim() || "",
    status,
    notes: notes?.toString().trim() || "",
  });
  res.status(201).json(unit);
}

export async function updateStayUnit(req: Request, res: Response) {
  const { code, name, status, notes } = req.body;

  const unit = await StayUnit.findById(req.params.id);
  if (!unit) return res.status(404).json({ message: "Unit not found" });
  if (!userIsAppAdmin(req.user!, unit.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (status !== undefined && !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${UNIT_STATUS_VALUES.join(", ")}` });
  }

  if (code !== undefined) {
    if (!code || !code.toString().trim()) return res.status(400).json({ message: "code is required" });
    unit.code = code.toString().trim();
  }
  if (name !== undefined) unit.name = name.toString().trim();
  if (notes !== undefined) unit.notes = notes.toString().trim();
  if (status !== undefined) unit.status = status;

  await unit.save();
  res.json(unit);
}

export async function updateStayUnitStatus(req: Request, res: Response) {
  const { status } = req.body;
  if (!status || !isValidStatus(status)) {
    return res.status(400).json({ message: `status must be one of: ${UNIT_STATUS_VALUES.join(", ")}` });
  }

  const unit = await StayUnit.findById(req.params.id);
  if (!unit) return res.status(404).json({ message: "Unit not found" });
  if (!userIsAppAdmin(req.user!, unit.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  unit.status = status;
  await unit.save();
  res.json(unit);
}

export async function deleteStayUnit(req: Request, res: Response) {
  const unit = await StayUnit.findById(req.params.id);
  if (!unit) return res.status(404).json({ message: "Unit not found" });
  if (!userIsAppAdmin(req.user!, unit.application)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }

  unit.isDeleted = true;
  await unit.save();
  res.status(204).send();
}
