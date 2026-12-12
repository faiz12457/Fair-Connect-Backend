import Slot from "../../models/InterviewSlot.js";
import { assigned } from "../../services/fairs.js";
import { checkTime, slotTime } from "../../services/interviews.js";
import { ensure, fields, str, id } from "../../validators/recruiter.js";
import respond from "../../utils/respond.js";
import asyncHandler from "../../utils/asyncHandler.js";

export const slots = asyncHandler(async (req, res) => {
  const query = fields(req.query, ["fairId", "available"]);
  const { fair } = await assigned(req.scope, query.fairId);
  const filter = { ...req.scope, fairId: fair._id };
  if (query.available !== undefined) {
    ensure(query.available === "true");
    ensure(["upcoming", "live"].includes(fair.status) && fair.endsAt > new Date(), "Fair closed.", 409);
    Object.assign(filter, { interviewId: null, startsAt: { $gt: new Date() } });
  }
  respond(res, { slots: await Slot.find(filter, "-__v").sort({ startsAt: 1 }) });
});

export const createSlot = asyncHandler(async (req, res) => {
  const b = fields(req.body, ["fairId", "startsAt", "location"]);
  const { fair } = await assigned(req.scope, b.fairId);
  const startsAt = slotTime(b.startsAt);
  const scope = { ...req.scope, fairId: fair._id };
  await checkTime(scope, startsAt);
  const slot = await Slot.create({ ...scope, startsAt, location: str(b.location ?? "Interview desk", 80) });
  respond(res, { slot: slot.toObject({ versionKey: false }) }, 201);
});

export const editSlot = asyncHandler(async (req, res) => {
  const filter = { ...req.scope, _id: id(req.params.id), offers: 0, interviewId: null };
  let slot;
  if (req.method === "DELETE") {
    slot = await Slot.findOneAndDelete(filter);
  } else {
    const b = fields(req.body, ["startsAt", "location"]);
    ensure(Object.keys(b).length);
    const current = await Slot.findOne(filter);
    ensure(current, "Slot unavailable.", 409);
    const startsAt = b.startsAt === undefined ? current.startsAt : slotTime(b.startsAt);
    await checkTime(current, startsAt);
    const location = b.location === undefined ? current.location : str(b.location, 80);
    slot = await Slot.findOneAndUpdate(filter, { startsAt, location }, { returnDocument: "after" });
  }
  ensure(slot, "Slot unavailable.", 409);
  respond(res, { slot: slot.toObject({ versionKey: false }) });
});
