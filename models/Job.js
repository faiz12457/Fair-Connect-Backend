import mongoose from "mongoose";

export const departments = ["BSCS", "BSSE", "BSAI", "BSIT", "BSDS"];
export const types = ["Full-time", "Internship", "Part-time", "Trainee"];
export const statuses = ["active", "paused"];
const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  title: { type: String, required: true },
  type: { type: String, enum: types, default: "Full-time" },
  skills: [String],
  minCgpa: { type: Number, min: 0, max: 4, required: true },
  departments: [{ type: String, enum: departments }],
  description: { type: String, required: true, minlength: 30 },
  certifications: [String],
  capacity: { type: Number, min: 1, required: true },
  location: String,
  status: { type: String, enum: statuses, default: "active" },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ companyId: 1, deletedAt: 1, status: 1 });
export default mongoose.model("Job", schema);
