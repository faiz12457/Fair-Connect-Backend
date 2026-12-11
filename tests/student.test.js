import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import Student from "../models/StudentProfile.js";
import router from "../routes/studentRoutes.js";
import studentErrorMiddleware from "../middlewares/studentErrorMiddleware.js";
import { issueTokens } from "../utils/authTokens.js";

let server, baseUrl, user, profile, writes;
const userId = "507f1f77bcf86cd799439011";
const endpoints = [["GET", "/me"], ["PATCH", "/me"], ["POST", "/me/onboarding"], ["PATCH", "/me/privacy"]];
before(async () => {
  process.env.ACCESS_TOKEN_KEY = crypto.randomBytes(32).toString("hex");
  process.env.REFRESH_TOKEN_KEY = crypto.randomBytes(32).toString("hex");
  const app = express();
  app.use(express.json());
  app.use("/api/v1/students", router, studentErrorMiddleware);
  server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/students`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
});
beforeEach(() => {
  mock.restoreAll();
  writes = [];
  user = { _id: userId, role: "student", status: "active", emailVerified: true, tokenVersion: 0 };
  profile = new Student({ userId, name: "Student", email: "student@uol.edu.pk", rollNo: "BSCS-F21-118",
    department: "BSCS", fyp: { title: "Original", supervisor: "Supervisor" },
    links: { github: "https://github.com/student" } }).toObject();
  mock.method(User, "findById", async () => ({ ...user }));
  mock.method(Student, "findOne", async (filter) => {
    assert.deepEqual(filter, { userId });
    return profile ? Student.hydrate(profile) : null;
  });
  mock.method(Student, "findOneAndUpdate", async (filter, update, options) => {
    assert.equal(filter.userId, userId);
    assert.deepEqual(options, { new: true, runValidators: true });
    assert.deepEqual(Object.keys(update), ["$set"]);
    if (!profile || (filter.onboarded === false && profile.onboarded)) return null;
    const doc = Student.hydrate(profile);
    doc.set(update.$set);
    // Model validation is real; MongoDB query execution is mocked.
    const error = doc.validateSync();
    if (error) throw error;
    profile = doc.toObject();
    writes.push(update.$set);
    return Student.hydrate(profile);
  });
});
async function request(method = "GET", path = "/me", body, access = issueTokens(user).accessToken) {
  const response = await fetch(baseUrl + path, { method, headers: {
    ...(access && { Authorization: `Bearer ${access}` }),
    ...(body !== undefined && { "Content-Type": "application/json" }),
  }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
}

test("all endpoints require valid access authentication and current student role", async () => {
  const access = issueTokens(user).accessToken;
  for (const [method, path] of endpoints) {
    assert.equal((await request(method, path, undefined, "")).status, 401);
    assert.equal((await request(method, path, undefined, "invalid")).status, 401);
    assert.equal((await request(method, path, undefined, issueTokens(user).refreshToken)).status, 401);
    for (const role of ["recruiter", "admin", "super_admin"]) {
      user.role = role;
      assert.equal((await request(method, path, undefined, access)).status, 403);
    }
    user.role = "student";
  }
  user.tokenVersion++;
  assert.equal((await request("GET", "/me", undefined, access)).status, 401);
  user.tokenVersion--;
  user.emailVerified = false;
  assert.equal((await request()).status, 403);
  user.emailVerified = true;
  user.status = "disabled";
  assert.equal((await request()).status, 403);
  assert.equal(writes.length, 0);
});

test("GET returns the complete own profile regardless of query identifiers", async () => {
  profile.privacy.showCgpa = false;
  const result = await request("GET", "/me?userId=507f1f77bcf86cd799439099");
  assert.equal(result.status, 200);
  assert.equal(result.cache, "no-store");
  assert.equal(result.body.data.profile.userId, userId);
  assert.equal(result.body.data.profile.cgpa, 0);
  assert.equal(result.body.data.profile.password, undefined);
});

test("missing profiles return 404 on all four endpoints", async () => {
  profile = null;
  for (const [method, path] of endpoints) {
    const body = method === "GET" ? undefined : path.endsWith("privacy") ? { showCgpa: false } : { bio: "Test" };
    assert.equal((await request(method, path, body)).status, 404);
  }
});

test("PATCH validates all editable fields and preserves omitted nested values", async () => {
  const result = await request("PATCH", "/me", { name: " New Name ", phone: "+923001234567", batch: "2023",
    semester: 8, cgpa: 4, skills: ["JavaScript"], certifications: ["Course"], bio: "Hello",
    fyp: { abstract: "Research", stack: ["Node.js"] }, links: { portfolio: "https://example.com" } });
  assert.equal(result.status, 200);
  assert.equal(profile.name, "New Name");
  assert.equal(profile.fyp.title, "Original");
  assert.equal(profile.fyp.supervisor, "Supervisor");
  assert.equal(profile.links.github, "https://github.com/student");
  assert.equal(writes[0]["fyp.abstract"], "Research");
});

const invalidProfiles = [
  {}, [], null, { cgpa: -1 }, { cgpa: 4.1 }, { cgpa: "3" }, { semester: 0 }, { semester: 9 },
  { semester: 1.5 }, { semester: "2" }, { phone: "abc" }, { phone: 3001234567 },
  { skills: "JS" }, { skills: [5] }, { skills: [""] }, { certifications: [{}] }, { name: " " },
  { fyp: null }, { fyp: { stack: "JS" } }, { fyp: { userId } }, { links: [] },
  { links: { github: "javascript:alert(1)" } }, { links: { linkedin: "https://user:pass@example.com" } },
  { "fyp.title": "Injected" }, { $set: { bio: "Injected" } }, JSON.parse('{"__proto__":{}}'),
  ...["email", "role", "userId", "status", "password", "emailVerified", "tokenVersion", "rollNo",
    "department", "onboarded", "resume", "bookmarks", "privacy"].map((key) => ({ [key]: "blocked" })),
];
for (const [index, body] of invalidProfiles.entries()) {
  test(`invalid or protected profile input ${index + 1} returns 400 without writes`, async () => {
    assert.equal((await request("PATCH", "/me", body)).status, 400);
    assert.equal(writes.length, 0);
  });
}

test("onboarding validates existing required fields and completes without mandatory optional fields", async () => {
  assert.equal((await request("POST", "/me/onboarding", {})).status, 200);
  assert.equal(profile.onboarded, true);
  assert.equal((await request("POST", "/me/onboarding", { bio: "Overwrite" })).status, 409);
  assert.equal(profile.bio, "");
  assert.equal(writes.length, 1);
});

test("onboarding rejects missing required stored fields and invalid supplied values", async () => {
  assert.equal((await request("POST", "/me/onboarding", { semester: 9 })).status, 400);
  delete profile.department;
  const result = await request("POST", "/me/onboarding", {});
  assert.equal(result.status, 400);
  assert.equal(result.body.errors[0].path, "department");
  assert.equal(profile.onboarded, false);
  assert.equal(writes.length, 0);
});

test("concurrent onboarding has only one successful completion", async () => {
  const results = await Promise.all([request("POST", "/me/onboarding", { bio: "A" }),
    request("POST", "/me/onboarding", { bio: "B" })]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(writes.length, 1);
});

test("privacy patches preserve omitted settings and return only privacy", async () => {
  for (const body of [{ showCgpa: false }, { showLinks: false }, { hiddenFairs: [userId] }]) {
    const result = await request("PATCH", "/me/privacy", body);
    assert.equal(result.status, 200);
    assert.deepEqual(Object.keys(result.body.data), ["privacy"]);
  }
  assert.equal(profile.privacy.showCgpa, false);
  assert.equal(profile.privacy.showLinks, false);
  assert.equal(profile.privacy.hiddenFairs[0].toString(), userId);
  assert.equal((await request("PATCH", "/me/privacy", { hiddenFairs: [] })).status, 200);
  assert.equal(profile.privacy.hiddenFairs.length, 0);
});

test("privacy rejects coercion, malformed identifiers and unrelated fields", async () => {
  for (const body of [{}, { showCgpa: "false" }, { showLinks: 1 }, { hiddenFairs: "bad" },
    { hiddenFairs: [123] }, { hiddenFairs: ["bad"] }, { hiddenFairs: ["z".repeat(24)] },
    { name: "Other" }, { privacy: { showCgpa: false } }]) {
    assert.equal((await request("PATCH", "/me/privacy", body)).status, 400);
  }
  assert.equal(writes.length, 0);
});

test("database and unexpected failures return sanitized errors without completing onboarding", async () => {
  Student.findOneAndUpdate.mock.mockImplementation(async () => { throw new Error("private database connection"); });
  for (const path of ["/me", "/me/onboarding", "/me/privacy"]) {
    const result = await request(path.endsWith("onboarding") ? "POST" : "PATCH", path,
      path.endsWith("privacy") ? { showCgpa: false } : { bio: "Hello" });
    assert.equal(result.status, 500);
    assert.doesNotMatch(JSON.stringify(result.body), /private database/);
  }
  assert.equal(profile.onboarded, false);
  Student.findOne.mock.mockImplementation(async () => { throw new mongoose.Error.CastError("ObjectId", "bad", "userId"); });
  assert.equal((await request()).status, 400);
  User.findById.mock.mockImplementation(async () => { throw new Error("private database"); });
  assert.equal((await request()).status, 500);
});

test("malformed JSON uses the student error response", async () => {
  const result = await fetch(baseUrl + "/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal(result.status, 400);
  assert.equal((await result.json()).success, false);
});
