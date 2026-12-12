import express from "express";
import { inbox, markRead } from "../controllers/recruiterController/notifications.js";

const router = express.Router();
router.get("/", inbox);
router.patch("/read-all", markRead);
router.patch("/:id/read", markRead);
export default router;
