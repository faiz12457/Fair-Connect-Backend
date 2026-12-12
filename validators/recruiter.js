import mongoose from "mongoose";
import ApiError from "../utils/ApiError.js";

export function ensure(condition, message = "Invalid input.", status = 400) {
  if (!condition) throw new ApiError(status, message);
}

export function fields(input, allowed, required = []) {
  ensure(input && typeof input === "object" && !Array.isArray(input), "Expected a JSON object.");
  ensure(Object.keys(input).every(key => allowed.includes(key)), "Unexpected field.");
  for (const key of required) ensure(Object.hasOwn(input, key), key + " is required.");
  return input;
}

export function str(value, max = 120, min = 1) {
  ensure(typeof value === "string" && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value));
  const result = value.trim();
  ensure(result.length >= min && result.length <= max, "Invalid text length.");
  return result;
}

export function id(value) {
  ensure(typeof value === "string" && /^[a-f\d]{24}$/i.test(value), "Invalid identifier.");
  return new mongoose.Types.ObjectId(value);
}

export function choice(value, allowed) {
  ensure(allowed.includes(value), "Invalid option.");
  return value;
}

export function pageOptions(query) {
  const parse = (value, max) => {
    ensure(typeof value === "string" && /^[1-9]\d*$/.test(value) && Number(value) <= max, "Invalid pagination.");
    return Number(value);
  };
  const page = parse(query.page ?? "1", 100000);
  const limit = parse(query.limit ?? "25", 100);
  return { page, limit, skip: (page - 1) * limit };
}

export function search(value) {
  return new RegExp(str(value, 80).replace(/[.*+?^$()|[\]\\]/g, "\\$&"), "i");
}

const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function workEmail(value) {
  const email = str(value, 254).toLowerCase();
  const [local, host, ...rest] = email.split("@");
  ensure(!rest.length && /^[a-z0-9._%+'-]{1,64}$/.test(local) && domain.test(host) &&
    !/^(gmail|yahoo|hotmail|outlook)\./.test(host), "Enter a valid work email.");
  return email;
}

export function website(value) {
  const input = str(value, 1024);
  const url = /^https?:\/\//i.test(input) ? input : "https://" + input;
  ensure(!/[\s\\]/.test(url) && URL.canParse(url), "Invalid website.");
  const parsed = new URL(url);
  ensure(!parsed.username && !parsed.password && domain.test(parsed.hostname), "Invalid website.");
  return parsed.href;
}
