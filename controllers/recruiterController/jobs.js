import Company from "../../models/Company.js";
import Job, { departments, types, statuses } from "../../models/Job.js";
import { ensure, fields, str, id, choice, website } from "../../validators/recruiter.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";

function list(values, min = 0) {
  ensure(Array.isArray(values) && values.length >= min && values.length <= 50);
  return [...new Set(values.map(value => str(value, 80)))];
}

function validate(body, validators, required) {
  fields(body, Object.keys(validators), required);
  ensure(Object.keys(body).length, "Provide fields to update.");
  return Object.fromEntries(Object.entries(body).map(([key, value]) => [key, validators[key](value)]));
}

const profileFields = {
  industry: v => str(v), city: v => str(v), website: v => v === "" ? "" : website(v),
  about: v => str(v, 5000, 40), perks: list,
  size: v => choice(v, ["1–50", "50–200", "200–500", "500–1,000", "1,000–5,000", "5,000+"]),
  color: v => {
    ensure(typeof v === "string" && /^#[a-f0-9]{6}$/i.test(v));
    return v;
  },
};

export const profile = asyncHandler(async (req, res) => {
  const company = req.method === "GET" ? req.company : await Company.findOneAndUpdate(
    { _id: req.company._id, status: "approved" }, { $set: validate(req.body, profileFields) },
    { returnDocument: "after", runValidators: true });
  ensure(company, "Company unavailable.", 403);
  const { _id, name, industry, city, website, size, perks, color, about, status } = company;
  respond(res, { company: { id: _id, name, industry, city, website, size, perks, color, about, status } });
});

const jobFields = {
  title: v => str(v), type: v => choice(v, types), skills: v => list(v, 1),
  departments: v => list(v, 1).map(d => choice(d, departments)),
  certifications: list, description: v => str(v, 10000, 30), location: v => str(v, 150, 0),
  status: v => choice(v, statuses),
  minCgpa(v) {
    ensure(Number.isFinite(v) && v >= 0 && v <= 4, "Invalid CGPA.");
    return v;
  },
  capacity(v) {
    ensure(Number.isSafeInteger(v) && v >= 1, "Invalid capacity.");
    return v;
  },
};

export const create = asyncHandler(async (req, res) => {
  const data = validate(req.body, jobFields, ["title", "skills", "departments", "minCgpa", "capacity", "description"]);
  const job = await Job.create({ ...data, ...req.scope });
  respond(res, { job: job.toObject({ versionKey: false }) }, 201);
});

export const listJobs = asyncHandler(async (req, res) => {
  const { status } = fields(req.query, ["status"]);
  const filter = { ...req.scope, deletedAt: null };
  if (status !== undefined) filter.status = choice(status, statuses);
  respond(res, { jobs: await Job.find(filter, "-__v").sort({ createdAt: -1 }) });
});

export function jobAction(action) {
  return asyncHandler(async (req, res) => {
    const filter = { ...req.scope, _id: id(req.params.id), deletedAt: null };
    let job;
    if (action === "get") job = await Job.findOne(filter, "-__v");
    else {
      const changes = action === "archive" ? { deletedAt: new Date(), status: "paused" }
        : validate(req.body, action === "status" ? { status: jobFields.status } : jobFields);
      job = await Job.findOneAndUpdate(filter, { $set: changes },
        { returnDocument: "after", runValidators: true, projection: "-__v" });
    }
    ensure(job, "Job not found.", 404);
    respond(res, { job });
  });
}
