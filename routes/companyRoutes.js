import express from "express";
import inboxRoutes from "./notificationRoutes.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import { list, details, review } from "../controllers/companyController/review.js";
import { createFair, transition, manage, listFairs, listStalls } from "../controllers/companyController/stalls.js";

const router = express.Router();
router.use(authMiddleware, roleMiddleware("admin"));
router.use("/notifications", inboxRoutes);
router.get("/companies", list);
router.get("/companies/:id", details);
router.patch("/companies/:id/approve", review("approved"));
router.patch("/companies/:id/reject", review("rejected"));

router.get("/fairs", listFairs);
router.get("/fairs/:id/stalls", listStalls);
router.post("/fairs", createFair);
router.patch("/fairs/:id/status", transition);
router.post("/fairs/:id/stalls", manage("assigned"));
router.post("/stalls/:id/qr", manage("generated"));
router.delete("/stalls/:id/qr", manage("revoked"));
export default router;
