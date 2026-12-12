import { createHmac } from "node:crypto";
import Fair from "../models/Fair.js";
import Stall from "../models/Stall.js";
import { ensure, id } from "../validators/recruiter.js";

export function qrCode(nonce) {
  const key = process.env.STALL_QR_KEY;
  ensure(key && Buffer.byteLength(key) >= 32, "QR signing is not configured.", 503);
  return createHmac("sha256", key).update(nonce).digest("hex");
}

export function live(fair) {
  return fair.status === "live" && fair.startsAt <= new Date() && fair.endsAt > new Date();
}

export async function currentFair(universityId, fairId) {
  if (fairId !== undefined) {
    const fair = await Fair.findOne({ universityId, _id: id(fairId) }, "-__v");
    ensure(fair, "Fair not found.", 404);
    return fair;
  }
  for (const status of ["live", "upcoming", "ended"]) {
    const fair = await Fair.findOne({ universityId, status }, "-__v").sort({ startsAt: status === "ended" ? -1 : 1 });
    if (fair) return fair;
  }
  return null;
}

export async function assigned(scope, fairId) {
  const fair = await currentFair(scope.universityId, fairId);
  ensure(fair, "No current fair.", 404);
  const stall = await Stall.findOne({ ...scope, fairId: fair._id }, "-__v");
  ensure(stall, "No assigned stall.", 404);
  return { fair, stall };
}
