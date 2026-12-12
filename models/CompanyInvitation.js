import mongoose from "mongoose";

const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  email: { type: String, required: true },
  name: { type: String, required: true },
  tokenHash: { type: String, required: true, select: false, unique: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  failedAt: Date,
}, { timestamps: true });

schema.index({ companyId: 1, email: 1 }, { unique: true });
schema.index({ companyId: 1, createdAt: -1 });
export default mongoose.model("CompanyInvitation", schema);
