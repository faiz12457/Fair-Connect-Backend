import ApiError from "../utils/ApiError.js";

export function noStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

export function rateLimit(max, interval = 3600000) {
  const buckets = new Map();
  let cleanup = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (cleanup <= now) {
      for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
      cleanup = now + 60000;
    }
    const key = req.auth?.userId ?? req.ip;
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= now) {
      bucket = { count: 0, until: now + interval };
      buckets.set(key, bucket);
    }
    if (++bucket.count > max) {
      res.set("Retry-After", String(Math.ceil((bucket.until - now) / 1000)));
      return next(new ApiError(429, "Too many requests. Try again later."));
    }
    next();
  };
}

export function errorResponse(error) {
  if (error.code === 11000) error = new ApiError(409, "Record already exists.");
  if (["ValidationError", "CastError"].includes(error.name) || error.type === "entity.parse.failed") {
    error = new ApiError(400, "Invalid request.");
  }
  if (error.type === "entity.too.large") error = new ApiError(413, "Request too large.");
  if (!(error instanceof ApiError)) error = new ApiError(500, "Unable to complete request.");
  return { statusCode: error.statusCode, success: false, message: error.message };
}

export function apiError(error, req, res, next) {
  if (res.headersSent) return next(error);
  const body = errorResponse(error);
  res.status(body.statusCode).json(body);
}
