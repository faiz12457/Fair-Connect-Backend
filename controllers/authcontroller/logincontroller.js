import asyncHandler from "../../utils/asyncHandler.js";

import User from "../../models/User.js";

import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import bcrypt from "bcrypt";
import { issueTokens, setRefreshCookie } from "../../utils/authTokens.js";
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

  const tokens = issueTokens(user);
  setRefreshCookie(res, tokens);
  const { accessToken, expiresIn: accessTokenExpiry } = tokens;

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
          ...(user.role === "recruiter" && { companyId: user.companyId, title: user.title }),
        },
      },
      "Login successful."
    ))





});
