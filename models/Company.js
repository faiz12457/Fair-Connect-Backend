import mongoose from "mongoose";

export const companyStatuses = ["pending", "approved", "rejected", "suspended"];
const schema = new mongoose.Schema({
  universityId: { type: String, required: true, immutable: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  name: { type: String, required: true },
  normalizedName: { type: String, required: true },
  industry: { type: String, required: true },
  city: { type: String, required: true },
  website: String,
  about: { type: String, default: "" },
  size: String,
  color: { type: String, default: "#2563EB" },
  perks: [String],
  status: { type: String, enum: companyStatuses, default: "pending" },
  rejectReason: String,
  submittedAt: { type: Date, default: Date.now },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

schema.index({ universityId: 1, normalizedName: 1 }, { unique: true });
schema.index({ universityId: 1, status: 1, submittedAt: -1 });
export default mongoose.model("Company", schema);
