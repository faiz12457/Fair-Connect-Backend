import ApiError from "../utils/ApiError.js";

export default function studentErrorMiddleware(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.name === "ValidationError") {
    error = new ApiError(400, "Student profile validation failed.",
      Object.values(error.errors).map(({ path, message }) => ({ path, message })));
  } else if (error.name === "CastError") {
    error = new ApiError(400, "Invalid student profile value or identifier.");
  } else if (error.code === 11000) {
    error = new ApiError(409, "Student profile already exists.");
  } else if (error.type === "entity.parse.failed") {
    error = new ApiError(400, "Invalid JSON request body.");
  } else if (!(error instanceof ApiError)) {
    error = new ApiError(500, "Unable to process the student profile request.");
  }
  res.status(error.statusCode).json({
    statusCode: error.statusCode, success: false, message: error.message, errors: error.errors,
  });
}
