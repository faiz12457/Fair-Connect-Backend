import { forgotPassword, resetPassword } from "../controllers/authcontroller/passwordresetcontroller.js";
import express from "express";
import { registerStudent } from "../controllers/authcontroller/registercontroller.js";
import { verifyEmail } from "../controllers/authcontroller/emailverificationcontroller.js";
import resendVerificationEmail from "../controllers/authcontroller/resendEmail.js"; 
import { login } from "../controllers/authcontroller/logincontroller.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import cookieAuthMiddleware from "../middlewares/cookieAuthMiddleware.js";
import { refreshToken, logout, logoutAll, getMe } from "../controllers/authcontroller/tokencontroller.js";


const router=express.Router();
router.post("/register/student", registerStudent);
router.post("/verify-email", verifyEmail);
router.post("/resend-verification-email", resendVerificationEmail);
router.post("/login", login);
router.post("/refresh-token", cookieAuthMiddleware, refreshToken);
router.post("/logout", cookieAuthMiddleware, logout);
router.post("/logout-all", authMiddleware, logoutAll);
router.get("/me", authMiddleware, getMe);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);




export default router;
