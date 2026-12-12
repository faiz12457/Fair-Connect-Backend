import mongoose from "mongoose";

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, required: true },
  message: { type: String, required: true },
  resourceId: mongoose.Schema.Types.ObjectId,
  readAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ userId: 1, createdAt: -1 });
export default mongoose.model("Notification", schema);
