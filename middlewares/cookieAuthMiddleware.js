import ApiError from "../utils/ApiError.js";

// SameSite=None cookies require CSRF protection in addition to CORS.
export default function cookieAuthMiddleware(req, res, next) {
  const origin = req.get("Origin");
  if (origin) {
    if (!process.env.FRONTEND_URL) return next(new Error("FRONTEND_URL is not configured."));
    if (origin !== new URL(process.env.FRONTEND_URL).origin) {
      return next(new ApiError(403, "Untrusted request origin."));
    }
  } else if (req.get("X-CSRF-Protection") !== "1") {
    return next(new ApiError(403, "X-CSRF-Protection: 1 is required when Origin is absent."));
  }
  next();
}
