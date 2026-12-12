
import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },

    password: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: ["student", "recruiter", "admin", "super_admin"],
      required: true,
      default: "student",
    },

    status: {
      type: String,
      enum: ["active", "suspended", "disabled"],
      default: "active",
    },

    emailVerified: {
      type: Boolean,
      default: false,
    },

    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    
    verificationEmailLastSentAt: {
      type: Date,
      default: null,
    },

    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      default: null,
    },

    universityId: { type: String, default: "uol", immutable: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    title: { type: String, trim: true, maxlength: 120 },

    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
