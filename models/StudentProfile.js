
import mongoose from "mongoose";

const studentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      default: "",
    },

    rollNo: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      unique: true,
    },

    department: {
      type: String,
      enum: ["BSCS", "BSSE", "BSAI", "BSIT", "BSDS"],
      required: true,
    },

    batch: {
      type: String,
      default: "",
    },

    semester: {
      type: Number,
      default: 1,
      min: 1,
      max: 8,
    },

    cgpa: {
      type: Number,
      default: 0,
      min: 0,
      max: 4,
    },

    skills: {
      type: [String],
      default: [],
    },

    fyp: {
      title: { type: String, default: "" },
      abstract: { type: String, default: "" },
      stack: { type: [String], default: [] },
      supervisor: { type: String, default: "" },
    },

    certifications: {
      type: [String],
      default: [],
    },

    links: {
      github: { type: String, default: "" },
      linkedin: { type: String, default: "" },
      portfolio: { type: String, default: "" },
    },

    resume: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    bio: {
      type: String,
      default: "",
    },

    privacy: {
      showCgpa: { type: Boolean, default: true },
      showLinks: { type: Boolean, default: true },
      hiddenFairs: {
        type: [mongoose.Schema.Types.ObjectId],
        default: [],
      },
    },

    bookmarks: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },

    onboarded: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Student", studentSchema);
