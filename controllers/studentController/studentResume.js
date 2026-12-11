import StudentProfile from "../../models/StudentProfile.js";
import { resumeStorage } from "../../fileUploads/cloudnary.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";

async function cleanup(resume) {
  if (resume?.provider !== "cloudinary" || resume.type !== "authenticated" ||
      resume.resourceType !== "raw" || !resume.publicId?.startsWith("student-resumes/")) return;
  try {
    await resumeStorage.remove(resume.publicId);
  } catch {
    // Do not fail a saved profile update or expose provider credentials.
    console.error("Cloudinary resume cleanup failed; orphaned asset requires cleanup.");
  }
}

export const uploadStudentResume = asyncHandler(async (req, res) => {
  const existing = await StudentProfile.findOne({ userId: req.auth.userId });
  if (!existing) throw new ApiError(404, "Student profile not found.");
  let uploaded;
  try {
    uploaded = await resumeStorage.upload(req.file.buffer);
  } catch {
    throw new ApiError(502, "Resume upload failed. Please try again.");
  }
  const resume = {
    provider: "cloudinary", publicId: uploaded.public_id, url: uploaded.secure_url,
    resourceType: "raw", type: "authenticated", mimeType: "application/pdf",
    originalName: req.file.originalname, size: req.file.size, uploadedAt: new Date(),
  };
  let profile;
  try {
    // Compare the previous value so competing uploads cannot delete each other's assets.
    profile = await StudentProfile.findOneAndUpdate(
      { userId: req.auth.userId, resume: existing.resume ?? null },
      { $set: { resume } },
      { new: true, runValidators: true }
    );
  } catch (error) {
    // A network error can arrive after MongoDB committed the write.
    // Delete only when a follow-up read confirms this asset is not referenced.
    try {
      const current = await StudentProfile.findOne({ userId: req.auth.userId });
      if (current?.resume?.publicId !== resume.publicId) await cleanup(resume);
    } catch {
      console.error("Resume save outcome unknown; asset retained for reconciliation.");
    }
    throw error;
  }
  if (!profile) {
    await cleanup(resume);
    throw new ApiError(409, "Profile changed during upload. Please retry.");
  }
  await cleanup(existing.resume);
  res.json(new ApiResponse(200, { resume: profile.resume, download: resumeStorage.download(resume.publicId) },
    "Student resume uploaded successfully"));
});

export const getStudentResume = asyncHandler(async (req, res) => {
  const profile = await StudentProfile.findOne({ userId: req.auth.userId });
  if (!profile) throw new ApiError(404, "Student profile not found.");
  if (profile.resume?.provider !== "cloudinary" || !profile.resume.publicId) {
    throw new ApiError(404, "Student resume not found.");
  }
  res.json(new ApiResponse(200, { resume: profile.resume, download: resumeStorage.download(profile.resume.publicId) },
    "Student resume retrieved successfully"));
});

