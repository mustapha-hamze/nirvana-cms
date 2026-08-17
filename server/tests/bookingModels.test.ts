import mongoose from "mongoose";
import AccommodationProperty from "../src/models/booking/AccommodationProperty.js";
import Amenity from "../src/models/booking/Amenity.js";
import StayUnitType from "../src/models/booking/StayUnitType.js";
import StayUnit from "../src/models/booking/StayUnit.js";
import Reservation from "../src/models/booking/Reservation.js";
import ReservationEvent from "../src/models/booking/ReservationEvent.js";

// Mongoose runs schema-level validators (required/min/max/enum, and custom
// array validators) synchronously against an in-memory document without
// needing a live DB connection — validateSync() is enough to exercise the
// "model validation" behaviors described in each schema, distinct from the
// unique-index constraints (application-scoping) which only a real DB
// enforces and are instead covered at the controller layer.
const appId = new mongoose.Types.ObjectId();
const propertyId = new mongoose.Types.ObjectId();
const unitTypeId = new mongoose.Types.ObjectId();

describe("AccommodationProperty model", () => {
  test("requires at least one translation", () => {
    const doc = new AccommodationProperty({ application: appId, slug: "resort", currency: "USD", translations: [] });
    const err = doc.validateSync();
    expect(err?.errors.translations).toBeDefined();
  });

  test("rejects two translations for the same language", () => {
    const doc = new AccommodationProperty({
      application: appId,
      slug: "resort",
      currency: "USD",
      translations: [
        { langKey: "en", title: "Resort" },
        { langKey: "en", title: "Duplicate" },
      ],
    });
    const err = doc.validateSync();
    expect(err?.errors.translations).toBeDefined();
  });

  test("requires currency, slug, and application", () => {
    const doc = new AccommodationProperty({ translations: [{ langKey: "en", title: "Resort" }] });
    const err = doc.validateSync();
    expect(err?.errors.currency).toBeDefined();
    expect(err?.errors.slug).toBeDefined();
    expect(err?.errors.application).toBeDefined();
  });

  test("a single valid translation with a base language passes validation", () => {
    const doc = new AccommodationProperty({
      application: appId,
      publicId: "12345678",
      slug: "resort",
      currency: "USD",
      translations: [{ langKey: "en", title: "Resort" }],
    });
    expect(doc.validateSync()).toBeUndefined();
  });
});

describe("Amenity model", () => {
  test("requires at least one translation with a title", () => {
    const doc = new Amenity({ application: appId, translations: [] });
    const err = doc.validateSync();
    expect(err?.errors.translations).toBeDefined();
  });

  test("rejects an unsupported langKey", () => {
    const doc = new Amenity({ application: appId, translations: [{ langKey: "xx", title: "WiFi" }] });
    const err = doc.validateSync();
    expect(err?.errors["translations.0.langKey"]).toBeDefined();
  });
});

describe("StayUnitType model", () => {
  function validData(overrides: Record<string, unknown> = {}) {
    return {
      application: appId,
      property: propertyId,
      publicId: "87654321",
      slug: "deluxe-room",
      type: "room",
      basePrice: 100,
      currency: "USD",
      maxGuests: 2,
      translations: [{ langKey: "en", title: "Deluxe Room", slug: "deluxe-room" }],
      ...overrides,
    };
  }

  test("rejects an accommodation type outside the enum", () => {
    const doc = new StayUnitType(validData({ type: "spaceship" }));
    const err = doc.validateSync();
    expect(err?.errors.type).toBeDefined();
  });

  test("rejects a negative basePrice", () => {
    const doc = new StayUnitType(validData({ basePrice: -50 }));
    const err = doc.validateSync();
    expect(err?.errors.basePrice).toBeDefined();
  });

  test("requires maxGuests to be at least 1", () => {
    const doc = new StayUnitType(validData({ maxGuests: 0 }));
    const err = doc.validateSync();
    expect(err?.errors.maxGuests).toBeDefined();
  });

  test("defaults inventoryMode to 'quantity'", () => {
    const doc = new StayUnitType(validData());
    expect(doc.inventoryMode).toBe("quantity");
  });

  test("a fully valid document passes", () => {
    const doc = new StayUnitType(validData());
    expect(doc.validateSync()).toBeUndefined();
  });
});

describe("StayUnit model", () => {
  test("requires a code", () => {
    const doc = new StayUnit({ application: appId, property: propertyId, unitType: unitTypeId });
    const err = doc.validateSync();
    expect(err?.errors.code).toBeDefined();
  });

  test("rejects an unrecognized status", () => {
    const doc = new StayUnit({ application: appId, property: propertyId, unitType: unitTypeId, code: "A1", status: "on-fire" });
    const err = doc.validateSync();
    expect(err?.errors.status).toBeDefined();
  });
});

describe("Reservation model", () => {
  function validData(overrides: Record<string, unknown> = {}) {
    return {
      application: appId,
      property: propertyId,
      guest: new mongoose.Types.ObjectId(),
      unitType: unitTypeId,
      checkIn: new Date("2026-03-05"),
      checkOut: new Date("2026-03-07"),
      nights: 2,
      guests: { adults: 2, children: 0, total: 2 },
      subtotal: 200,
      total: 200,
      currency: "USD",
      ...overrides,
    };
  }

  test("defaults status to pending_approval", () => {
    const doc = new Reservation(validData());
    expect(doc.status).toBe("pending_approval");
  });

  test("rejects zero adults", () => {
    const doc = new Reservation(validData({ guests: { adults: 0, children: 0, total: 0 } }));
    const err = doc.validateSync();
    expect(err?.errors["guests.adults"]).toBeDefined();
  });

  test("rejects a negative subtotal", () => {
    const doc = new Reservation(validData({ subtotal: -10 }));
    const err = doc.validateSync();
    expect(err?.errors.subtotal).toBeDefined();
  });

  test("rejects a status outside the reservation lifecycle enum", () => {
    const doc = new Reservation(validData({ status: "on-hold" }));
    const err = doc.validateSync();
    expect(err?.errors.status).toBeDefined();
  });

  test("a fully valid document passes", () => {
    const doc = new Reservation(validData());
    expect(doc.validateSync()).toBeUndefined();
  });
});

describe("ReservationEvent model", () => {
  test("requires a known eventType", () => {
    const doc = new ReservationEvent({
      application: appId,
      reservation: new mongoose.Types.ObjectId(),
      eventType: "teleported",
    });
    const err = doc.validateSync();
    expect(err?.errors.eventType).toBeDefined();
  });

  test("a valid eventType passes", () => {
    const doc = new ReservationEvent({
      application: appId,
      reservation: new mongoose.Types.ObjectId(),
      eventType: "created",
    });
    expect(doc.validateSync()).toBeUndefined();
  });
});
