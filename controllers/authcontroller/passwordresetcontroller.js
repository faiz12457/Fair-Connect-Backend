import crypto from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import PasswordResetToken from "../../models/passwordResetToken.js";
import User from "../../models/User.js";
import { sendEmail } from "../../config/sendEmail.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";

const TOKEN_EXPIRY = 15 * 60 * 1000;
const RESEND_COOLDOWN = 60 * 1000;
const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email: rawEmail } = req.body ?? {};
  if (typeof rawEmail !== "string" || !rawEmail.trim()) {
    throw new ApiError(400, "Email address is required.");
  }

  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, "Invalid email address.");
  }

  const frontendUrl = process.env.FRONTEND_URL;
  if (!frontendUrl) {
    throw new Error("FRONTEND_URL is not configured.");
  }
  const resetUrl = new URL(frontendUrl.replace(/\/$/, "") + "/reset-password");
  if (!["http:", "https:"].includes(resetUrl.protocol)) {
    throw new Error("FRONTEND_URL must use HTTP or HTTPS.");
  }

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const now = new Date();

  const user = await User.findOne({ email, status: "active" });
  let resetRecord;

  if (user) {
    try {
      // The unique userId index also prevents simultaneous first requests
      // from creating multiple tokens or bypassing the cooldown.
      resetRecord = await PasswordResetToken.findOneAndUpdate(
        {
          userId: user._id,
          lastSentAt: { $lte: new Date(now.getTime() - RESEND_COOLDOWN) },
        },
        {
          $set: {
            tokenHash,
            expiresAt: new Date(now.getTime() + TOKEN_EXPIRY),
            lastSentAt: now,
            usedAt: null,
          },
        },
        { new: true, upsert: true, runValidators: true }
      );
    } catch (error) {
      // An existing record within the cooldown cannot be upserted again.
      if (error.code !== 11000 || !error.keyPattern?.userId) {
        throw error;
      }
    }
  }

  if (resetRecord) {
    resetUrl.searchParams.set("token", token);
    try {
      await sendEmail({
        to: user.email,
        subject: "Reset your password",
        text: [
          "Use this link to reset your password:",
          resetUrl.toString(),
          "This link expires in 15 minutes and can only be used once.",
          "If you did not request this, you can ignore this email.",
        ].join("\n\n"),
      });
    } catch {
      // Only remove the token belonging to this failed delivery.
      await PasswordResetToken.deleteOne({
        userId: user._id,
        tokenHash,
        usedAt: null,
      });
      // Do not reveal account existence or SMTP credentials in the response.
      console.error("Password reset email delivery failed.");
    }
  }

  return res.status(200).json(
    new ApiResponse(
      200,
      {},
      "If an eligible account exists for this email, a password reset link will be sent."
    )
  );
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body ?? {};
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    throw new ApiError(400, "Invalid or expired password reset link.");
  }
  if (typeof password !== "string" || password.length < 8) {
    throw new ApiError(400, "Password must contain at least 8 characters.");
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new ApiError(400, "Password must not exceed 72 UTF-8 bytes.");
  }

  const tokenHash = hashToken(token);
  const validToken = () => ({
    tokenHash,
    expiresAt: { $gt: new Date() },
    usedAt: null,
  });

  // Reject invalid tokens before doing expensive password hashing.
  if (!(await PasswordResetToken.exists(validToken()))) {
    throw new ApiError(400, "Invalid or expired password reset link.");
  }

  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS ?? 12);
  if (!Number.isInteger(saltRounds) || saltRounds < 4 || saltRounds > 31) {
    throw new Error("BCRYPT_SALT_ROUNDS must be an integer between 4 and 31.");
  }
  const hashedPassword = await bcrypt.hash(password, saltRounds);

  // Roll back token consumption if the password update fails.
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const consumedToken = await PasswordResetToken.findOneAndUpdate(
        validToken(),
        { $set: { usedAt: new Date() } },
        { new: true, session }
      );
      if (!consumedToken) {
        throw new ApiError(400, "Invalid or expired password reset link.");
      }

      const user = await User.findOneAndUpdate(
        { _id: consumedToken.userId, status: "active" },
        {
          $set: { password: hashedPassword },
          $inc: { tokenVersion: 1 },
        },
        { new: true, session }
      );
      if (!user) {
        throw new ApiError(400, "Invalid or expired password reset link.");
      }
    });
  } finally {
    await session.endSession();
  }

  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: true,
    sameSite: "None",
  });
  return res.status(200).json(
    new ApiResponse(200, {}, "Password reset successful. Please log in.")
  );
});
