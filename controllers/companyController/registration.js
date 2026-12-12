import mongoose from "mongoose";
import Company from "../../models/Company.js";
import User from "../../models/User.js";
import EmailVerificationToken from "../../models/emailVerificationToken.js";
import { sendEmail } from "../../config/sendEmail.js";
import { verificationEmailTemplate } from "../../utils/verficationEmailTemplate.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";
import ApiError from "../../utils/ApiError.js";
import { ensure, fields, str, workEmail, website } from "../../validators/recruiter.js";
import { digest, token, hashPassword, frontendUrl } from "../../services/accounts.js";
import { notify } from "../../services/notifications.js";

const companyFields = ["companyName", "industry", "city", "website"];

function application(body) {
  const name = str(body.companyName).normalize("NFKC").trim().replace(/\s+/gu, " ");
  return { name, normalizedName: name.toLowerCase(), industry: str(body.industry),
    city: str(body.city), website: website(body.website) };
}

export const register = asyncHandler(async (req, res) => {
  const keys = [...companyFields, "name", "title", "email", "password"];
  const body = fields(req.body, keys, keys);
  const details = application(body);
  const name = str(body.name, 80);
  const title = str(body.title);
  const email = workEmail(body.email);
  const universityId = "uol";
  const password = await hashPassword(body.password);
  const raw = token();
  const verificationUrl = frontendUrl("/verify-email?token=" + raw);
  const userId = new mongoose.Types.ObjectId();

  await mongoose.connection.transaction(async session => {
    const [company] = await Company.create([{ ...details, universityId, ownerId: userId }], { session });
    await User.create([{ _id: userId, name, title, email, password, universityId,
      role: "recruiter", companyId: company._id, emailVerified: false, verificationEmailLastSentAt: new Date() }], { session });
    await EmailVerificationToken.create([{ userId, tokenHash: digest(raw),
      expiresAt: new Date(Date.now() + 86400000) }], { session });
    await notify(session, { role: "admin", universityId }, "company.registered", "Company awaiting review.", company._id);
  });
  try {
    await sendEmail({ to: email, ...verificationEmailTemplate({ name, verificationUrl }) });
  } catch {
    throw new ApiError(502, "Registered. Request another verification email after 60 seconds.");
  }
  respond(res, { email, requiresVerification: true }, 201, "Please verify your email.");
});

export const companyStatus = asyncHandler(async (req, res) => {
  const { name, industry, city, website, status, rejectReason, submittedAt, ownerId } = req.company;
  respond(res, { name, industry, city, website, status, rejectReason, submittedAt,
    canResubmit: status === "rejected" && ownerId.equals(req.user._id) });
});

export const resubmit = asyncHandler(async (req, res) => {
  const details = application(fields(req.body, companyFields, companyFields));
  ensure(req.company.ownerId.equals(req.user._id), "Only the original applicant can resubmit.", 403);
  await mongoose.connection.transaction(async session => {
    const company = await Company.findOneAndUpdate({ _id: req.company._id, ownerId: req.user._id, status: "rejected" },
      { $set: { ...details, status: "pending", submittedAt: new Date() },
        $unset: { rejectReason: 1, reviewedAt: 1, reviewedBy: 1 } }, { session });
    ensure(company, "Only rejected applications can be resubmitted.", 409);
    await notify(session, { role: "admin", universityId: company.universityId },
      "company.resubmitted", "Company resubmitted for review.", company._id);
  });
  respond(res, { status: "pending" });
});
