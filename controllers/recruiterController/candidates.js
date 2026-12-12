import mongoose from "mongoose";
import Interaction, { stages } from "../../models/Interaction.js";
import { departments } from "../../models/Job.js";
import { visible, publicCandidate, candidate, move } from "../../services/candidates.js";
import { ensure, fields, id, str, choice, pageOptions, search } from "../../validators/recruiter.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";

export const list = asyncHandler(async (req, res) => {
  const q = fields(req.query, ["fairId", "status", "department", "skills", "q", "sort", "page", "limit", "jobId"]);
  const { page, limit, skip } = pageOptions(q);
  const filter = {};
  if (q.fairId !== undefined) filter.fairId = id(q.fairId);
  if (q.jobId !== undefined) filter.jobId = id(q.jobId);
  if (q.status !== undefined) filter.status = choice(q.status, stages);
  if (q.department !== undefined) filter["profile.department"] = choice(q.department, departments);
  if (q.skills !== undefined) filter["profile.skills"] = { $all: str(q.skills, 400).split(",").map(v => str(v, 80)) };
  if (q.q !== undefined) {
    const regex = search(q.q);
    filter.$or = [{ "profile.name": regex }, { jobTitle: regex }, { "profile.skills": regex }];
  }
  const sort = choice(q.sort ?? "score", ["score", "recent"]) === "score" ? { score: -1, _id: -1 } : { consentAt: -1, _id: -1 };
  const [result] = await Interaction.aggregate([...visible(req.scope, filter), { $facet: {
    candidates: [{ $sort: sort }, { $skip: skip }, { $limit: limit }, { $project: publicCandidate }],
    count: [{ $count: "total" }],
  } }]);
  respond(res, { candidates: result.candidates, page, limit, total: result.count[0]?.total ?? 0 });
});

export const detail = asyncHandler(async (req, res) => {
  const [row] = await Interaction.aggregate([...visible(req.scope, { _id: id(req.params.id) }),
    { $project: { ...publicCandidate, notes: 1, "history.status": 1, "history.at": 1 } }]);
  ensure(row, "Candidate not found.", 404);
  respond(res, { candidate: row });
});

const from = {
  reviewed: ["pending", "rejected"],
  shortlisted: ["pending", "reviewed"],
  rejected: ["pending", "reviewed", "shortlisted"],
};

export function change(bulk) {
  return asyncHandler(async (req, res) => {
    const body = fields(req.body, bulk ? ["interactionIds", "status"] : ["status"]);
    const status = choice(body.status, Object.keys(from));
    const ids = bulk ? body.interactionIds : [req.params.id];
    ensure(Array.isArray(ids) && ids.length && ids.length <= 100 && new Set(ids).size === ids.length);
    const keys = ids.map(id);
    await mongoose.connection.transaction(async session => {
      for (const key of keys) {
        const row = await candidate(session, req.scope, key);
        ensure(from[status].includes(row.status), "Invalid pipeline transition.", 409);
        await move(session, row, status, req.user._id);
      }
    });
    respond(res, { updated: ids, status });
  });
}

export const note = asyncHandler(async (req, res) => {
  const _id = id(req.params.id);
  const note = { text: str(fields(req.body, ["text"]).text, 2000), by: req.user._id, at: new Date() };
  await mongoose.connection.transaction(async session => {
    await candidate(session, req.scope, _id);
    await Interaction.updateOne({ ...req.scope, _id }, { $push: { notes: note } }, { session });
  });
  respond(res, { note }, 201);
});
