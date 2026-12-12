import { shareProfile } from "../services/shareProfile.js";
import { errorResponse } from "../middlewares/api.js";
import ApiResponse from "../utils/ApiResponse.js";
import ApiError from "../utils/ApiError.js";

export function studentScan(socket, authenticate, ready) {
  let until = 0;
  let count = 0;

  function handle(confirm) {
    return async (body, ack) => {
      if (typeof ack !== "function") return;
      try {
        if (Date.now() >= until) {
          until = Date.now() + 60000;
          count = 0;
        }
        if (++count > 60) throw new ApiError(429, "Too many scans. Try again later.");
        if (!ready()) throw new ApiError(503, "Live sharing is temporarily unavailable.");
        const user = await authenticate(socket.data);
        const data = await shareProfile(user, body, confirm);
        ack(new ApiResponse(confirm ? 201 : 200, data));
      } catch (error) {
        ack(errorResponse(error));
      }
    };
  }

  socket.on("share.preview", handle(false));
  socket.on("share.confirm", handle(true));
}
