import { jest } from "@jest/globals";

const StayUnitType: any = {
  schema: { path: jest.fn(() => ({ enumValues: ["active", "inactive"] })) },
  create: jest.fn(),
  exists: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
};

const Application = { exists: jest.fn() };
const ApplicationSetting = { findOne: jest.fn() };
const AccommodationProperty = { exists: jest.fn() };
const Amenity = { countDocuments: jest.fn() };
const userCanAccessApplication = jest.fn();
const userIsAppAdmin = jest.fn();
const generatePublicId = jest.fn();

jest.unstable_mockModule("../src/models/booking/StayUnitType.js", () => ({ default: StayUnitType }));
jest.unstable_mockModule("../src/models/booking/AccommodationProperty.js", () => ({ default: AccommodationProperty }));
jest.unstable_mockModule("../src/models/booking/Amenity.js", () => ({ default: Amenity }));
jest.unstable_mockModule("../src/models/application/Application.js", () => ({ default: Application }));
jest.unstable_mockModule("../src/models/application/ApplicationSetting.js", () => ({ default: ApplicationSetting }));
jest.unstable_mockModule("../src/middleware/auth.js", () => ({ userCanAccessApplication, userIsAppAdmin }));
jest.unstable_mockModule("../src/utils/publicId.js", () => ({ generatePublicId }));

const { getStayUnitTypes, createStayUnitType, updateStayUnitType } = (await import(
  "../src/controllers/stayUnitTypeController.js"
)) as any;

function mockResponse() {
  const res: any = { status: jest.fn(), json: jest.fn(), send: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

function mockUser(applications = ["app-1"], role = "WebSiteAdmin") {
  return { role, applications: applications.map((_id) => ({ _id })) };
}

const validBody = {
  application: "app-1",
  property: "507f1f77bcf86cd799439011",
  translations: [{ langKey: "en", title: "Deluxe Room" }],
  type: "room",
  basePrice: 100,
  currency: "USD",
  maxGuests: 2,
};

describe("stayUnitTypeController", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    generatePublicId.mockReturnValue("public-id-1");
    userCanAccessApplication.mockReturnValue(true);
    userIsAppAdmin.mockReturnValue(true);
    Application.exists.mockResolvedValue(true);
    AccommodationProperty.exists.mockResolvedValue(true);
    StayUnitType.exists.mockResolvedValue(false);
    Amenity.countDocuments.mockResolvedValue(0);
    ApplicationSetting.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ languages: ["en", "fa"] }) });
  });

  describe("getStayUnitTypes", () => {
    test("rejects an invalid property id rather than passing it through to the query", async () => {
      const res = mockResponse();

      await getStayUnitTypes({ query: { application: "app-1", property: "not-an-id" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(StayUnitType.find).not.toHaveBeenCalled();
    });
  });

  describe("createStayUnitType — cross-model application scoping", () => {
    test("rejects a property that doesn't belong to the same application", async () => {
      AccommodationProperty.exists.mockResolvedValue(false);
      const res = mockResponse();

      await createStayUnitType({ body: validBody, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: "property must reference a property in the same application",
      });
      expect(StayUnitType.create).not.toHaveBeenCalled();
    });

    test("rejects an amenity that doesn't belong to the same application", async () => {
      Amenity.countDocuments.mockResolvedValue(0); // fewer matches than ids requested
      const res = mockResponse();

      await createStayUnitType(
        { body: { ...validBody, amenities: ["507f1f77bcf86cd799439099"] }, user: mockUser() },
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "amenities must all belong to the same application" });
      expect(StayUnitType.create).not.toHaveBeenCalled();
    });

    test("rejects a non-app-admin (e.g. ContentCreator)", async () => {
      userIsAppAdmin.mockReturnValue(false);
      const res = mockResponse();

      await createStayUnitType({ body: validBody, user: mockUser([], "WebSiteContentCreator") }, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(StayUnitType.create).not.toHaveBeenCalled();
    });

    test("rejects an invalid accommodation type", async () => {
      const res = mockResponse();

      await createStayUnitType({ body: { ...validBody, type: "spaceship" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(StayUnitType.create).not.toHaveBeenCalled();
    });

    test("rejects a negative basePrice", async () => {
      const res = mockResponse();

      await createStayUnitType({ body: { ...validBody, basePrice: -10 }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(StayUnitType.create).not.toHaveBeenCalled();
    });

    test("creates the unit type once property/amenities/fields all validate", async () => {
      const created = { _id: "ut-1", slug: "deluxe-room", publicId: "public-id-1" };
      StayUnitType.create.mockResolvedValue(created);
      const res = mockResponse();

      await createStayUnitType({ body: validBody, user: mockUser() }, res);

      expect(StayUnitType.create).toHaveBeenCalledWith(
        expect.objectContaining({ application: "app-1", property: validBody.property, type: "room", basePrice: 100 }),
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });
  });

  describe("updateStayUnitType — re-validates amenities on edit", () => {
    test("rejects updating to an amenity outside the application", async () => {
      const unitType: any = {
        _id: "ut-1",
        application: "app-1",
        property: "prop-1",
        translations: [],
        save: jest.fn(),
      };
      StayUnitType.findById.mockResolvedValue(unitType);
      Amenity.countDocuments.mockResolvedValue(0);
      const res = mockResponse();

      await updateStayUnitType(
        { params: { id: "ut-1" }, body: { amenities: ["507f1f77bcf86cd799439099"] }, user: mockUser() },
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(unitType.save).not.toHaveBeenCalled();
    });
  });
});
