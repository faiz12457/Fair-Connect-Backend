import mongoose from "mongoose";

export const defaultWeights = { skills: 40, cgpa: 20, fyp: 25, certs: 15 };
const schema = new mongoose.Schema({
  universityId: { type: String, required: true },
  name: { type: String, required: true },
  venue: String,
  startsAt: { type: Date, required: true },
  closedAt: Date,
  endsAt: { type: Date, required: true },
  status: { type: String, enum: ["upcoming", "live", "ended", "archived"], default: "upcoming" },
  weights: Object.fromEntries(Object.entries(defaultWeights).map(([key, value]) =>
    [key, { type: Number, min: 0, max: 100, default: value }])),
}, { timestamps: true });

schema.index({ universityId: 1, status: 1, startsAt: 1 });
schema.index({ universityId: 1 }, { unique: true, partialFilterExpression: { status: "live" } });
export default mongoose.model("Fair", schema);
