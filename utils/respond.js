import ApiResponse from "./ApiResponse.js";

export default function respond(res, data, status = 200, message = "Success") {
  return res.status(status).json(new ApiResponse(status, data, message));
}
