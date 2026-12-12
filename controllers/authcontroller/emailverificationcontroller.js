
import crypto from "crypto";
import mongoose from "mongoose";

import User from "../../models/User.js";
import EmailVerificationToken from "../../models/emailVerificationToken.js";

import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import ApiError from "../../utils/ApiError.js";

const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.body ?? {};

  // 1. Validate token
  if (typeof token !== "string" || !token) {
    throw new ApiError(400, "Verification token is required.");
  }

  // 2. Hash received token
  const tokenHash = crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");

  // 3. Find token
  const verificationRecord = await EmailVerificationToken.findOne({
    tokenHash,
  });

  if (!verificationRecord) {
    throw new ApiError(400, "TOKEN_INVALID");
  }

  // 4. Check whether token was already used
  if (verificationRecord.usedAt) {
    throw new ApiError(400, "ALREADY_VERIFIED");
  }

  // 5. Check whether token was superseded
  if (verificationRecord.supersededAt) {
    throw new ApiError(400, "TOKEN_SUPERSEDED");
  }

  // 6. Check expiration
  if (verificationRecord.expiresAt < new Date()) {
    throw new ApiError(400, "TOKEN_EXPIRED");
  }

  // 7. Verify email using a transaction
  const session = await mongoose.startSession();

  let verifiedUser;

  try {
    await session.withTransaction(async () => {
      // Atomically consume the token
      const consumedToken =
        await EmailVerificationToken.findOneAndUpdate(
          {
            _id: verificationRecord._id,
            usedAt: null,
            supersededAt: null,
            expiresAt: { $gt: new Date() },
          },
          {
            $set: { usedAt: new Date() },
          },
          {
            returnDocument: "after",
            session,
          }
        );

      if (!consumedToken) {
        throw new ApiError(
          400,
          "This verification link is invalid or has already been used."
        );
      }

      verifiedUser = await User.findOneAndUpdate(
        {
          _id: verificationRecord.userId,
          emailVerified: false,
        },
        {
          $set: {
            emailVerified: true,
            emailVerifiedAt: new Date(),
          },
        },
        {
          returnDocument: "after",
          session,
        }
      ).select("email role emailVerified");

      if (!verifiedUser) {
        throw new ApiError(400, "ALREADY_VERIFIED");
      }
    });
  } finally {
    await session.endSession();
  }

  // 8. Return success
  return res.status(200).json(
    new ApiResponse(
      200,
      {
        email: verifiedUser.email,
        role: verifiedUser.role,
        emailVerified: true,
      },
      "Email verified successfully. You can now log in."
    )
  );
});

export { verifyEmail };
export default verifyEmail;
