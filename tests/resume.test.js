import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import crypto from "node:crypto";
import User from "../models/User.js";
import Student from "../models/StudentProfile.js";
import router from "../routes/studentRoutes.js";
import studentErrorMiddleware from "../middlewares/studentErrorMiddleware.js";
import { resumeStorage } from "../fileUploads/cloudnary.js";
import { issueTokens } from "../utils/authTokens.js";

let server, baseUrl, user, profile, uploaded, removed, writes;
const userId = "507f1f77bcf86cd799439011";
const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
before(async () => {
  process.env.ACCESS_TOKEN_KEY = crypto.randomBytes(32).toString("hex");
  process.env.REFRESH_TOKEN_KEY = crypto.randomBytes(32).toString("hex");
  const app = express();
  app.use(express.json());
  app.use("/api/v1/students", router, studentErrorMiddleware);
  server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/students/me/resume`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
});
beforeEach(() => {
  mock.restoreAll();
  uploaded = []; removed = []; writes = [];
  user = { _id: userId, role: "student", status: "active", emailVerified: true, tokenVersion: 0 };
  profile = { userId, resume: null };
  mock.method(User, "findById", async () => ({ ...user }));
  mock.method(Student, "findOne", async (filter) => {
    assert.deepEqual(filter, { userId });
    return structuredClone(profile);
  });
  mock.method(Student, "findOneAndUpdate", async (filter, update, options) => {
    assert.equal(filter.userId, userId);
    assert.deepEqual(options, { new: true, runValidators: true });
    if (!profile || JSON.stringify(filter.resume) !== JSON.stringify(profile.resume)) return null;
    writes.push(update);
    profile.resume = update.$set.resume;
    return structuredClone(profile);
  });
  mock.method(resumeStorage, "upload", async (buffer) => {
    uploaded.push(buffer);
    return { public_id: `student-resumes/new-${uploaded.length}.pdf`, secure_url: "https://res.cloudinary.com/test/raw/authenticated/resume.pdf" };
  });
  mock.method(resumeStorage, "remove", async (id) => { removed.push(id); });
  mock.method(resumeStorage, "download", (id) => ({ url: `https://example.com/signed/${id}`, expiresAt: "2030-01-01T00:00:00.000Z" }));
});
async function request({ method = "POST", token = issueTokens(user).accessToken, bytes = pdf,
  type = "application/pdf", name = "resume.pdf", field = "resume", extra, empty = false } = {}) {
  const form = new FormData();
  if (!empty) form.append(field, new Blob([bytes], { type }), name);
  if (extra === "file") form.append("resume", new Blob([pdf], { type: "application/pdf" }), "second.pdf");
  if (extra === "field") form.append("userId", "other");
  const result = await fetch(baseUrl, { method, headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(method === "POST" ? { body: form } : {}) });
  return { status: result.status, body: await result.json() };
}

test("upload saves Cloudinary metadata and returns an owner download link", async () => {
  const result = await request();
  assert.equal(result.status, 200);
  assert.equal(uploaded.length, 1);
  assert.equal(writes.length, 1);
  assert.equal(profile.resume.size, pdf.length);
  assert.equal(profile.resume.type, "authenticated");
  assert.equal(result.body.data.resume.originalName, "resume.pdf");
  assert.ok(result.body.data.download.url);
  assert.deepEqual(removed, []);
  assert.equal((await request({ method: "GET" })).status, 200);
});

test("authentication and current student role checked before uploading", async () => {
  for (const method of ["POST", "GET"]) {
    assert.equal((await request({ method, token: "" })).status, 401);
    assert.equal((await request({ method, token: "invalid" })).status, 401);
    const token = issueTokens(user).accessToken;
    user.role = "recruiter";
    assert.equal((await request({ method, token })).status, 403);
    user.role = "student";
  }
  assert.equal(uploaded.length, 0);
});

test("rejects absent files, wrong formats, forged PDF content and extra fields/files", async () => {
  for (const options of [{ empty: true }, { type: "image/png" }, { name: "resume.docx" },
    { bytes: Buffer.from("not a PDF") }, { bytes: Buffer.from("%PDF-1.7 incomplete") },
    { field: "file" }, { extra: "file" }, { extra: "field" }]) {
    assert.equal((await request(options)).status, 400, JSON.stringify(options));
  }
  assert.equal(uploaded.length, 0);
});

test("rejects files over 5 MB before Cloudinary", async () => {
  assert.equal((await request({ bytes: Buffer.alloc(5 * 1024 * 1024 + 1) })).status, 413);
  assert.equal(uploaded.length, 0);
});

test("missing profile or missing resume returns 404", async () => {
  assert.equal((await request({ method: "GET" })).status, 404);
  profile = null;
  assert.equal((await request()).status, 404);
  assert.equal((await request({ method: "GET" })).status, 404);
  assert.equal(uploaded.length, 0);
});

test("replacement deletes previous managed asset after saving", async () => {
  profile.resume = { provider: "cloudinary", publicId: "student-resumes/old.pdf", type: "authenticated", resourceType: "raw" };
  assert.equal((await request()).status, 200);
  assert.deepEqual(removed, ["student-resumes/old.pdf"]);
  assert.equal(profile.resume.publicId, "student-resumes/new-1.pdf");
});

test("Cloudinary failure keeps profile unchanged and hides provider details", async () => {
  resumeStorage.upload.mock.mockImplementation(async () => { throw new Error("secret provider details"); });
  const result = await request();
  assert.equal(result.status, 502);
  assert.doesNotMatch(JSON.stringify(result.body), /secret/);
  assert.equal(profile.resume, null);
  assert.equal(writes.length, 0);
});

test("failed database save cleans the new asset and keeps existing resume", async () => {
  Student.findOneAndUpdate.mock.mockImplementation(async () => { throw new Error("Database failure"); });
  assert.equal((await request()).status, 500);
  assert.deepEqual(removed, ["student-resumes/new-1.pdf"]);
  assert.equal(profile.resume, null);
});

test("competing replacement rejects stale write and cleans only losing upload", async () => {
  Student.findOneAndUpdate.mock.mockImplementation(async () => null);
  assert.equal((await request()).status, 409);
  assert.deepEqual(removed, ["student-resumes/new-1.pdf"]);
});

test("old asset cleanup failure does not fail successful upload", async () => {
  profile.resume = { provider: "cloudinary", publicId: "student-resumes/old.pdf", type: "authenticated", resourceType: "raw" };
  resumeStorage.remove.mock.mockImplementation(async () => { throw new Error("Provider failure"); });
  mock.method(console, "error", () => {});
  assert.equal((await request()).status, 200);
  assert.equal(profile.resume.publicId, "student-resumes/new-1.pdf");
});

test("ambiguous database commit retains the referenced asset", async () => {
  Student.findOneAndUpdate.mock.mockImplementation(async (filter, update) => {
    profile.resume = update.$set.resume;
    throw new Error("Connection lost after commit");
  });
  assert.equal((await request()).status, 500);
  assert.deepEqual(removed, []);
  assert.equal(profile.resume.publicId, "student-resumes/new-1.pdf");
});

test("unknown database outcome retains uploaded asset for reconciliation", async () => {
  let reads = 0;
  Student.findOne.mock.mockImplementation(async () => {
    if (++reads > 1) throw new Error("Database unavailable");
    return structuredClone(profile);
  });
  Student.findOneAndUpdate.mock.mockImplementation(async () => { throw new Error("Connection lost"); });
  mock.method(console, "error", () => {});
  assert.equal((await request()).status, 500);
  assert.deepEqual(removed, []);
});
