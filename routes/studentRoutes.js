import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import getStudentProfile from "../controllers/studentController/getStudentProfile.js";
import updateStudentProfile from "../controllers/studentController/updateStudentProfile.js";
import completeOnboarding from "../controllers/studentController/completeOnboarding.js";
import updateStudentPrivacy from "../controllers/studentController/updateStudentPrivacy.js";

import resumeUploadMiddleware from "../middlewares/resumeUploadMiddleware.js";
import { uploadStudentResume, getStudentResume } from "../controllers/studentController/studentResume.js";

const router = express.Router();
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.use(authMiddleware, roleMiddleware("student"));
router.get("/me", getStudentProfile);
router.post("/me/resume", resumeUploadMiddleware, uploadStudentResume);
router.get("/me/resume", getStudentResume);
router.patch("/me", updateStudentProfile);
router.post("/me/onboarding", completeOnboarding);
router.patch("/me/privacy", updateStudentPrivacy);

export default router;

