import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { ensure } from "../validators/recruiter.js";

export const token = () => crypto.randomBytes(32).toString("hex");
export const digest = value => crypto.createHash("sha256").update(value).digest("hex");

export function hashPassword(value) {
  ensure(typeof value === "string" && value.length >= 8 && Buffer.byteLength(value) <= 72,
    "Use at least 8 characters and at most 72 UTF-8 bytes.");
  const rounds = Number(process.env.BCRYPT_SALT_ROUNDS ?? 12);
  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 31) throw new Error("Invalid bcrypt configuration.");
  return bcrypt.hash(value, rounds);
}

export function frontendUrl(path) {
  const base = new URL(process.env.FRONTEND_URL);
  if (!["https:", "http:"].includes(base.protocol)) throw new Error("Invalid frontend URL.");
  return new URL(path, base).href;
}
