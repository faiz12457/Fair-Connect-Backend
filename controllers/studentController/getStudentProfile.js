import StudentProfile from "../../models/StudentProfile.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";

export default asyncHandler(async (req, res) => {
  const profile = await StudentProfile.findOne({ userId: req.auth.userId });
  if (!profile) throw new ApiError(404, "Student profile not found.");
  res.json(new ApiResponse(200, { profile }, "Student profile retrieved successfully"));
});
