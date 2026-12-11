import multer from "multer";
import ApiError from "../utils/ApiError.js";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES, files: 1, fields: 0, parts: 2 },
  fileFilter(req, file, callback) {
    if (file.mimetype !== "application/pdf" || !/\.pdf$/i.test(file.originalname)) {
      return callback(new ApiError(400, "Resume must be a PDF file."));
    }
    callback(null, true);
  },
});

export default function resumeUploadMiddleware(req, res, next) {
  upload.single("resume")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(new ApiError(error.code === "LIMIT_FILE_SIZE" ? 413 : 400,
        error.code === "LIMIT_FILE_SIZE" ? "Resume must not exceed 5 MB." : "Send exactly one file in the resume field and no other fields."));
    }
    if (error) return next(error);
    if (!req.file) return next(new ApiError(400, "A resume PDF file is required."));
    const buffer = req.file.buffer;
    if (!/^%PDF-\d\.\d/.test(buffer.subarray(0, 8).toString("ascii")) ||
        !buffer.subarray(-1024).includes(Buffer.from("%%EOF"))) {
      return next(new ApiError(400, "File content must be a PDF document."));
    }
    next();
  });
}

