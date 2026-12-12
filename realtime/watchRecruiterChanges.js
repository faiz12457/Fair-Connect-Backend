import { setTimeout as delay } from "node:timers/promises";
import User from "../models/User.js";
import Company from "../models/Company.js";
import Student from "../models/StudentProfile.js";
import Fair from "../models/Fair.js";
import Interaction from "../models/Interaction.js";
import Interview from "../models/Interview.js";
import Slot from "../models/InterviewSlot.js";
import Job from "../models/Job.js";
import Stall from "../models/Stall.js";
import Notification from "../models/Notification.js";
import { visible, publicCandidate } from "../services/candidates.js";

const collections = [User, Company, Student, Fair, Interaction, Interview, Slot, Job, Stall, Notification];
// Keep the resume token intact. Only routing metadata leaves this pipeline.
const pipeline = [
  { $match: { "ns.coll": { $in: collections.map(model => model.collection.name) },
    operationType: { $in: ["insert", "update", "replace", "delete"] } } },
  { $project: { operationType: 1, "ns.coll": 1, "documentKey._id": 1,
    "fullDocument.universityId": 1, "fullDocument.companyId": 1, "fullDocument.fairId": 1,
    "fullDocument.userId": 1, "fullDocument.status": 1, "fullDocument.interactionId": 1 } },
];

async function dispatch(change, { publish, occupied }) {
  const collection = change.ns.coll;
  const id = change.documentKey._id;
  const created = change.operationType === "insert";
  const doc = change.fullDocument;

  // Membership or token changes immediately recheck all tabs for this account.
  if (collection === User.collection.name) return publish("user:" + id);
  if (collection === Company.collection.name) return publish("company:" + id, "company.updated", { id });
  if (collection === Student.collection.name) {
    if (created) return;
    // Removing visibility must also clear a previously displayed profile.
    const shares = await Interaction.find({ studentId: id, consentAt: { $type: "date" } }, "companyId fairId").lean();
    for (const row of shares) await publish("company:" + row.companyId, "candidates.changed", { fairId: row.fairId });
    return;
  }
  if (!doc) return;
  if (collection === Fair.collection.name) {
    return publish("university:" + doc.universityId, "fair.status_changed", { fairId: id, status: doc.status });
  }
  if (collection === Notification.collection.name) {
    return publish("user:" + doc.userId, created ? "notification.created" : "notification.read", { id });
  }

  const { companyId, universityId, fairId } = doc;
  const room = "company:" + companyId;
  if (!companyId || !occupied(room)) return;
  if (collection === Interaction.collection.name) {
    const [candidate] = await Interaction.aggregate([
      ...visible({ companyId, universityId }, { _id: id, fairId }),
      { $project: publicCandidate },
    ]);
    if (candidate) await publish(room, created ? "interaction.created" : "interaction.updated", candidate);
    return;
  }
  if (collection === Interview.collection.name) {
    const [row] = await Interaction.aggregate([
      ...visible({ companyId, universityId }, { _id: doc.interactionId, fairId }), { $project: { _id: 1 } },
    ]);
    if (row) await publish(room, "interview.updated", { id, fairId, interactionId: row._id, status: doc.status });
    return;
  }
  if (collection === Slot.collection.name) return publish(room, "slot.updated", { id, fairId });
  if (collection === Stall.collection.name) return publish(room, "stall.updated", { id, fairId });
  if (collection === Job.collection.name) return publish(room, "job.updated", { id });
}

// A database stream sees committed writes only, including changes made by other API processes.
export async function watchRecruiterChanges(db, events) {
  let stream;
  let stopped = false;
  async function open() {
    stream = db.watch(pipeline, { fullDocument: "updateLookup", maxAwaitTimeMS: 1000 });
    // Establish the cursor before accepting handshakes, so the initial REST fetch has no gap.
    const first = await stream.tryNext();
    if (first) await dispatch(first, events);
    events.availability(true);
  }

  // Keep HTTP available during a stream outage and reject socket operations until restored.
  try {
    await open();
  } catch {
    events.availability(false);
    await stream?.close().catch(() => {});
    stream = null;
  }

  async function consume() {
    while (!stopped) {
      try {
        if (!stream) await open();
        if (stopped) return;
        for await (const change of stream) await dispatch(change, events);
      } catch {
        if (!stopped) console.error("Live update stream interrupted. Reconnecting.");
      }
      if (stopped) return;
      events.availability(false);
      await stream?.close().catch(() => {});
      stream = null;
      await delay(2000);
    }
  }
  const running = consume();
  return async () => {
    if (stopped) return;
    stopped = true;
    await stream?.close().catch(() => {});
    await running;
  };
}
