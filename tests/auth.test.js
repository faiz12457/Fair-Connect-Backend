import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import router from "../routes/authRoutes.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import { issueTokens, verifyToken } from "../utils/authTokens.js";

let server, baseUrl, user;
const userId = "507f1f77bcf86cd799439011";
before(async () => {
  process.env.ACCESS_TOKEN_KEY = crypto.randomBytes(32).toString("hex");
  process.env.REFRESH_TOKEN_KEY = crypto.randomBytes(32).toString("hex");
  process.env.ACCESS_TOKEN_EXPIRE_TIME = "15m";
  process.env.REFRESH_TOKEN_EXPIRE_TIME = "7d";
  process.env.FRONTEND_URL = "https://frontend.example";
  const app = express();
  app.use(express.json(), cookieParser());
  app.use("/auth", router);
  app.get("/admin", authMiddleware, roleMiddleware("admin", "super_admin"), (req, res) => res.json({ ok: true }));
  app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ message: err.message }));
  server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  mock.restoreAll();
  user = { _id: userId, name: "Student", email: "student@uol.edu.pk", role: "student",
    status: "active", emailVerified: true, tokenVersion: 0, studentId: null,
    password: await bcrypt.hash("Password123", 4) };
  mock.method(User, "findById", async (id) => id === user?._id ? { ...user } : null);
  mock.method(User, "findOne", ({ email }) => ({ select: async () => email === user?.email ? { ...user } : null }));
  mock.method(User, "updateOne", async () => { user.tokenVersion++; return { modifiedCount: 1 }; });

});

async function request(path, { access, refresh, method = "GET", body, headers = {} } = {}) {
  const response = await fetch(baseUrl + path, { method, headers: {
    ...(access && { Authorization: `Bearer ${access}` }),
    ...(refresh && { Cookie: `refreshToken=${refresh}` }),
    ...(body && { "Content-Type": "application/json" }), ...headers,
  }, ...(body && { body: JSON.stringify(body) }) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie") };
}

function tokenPair() {
  return issueTokens(user);
}
const csrf = { "X-CSRF-Protection": "1" };
const refreshRequest = (token, headers = csrf) => request("/auth/refresh-token", { method: "POST", refresh: token, headers });

test("login issues JWTs without session claims and returns safe user data", async () => {
  const first = await request("/auth/login", { method: "POST", body: { email: user.email, password: "Password123" } });
  const second = await request("/auth/login", { method: "POST", body: { email: user.email, password: "Password123" } });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(verifyToken(first.data.data.accessToken, "access").sid, undefined);
  assert.match(first.cookie, /HttpOnly/);
  assert.match(first.cookie, /Secure/);
  assert.match(first.cookie, /SameSite=None/);
  assert.equal(first.data.data.user.password, undefined);
  assert.notEqual(first.data.data.accessToken, second.data.data.accessToken);
});

test("me requires a valid access token, eligible account and current tokenVersion", async () => {
  const tokens = tokenPair();
  const me = () => request("/auth/me", { access: tokens.accessToken });
  assert.equal((await me()).status, 200);
  const data = (await me()).data.data.user;
  assert.equal(data.password, undefined);
  assert.equal(data.tokenVersion, undefined);
  assert.equal((await request("/auth/me")).status, 401);
  assert.equal((await request("/auth/me", { access: tokens.refreshToken })).status, 401);
  assert.equal((await request("/auth/me", { access: tokens.accessToken + "broken" })).status, 401);
  user.status = "suspended";
  assert.equal((await me()).status, 403);
  user.status = "active";
  user.emailVerified = false;
  assert.equal((await me()).status, 403);
  user.emailVerified = true;
  user.tokenVersion++;
  assert.equal((await me()).status, 401);
  user.tokenVersion--;
  user = null;
  assert.equal((await me()).status, 401);
});

test("roles use the current database role and require explicit permission", async () => {
  const tokens = tokenPair();
  for (const role of ["student", "recruiter", "admin", "super_admin"]) {
    user.role = role;
    assert.equal((await request("/admin", { access: tokens.accessToken })).status,
      ["admin", "super_admin"].includes(role) ? 200 : 403);
  }
  assert.throws(() => roleMiddleware("superadmin"));
  assert.throws(() => roleMiddleware());
  roleMiddleware("student")({}, {}, (err) => assert.equal(err.statusCode, 401));
});

test("stateless refresh issues new JWTs and permits reuse of unexpired refresh tokens", async () => {
  const tokens = tokenPair();
  const other = tokenPair();
  const rotated = await refreshRequest(tokens.refreshToken);
  assert.equal(rotated.status, 200);
  const successor = decodeURIComponent(/refreshToken=([^;]+)/.exec(rotated.cookie)[1]);
  assert.notEqual(successor, tokens.refreshToken);
  assert.equal((await request("/auth/me", { access: rotated.data.data.accessToken })).status, 200);
  assert.equal((await refreshRequest(tokens.refreshToken)).status, 200);
  assert.equal((await refreshRequest(successor)).status, 200);
  assert.equal((await request("/auth/me", { access: tokens.accessToken })).status, 200);
  assert.equal((await request("/auth/me", { access: other.accessToken })).status, 200);
});

test("concurrent stateless refresh requests both succeed", async () => {
  const tokens = tokenPair();
  const responses = await Promise.all([refreshRequest(tokens.refreshToken), refreshRequest(tokens.refreshToken)]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 200]);
  assert.equal((await request("/auth/me", { access: tokens.accessToken })).status, 200);
});

test("refresh rejects revoked versions, disabled accounts, missing and wrong token types", async () => {
  const tokens = tokenPair();
  assert.equal((await refreshRequest(undefined)).status, 401);
  assert.equal((await refreshRequest(tokens.accessToken)).status, 401);
  user.status = "disabled";
  assert.equal((await refreshRequest(tokens.refreshToken)).status, 403);
  user.status = "active";
  user.tokenVersion++;
  assert.equal((await refreshRequest(tokens.refreshToken)).status, 401);
});

test("logout clears the cookie without revoking JWTs; logout-all invalidates every token", async () => {
  const tokens = tokenPair();
  const other = tokenPair();
  assert.equal((await request("/auth/logout", { method: "POST", refresh: tokens.refreshToken, headers: csrf })).status, 200);
  assert.equal((await request("/auth/me", { access: tokens.accessToken })).status, 200);
  assert.equal((await refreshRequest(tokens.refreshToken)).status, 200);
  assert.equal(user.tokenVersion, 0);
  assert.equal((await request("/auth/me", { access: other.accessToken })).status, 200);
  assert.equal((await request("/auth/logout-all", { method: "POST", access: other.accessToken })).status, 200);
  assert.equal(user.tokenVersion, 1);
  assert.equal((await request("/auth/me", { access: other.accessToken })).status, 401);
  assert.equal((await refreshRequest(other.refreshToken)).status, 401);
  assert.equal((await request("/auth/logout", { method: "POST", headers: csrf })).status, 200);
});

test("cookie endpoints reject cross-site requests and accept the configured origin", async () => {
  const tokens = tokenPair();
  assert.equal((await refreshRequest(tokens.refreshToken, {})).status, 403);
  assert.equal((await refreshRequest(tokens.refreshToken, { Origin: "https://evil.example", ...csrf })).status, 403);
  assert.equal((await refreshRequest(tokens.refreshToken, { Origin: process.env.FRONTEND_URL })).status, 200);
});

test("verification rejects expired, legacy, malformed and unexpected-algorithm JWTs", () => {
  const claims = { sub: userId, jti: crypto.randomUUID(), role: "student", tokenVersion: 0, type: "access" };
  const sign = (payload, options) => jwt.sign(payload, process.env.ACCESS_TOKEN_KEY, options);
  for (const token of [
    sign(claims, { expiresIn: -1 }),
    sign(claims, { expiresIn: "1h", algorithm: "HS384" }),
    sign({ ...claims, type: undefined }, { expiresIn: "1h" }),
    sign({ ...claims, tokenVersion: "0" }, { expiresIn: "1h" }),
    sign(claims, {}),
  ]) assert.throws(() => verifyToken(token, "access"), { statusCode: 401 });
});

test("database lookup failures prevent authentication and token issuance", async () => {
  const tokens = tokenPair();
  User.findById.mock.mockImplementation(async () => { throw new Error("Database unavailable"); });
  const result = await refreshRequest(tokens.refreshToken);
  assert.equal(result.status, 500);
  assert.equal(result.cookie, null);
  assert.equal((await request("/auth/me", { access: tokens.accessToken })).status, 500);
  User.findOne.mock.mockImplementation(() => { throw new Error("Database unavailable"); });
  const login = await request("/auth/login", { method: "POST", body: { email: user.email, password: "Password123" } });
  assert.equal(login.status, 500);
  assert.equal(login.cookie, null);
});

test("login rejects incorrect passwords and ineligible accounts", async () => {
  const login = (password = "Password123") => request("/auth/login", {
    method: "POST", body: { email: user.email, password },
  });
  assert.equal((await login("wrong")).status, 400);
  user.emailVerified = false;
  assert.equal((await login()).status, 403);
  user.emailVerified = true;
  user.status = "disabled";
  assert.equal((await login()).status, 403);
});

test("cookie lifetime follows configured refresh expiry", async () => {
  const previous = process.env.REFRESH_TOKEN_EXPIRE_TIME;
  try {
    process.env.REFRESH_TOKEN_EXPIRE_TIME = "1h";
    const result = await request("/auth/login", { method: "POST", body: { email: user.email, password: "Password123" } });
    assert.equal(result.status, 200);
    const maxAge = Number(/Max-Age=(\d+)/.exec(result.cookie)[1]);
    assert.ok(maxAge >= 3598 && maxAge <= 3600);
  } finally {
    process.env.REFRESH_TOKEN_EXPIRE_TIME = previous;
  }
});
