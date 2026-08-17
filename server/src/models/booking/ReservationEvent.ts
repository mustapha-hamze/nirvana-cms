import mongoose from "mongoose";
import { RESERVATION_EVENT_TYPES } from "../../constants/bookingTypes.js";

export interface ReservationEventDoc extends mongoose.Document {
  application: mongoose.Types.ObjectId;
  reservation: mongoose.Types.ObjectId;
  // Null for guest-originated or system-originated events (e.g. the guest's
  // own submission, or a future auto-expire job) — not every event has a
  // staff actor.
  actor: mongoose.Types.ObjectId | null;
  eventType: string;
  message: string;
  metadata: Record<string, unknown>;
}

// Append-only audit timeline — no soft delete, an event is either real or it
// never happened; there's no "undo" concept for history.
const reservationEventSchema = new mongoose.Schema<ReservationEventDoc>(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      required: true,
    },
    reservation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reservation",
      required: true,
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    eventType: {
      type: String,
      enum: Object.values(RESERVATION_EVENT_TYPES),
      required: true,
    },
    message: { type: String, trim: true, default: "" },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

reservationEventSchema.index({ application: 1, reservation: 1, createdAt: 1 });

export default mongoose.model<ReservationEventDoc>("ReservationEvent", reservationEventSchema);
