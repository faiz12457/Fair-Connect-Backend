import StudentProfile from "../../models/StudentProfile.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import { validateProfileUpdate } from "../../validators/studentValidator.js";

export default asyncHandler(async (req, res) => {
  const update = validateProfileUpdate(req.body);
  const profile = await StudentProfile.findOneAndUpdate(
    { userId: req.auth.userId },
    { $set: update },
    { new: true, runValidators: true }
  );
  if (!profile) throw new ApiError(404, "Student profile not found.");
  res.json(new ApiResponse(200, { profile }, "Student profile updated successfully"));
});
