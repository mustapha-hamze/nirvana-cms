import type { UserDoc } from "../models/User.js";
import type { ApplicationDoc } from "../models/application/Application.js";
import type { ApplicationSettingDoc } from "../models/application/ApplicationSetting.js";

// Declaration merging for the custom properties middleware attaches to every
// request: `user` by middleware/auth.js's `authenticate`, `frontendApp`/
// `frontendSettings`/`langKey` by middleware/resolveFrontendApp.js,
// `frontendUser` by middleware/frontendAuth.js's `authenticateFrontendUser`
// — a distinct guest identity from `user`, set only on booking self-service
// routes under /api/frontend/booking, never on staff-authenticated routes.
declare global {
  namespace Express {
    interface Request {
      user?: UserDoc;
      frontendApp?: ApplicationDoc;
      frontendSettings?: ApplicationSettingDoc | null;
      langKey?: string;
      frontendUser?: UserDoc;
    }
  }
}

export {};
