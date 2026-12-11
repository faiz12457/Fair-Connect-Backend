import User from "../../models/User.js";
import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { verifyToken, issueTokens, checkAccount, setRefreshCookie,
  refreshCookieOptions, publicUser } from "../../utils/authTokens.js";

export const refreshToken = asyncHandler(async (req, res) => {
  try {
    const token = req.cookies?.refreshToken;
    const payload = verifyToken(token, "refresh");
    const user = await User.findById(payload.sub);
    checkAccount(user, payload.tokenVersion);
    // Stateless renewal: earlier refresh JWTs remain valid until expiry or a version change.
    const tokens = issueTokens(user);
    setRefreshCookie(res, tokens);
    return res.status(200).json(new ApiResponse(200, {
      accessToken: tokens.accessToken, tokenType: "Bearer", expiresIn: tokens.expiresIn,
    }, "Token refreshed."));
  } catch (error) {
    if ([401, 403].includes(error.statusCode)) res.clearCookie("refreshToken", refreshCookieOptions);
    throw error;
  }
});

export const logout = asyncHandler(async (req, res) => {
  // The frontend must also remove its access token from localStorage.
  res.clearCookie("refreshToken", refreshCookieOptions);
  res.set("Cache-Control", "no-store");
  return res.status(200).json(new ApiResponse(200, {}, "Logged out."));
});

export const logoutAll = asyncHandler(async (req, res) => {
  // Per-user version invalidation requires no per-login or per-token records.
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  res.clearCookie("refreshToken", refreshCookieOptions);
  res.set("Cache-Control", "no-store");
  return res.status(200).json(new ApiResponse(200, {}, "Logged out of all sessions."));
});

export const getMe = asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  return res.status(200).json(new ApiResponse(200, { user: publicUser(req.user) }));
});
