import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import { io } from "socket.io-client";
import { attachSockets } from "../realtime/recruiterSockets.js";
import nodemailer from "nodemailer";
import { available, startReplica } from "./replica.js";
import routes from "../routes/fairConnectRoutes.js";
import auth from "../routes/authRoutes.js";
import { apiError } from "../middlewares/api.js";
import { issueTokens } from "../utils/authTokens.js";
import Company from "../models/Company.js";
import User from "../models/User.js";
import EmailVerificationToken from "../models/emailVerificationToken.js";
import AuditLog from "../models/AuditLog.js";
import Notification from "../models/Notification.js";
import { digest } from "../services/accounts.js";
import Student from "../models/StudentProfile.js";
import Interaction from "../models/Interaction.js";
import { scoreStudentForJob } from "../services/matchingService.js";
import Invitation from "../models/CompanyInvitation.js";

const integration = available ? test : test.skip;
let server, base, mail, owner, company, admin, other;
const application = { companyName: " Alpha   Software ", city: "Lahore", industry: "IT", website: "alpha.example" };
const signup = { ...application, email: " Owner@Alpha.Example ", title: "HR", name: "Owner", password: "test-password" };

async function account(role, label, extra = {}) {
  return User.create({ role, name: label, email: label + "@alpha.example", password: "unused", emailVerified: true, ...extra });
}

let stopReplica, stopSockets;

function nextEvent(socket, name, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Missing socket event " + name)), timeout);
    socket.once(name, value => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

function client(t, token, origin = process.env.FRONTEND_URL, namespace = "") {
  const socket = io(base + namespace, {
    autoConnect: false, transports: ["websocket"], reconnection: false, forceNew: true,
    auth: { token, companyId: company.id, room: "company:" + company.id },
    extraHeaders: { Origin: origin },
  });
  t.after(() => socket.disconnect());
  return socket;
}

async function connect(t, user, namespace = "") {
  const socket = client(t, issueTokens(user).accessToken, undefined, namespace);
  const connected = nextEvent(socket, "connect");
  socket.connect();
  await connected;
  assert.equal(socket.io.engine.transport.name, "websocket");
  return socket;
}

async function denied(t, token, origin, namespace) {
  const socket = client(t, token, origin, namespace);
  const error = nextEvent(socket, "connect_error");
  socket.connect();
  await error;
  assert.equal(socket.connected, false);
}

before(async () => {
  if (!available) return;
  process.env.ACCESS_TOKEN_KEY = randomBytes(32).toString("hex");
  process.env.REFRESH_TOKEN_KEY = randomBytes(32).toString("hex");
  process.env.FRONTEND_URL = "https://frontend.example";
  process.env.BCRYPT_SALT_ROUNDS = "4";
  mock.method(nodemailer, "createTransport", () => ({ sendMail: async options => { mail = options; } }));
  await startReplica(cleanup => { stopReplica = cleanup; });
  const app = express();
  app.use(express.json());
  app.use("/auth", auth, apiError);
  app.use("/api/v1", routes, apiError);
  server = await new Promise(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  stopSockets = await attachSockets(server, mongoose.connection.db);
  base = "http://127.0.0.1:" + server.address().port;
  admin = await account("admin", "admin");
  other = await account("recruiter", "other");
  const foreign = await Company.create({ ownerId: other._id, name: "Beta", normalizedName: "beta",
    status: "approved", city: "City", industry: "IT", universityId: "uol" });
  other.companyId = foreign._id;
  await other.save();
});

after(async () => {
  mock.restoreAll();
  if (stopSockets) await stopSockets();
  else if (server) await new Promise(resolve => server.close(resolve));
  await stopReplica?.();
});

async function api(user, method, path, status, body) {
  const headers = { "Content-Type": "application/json" };
  if (user) headers.Authorization = "Bearer " + (typeof user === "string" ? user : issueTokens(user).accessToken);
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
  const json = await response.json();
  assert.equal(response.status, status, method + " " + path + " " + json.message);
  if (path.endsWith("register/recruiter")) assert.equal(response.headers.get("set-cookie"), null);
  return json.data;
}

const root = "/api/v1/recruiter";
const register = (body, status) => api(null, "POST", "/api/v1/auth/register/recruiter", status, body);
const rec = (method, path, status = 200, body, user = owner) => api(user, method, root + path, status, body);

integration("registration is atomic, normalized, rate limited and requires verification", async () => {
  for (const invalid of [{ email: {} }, { website: "javascript:bad" }, { password: "é".repeat(37) }, { role: "admin" }]) {
    await register({ ...signup, ...invalid }, 400);
  }
  const result = await register(signup, 201);
  assert.deepEqual(result, { email: "owner@alpha.example", requiresVerification: true });
  owner = await User.findOne({ email: result.email });
  company = await Company.findById(owner.companyId);
  assert.equal(company.normalizedName, "alpha software");
  assert.equal(company.status, "pending");
  assert.equal(owner.role, "recruiter");
  await register({ ...signup, companyName: "Unique" }, 409);
  await register({ ...signup, companyName: "ALPHA SOFTWARE", email: "new@alpha.example" }, 409);
  assert.equal(await Company.countDocuments(), 2);
  await rec("GET", "/company/status", 403);
  const login = { email: result.email, password: signup.password };
  await api(null, "POST", "/auth/login", 403, login);
  const token = mail.html.match(/token=([a-f0-9]{64})/)[1];
  assert.equal((await EmailVerificationToken.findOne({ userId: owner._id })).tokenHash, digest(token));
  await api(null, "POST", "/auth/verify-email", 400, { token: "wrong" });
  await User.updateOne({ _id: owner._id }, { verificationEmailLastSentAt: null });
  await api(null, "POST", "/auth/resend-verification-email", 200, { email: result.email });
  await api(null, "POST", "/auth/verify-email", 400, { token });
  const fresh = mail.html.match(/token=([a-f0-9]{64})/)[1];
  await api(null, "POST", "/auth/resend-verification-email", 200, { email: result.email });
  assert.equal(await EmailVerificationToken.countDocuments({ userId: owner._id }), 2);
  await api(null, "POST", "/auth/verify-email", 200, { token: fresh });
  await api(null, "POST", "/auth/verify-email", 400, { token: fresh });
  await api(null, "POST", "/auth/login", 200, login);
  for (let i = 0; i < 3; i++) await register({}, 400);
  await register({}, 429);
});

integration("socket handshakes reject untrusted origins, invalid credentials, wrong roles and pending companies", async t => {
  await denied(t, "invalid");
  await denied(t, issueTokens(admin).accessToken);
  await denied(t, issueTokens(other).refreshToken);
  await denied(t, issueTokens(owner).accessToken);
  await denied(t, issueTokens(other).accessToken, "https://untrusted.example");
});

integration("only admins review, only verified owner resubmits, only approved companies pass", async () => {
  const path = "/api/v1/admin/companies/" + company.id;
  await rec("GET", "/company/status", 401, undefined, null);
  const foreignAdmin = await account("admin", "elsewhere", { universityId: "other" });
  await api(foreignAdmin, "GET", path, 404);
  await api(foreignAdmin, "PATCH", path + "/approve", 409);
  await rec("GET", "/company/status", 401, undefined, "bad");
  await rec("GET", "/company/status", 403, undefined, await account("student", "student"));
  await rec("GET", "/jobs", 403);
  await api(owner, "PATCH", path + "/approve", 403);
  const pending = await adminApi("GET", "/companies?status=pending&q=owner", 200);
  assert.equal(pending.total, 1);
  assert.equal((await adminApi("GET", "/companies/" + company.id, 200)).company.status, "pending");
  await api(await account("admin", "suspended", { status: "suspended" }), "PATCH", path + "/approve", 403);
  await api(admin, "PATCH", path + "/reject", 400, {});
  await api(admin, "PATCH", path + "/reject", 200, { reason: "Please correct city" });
  await rec("GET", "/jobs", 403);
  assert.equal((await rec("GET", "/company/status")).canResubmit, true);
  await rec("POST", "/company/resubmit", 403, application,
    await account("recruiter", "member", { companyId: company._id }));
  await rec("POST", "/company/resubmit", 200, { ...application, city: "Karachi" });
  await api(admin, "PATCH", path + "/approve", 200);
  await api(admin, "PATCH", path + "/approve", 409);
  assert.equal(await AuditLog.countDocuments({ companyId: company._id }), 2);
  assert.equal(await Notification.countDocuments({ userId: owner._id }), 2);
  await Company.updateOne({ _id: company._id }, { status: "suspended" });
  await rec("GET", "/jobs", 403);
  await Company.updateOne({ _id: company._id }, { status: "approved" });
  assert.equal((await rec("GET", "/company/status")).status, "approved");
});
let job, fair, stall, code;
const post = { title: "Developer", type: "Full-time", departments: ["BSCS"], skills: ["React", "JS"],
  minCgpa: 3, description: "Build JavaScript applications with React and Node", capacity: 2 };
const adminApi = (method, path, status, body) => api(admin, method, "/api/v1/admin" + path, status, body);

integration("profile allowlist, job validation, isolation, activation and archival", async () => {
  await rec("PATCH", "/company", 400, { status: "approved" });
  await rec("PATCH", "/company", 200, { color: "#abcdef", about: "Software engineering and application development" });
  for (const invalid of [{ capacity: 1.1 }, { departments: ["X"] }, { minCgpa: 5 }, { companyId: company.id }]) {
    await rec("POST", "/jobs", 400, { ...post, ...invalid });
  }
  const path = "/jobs/" + (await rec("POST", "/jobs", 201, post)).job._id;
  await rec("GET", path, 404, undefined, other);
  await rec("PATCH", path, 404, { capacity: 3 }, other);
  await rec("PATCH", path, 200, { capacity: 3 });
  for (const status of ["paused", "active"]) {
    assert.equal((await rec("PATCH", path + "/status", 200, { status })).job.status, status);
  }
  await rec("DELETE", path, 200);
  await rec("GET", path, 404);
  job = (await rec("POST", "/jobs", 201, post)).job;
});

integration("admin controls stall and QR, recruiter can only request and read their poster", async () => {
  process.env.STALL_QR_KEY = randomBytes(32).toString("hex");
  fair = (await adminApi("POST", "/fairs", 201, { name: "Career fair", venue: "Hall",
    startsAt: new Date(Date.now() - 3600000), endsAt: new Date(Date.now() + 10800000) })).fair;
  stall = (await adminApi("POST", "/fairs/" + fair._id + "/stalls", 201,
    { number: "A1", companyId: company.id })).stall;
  await rec("GET", "/stall", 404, undefined, other);
  await rec("GET", "/stall/qr", 404);
  await rec("POST", "/stall/qr/regeneration-requests", 202, {});
  await rec("POST", "/stall/qr/regeneration-requests", 409, {});
  const requested = await adminApi("GET", "/fairs/" + fair._id + "/stalls?requested=true", 200);
  assert.equal(requested.stalls[0]._id, stall.id);
  assert.equal((await adminApi("GET", "/fairs", 200)).fairs[0]._id, fair._id);
  const path = "/stalls/" + stall.id + "/qr";
  await api(owner, "POST", "/api/v1/admin" + path, 403);
  await adminApi("POST", path, 200);
  const old = (await rec("GET", "/stall/qr")).url;
  await adminApi("DELETE", path, 200);
  const scanner = await account("student", "scanner");
  await share(scanner, 404, { token: new URL(old).searchParams.get("t"), consent: true });
  await rec("GET", "/stall/qr", 404);
  await adminApi("POST", path, 200);
  const poster = (await rec("GET", "/stall/qr")).url;
  assert.notEqual(old, poster);
  assert.doesNotMatch(JSON.stringify(await rec("GET", "/stall")), /nonce|tokenHash/);
  code = new URL(poster).searchParams.get("t");
});

let student, candidateId;
async function makeStudent(n, privacy = {}) {
  const user = await account("student", "student" + n);
  const profile = await Student.create({ userId: user._id, name: "Applicant " + n,
    email: user.email, phone: "03000000000", rollNo: "BSCS-F21-" + n, department: "BSCS",
    skills: ["React", "JavaScript"], cgpa: 3.7, onboarded: true, fyp: { title: "React JavaScript" },
    links: { github: "https://example.com/secret" }, privacy });
  user.studentId = profile._id;
  await user.save();
  return user;
}
const share = (user, status = 201, body = { token: code, consent: true }) =>
  api(user, "POST", "/api/v1/students/shares/confirm", status, body);

test("synonyms deduplicate and custom weights are respected", () => {
  const result = scoreStudentForJob({ skills: ["JS"], certifications: [], cgpa: 2 },
    { ...post, skills: ["JavaScript", "JS", "Python"] }, { skills: 100, cgpa: 0, certs: 0, fyp: 0 });
  assert.equal(result.score, 50);
  assert.deepEqual(result.matchedSkills, ["JavaScript"]);
});

integration("only explicit shares are visible, with live privacy and ownership checks", async t => {
  const socket = await connect(t, owner);
  const foreign = await connect(t, other);
  foreign.emit("join", "company:" + company.id);
  const leaked = [];
  foreign.on("interaction.created", payload => leaked.push(payload));
  foreign.on("interaction.updated", payload => leaked.push(payload));
  const opened = nextEvent(foreign, "fair.status_changed");
  student = await makeStudent(1);
  const scanner = await connect(t, student, "/student");
  await denied(t, issueTokens(student).accessToken);
  await denied(t, issueTokens(owner).accessToken, undefined, "/student");
  const scan = (name, body) => scanner.timeout(8000).emitWithAck(name, body);
  assert.equal((await scan("share.preview", { token: code })).statusCode, 409);
  await share(student, 409);
  await rec("GET", "/live", 403);
  await adminApi("PATCH", "/fairs/" + fair._id + "/status", 200, { status: "live" });
  const status = await opened;
  assert.equal(status.fairId, fair._id);
  assert.equal(status.status, "live");
  const created = nextEvent(socket, "interaction.created");
  await api(student, "POST", "/api/v1/students/shares/preview", 200, { token: code });
  await share(student, 400, { token: code });
  assert.equal((await rec("GET", "/candidates")).total, 0);
  const preview = await scan("share.preview", { token: code });
  assert.equal(preview.data.company, company.name);
  assert.equal((await scan("share.confirm", { token: code, consent: false })).statusCode, 400);
  assert.equal((await scan("share.confirm", { token: code, consent: true, companyId: other.companyId })).statusCode, 400);
  assert.equal((await scan("share.preview", { token: "0".repeat(64) })).statusCode, 404);
  assert.equal(await Interaction.countDocuments(), 0);
  const notification = nextEvent(socket, "notification.created");
  const shared = await scan("share.confirm", { token: code, consent: true });
  assert.equal(shared.statusCode, 201);
  candidateId = shared.data.interactionId;
  assert.equal((await scan("share.confirm", { token: code, consent: true })).statusCode, 409);
  assert.equal((await Notification.findById((await notification).id)).kind, "candidate.shared");
  const event = await created;
  assert.equal(event.id, candidateId);
  assert.deepEqual(event, (await rec("GET", "/candidates")).candidates[0]);
  assert.equal(event.profile.name, "Applicant 1");
  assert.equal(event.status, "pending");
  assert.doesNotMatch(JSON.stringify(event), /rollNo|studentId|phone|email|userId/);
  await share(student, 409);
  const path = "/candidates/" + candidateId;
  await rec("GET", path, 404, undefined, other);
  await rec("POST", path + "/notes", 404, { text: "No" }, other);
  await rec("POST", path + "/notes", 201, { text: "Private" });
  assert.equal((await rec("GET", path)).candidate.notes[0].text, "Private");
  const changed = nextEvent(socket, "candidates.changed");
  await Student.updateOne({ _id: student.studentId }, { "privacy.showCgpa": false, "privacy.showLinks": false });
  assert.equal((await changed).fairId, fair._id);
  assert.deepEqual(leaked, []);
  const result = await rec("GET", "/candidates?q=app&skills=React&department=BSCS&limit=1");
  assert.equal(result.total, 1);
  assert.equal(result.candidates[0].scoreBreakdown.cgpa, null);
  assert.doesNotMatch(JSON.stringify(result), /studentId|rollNo|phone|secret|email|3\.7|Private/);
  await Student.updateOne({ _id: student.studentId }, { "privacy.hiddenFairs": [fair._id] });
  assert.equal((await rec("GET", "/candidates")).total, 0);
  await rec("GET", path, 404);
  await Student.updateOne({ _id: student.studentId }, { "privacy.hiddenFairs": [] });
});

integration("bulk transitions roll back together, skip can be undone, interview stages are protected", async t => {
  const socket = await connect(t, owner);
  const updates = [];
  socket.on("interaction.updated", row => updates.push(row.status));
  const reviewed = nextEvent(socket, "interaction.updated");
  const path = "/candidates/" + candidateId + "/status";
  await rec("PATCH", path, 400, { status: "interview_completed" });
  await rec("PATCH", path, 200, { status: "reviewed" });
  const update = await reviewed;
  assert.equal(update.status, "reviewed");
  assert.equal(update.scoreBreakdown.cgpa, null);
  assert.doesNotMatch(JSON.stringify(update), /studentId|phone|rollNo|email|secret|Private/);
  await rec("PATCH", path, 409, { status: "reviewed" });
  await rec("POST", "/candidates/bulk-status", 404, { interactionIds: [candidateId, company.id], status: "rejected" });
  assert.equal((await Interaction.findById(candidateId)).status, "reviewed");
  const rejected = nextEvent(socket, "interaction.updated");
  await rec("POST", "/candidates/bulk-status", 200, { interactionIds: [candidateId], status: "rejected" });
  assert.equal((await rejected).status, "rejected");
  assert.deepEqual(updates, ["reviewed", "rejected"]);
  await rec("PATCH", path, 200, { status: "reviewed" });
  await rec("PATCH", path, 200, { status: "shortlisted" });
});
integration("interview offers, concurrent acceptance, alternate proposal and decline", async t => {
  const recruiter = await connect(t, owner);
  const invited = nextEvent(recruiter, "interview.updated");
  const slotPath = "/interviews/slots";
  const time = Math.ceil(Date.now() / 900000) * 900000 + 900000;
  const slot = async (offset, status = 201) => rec("POST", slotPath, status, { startsAt: new Date(time + offset) });
  const first = (await slot(0)).slot._id;
  const second = (await slot(900000)).slot._id;
  await slot(0, 409);
  await slot(90000000, 409);
  const another = await makeStudent(2);
  const next = (await share(another)).interactionId;
  await rec("PATCH", "/candidates/" + next + "/status", 200, { status: "shortlisted" });
  const offer = (interactionId, user = owner, status = 201) =>
    rec("POST", "/interviews/invite", status, { interactionId, slotIds: [first, second] }, user);
  await offer(candidateId, other, 404);
  const one = await offer(candidateId);
  const pushed = await invited;
  assert.equal(pushed.id, one.id);
  assert.equal(pushed.status, "invited");
  const two = await offer(next);
  await rec("DELETE", slotPath + "/" + first, 409);
  const url = iv => "/api/v1/students/interviews/" + iv.id;
  await api(another, "GET", url(one), 404);
  const board = await rec("GET", "/interviews?status=upcoming");
  assert.equal(board.interviews.length, 2);
  assert.doesNotMatch(JSON.stringify(board), /studentId|rollNo|phone/);
  const pairs = [[student, one], [another, two]];
  const results = await Promise.all(pairs.map(([user, iv]) => fetch(base + url(iv), { method: "PATCH",
    headers: { Authorization: "Bearer " + issueTokens(user).accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "accept", slotId: first }) })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const [loser, pending] = pairs[results.findIndex(r => r.status === 409)];
  await api(loser, "PATCH", url(pending), 200, { action: "propose", proposal: "Later please" });
  await rec("PATCH", "/interviews/" + pending.id, 200, { action: "schedule", slotId: second });
  await api(loser, "PATCH", url(pending), 200, { action: "decline" });
  const row = await Interaction.findById(pending === one ? candidateId : next);
  assert.equal(row.status, "shortlisted");
  assert.equal((await rec("GET", slotPath + "?available=true")).slots.length, 1);
  const done = await rec("POST", "/interviews/now", 201, { interactionId: row.id, notes: "Private evaluation" });
  assert.doesNotMatch(JSON.stringify(await api(loser, "GET", url(done), 200)), /Private evaluation/);
});
integration("dashboard, live and analytics isolate companies and respect current privacy", async () => {
  const dashboard = await rec("GET", "/dashboard");
  assert.equal(dashboard.candidates.total, 2);
  assert.equal(dashboard.jobs.active, 1);
  assert.equal(dashboard.interviews.completed, 1);
  assert.equal(dashboard.stall.qrStatus, "active");
  assert.equal((await rec("GET", "/dashboard", 200, undefined, other)).candidates.total, 0);
  const stats = await rec("GET", "/analytics?fairId=" + fair._id);
  assert.equal(stats.jobs[0].shares, 2);
  assert.equal(stats.funnel.pending, 2);
  assert.equal(stats.hourly.reduce((n, item) => n + item.count, 0), 2);
  const live = await rec("GET", "/live");
  assert.equal(live.leaderboard.length, 2);
  assert.equal(live.leaderboard.find(c => c.id === candidateId).scoreBreakdown.cgpa, null);
  assert.doesNotMatch(JSON.stringify(live), /studentId|email|rollNo|phone|Private/);
});

integration("pool suppresses small groups and excludes hidden fairs and undisclosed grades", async () => {
  assert.equal((await rec("GET", "/pool")).total, null);
  for (let i = 3; i <= 5; i++) await makeStudent(i);
  await makeStudent(6, { hiddenFairs: [fair._id] });
  const pool = await rec("GET", "/pool");
  assert.equal(pool.total, 5);
  assert.deepEqual(pool.cgpaBands, []);
  assert.equal(pool.byDepartment[0].count, 5);
  assert.doesNotMatch(JSON.stringify(pool), /Applicant|email|rollNo|phone|studentId/);
  await adminApi("PATCH", "/fairs/" + fair._id + "/status", 200, { status: "ended" });
  const frozen = await rec("GET", "/live");
  assert.equal(frozen.mode, "ended");
  assert.equal("pollAfterMs" in frozen, false);
  const before = frozen.leaderboard.find(c => c.status === "interview_scheduled");
  const board = await rec("GET", "/interviews?status=scheduled");
  await rec("PATCH", "/interviews/" + board.interviews[0]._id, 200, { action: "cancel" });
  assert.equal((await rec("GET", "/live")).leaderboard.find(c => c.id === before.id).status, "interview_scheduled");
  assert.equal((await rec("GET", "/candidates/" + before.id)).candidate.status, "shortlisted");
  await share(student, 409);
});

integration("student scan socket disconnects when its access token expires", async t => {
  const previous = process.env.ACCESS_TOKEN_EXPIRE_TIME;
  process.env.ACCESS_TOKEN_EXPIRE_TIME = "3s";
  const token = issueTokens(student).accessToken;
  if (previous === undefined) delete process.env.ACCESS_TOKEN_EXPIRE_TIME;
  else process.env.ACCESS_TOKEN_EXPIRE_TIME = previous;
  const scanner = client(t, token, undefined, "/student");
  const revoked = nextEvent(scanner, "session.revoked");
  const disconnected = nextEvent(scanner, "disconnect");
  scanner.connect();
  assert.equal((await revoked).reason, "TOKEN_EXPIRED");
  await disconnected;
  await denied(t, token, undefined, "/student");
});

integration("open sockets lose access on token revocation and company suspension", async t => {
  const socket = await connect(t, other);
  const revoked = nextEvent(socket, "session.revoked");
  const disconnected = nextEvent(socket, "disconnect");
  await api(other, "POST", "/auth/logout-all", 200);
  assert.equal((await revoked).reason, "ACCESS_CHANGED");
  await disconnected;
  await denied(t, issueTokens(other).accessToken);
  other = await User.findById(other._id);
  const fresh = await connect(t, other);
  const suspended = nextEvent(fresh, "disconnect");
  await Company.updateOne({ _id: other.companyId }, { status: "suspended" });
  await suspended;
  await denied(t, issueTokens(other).accessToken);
  await Company.updateOne({ _id: other.companyId }, { status: "approved" });
});

integration("invitations are company-scoped, expiring, single-use, and bind identity", async () => {
  const body = { name: "Team member", email: "teammate@alpha.example" };
  const accept = (token, status, extra = {}) => api(null, "POST", "/api/v1/auth/invites/accept",
    status, { token, password: signup.password, ...extra });
  await rec("POST", "/team/invite", 400, { ...body, companyId: other.companyId });
  const invitation = await rec("POST", "/team/invite", 201, body);
  const raw = mail.text.match(/token=([a-f0-9]{64})/)[1];
  const saved = await Invitation.findById(invitation.id).select("+tokenHash");
  assert.equal(saved.tokenHash, digest(raw));
  await rec("POST", "/team/invite", 409, body);
  assert.equal((await rec("GET", "/team/invitations", 200, undefined, other)).invitations.length, 0);
  assert.doesNotMatch(JSON.stringify(await rec("GET", "/team/invitations")), /password|token/i);
  await Invitation.updateOne({ _id: saved._id }, { expiresAt: new Date(0) });
  await accept(raw, 400);
  await rec("POST", "/team/invite", 201, body);
  const fresh = mail.text.match(/token=([a-f0-9]{64})/)[1];
  await accept(fresh, 400, { companyId: other.companyId });
  await accept(fresh, 201);
  await accept(fresh, 400);
  const member = await User.findOne({ email: body.email });
  assert.equal(member.role, "recruiter");
  assert.equal(member.companyId.toString(), company.id);
  assert.equal(member.emailVerified, true);
  assert.doesNotMatch(JSON.stringify(await rec("GET", "/team")), /password|token/i);
  assert.equal((await Company.findById(company.id)).ownerId.toString(), owner.id);
});

integration("notifications are private per recipient and marking read is idempotent", async () => {
  const studentInbox = await api(student, "GET", "/api/v1/students/notifications", 200);
  assert.ok(studentInbox.notifications.some(n => n.kind === "interview.invited"));
  await api(owner, "GET", "/api/v1/admin/notifications", 403);
  await api(admin, "GET", "/api/v1/admin/notifications", 200);
  const { notifications, unread } = await rec("GET", "/notifications");
  assert.ok(unread);
  const path = "/notifications/" + notifications[0]._id + "/read";
  await rec("PATCH", path, 404, {}, other);
  assert.equal((await rec("PATCH", path)).updated, 1);
  assert.equal((await rec("PATCH", path)).updated, 0);
  await rec("PATCH", "/notifications/read-all");
  assert.equal((await rec("GET", "/notifications")).unread, 0);
});
integration("SMTP failure invalidates only the failed invitation and allows retry", async () => {
  const body = { name: "Colleague", email: "retry@alpha.example" };
  nodemailer.createTransport.mock.mockImplementationOnce(() => ({
    sendMail: async () => { throw new Error("delivery failure"); },
  }));
  await rec("POST", "/team/invite", 502, body);
  assert.ok((await Invitation.findOne({ email: body.email })).failedAt);
  await rec("POST", "/team/invite", 201, body);
  assert.equal((await Invitation.findOne({ email: body.email })).failedAt, undefined);
});

integration("an approved teammate can invite, but cannot edit ownership or replay an invitation", async () => {
  const member = await User.findOne({ email: "teammate@alpha.example" });
  await rec("PATCH", "/company", 400, { ownerId: member.id }, member);
  const body = { name: "Another", email: "another@alpha.example" };
  const responses = await Promise.all([1, 2].map(() => fetch(base + root + "/team/invite", {
    method: "POST", headers: { Authorization: "Bearer " + issueTokens(member).accessToken,
      "Content-Type": "application/json" }, body: JSON.stringify(body),
  })));
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
  assert.equal(await Invitation.countDocuments({ email: body.email }), 1);
});
