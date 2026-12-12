import User from "../models/User.js";
import Notification from "../models/Notification.js";

export async function notify(session, audience, kind, message, resourceId) {
  const filter = { ...audience, status: "active" };
  if (filter.universityId === "uol") {
    // Older UOL accounts predate the university field.
    delete filter.universityId;
    filter.$or = [{ universityId: "uol" }, { universityId: { $exists: false } }];
  }
  const users = await User.find(filter, "_id", { session });
  if (users.length) {
    await Notification.insertMany(users.map(user => ({ userId: user._id, kind, message, resourceId })), { session });
  }
}
