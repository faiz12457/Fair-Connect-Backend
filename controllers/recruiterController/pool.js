import Student from "../../models/StudentProfile.js";
import User from "../../models/User.js";
import Job from "../../models/Job.js";
import { currentFair } from "../../services/fairs.js";
import { bestMatch } from "../../services/matchingService.js";
import { fields, ensure } from "../../validators/recruiter.js";
import respond from "../../utils/respond.js";
import asyncHandler from "../../utils/asyncHandler.js";

function increment(map, name) {
  map.set(name, (map.get(name) ?? 0) + 1);
}

const suppress = n => n > 0 && n < 5 ? null : n;
const groups = map => [...map].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1])
  .slice(0, 50).map(([name, count]) => ({ name, count }));

export default asyncHandler(async (req, res) => {
  const fair = await currentFair(req.scope.universityId, fields(req.query, ["fairId"]).fairId);
  ensure(fair, "No current fair.", 404);
  const jobs = await Job.find({ ...req.scope, status: "active", deletedAt: null }).lean();
  const eligible = { role: "student", status: "active", emailVerified: true };
  // Students registered before universityId was added belong to the original UOL deployment.
  if (fair.universityId === "uol") eligible.$or = [{ universityId: "uol" }, { universityId: { $exists: false } }];
  else eligible.universityId = fair.universityId;

  const cursor = Student.aggregate([
    { $match: { onboarded: true, "privacy.hiddenFairs": { $ne: fair._id } } },
    { $lookup: { from: User.collection.name, localField: "userId", foreignField: "_id",
      pipeline: [{ $match: eligible }, { $project: { _id: 1 } }], as: "account" } },
    { $match: { "account.0": { $exists: true } } },
    { $project: { _id: 0, department: 1, skills: 1, cgpa: 1, show: "$privacy.showCgpa",
      certifications: 1, "fyp.title": 1, "fyp.stack": 1, "fyp.abstract": 1 } },
  ]).cursor({ batchSize: 200 });

  let total = 0, fit = 0;
  const depts = new Map(), bands = new Map(), skills = new Map(), certs = new Map();
  for await (const student of cursor) {
    total++;
    increment(depts, student.department);
    for (const skill of new Set(student.skills)) increment(skills, skill);
    for (const cert of new Set(student.certifications)) increment(certs, cert);
    const g = student.cgpa;
    if (student.show) increment(bands, g < 2.5 ? "<2.5" : g < 3 ? "2.5-2.99" : g < 3.5 ? "3.0-3.49" : "3.5+");
    if (bestMatch(student, jobs, fair.weights).score >= 70) fit++;
  }
  respond(res, { total: suppress(total), potentialMatches: suppress(fit), byDepartment: groups(depts),
    cgpaBands: groups(bands), skills: groups(skills), certifications: groups(certs) });
});
