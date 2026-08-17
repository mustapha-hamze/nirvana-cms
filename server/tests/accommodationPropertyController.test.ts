import { jest } from "@jest/globals";

const AccommodationProperty: any = {
  schema: { path: jest.fn(() => ({ enumValues: ["active", "inactive"] })) },
  create: jest.fn(),
  exists: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
};

const Application = { exists: jest.fn() };
const ApplicationSetting = { findOne: jest.fn() };
const userCanAccessApplication = jest.fn();
const userIsAppAdmin = jest.fn();
const generatePublicId = jest.fn();

jest.unstable_mockModule("../src/models/booking/AccommodationProperty.js", () => ({ default: AccommodationProperty }));
jest.unstable_mockModule("../src/models/application/Application.js", () => ({ default: Application }));
jest.unstable_mockModule("../src/models/application/ApplicationSetting.js", () => ({ default: ApplicationSetting }));
jest.unstable_mockModule("../src/middleware/auth.js", () => ({ userCanAccessApplication, userIsAppAdmin }));
jest.unstable_mockModule("../src/utils/publicId.js", () => ({ generatePublicId }));

const {
  getProperties,
  getProperty,
  createProperty,
  updateProperty,
  updatePropertyStatus,
  deleteProperty,
} = (await import("../src/controllers/accommodationPropertyController.js")) as any;

function mockResponse() {
  const res: any = { status: jest.fn(), json: jest.fn(), send: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

function mockUser(applications = ["app-1"], role = "WebSiteAdmin") {
  return { role, applications: applications.map((_id) => ({ _id })) };
}

describe("accommodationPropertyController", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    generatePublicId.mockReturnValue("public-id-1");
    userCanAccessApplication.mockReturnValue(true);
    userIsAppAdmin.mockReturnValue(true);
    Application.exists.mockResolvedValue(true);
    AccommodationProperty.exists.mockResolvedValue(false);
    ApplicationSetting.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ languages: ["en", "fa"] }) });
  });

  describe("getProperties — application scoping / permissions", () => {
    test("requires an application query parameter", async () => {
      const res = mockResponse();

      await getProperties({ query: {}, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(AccommodationProperty.find).not.toHaveBeenCalled();
    });

    test("staff without access to the requested application are rejected", async () => {
      userCanAccessApplication.mockReturnValue(false);
      const res = mockResponse();

      await getProperties({ query: { application: "app-1" }, user: mockUser([], "WebSiteAdmin") }, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });

    test("scopes the list query to the requested application", async () => {
      AccommodationProperty.find.mockReturnValue({ sort: jest.fn().mockResolvedValue([{ _id: "prop-1" }]) });
      const res = mockResponse();

      await getProperties({ query: { application: "app-1" }, user: mockUser() }, res);

      expect(AccommodationProperty.find).toHaveBeenCalledWith({ application: "app-1" });
    });
  });

  describe("createProperty — permissions and multilingual validation", () => {
    const baseBody = { application: "app-1", currency: "USD" };

    test("only an app admin (not merely app-scoped staff) may create a property", async () => {
      userIsAppAdmin.mockReturnValue(false);
      const res = mockResponse();

      await createProperty({ body: { ...baseBody, translations: [{ langKey: "en", title: "Resort" }] }, user: mockUser([], "WebSiteContentCreator") }, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(AccommodationProperty.create).not.toHaveBeenCalled();
    });

    test("requires currency", async () => {
      const res = mockResponse();

      await createProperty({ body: { application: "app-1", translations: [{ langKey: "en", title: "Resort" }] }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: "currency is required" });
    });

    test("rejects translations missing the application's base language", async () => {
      const res = mockResponse();

      await createProperty(
        { body: { ...baseBody, translations: [{ langKey: "fa", title: "اقامتگاه" }] }, user: mockUser() },
        res,
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ message: expect.stringContaining("base language") });
      expect(AccommodationProperty.create).not.toHaveBeenCalled();
    });

    test("rejects an empty translations array", async () => {
      const res = mockResponse();

      await createProperty({ body: { ...baseBody, translations: [] }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(AccommodationProperty.create).not.toHaveBeenCalled();
    });

    test("404s when the application doesn't exist", async () => {
      Application.exists.mockResolvedValue(false);
      const res = mockResponse();

      await createProperty({ body: { ...baseBody, translations: [{ langKey: "en", title: "Resort" }] }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test("creates the property with a derived slug and generated publicId once validation passes", async () => {
      const created = { _id: "prop-1", slug: "resort", publicId: "public-id-1" };
      AccommodationProperty.create.mockResolvedValue(created);
      const res = mockResponse();

      await createProperty(
        { body: { ...baseBody, translations: [{ langKey: "en", title: "Resort" }] }, user: mockUser() },
        res,
      );

      expect(AccommodationProperty.create).toHaveBeenCalledWith(
        expect.objectContaining({ application: "app-1", slug: "resort", currency: "USD", publicId: "public-id-1" }),
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });
  });

  describe("getProperty / updateProperty / status / delete — app-scoping on an existing document", () => {
    test("getProperty 404s for a nonexistent id", async () => {
      AccommodationProperty.findById.mockResolvedValue(null);
      const res = mockResponse();

      await getProperty({ params: { id: "missing" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    test("getProperty rejects a staff user not assigned to the property's application", async () => {
      AccommodationProperty.findById.mockResolvedValue({ _id: "prop-1", application: "app-2" });
      userCanAccessApplication.mockReturnValue(false);
      const res = mockResponse();

      await getProperty({ params: { id: "prop-1" }, user: mockUser(["app-1"]) }, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });

    test("updatePropertyStatus rejects an unknown status value", async () => {
      const res = mockResponse();

      await updatePropertyStatus({ params: { id: "prop-1" }, body: { status: "archived" }, user: mockUser() }, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    test("updatePropertyStatus requires app-admin, not just app access", async () => {
      AccommodationProperty.findById.mockResolvedValue({ _id: "prop-1", application: "app-1" });
      userIsAppAdmin.mockReturnValue(false);
      const res = mockResponse();

      await updatePropertyStatus({ params: { id: "prop-1" }, body: { status: "inactive" }, user: mockUser([], "WebSiteContentCreator") }, res);

      expect(res.status).toHaveBeenCalledWith(403);
    });

    test("deleteProperty soft-deletes rather than removing the document", async () => {
      const property: any = { _id: "prop-1", application: "app-1", isDeleted: false, save: jest.fn().mockResolvedValue(undefined) };
      AccommodationProperty.findById.mockResolvedValue(property);
      const res = mockResponse();

      await deleteProperty({ params: { id: "prop-1" }, user: mockUser() }, res);

      expect(property.isDeleted).toBe(true);
      expect(property.save).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(204);
    });

    test("updateProperty updates translations only when provided, preserving other fields", async () => {
      const property: any = {
        _id: "prop-1",
        application: "app-1",
        currency: "USD",
        translations: [{ langKey: "en", title: "Old Name", description: "", houseRules: "", cancellationPolicy: "" }],
        save: jest.fn().mockResolvedValue(undefined),
      };
      AccommodationProperty.findById.mockResolvedValue(property);
      const res = mockResponse();

      await updateProperty(
        { params: { id: "prop-1" }, body: { translations: [{ langKey: "en", title: "New Name" }] }, user: mockUser() },
        res,
      );

      expect(property.translations[0].title).toBe("New Name");
      expect(property.currency).toBe("USD");
      expect(property.save).toHaveBeenCalled();
    });
  });
});
