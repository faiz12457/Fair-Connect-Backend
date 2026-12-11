import bcrypt from "bcrypt";
import User from "../../models/User.js";
import StudentProfile from "../../models/StudentProfile.js";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import emailVerificationToken from "../../models/emailVerificationToken.js";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { verificationEmailTemplate } from "../../utils/verficationEmailTemplate.js";
import { sendEmail } from "../../config/sendEmail.js";

const registerStudent = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    rollNo,
    department,
    password,
    agree,
  } = req.body;

  // 1. Validate required fields
  if (
    !name?.trim() ||
    !email?.trim() ||
    !rollNo?.trim() ||
    !department ||
    !password
  ) {
    throw new ApiError(400, "All required fields must be provided.");
  }

  // 2. Validate agreement
  if (agree !== true) {
    throw new ApiError(400, "You must accept the terms and conditions.");
  }

  // 3. Normalize values
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedRollNo = rollNo.trim().toUpperCase();

  // 4. Validate UOL email domain
  const emailRegex = /^[^\s@]+@([^\s@]+)$/;
  const emailMatch = normalizedEmail.match(emailRegex);

  if (!emailMatch) {
    throw new ApiError(400, "Invalid email address.");
  }

  const emailDomain = emailMatch[1];

  const isUolEmail =
    emailDomain === "uol.edu.pk" ||
    emailDomain.endsWith(".uol.edu.pk");

  if (!isUolEmail) {
    throw new ApiError(
      400,
      "Only University of Lahore email addresses are allowed."
    );
  }

  // 5. Validate roll number
  const rollNoRegex = /^[A-Z]{3,5}-[FS]\d{2}-\d{3}$/;

  if (!rollNoRegex.test(normalizedRollNo)) {
    throw new ApiError(
      400,
      "Invalid roll number. Example: BSCS-F21-118"
    );
  }

  // 6. Validate department
  const allowedDepartments = [
    "BSCS",
    "BSSE",
    "BSAI",
    "BSIT",
    "BSDS",
  ];

  if (!allowedDepartments.includes(department)) {
    throw new ApiError(400, "Invalid department.");
  }

  // 7. Validate password
  if (password.length < 8) {
    throw new ApiError(
      400,
      "Password must contain at least 8 characters."
    );
  }

  // 8. Check existing email
  const existingUser = await User.findOne({
    email: normalizedEmail,
  });

  if (existingUser) {
    throw new ApiError(409, "An account with this email already exists.");
  }

  // 9. Check existing roll number
  const existingStudent = await StudentProfile.findOne({
    rollNo: normalizedRollNo,
  });

  if (existingStudent) {
    throw new ApiError(409, "This roll number is already registered.");
  }

  // 10. Hash password
  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS ?? 12);

  if (!Number.isInteger(saltRounds) || saltRounds < 4 || saltRounds > 31) {
    throw new Error("BCRYPT_SALT_ROUNDS must be an integer between 4 and 31.");
  }

  const hashedPassword = await bcrypt.hash(password, saltRounds);

  // 11. Generate email verification token
  const verificationToken = crypto.randomBytes(32).toString("hex");

  const tokenHash = crypto
    .createHash("sha256")
    .update(verificationToken)
    .digest("hex");

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  // 12. Extract batch from roll number
  const [, term, year] = normalizedRollNo.match(
    /-([FS])(\d{2})-/
  );

  const batch = `${term === "F" ? "Fall" : "Spring"} 20${year}`;

  // 13. Create records using a transaction
  const session = await mongoose.startSession();

  let createdUser;

  try {
    await session.withTransaction(async () => {
      const userId = new mongoose.Types.ObjectId();

      const [student] = await StudentProfile.create(
        [
          {
            userId,
            name: name.trim(),
            email: normalizedEmail,
            rollNo: normalizedRollNo,
            department,
            batch,
            onboarded: false,
          },
        ],
        { session }
      );

      const [user] = await User.create(
        [
          {
            _id: userId,
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role: "student",
            status: "active",
            emailVerified: false,
            studentId: student._id,
          },
        ],
        { session }
      );

      await emailVerificationToken.create(
        [
          {
            userId: user._id,
            tokenHash,
            expiresAt,
          },
        ],
        { session }
      );

      createdUser = user;
    });
  } finally {
    await session.endSession();
  }

 
  // Send verification email
const verificationUrl =
  `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}`;

const emailContent = verificationEmailTemplate({
  name: name.trim(),
  verificationUrl,
});

await sendEmail({
  to: normalizedEmail,
  subject: emailContent.subject,
  html: emailContent.html,
});

  // 15. Send response
  return res.status(201).json(
    new ApiResponse(
      201,
      {
        email: normalizedEmail,
        requiresVerification: true,
      },
      "Registration successful. Please verify your email."
    )
  );
});

export { registerStudent };
export default registerStudent;
