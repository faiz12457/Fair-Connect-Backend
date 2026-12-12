import mongoose from "mongoose";

const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  fairId: { type: mongoose.Schema.Types.ObjectId, ref: "Fair", required: true },
  startsAt: { type: Date, required: true },
  location: String,
  offers: { type: Number, default: 0 },
  interviewId: { type: mongoose.Schema.Types.ObjectId, ref: "Interview", default: null },
}, { timestamps: true });

schema.index({ companyId: 1, fairId: 1, startsAt: 1 }, { unique: true });
export default mongoose.model("InterviewSlot", schema);
