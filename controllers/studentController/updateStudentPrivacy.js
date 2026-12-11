import StudentProfile from "../../models/StudentProfile.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import { validatePrivacyUpdate } from "../../validators/studentValidator.js";

export default asyncHandler(async (req, res) => {
  const update = validatePrivacyUpdate(req.body);
  const profile = await StudentProfile.findOneAndUpdate(
    { userId: req.auth.userId },
    { $set: update },
    { new: true, runValidators: true }
  );
  if (!profile) throw new ApiError(404, "Student profile not found.");
  res.json(new ApiResponse(200, { privacy: profile.privacy }, "Student privacy updated successfully"));
});
