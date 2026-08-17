import { Router } from "express";
import { frontendRateLimiter } from "../middleware/rateLimit.js";
import { resolveFrontendApp } from "../middleware/resolveFrontendApp.js";
import { authenticateFrontendUser } from "../middleware/frontendAuth.js";
import {
  getFrontendSettings,
  getFrontendCategories,
  getFrontendTags,
  getFrontendAuthors,
  getFrontendAuthor,
  getFrontendAuthorContents,
  getFrontendContents,
  getFrontendContent,
  getFrontendPages,
  getFrontendPage,
  getFrontendMenu,
  getFrontendMenuCategories,
  getFrontendMenuCategory,
  getFrontendMenuItems,
} from "../controllers/frontendController.js";
import { registerFrontendUser, loginFrontendUser, getFrontendUserMe } from "../controllers/frontendAuthController.js";
import {
  getFrontendAccommodations,
  getFrontendAccommodation,
  searchFrontendBooking,
  quoteFrontendBooking,
  submitFrontendReservation,
  getMyReservations,
  getMyReservation,
} from "../controllers/frontendBookingController.js";

const router = Router();

// Public, unauthenticated — the consuming website has no logged-in user of
// its own. Every route is scoped to one application via ?appKey=, resolved
// once here rather than repeated in each handler.
//
// The rate limiter runs before resolveFrontendApp specifically so that
// requests with an invalid/guessed appKey are still counted and throttled —
// resolveFrontendApp responds directly (400/404) without calling next() on
// those, so a limiter registered after it would never see them.
router.use(frontendRateLimiter);
router.use(resolveFrontendApp);

router.get("/settings", getFrontendSettings);
router.get("/categories", getFrontendCategories);
router.get("/tags", getFrontendTags);
router.get("/authors", getFrontendAuthors);
router.get("/authors/:idOrSlug/contents", getFrontendAuthorContents);
router.get("/authors/:idOrSlug", getFrontendAuthor);
router.get("/contents", getFrontendContents);
router.get("/contents/:idOrSlug", getFrontendContent);
router.get("/pages", getFrontendPages);
router.get("/pages/:idOrSlug", getFrontendPage);
router.get("/menu", getFrontendMenu);
router.get("/menu/categories", getFrontendMenuCategories);
router.get("/menu/categories/:slugOrPublicId", getFrontendMenuCategory);
router.get("/menu/items", getFrontendMenuItems);

router.post("/auth/register", registerFrontendUser);
router.post("/auth/login", loginFrontendUser);
router.get("/auth/me", authenticateFrontendUser, getFrontendUserMe);

router.get("/accommodations", getFrontendAccommodations);
router.get("/accommodations/:slugOrPublicId", getFrontendAccommodation);
router.get("/booking/search", searchFrontendBooking);
router.post("/booking/quote", quoteFrontendBooking);
// Registered before "/booking/my-reservations/:id" so "my-reservations" (no
// id segment) isn't swallowed by the :id route — same literal-before-param
// ordering used throughout this file for /menu/categories.
router.get("/booking/my-reservations", authenticateFrontendUser, getMyReservations);
router.get("/booking/my-reservations/:id", authenticateFrontendUser, getMyReservation);
router.post("/booking/reservations", authenticateFrontendUser, submitFrontendReservation);

export default router;
