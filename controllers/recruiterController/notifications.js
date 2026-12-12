import Notification from "../../models/Notification.js";
import { ensure, fields, id, pageOptions } from "../../validators/recruiter.js";
import respond from "../../utils/respond.js";
import asyncHandler from "../../utils/asyncHandler.js";

export const inbox = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageOptions(fields(req.query, ["page", "limit"]));
  const filter = { userId: req.user._id };
  const notifications = await Notification.find(filter, "kind message resourceId createdAt readAt")
    .sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit);
  const unread = await Notification.countDocuments({ ...filter, readAt: null });
  respond(res, { notifications, unread, page, limit });
});

export const markRead = asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id };
  fields(req.body ?? {}, []);
  if (req.params.id) {
    filter._id = id(req.params.id);
    ensure(await Notification.exists(filter), "Notification not found.", 404);
  }
  const changed = await Notification.updateMany({ ...filter, readAt: null }, { readAt: new Date() });
  respond(res, { updated: changed.modifiedCount });
});
