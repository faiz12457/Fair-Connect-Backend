import asyncHandler from "../../utils/asyncHandler.js";

import User from "../../models/User.js";

import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
export const login = asyncHandler(async (req, res) => {

  const { email: rawEmail, password } = req.body ?? {};

   // 2. Validate input
  if (
    typeof rawEmail !== "string" ||
    !rawEmail.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    throw new ApiError(
      400,
      "Email and password are required."
    );
  }


  
   // 3. Normalize email
  const email = rawEmail.trim().toLowerCase();

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailRegex.test(email)) {
    throw new ApiError(400, "Invalid email address.");
  }


   const user = await User.findOne({ email }).select("+password");

    const isPasswordValid = user
    ? await bcrypt.compare(password, user.password)
    : false;

  if (!user || !isPasswordValid) {
    throw new ApiError(400, "Invalid email or password.");
  }

   // 6. Check account status
  if (user.status !== "active") {
    throw new ApiError(
      403,
      "Your account is suspended or disabled."
    );
  }

    if (!user.emailVerified) {
    throw new ApiError(
      403,
      "Please verify your email before logging in."
    );
  }

   // 8. Get JWT secrets
  const accessTokenKey = process.env.ACCESS_TOKEN_KEY;
  const refreshTokenKey = process.env.REFRESH_TOKEN_KEY;

  if (!accessTokenKey || !refreshTokenKey) {
    throw new Error("JWT secrets are not configured.");
  }

    const accessTokenExpiry =
    process.env.ACCESS_TOKEN_EXPIRE_TIME || "15m";

  const refreshTokenExpiry =
    process.env.REFRESH_TOKEN_EXPIRE_TIME || "7d";



   const payload = {
    role: user.role,
    tokenVersion: user.tokenVersion,
  };


   // 11. Generate access token
  const accessToken = jwt.sign(
    payload,
    accessTokenKey,
    {
      subject: user._id.toString(),
      expiresIn: accessTokenExpiry,
    }
  );

  // 12. Generate refresh token
  const refreshToken = jwt.sign(
    payload,
    refreshTokenKey,
    {
      subject: user._id.toString(),
      expiresIn: refreshTokenExpiry,
    }
  );

   res.cookie("refreshToken", refreshToken, {
  httpOnly: true,
  secure: true,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  sameSite: "None",

  });

    return res.status(200).json(
    new ApiResponse(
      200,
      {
        accessToken,
        tokenType: "Bearer",
        expiresIn: accessTokenExpiry,

        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: user.emailVerified,
          studentId: user.studentId,
        },
      },
      "Login successful."
    ))





});