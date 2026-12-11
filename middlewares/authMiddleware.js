import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { verifyToken, checkAccount } from "../utils/authTokens.js";

export const authMiddleware = asyncHandler(async (req, res, next) => {
  const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? "");
  if (!match) throw new ApiError(401, "A Bearer access token is required.");
  const payload = verifyToken(match[1], "access");
  const user = await User.findById(payload.sub);
  checkAccount(user, payload.tokenVersion);
  req.user = user;
  req.auth = { userId: user._id.toString(), role: user.role };
  next();
});

export default authMiddleware;
