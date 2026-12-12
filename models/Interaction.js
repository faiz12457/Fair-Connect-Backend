import mongoose from "mongoose";

export const stages = ["pending", "reviewed", "shortlisted", "rejected",
  "interview_invited", "interview_scheduled", "interview_completed"];
const ref = name => ({ type: mongoose.Schema.Types.ObjectId, ref: name, required: true });
const components = { skills: Number, cgpa: Number, fyp: Number, certs: Number };
const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  fairId: ref("Fair"),
  companyId: ref("Company"),
  studentId: ref("Student"),
  consentAt: { type: Date, required: true, immutable: true },
  profile: {
    name: String, department: String, batch: String, semester: Number, bio: String,
    skills: [String], certifications: [String], cgpa: Number,
    links: { github: String, linkedin: String, portfolio: String },
    fyp: { title: String, abstract: String, stack: [String], supervisor: String },
  },
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },
  jobTitle: String,
  score: { type: Number, min: 0, max: 99, required: true },
  scoreBreakdown: components,
  weightsSnapshot: components,
  matchedSkills: [String],
  missingSkills: [String],
  status: { type: String, enum: stages, default: "pending" },
  history: [{ _id: false, status: String, at: Date, by: ref("User") }],
  notes: [{ text: String, at: Date, by: ref("User") }],
}, { timestamps: true });

schema.index({ studentId: 1, fairId: 1 });
schema.index({ fairId: 1, companyId: 1, studentId: 1 }, { unique: true });
schema.index({ companyId: 1, fairId: 1, status: 1, score: -1 });
schema.index({ companyId: 1, fairId: 1, consentAt: -1 });
export default mongoose.model("Interaction", schema);
