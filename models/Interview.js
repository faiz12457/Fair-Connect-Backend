import mongoose from "mongoose";

const ref = name => ({ type: mongoose.Schema.Types.ObjectId, ref: name, required: true });
const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  fairId: ref("Fair"),
  companyId: ref("Company"),
  studentId: ref("Student"),
  interactionId: ref("Interaction"),
  status: { type: String, enum: ["invited", "scheduled", "completed", "cancelled", "declined"], required: true },
  isOpen: { type: Boolean, default: true },
  mode: { type: String, enum: ["online", "in-person"], default: "in-person" },
  message: String,
  proposal: String,
  slotIds: [ref("InterviewSlot")],
  slotId: { type: mongoose.Schema.Types.ObjectId, ref: "InterviewSlot" },
  startsAt: Date,
  notes: String,
  outcome: String,
}, { timestamps: true });

schema.index({ companyId: 1, fairId: 1, status: 1 });
schema.index({ interactionId: 1 }, { unique: true, partialFilterExpression: { isOpen: true } });
schema.index({ studentId: 1, startsAt: 1 }, { unique: true, partialFilterExpression: { status: "scheduled" } });
export default mongoose.model("Interview", schema);
