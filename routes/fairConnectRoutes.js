import express from "express";
import { noStore, rateLimit } from "../middlewares/api.js";
import { register } from "../controllers/companyController/registration.js";
import recruiter from "./recruiterRoutes.js";
import admin from "./companyRoutes.js";
import shares from "./shareRoutes.js";
import { studentInterviews } from "./interviewRoutes.js";
import { accept } from "../controllers/recruiterController/team.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import inboxRoutes from "./notificationRoutes.js";

const router = express.Router();
router.use(noStore);
router.post("/auth/register/recruiter", rateLimit(10), register);
router.use("/recruiter", recruiter);
router.use("/admin", admin);
router.use("/students/shares", shares);
router.use("/students/interviews", studentInterviews);
router.post("/auth/invites/accept", rateLimit(15), accept);

router.use("/students/notifications", authMiddleware, roleMiddleware("student"), inboxRoutes);
export default router;
