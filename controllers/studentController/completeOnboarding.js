import StudentProfile from "../../models/StudentProfile.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import { validateProfileUpdate } from "../../validators/studentValidator.js";

export default asyncHandler(async (req, res) => {
  const update = validateProfileUpdate(req.body, { onboarding: true });
  const existing = await StudentProfile.findOne({ userId: req.auth.userId });
  if (!existing) throw new ApiError(404, "Student profile not found.");
  if (existing.onboarded) throw new ApiError(409, "Student onboarding is already complete.");

  // Registration supplies required identity fields. Validate the full merged profile.
  existing.set(update);
  await existing.validate();
  const profile = await StudentProfile.findOneAndUpdate(
    { userId: req.auth.userId, onboarded: false },
    { $set: { ...update, onboarded: true } },
    { new: true, runValidators: true }
  );
  if (!profile) {
    const current = await StudentProfile.findOne({ userId: req.auth.userId });
    if (!current) throw new ApiError(404, "Student profile not found.");
    throw new ApiError(409, "Student onboarding is already complete.");
  }
  res.json(new ApiResponse(200, { profile }, "Student onboarding completed successfully"));
});
