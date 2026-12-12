import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import { slots, createSlot, editSlot } from "../controllers/recruiterController/slots.js";
import { listInterviews, invite, updateInterview } from "../controllers/recruiterController/interviews.js";

export const studentInterviews = express.Router();
studentInterviews.use(authMiddleware, roleMiddleware("student"));
studentInterviews.get("/", listInterviews);
studentInterviews.route("/:id").get(listInterviews).patch(updateInterview);

const router = express.Router();
router.get("/", listInterviews);
router.route("/slots").get(slots).post(createSlot);
router.route("/slots/:id").patch(editSlot).delete(editSlot);
router.post("/invite", invite("invite"));
router.post("/schedule", invite("schedule"));
router.post("/now", invite("now"));
router.route("/:id").get(listInterviews).patch(updateInterview);
export default router;
