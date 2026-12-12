import mongoose from "mongoose";
import Student from "../models/StudentProfile.js";
import Stall from "../models/Stall.js";
import Company from "../models/Company.js";
import Job from "../models/Job.js";
import Fair from "../models/Fair.js";
import Interaction from "../models/Interaction.js";
import { digest } from "./accounts.js";
import { bestMatch } from "./matchingService.js";
import { notify } from "./notifications.js";
import { live, qrCode } from "./fairs.js";
import { ensure, fields } from "../validators/recruiter.js";

export async function shareProfile(user, body, confirm) {
  const { token, consent } = fields(body, confirm ? ["token", "consent"] : ["token"]);
  ensure(typeof token === "string" && /^[a-f0-9]{64}$/.test(token), "Invalid QR.");
  if (confirm) ensure(consent === true, "Confirm profile sharing first.");
  const universityId = user.universityId;
  return mongoose.connection.transaction(async session => {
    const filter = { universityId, tokenHash: digest(token), qrStatus: "active" };
    const stall = await Stall.findOne(filter, "+nonce").session(session);
    ensure(stall?.nonce && qrCode(stall.nonce) === token, "Inactive QR.", 404);
    const { companyId, fairId } = stall;
    const company = await Company.findOne({ _id: companyId, universityId, status: "approved" }).session(session);
    const fair = await Fair.findOne({ _id: fairId, universityId }).session(session);
    ensure(company && fair && live(fair), "Sharing unavailable.", 409);
    const profile = await Student.findOne({ userId: user._id, onboarded: true,
      "privacy.hiddenFairs": { $ne: fairId } },
    "name department batch semester bio skills certifications cgpa links fyp privacy").session(session).lean();
    ensure(profile, "Complete onboarding and enable visibility for this fair.", 403);
    if (!confirm) return { company: company.name, fair: fair.name, number: stall.number,
      showLinks: profile.privacy.showLinks, showCgpa: profile.privacy.showCgpa,
      notice: "CGPA contributes to the match score even when hidden. Confirm to share your profile." };

    // Serialize against QR replacement/revocation in the same transaction.
    const changed = await Stall.updateOne({ ...filter, _id: stall._id }, { $inc: { shareCount: 1 } }, { session });
    ensure(changed.modifiedCount, "Inactive QR.", 409);
    const jobs = await Job.find({ universityId, companyId, status: "active", deletedAt: null }).sort({ _id: 1 }).session(session);
    const match = bestMatch(profile, jobs, fair.weights);
    if (!profile.privacy.showCgpa) delete profile.cgpa;
    if (!profile.privacy.showLinks) delete profile.links;
    const consentAt = new Date();
    ensure(consentAt < fair.endsAt, "Fair closed.", 409);
    const [interaction] = await Interaction.create([{ universityId, companyId, fairId, studentId: profile._id,
      consentAt, profile, ...match, weightsSnapshot: fair.weights,
      history: [{ status: "pending", by: user._id, at: consentAt }] }], { session });
    await notify(session, { companyId, role: "recruiter" }, "candidate.shared", "New candidate share.", interaction._id);
    return { interactionId: interaction.id, status: interaction.status };
  });
}
