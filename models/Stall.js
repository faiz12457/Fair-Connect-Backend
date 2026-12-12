import mongoose from "mongoose";

const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  fairId: { type: mongoose.Schema.Types.ObjectId, ref: "Fair", required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  number: { type: String, required: true },
  zone: String,
  qrStatus: { type: String, enum: ["none", "active", "revoked"], default: "none" },
  nonce: { type: String, select: false },
  tokenHash: { type: String, select: false },
  requestedAt: Date,
  generatedAt: Date,
  revokedAt: Date,
  shareCount: { type: Number, default: 0 },
}, { timestamps: true });

schema.index({ fairId: 1, number: 1 }, { unique: true });
schema.index({ companyId: 1, fairId: 1 }, { unique: true });
schema.index({ tokenHash: 1 }, { unique: true, sparse: true });
export default mongoose.model("Stall", schema);
