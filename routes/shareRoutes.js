import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import { scan } from "../controllers/studentController/share.js";

const router = express.Router();
router.use(authMiddleware, roleMiddleware("student"));
router.post("/preview", scan(false));
router.post("/confirm", scan(true));
export default router;
