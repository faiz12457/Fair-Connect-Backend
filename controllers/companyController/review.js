import mongoose from "mongoose";
import Company, { companyStatuses } from "../../models/Company.js";
import AuditLog from "../../models/AuditLog.js";
import User from "../../models/User.js";
import { notify } from "../../services/notifications.js";
import { ensure, fields, str, id, choice, pageOptions, search } from "../../validators/recruiter.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";

export const list = asyncHandler(async (req, res) => {
  const query = fields(req.query, ["page", "limit", "q", "status"]);
  const { page, limit, skip } = pageOptions(query);
  const filter = filterUniversity(req);
  if (query.status !== undefined) filter.status = choice(query.status, companyStatuses);
  if (query.q !== undefined) {
    const regex = search(query.q);
    const ids = await User.distinct("companyId", { ...filterUniversity(req), role: "recruiter",
      $or: [{ name: regex }, { email: regex }] });
    filter.$or = [{ name: regex }, { _id: { $in: ids } }];
  }
  const companies = await Company.find(filter, "-__v").sort({ submittedAt: -1, _id: 1 }).skip(skip).limit(limit);
  respond(res, { companies, page, limit, total: await Company.countDocuments(filter) });
});

function filterUniversity(req) {
  return { universityId: req.user.universityId };
}

export const details = asyncHandler(async (req, res) => {
  const company = await Company.findOne({ ...filterUniversity(req), _id: id(req.params.id) }, "-__v");
  ensure(company, "Company not found.", 404);
  const recruiters = await User.find({ ...filterUniversity(req), companyId: company._id, role: "recruiter" },
    "name email title emailVerified status");
  respond(res, { company, recruiters });
});

export function review(status) {
  return asyncHandler(async (req, res) => {
    const rejecting = status === "rejected";
    fields(req.body ?? {}, rejecting ? ["reason"] : []);
    const reason = rejecting ? str(req.body?.reason, 1000, 5) : undefined;
    const companyId = id(req.params.id);
    const actorId = req.user._id;
    const company = await mongoose.connection.transaction(async session => {
      const result = await Company.findOneAndUpdate({ ...filterUniversity(req), _id: companyId,
        status: "pending", ownerId: { $ne: actorId } },
      { $set: { status, reviewedBy: actorId, reviewedAt: new Date(), rejectReason: reason } },
      { session, returnDocument: "after", projection: "-__v" });
      ensure(result, "No eligible pending application.", 409);
      const action = "company." + status;
      await AuditLog.create([{ actorId, action, companyId, reason }], { session });
      await notify(session, { companyId, role: "recruiter" }, action,
        "Company " + status + (reason ? ". " + reason : "."), companyId);
      return result;
    });
    respond(res, { company });
  });
}
