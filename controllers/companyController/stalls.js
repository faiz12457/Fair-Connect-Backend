import mongoose from "mongoose";
import Company from "../../models/Company.js";
import Fair, { defaultWeights } from "../../models/Fair.js";
import Stall from "../../models/Stall.js";
import AuditLog from "../../models/AuditLog.js";
import { token, digest, frontendUrl } from "../../services/accounts.js";
import { notify } from "../../services/notifications.js";
import { assigned, qrCode } from "../../services/fairs.js";
import { ensure, fields, str, id, choice, pageOptions } from "../../validators/recruiter.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";

export const createFair = asyncHandler(async (req, res) => {
  const b = fields(req.body, ["name", "venue", "startsAt", "endsAt", "weights"]);
  const startsAt = new Date(str(b.startsAt));
  const endsAt = new Date(str(b.endsAt));
  ensure(startsAt < endsAt && endsAt > new Date(), "Invalid fair window.");
  const weights = b.weights === undefined ? defaultWeights : fields(b.weights, Object.keys(defaultWeights), Object.keys(defaultWeights));
  ensure(Object.values(weights).every(w => Number.isInteger(w) && w >= 0) &&
    Object.values(weights).reduce((sum, w) => sum + w, 0) === 100, "Weights must total 100.");
  const fair = await Fair.create({ universityId: req.user.universityId, name: str(b.name), venue: str(b.venue),
    startsAt, endsAt, weights });
  respond(res, { fair: fair.toObject({ versionKey: false }) }, 201);
});

export const transition = asyncHandler(async (req, res) => {
  const status = choice(fields(req.body, ["status"]).status, ["live", "ended", "archived"]);
  const from = { live: "upcoming", ended: "live", archived: "ended" }[status];
  const filter = { universityId: req.user.universityId, _id: id(req.params.id), status: from };
  if (status === "live") Object.assign(filter, { startsAt: { $lte: new Date() }, endsAt: { $gt: new Date() } });
  const changes = status === "ended" ? { status, closedAt: new Date() } : { status };
  const fair = await Fair.findOneAndUpdate(filter, changes, { returnDocument: "after", projection: "-__v" });
  ensure(fair, "Invalid fair transition or time.", 409);
  respond(res, { fair });
});

function checkFair(fair) {
  ensure(fair && ["upcoming", "live"].includes(fair.status) && fair.endsAt > new Date(), "Fair closed.", 409);
}

export function manage(action) {
  return asyncHandler(async (req, res) => {
    const universityId = req.user.universityId;
    const resource = id(req.params.id);
    const stall = await mongoose.connection.transaction(async session => {
      let record;
      if (action === "assigned") {
        const b = fields(req.body, ["number", "zone", "companyId"]);
        const companyId = id(b.companyId);
        checkFair(await Fair.findOne({ _id: resource, universityId }).session(session));
        ensure(await Company.exists({ _id: companyId, universityId, status: "approved" }).session(session),
          "Approved company required.", 409);
        [record] = await Stall.create([{ universityId, fairId: resource, companyId,
          number: str(b.number, 30), zone: str(b.zone ?? "", 80, 0) }], { session });
      } else {
        fields(req.body ?? {}, []);
        record = await Stall.findOne({ _id: resource, universityId }).session(session);
        ensure(record, "Stall not found.", 404);
        checkFair(await Fair.findById(record.fairId).session(session));
        record.requestedAt = undefined;
        if (action === "generated") {
          record.nonce = token();
          record.tokenHash = digest(qrCode(record.nonce));
          record.qrStatus = "active";
          record.generatedAt = new Date();
          record.revokedAt = undefined;
        } else {
          ensure(record.qrStatus === "active", "QR not active.", 409);
          record.qrStatus = "revoked";
          record.revokedAt = new Date();
        }
        await record.save({ session });
      }
      const companyId = record.companyId;
      await AuditLog.create([{ actorId: req.user._id, companyId, action: "stall." + action }], { session });
      await notify(session, { role: "recruiter", companyId }, "stall." + action,
        action === "assigned" ? "Stall assigned." : "Stall QR " + action + ".", record._id);
      return { id: record.id, number: record.number, qrStatus: record.qrStatus };
    });
    respond(res, { stall }, action === "assigned" ? 201 : 200);
  });
}

export const readStall = asyncHandler(async (req, res) => {
  const { fairId } = fields(req.query, ["fairId"]);
  respond(res, await assigned(req.scope, fairId));
});

export const poster = asyncHandler(async (req, res) => {
  const { fair, stall } = await assigned(req.scope, fields(req.query, ["fairId"]).fairId);
  checkFair(fair);
  const active = await Stall.findOne({ ...req.scope, _id: stall._id, qrStatus: "active" }, "+nonce +tokenHash");
  ensure(active?.nonce && digest(qrCode(active.nonce)) === active.tokenHash, "No active QR.", 404);
  const url = frontendUrl("/c/" + stall.companyId + "/" + fair.id + "?t=" + qrCode(active.nonce));
  respond(res, { url, number: stall.number, expiresAt: fair.endsAt });
});

export const requestQr = asyncHandler(async (req, res) => {
  const { fair, stall } = await assigned(req.scope, fields(req.body ?? {}, ["fairId"]).fairId);
  checkFair(fair);
  await mongoose.connection.transaction(async session => {
    const changed = await Stall.updateOne({ ...req.scope, _id: stall._id, requestedAt: null },
      { requestedAt: new Date() }, { session });
    ensure(changed.modifiedCount, "Request already pending.", 409);
    await notify(session, { role: "admin", universityId: fair.universityId },
      "stall.requested", "QR regeneration requested.", stall._id);
  });
  respond(res, { status: "requested" }, 202);
});
export const listFairs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageOptions(fields(req.query, ["page", "limit"]));
  const fairs = await Fair.find({ universityId: req.user.universityId }, "-__v")
    .sort({ startsAt: -1, _id: 1 }).skip(skip).limit(limit);
  respond(res, { fairs, page, limit });
});

export const listStalls = asyncHandler(async (req, res) => {
  const q = fields(req.query, ["page", "limit", "requested"]);
  const { page, limit, skip } = pageOptions(q);
  const filter = { universityId: req.user.universityId, fairId: id(req.params.id) };
  if (q.requested !== undefined) {
    ensure(q.requested === "true");
    filter.requestedAt = { $ne: null };
  }
  const stalls = await Stall.find(filter, "-__v").sort({ number: 1 }).skip(skip).limit(limit);
  respond(res, { stalls, page, limit });
});
