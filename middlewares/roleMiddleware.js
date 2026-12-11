import ApiError from "../utils/ApiError.js";
import { roles } from "../utils/authTokens.js";

export function roleMiddleware(...allowedRoles) {
  if (!allowedRoles.length || allowedRoles.some((role) => !roles.includes(role))) {
    throw new Error("Specify at least one valid role.");
  }
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, "Authentication is required."));
    if (!allowedRoles.includes(req.user.role)) return next(new ApiError(403, "Access denied."));
    next();
  };
}

export default roleMiddleware;
