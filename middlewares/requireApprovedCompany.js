import Company from "../models/Company.js";
import asyncHandler from "../utils/asyncHandler.js";
import { ensure } from "../validators/recruiter.js";

export async function companyFor(user) {
  ensure(user.companyId, "Company required.", 403);
  const company = await Company.findOne({ _id: user.companyId, universityId: user.universityId });
  ensure(company, "Company unavailable.", 403);
  return company;
}

export function checkApproved(company) {
  ensure(company.status === "approved", "Approved company required.", 403);
}

export const loadCompany = asyncHandler(async (req, res, next) => {
  req.company = await companyFor(req.user);
  req.scope = { companyId: req.company._id, universityId: req.company.universityId };
  next();
});

export default function requireApprovedCompany(req, res, next) {
  checkApproved(req.company);
  next();
}
