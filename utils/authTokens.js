import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import ApiError from "./ApiError.js";

export const roles = ["student", "recruiter", "admin", "super_admin"];
export const refreshCookieOptions = { httpOnly: true, secure: true, sameSite: "None", path: "/" };

function tokenKey(type) {
  const key = process.env[type === "access" ? "ACCESS_TOKEN_KEY" : "REFRESH_TOKEN_KEY"];
  if (!key) throw new Error("JWT secrets are not configured.");
  return key;
}

export function verifyToken(token, type) {
  const key = tokenKey(type);
  try {
    const payload = jwt.verify(token, key, { algorithms: ["HS256"] });
    if (payload.type !== type || !/^[a-f0-9]{24}$/i.test(payload.sub ?? "") ||
        typeof payload.jti !== "string" || !Number.isInteger(payload.exp) ||
        !Number.isInteger(payload.tokenVersion) || payload.tokenVersion < 0 ||
        !roles.includes(payload.role)) {
      throw new Error("Invalid claims");
    }
    return payload;
  } catch {
    throw new ApiError(401, "Invalid or expired authentication token.");
  }
}

export function issueTokens(user) {
  const expiresIn = process.env.ACCESS_TOKEN_EXPIRE_TIME || "15m";
  const payload = { role: user.role, tokenVersion: user.tokenVersion };
  const sign = (type, expiry) => jwt.sign({ ...payload, type }, tokenKey(type), {
    algorithm: "HS256", subject: user._id.toString(), expiresIn: expiry, jwtid: crypto.randomUUID(),
  });
  const accessToken = sign("access", expiresIn);
  const refreshToken = sign("refresh", process.env.REFRESH_TOKEN_EXPIRE_TIME || "7d");
  const expiresAt = new Date(jwt.decode(refreshToken).exp * 1000);
  if (expiresAt <= new Date()) throw new Error("Refresh token lifetime must be positive.");
  return { accessToken, refreshToken, expiresIn, expiresAt };
}

export function setRefreshCookie(res, tokens) {
  res.cookie("refreshToken", tokens.refreshToken, {
    ...refreshCookieOptions, maxAge: Math.max(0, tokens.expiresAt.getTime() - Date.now()),
  });
  res.set("Cache-Control", "no-store");
}

export function publicUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role,
    status: user.status, emailVerified: user.emailVerified, studentId: user.studentId,
    ...(user.role === "recruiter" && { companyId: user.companyId, title: user.title }) };
}

export function checkAccount(user, tokenVersion) {
  if (!user || user.tokenVersion !== tokenVersion) throw new ApiError(401, "Authentication token is no longer valid.");
  if (user.status !== "active" || !user.emailVerified) {
    throw new ApiError(403, "An active, verified account is required.");
  }
}
