
import mongoose from "mongoose";

const emailVerificationTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    usedAt: {
      type: Date,
      default: null,
    },

    supersededAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

emailVerificationTokenSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model(
  "EmailVerificationToken",
  emailVerificationTokenSchema
);
