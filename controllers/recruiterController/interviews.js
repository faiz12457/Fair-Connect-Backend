import mongoose from "mongoose";
import Interview from "../../models/Interview.js";
import Slot from "../../models/InterviewSlot.js";
import Fair from "../../models/Fair.js";
import Company from "../../models/Company.js";
import { live } from "../../services/fairs.js";
import { candidate } from "../../services/candidates.js";
import { book, checkTime, release, saveInterview, scopeOf, interviewPipeline } from "../../services/interviews.js";
import { ensure, fields, str, id, choice, pageOptions } from "../../validators/recruiter.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";

function studentScope(req) {
  ensure(req.user.studentId, "Missing student profile.", 403);
  return { universityId: req.user.universityId, studentId: req.user.studentId };
}

export const listInterviews = asyncHandler(async (req, res) => {
  const student = req.user.role === "student";
  const scope = student ? studentScope(req) : req.scope;
  const q = fields(req.query, ["fairId", "status", "limit", "page"]);
  const filter = {};
  if (req.params.id) filter._id = id(req.params.id);
  if (q.fairId !== undefined) filter.fairId = id(q.fairId);
  if (q.status !== undefined) filter.status = q.status === "upcoming" ? { $in: ["invited", "scheduled"] }
    : choice(q.status, ["scheduled", "invited", "completed", "cancelled", "declined"]);
  const { page, skip, limit } = pageOptions(q);
  const interviews = await Interview.aggregate([...interviewPipeline(scope, filter, student),
    { $sort: { startsAt: 1, _id: 1 } }, { $skip: skip }, { $limit: limit }]);
  if (req.params.id) {
    ensure(interviews.length, "Interview not found.", 404);
    return respond(res, { interview: interviews[0] });
  }
  respond(res, { interviews, page, limit });
});

export function invite(action) {
  return asyncHandler(async (req, res) => {
    const keys = ["interactionId", "mode", "message"];
    if (action === "invite") keys.push("slotIds");
    if (action === "schedule") keys.push("slotId");
    if (action === "now") keys.push("notes", "outcome");
    const b = fields(req.body, keys);
    const interactionId = id(b.interactionId);
    const data = await mongoose.connection.transaction(async session => {
      const row = await candidate(session, req.scope, interactionId);
      ensure(row.status === "shortlisted", "Shortlist this candidate first.", 409);
      const iv = new Interview({ ...scopeOf(row), interactionId, studentId: row.studentId,
        mode: choice(b.mode ?? "in-person", ["in-person", "online"]), message: str(b.message ?? "", 1000, 0) });
      if (action === "invite") {
        ensure(Array.isArray(b.slotIds) && b.slotIds.length >= 1 && b.slotIds.length <= 3);
        iv.slotIds = b.slotIds.map(id);
        const filter = { ...scopeOf(row), _id: { $in: iv.slotIds }, interviewId: null };
        const slots = await Slot.find(filter).session(session);
        ensure(slots.length === b.slotIds.length, "Invalid or unavailable slots.", 409);
        for (const slot of slots) await checkTime(row, slot.startsAt, session);
        await Slot.updateMany(filter, { $inc: { offers: 1 } }, { session });
        iv.status = "invited";
      } else if (action === "schedule") {
        await book(session, iv, b.slotId);
      } else {
        const fair = await Fair.findById(row.fairId).session(session);
        ensure(fair && live(fair), "Fair must be live.", 409);
        iv.status = "completed";
        iv.startsAt = new Date();
        iv.isOpen = false;
        iv.notes = str(b.notes ?? "", 2000, 0);
        iv.outcome = str(b.outcome ?? "", 200, 0);
      }
      return saveInterview(session, iv, row, req.user, "interview_" + iv.status);
    });
    respond(res, data, 201);
  });
}

export const updateInterview = asyncHandler(async (req, res) => {
  const student = req.user.role === "student";
  const scope = student ? studentScope(req) : req.scope;
  const b = fields(req.body, student ? ["action", "slotId", "proposal"] : ["action", "slotId", "notes", "outcome"]);
  const action = choice(b.action, student ? ["accept", "decline", "propose"] : ["schedule", "complete", "cancel"]);
  const data = await mongoose.connection.transaction(async session => {
    const iv = await Interview.findOne({ ...scope, _id: id(req.params.id) }).session(session);
    ensure(iv, "Interview not found.", 404);
    ensure(iv.isOpen, "Interview closed.", 409);
    const row = await candidate(session, scopeOf(iv), iv.interactionId);
    ensure(row.studentId.equals(iv.studentId) && row.status === "interview_" + iv.status, "Interview out of date.", 409);
    if (student) ensure(await Company.exists({ _id: iv.companyId, status: "approved" }).session(session),
      "Company unavailable.", 409);
    let stage;
    if (action === "propose") {
      const fair = await Fair.findById(iv.fairId).session(session);
      ensure(fair && ["upcoming", "live"].includes(fair.status) && fair.endsAt > new Date(), "Fair closed.", 409);
      iv.proposal = str(b.proposal, 500);
    } else if (action === "complete") {
      ensure(iv.status === "scheduled" && iv.startsAt <= new Date(), "Interview has not started.", 409);
      iv.status = "completed";
      iv.notes = str(b.notes ?? "", 2000, 0);
      iv.outcome = str(b.outcome ?? "", 200, 0);
      iv.isOpen = false;
      stage = "interview_completed";
    } else {
      await release(session, iv);
      if (["accept", "schedule"].includes(action)) {
        if (student) ensure(iv.status === "invited" && iv.slotIds.some(key => key.equals(id(b.slotId))),
          "Choose an offered slot.", 409);
        await book(session, iv, b.slotId);
        stage = "interview_scheduled";
      } else {
        iv.status = student ? "declined" : "cancelled";
        iv.isOpen = false;
        stage = "shortlisted";
      }
    }
    return saveInterview(session, iv, row, req.user, stage);
  });
  respond(res, data);
});
