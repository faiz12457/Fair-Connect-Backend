import mongoose from "mongoose";

const schema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  reason: String,
}, { timestamps: true });

schema.index({ companyId: 1, createdAt: -1 });
export default mongoose.model("AuditLog", schema);
