import { forgotPassword, resetPassword } from "../controllers/authcontroller/passwordresetcontroller.js";
import express from "express";
import { registerStudent } from "../controllers/authcontroller/registercontroller.js";
import { verifyEmail } from "../controllers/authcontroller/emailverificationcontroller.js";
import resendVerificationEmail from "../controllers/authcontroller/resendEmail.js"; 
import { login } from "../controllers/authcontroller/logincontroller.js";


const router=express.Router();
router.post("/register/student", registerStudent);
router.post("/verify-email", verifyEmail);
router.post("/resend-verification-email", resendVerificationEmail);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);




export default router;
