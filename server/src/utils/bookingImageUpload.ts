// Thin booking-domain wrapper around the shared image storage logic in
// imageStorage.js — same pattern as contentImageUpload.js/pageImageUpload.js.
// StayUnitType.images is the only booking model with an image field
// (AccommodationProperty has none — see BOOKING_MODULE.md).
import { imageUploadMiddleware, saveImage } from "./imageStorage.js";

export const stayUnitTypeImageUploadMiddleware = imageUploadMiddleware;

export function saveStayUnitTypeImage(buffer: Buffer, mimetype: string) {
  return saveImage(buffer, mimetype, "stayUnitType");
}
