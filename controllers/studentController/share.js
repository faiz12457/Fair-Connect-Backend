import { shareProfile } from "../../services/shareProfile.js";
import asyncHandler from "../../utils/asyncHandler.js";
import respond from "../../utils/respond.js";

export function scan(confirm) {
  return asyncHandler(async (req, res) => {
    const data = await shareProfile(req.user, req.body, confirm);
    respond(res, data, confirm ? 201 : 200);
  });
}
