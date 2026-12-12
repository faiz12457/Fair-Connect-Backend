import Student from "../models/StudentProfile.js";
import Interaction from "../models/Interaction.js";
import { ensure } from "../validators/recruiter.js";
import { notify } from "./notifications.js";

// Privacy is evaluated before counting, ranking, pagination or returning any candidate.
export function visible(scope, filter = {}) {
  return [
    { $match: { ...filter, ...scope, consentAt: { $type: "date" } } },
    { $lookup: { from: Student.collection.name, localField: "studentId", foreignField: "_id",
      pipeline: [{ $project: { privacy: 1, userId: 1 } }], as: "current" } },
    { $unwind: "$current" },
    { $match: { $expr: { $not: [{ $in: ["$fairId", { $ifNull: ["$current.privacy.hiddenFairs", []] }] }] } } },
  ];
}

export const publicCandidate = {
  _id: 0, id: "$_id", fairId: 1, status: 1, jobId: 1, jobTitle: 1, score: 1,
  matchedSkills: 1, missingSkills: 1, weightsSnapshot: 1, sharedAt: "$consentAt",
  "profile.name": 1, "profile.department": 1, "profile.batch": 1, "profile.semester": 1,
  "profile.skills": 1, "profile.certifications": 1, "profile.bio": 1, "profile.fyp": 1,
  "profile.links": { $cond: ["$current.privacy.showLinks", "$profile.links", "$$REMOVE"] },
  "profile.cgpa": { $cond: ["$current.privacy.showCgpa", "$profile.cgpa", "$$REMOVE"] },
  "scoreBreakdown.skills": 1, "scoreBreakdown.fyp": 1, "scoreBreakdown.certs": 1,
  "scoreBreakdown.cgpa": { $cond: [{ $and: ["$current.privacy.showCgpa",
    { $isNumber: "$profile.cgpa" }] }, "$scoreBreakdown.cgpa", null] },
};

export async function candidate(session, scope, _id) {
  const [row] = await Interaction.aggregate(visible(scope, { _id })).session(session);
  ensure(row, "Candidate not found.", 404);
  return row;
}

export async function move(session, row, status, by) {
  const change = await Interaction.updateOne({ _id: row._id, companyId: row.companyId, status: row.status },
    { $set: { status }, $push: { history: { status, by, at: new Date() } } }, { session });
  ensure(change.modifiedCount, "Candidate status changed.", 409);
  const audience = { role: "recruiter", companyId: row.companyId };
  await notify(session, audience, "candidate.status", "Candidate moved to " + status + ".", row._id);
  if (["shortlisted", "rejected"].includes(status)) {
    await notify(session, { _id: row.current.userId }, "candidate.status",
      status === "shortlisted" ? "Shortlisted." : "Not progressed.", row._id);
  }
}
