import Fair from "../models/Fair.js";
import Slot from "../models/InterviewSlot.js";
import Interaction from "../models/Interaction.js";
import { ensure, id, str } from "../validators/recruiter.js";
import { visible, move } from "./candidates.js";
import { notify } from "./notifications.js";

export function slotTime(value) {
  const date = new Date(str(value, 40));
  ensure(Number.isFinite(+date) && /(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(value) && +date % 900000 === 0,
    "Provide a timestamp on a 15-minute boundary with timezone.");
  return date;
}

export async function checkTime(scope, startsAt, session) {
  const fair = await Fair.findOne({ _id: scope.fairId, universityId: scope.universityId }).session(session);
  ensure(fair && ["upcoming", "live"].includes(fair.status) && startsAt > new Date() &&
    startsAt >= fair.startsAt && +startsAt + 900000 <= +fair.endsAt, "Slot outside available fair hours.", 409);
}

export function scopeOf(iv) {
  return { companyId: iv.companyId, universityId: iv.universityId, fairId: iv.fairId };
}

export async function release(session, iv) {
  if (iv.status === "invited") {
    await Slot.updateMany({ ...scopeOf(iv), _id: { $in: iv.slotIds } }, { $inc: { offers: -1 } }, { session });
  }
  if (iv.slotId) {
    await Slot.updateOne({ ...scopeOf(iv), _id: iv.slotId, interviewId: iv._id }, { interviewId: null }, { session });
  }
}

export async function book(session, iv, slotId) {
  const slot = await Slot.findOneAndUpdate({ ...scopeOf(iv), _id: id(slotId), interviewId: null },
    { interviewId: iv._id }, { session });
  ensure(slot, "Slot unavailable.", 409);
  await checkTime(iv, slot.startsAt, session);
  iv.slotId = slot._id;
  iv.slotIds = [slot._id];
  iv.startsAt = slot.startsAt;
  iv.status = "scheduled";
  iv.proposal = undefined;
}

export async function saveInterview(session, iv, row, actor, stage) {
  await iv.save({ session });
  if (stage && stage !== row.status) await move(session, row, stage, actor._id);
  const audience = actor.role === "student" ? { companyId: iv.companyId, role: "recruiter" } : { _id: row.current.userId };
  const event = !stage && iv.proposal ? "proposed" : iv.status;
  await notify(session, audience, "interview." + event, "Interview update (" + event + ").", iv._id);
  return { id: iv.id, status: iv.status };
}

export function interviewPipeline(scope, filter, student = false) {
  const pipeline = [{ $match: { ...filter, ...scope } }];
  if (!student) {
    pipeline.push({ $lookup: { from: Interaction.collection.name, localField: "interactionId", foreignField: "_id",
      pipeline: [...visible(scope), { $project: { name: "$profile.name" } }], as: "candidate" } },
    { $unwind: "$candidate" });
  }
  pipeline.push({ $lookup: { from: Slot.collection.name, localField: "slotIds", foreignField: "_id",
    let: { company: "$companyId", fair: "$fairId", current: "$_id" },
    pipeline: [
      { $match: { $expr: { $and: [{ $eq: ["$companyId", "$$company"] }, { $eq: ["$fairId", "$$fair"] }] } } },
      { $project: { location: 1, startsAt: 1, available: { $and: [{ $gt: ["$startsAt", "$$NOW"] },
        { $in: ["$interviewId", [null, "$$current"]] }] } } },
    ], as: "slots" } },
  { $project: { fairId: 1, companyId: 1, interactionId: 1, slots: 1, slotId: 1, status: 1,
    startsAt: 1, mode: 1, message: 1, proposal: 1, createdAt: 1,
    ...(!student && { name: "$candidate.name", notes: 1, outcome: 1 }) } });
  return pipeline;
}
