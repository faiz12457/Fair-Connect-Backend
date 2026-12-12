
import crypto from "crypto";
import mongoose from "mongoose";

import User from "../../models/User.js";
import EmailVerificationToken from "../../models/emailVerificationToken.js";

import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";

import { sendEmail } from "../../config/sendEmail.js";
import { verificationEmailTemplate } from "../../utils/verficationEmailTemplate.js";

const RESEND_COOLDOWN = 60 * 1000; // 60 seconds
const TOKEN_EXPIRY = 24 * 60 * 60 * 1000; // 24 hours

const resendVerificationEmail = asyncHandler(async (req, res) => {
  const email = typeof req.body?.email === "string" && req.body.email.trim().toLowerCase();

  if (!email) {
    return res.status(400).json({
      success: false,
      message: "Email address is required.",
    });
  }

  // Always use a generic response to avoid revealing
  // whether an email address has an account.
  const genericResponse = () =>
    res.status(200).json(
      new ApiResponse(
        200,
        { emailSent: true },
        "If an unverified account exists for this email, a verification link will be sent."
      )
    );

  // Only self-registered accounts use this verification flow.
  const existingUser = await User.findOne({
    email,
    role: { $in: ["student", "recruiter"] },
    emailVerified: false,
    status: "active",
  });

  if (!existingUser) {
    return genericResponse();
  }

  const now = new Date();
  const cooldownEnd = new Date(now.getTime() - RESEND_COOLDOWN);

  const session = await mongoose.startSession();

  let updatedUser;
  let verificationToken;

  try {
    await session.withTransaction(async () => {
      // Atomically enforce the 60-second cooldown.
      // This prevents simultaneous requests from bypassing it.
      updatedUser = await User.findOneAndUpdate(
        {
          _id: existingUser._id,
          emailVerified: false,
          status: "active",
          $or: [
            { verificationEmailLastSentAt: null },
            { verificationEmailLastSentAt: { $lte: cooldownEnd } },
          ],
        },
        {
          $set: {
            verificationEmailLastSentAt: now,
          },
        },
        {
          returnDocument: "after",
          session,
        }
      );

      // Cooldown is still active, or account was verified meanwhile.
      if (!updatedUser) {
        return;
      }

      // Invalidate previous unused verification tokens.
      await EmailVerificationToken.updateMany(
        {
          userId: updatedUser._id,
          usedAt: null,
          supersededAt: null,
        },
        {
          $set: {
            supersededAt: now,
          },
        },
        { session }
      );

      // Generate a new secure token.
      verificationToken = crypto.randomBytes(32).toString("hex");

      const tokenHash = crypto
        .createHash("sha256")
        .update(verificationToken)
        .digest("hex");

      // Save only the hashed token.
      await EmailVerificationToken.create(
        [
          {
            userId: updatedUser._id,
            tokenHash,
            expiresAt: new Date(now.getTime() + TOKEN_EXPIRY),
          },
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  // If cooldown prevented token generation, return generic response.
  if (!updatedUser || !verificationToken) {
    return genericResponse();
  }

  // Send the new verification email after transaction commits.
  const verificationUrl =
    `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}`;

  const emailContent = verificationEmailTemplate({
    name: updatedUser.name,
    verificationUrl,
  });

  await sendEmail({
    to: updatedUser.email,
    subject: emailContent.subject,
    html: emailContent.html,
  });

  return genericResponse();
});

export { resendVerificationEmail };
export default resendVerificationEmail;
