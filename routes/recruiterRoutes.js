import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import approved, { loadCompany } from "../middlewares/requireApprovedCompany.js";
import { companyStatus, resubmit } from "../controllers/companyController/registration.js";
import { profile, listJobs, create, jobAction } from "../controllers/recruiterController/jobs.js";
import { readStall, poster, requestQr } from "../controllers/companyController/stalls.js";
import { list, detail, change, note } from "../controllers/recruiterController/candidates.js";
import interviews from "./interviewRoutes.js";
import { analytics, dashboard, leaderboard } from "../controllers/recruiterController/insights.js";
import pool from "../controllers/recruiterController/pool.js";
import { invite, invitations, team } from "../controllers/recruiterController/team.js";
import inboxRoutes from "./notificationRoutes.js";
import { rateLimit } from "../middlewares/api.js";

const router = express.Router();
router.use(authMiddleware, roleMiddleware("recruiter"), loadCompany);
router.get("/company/status", companyStatus);
router.post("/company/resubmit", resubmit);
router.use(approved);

router.route("/company").get(profile).patch(profile);
router.route("/jobs").get(listJobs).post(create);
router.route("/jobs/:id").get(jobAction("get")).patch(jobAction("update")).delete(jobAction("archive"));
router.patch("/jobs/:id/status", jobAction("status"));
router.get("/stall", readStall);
router.get("/stall/qr", poster);
router.post("/stall/qr/regeneration-requests", requestQr);

router.get("/candidates", list);
router.get("/candidates/:id", detail);
router.patch("/candidates/:id/status", change(false));
router.post("/candidates/bulk-status", change(true));
router.post("/candidates/:id/notes", note);
router.use("/interviews", interviews);

router.get("/dashboard", dashboard);
router.get("/analytics", analytics);
router.get("/live", leaderboard);
router.get("/pool", pool);

router.get("/team", team);
router.get("/team/invitations", invitations);
router.post("/team/invite", rateLimit(20), invite);
router.use("/notifications", inboxRoutes);
export default router;
