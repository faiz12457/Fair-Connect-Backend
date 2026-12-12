import mongoose from "mongoose";
import Invitation from "../../models/CompanyInvitation.js";
import Company from "../../models/Company.js";
import User from "../../models/User.js";
import { sendEmail } from "../../config/sendEmail.js";
import { digest, token, frontendUrl, hashPassword } from "../../services/accounts.js";
import { notify } from "../../services/notifications.js";
import { fields, ensure, workEmail, str } from "../../validators/recruiter.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";
import ApiError from "../../utils/ApiError.js";

export const team = asyncHandler(async (req, res) => {
  const members = await User.find({ ...req.scope, role: "recruiter" }, "name title email status emailVerified");
  respond(res, { members });
});

export const invitations = asyncHandler(async (req, res) => {
  const invitations = await Invitation.find(req.scope, "name email invitedBy createdAt expiresAt usedAt failedAt")
    .sort({ createdAt: -1 });
  respond(res, { invitations });
});

export const invite = asyncHandler(async (req, res) => {
  const body = fields(req.body, ["email", "name"]);
  const email = workEmail(body.email);
  const name = str(body.name, 80);
  ensure(!await User.exists({ email }), "Account already registered.", 409);
  const raw = token();
  const link = frontendUrl("/accept-recruiter-invite?token=" + raw);
  const tokenHash = digest(raw);
  const expiresAt = new Date(Date.now() + 72 * 3600000);
  // A live invitation does not match. A competing upsert hits the unique company/email index.
  const invitation = await Invitation.findOneAndUpdate({ ...req.scope, email, usedAt: null,
    $or: [{ expiresAt: { $lte: new Date() } }, { failedAt: { $ne: null } }] },
  { $set: { ...req.scope, email, name, tokenHash, expiresAt, invitedBy: req.user._id }, $unset: { failedAt: 1 } },
  { upsert: true, returnDocument: "after", runValidators: true });
  try {
    await sendEmail({ to: email, subject: "FairConnect recruiter invitation",
      text: "You have been invited to join " + req.company.name + ". Accept within 72 hours at " + link });
  } catch {
    await Invitation.updateOne({ _id: invitation._id, tokenHash, usedAt: null }, { failedAt: new Date() });
    throw new ApiError(502, "Invitation delivery failed. Please retry.");
  }
  await notify(null, { ...req.scope, role: "recruiter" }, "team.invited", "Team invitation sent.", invitation._id);
  respond(res, { id: invitation.id, name, email, expiresAt }, 201);
});

export const accept = asyncHandler(async (req, res) => {
  const b = fields(req.body, ["token", "password", "name", "title"]);
  ensure(typeof b.token === "string" && /^[a-f0-9]{64}$/.test(b.token), "Invalid invitation.");
  const valid = () => ({ tokenHash: digest(b.token), expiresAt: { $gt: new Date() }, usedAt: null, failedAt: null });
  ensure(await Invitation.exists(valid()), "Invalid or expired invitation.");
  const password = await hashPassword(b.password);
  await mongoose.connection.transaction(async session => {
    const invite = await Invitation.findOneAndUpdate(valid(), { usedAt: new Date() }, { session });
    ensure(invite, "Invalid or expired invitation.");
    const { companyId, universityId, email } = invite;
    ensure(await Company.exists({ _id: companyId, universityId, status: "approved" }).session(session),
      "Company unavailable.", 403);
    await User.create([{ companyId, universityId, email, password, role: "recruiter",
      emailVerified: true, emailVerifiedAt: new Date(), name: str(b.name ?? invite.name, 80),
      title: str(b.title ?? "Recruiter") }], { session });
    await notify(session, { companyId, role: "recruiter" }, "team.joined", "Team member joined.", companyId);
  });
  respond(res, { status: "account_created" }, 201);
});
