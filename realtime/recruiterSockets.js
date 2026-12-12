import { Server } from "socket.io";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import { verifyToken, checkAccount } from "../utils/authTokens.js";
import { companyFor, checkApproved } from "../middlewares/requireApprovedCompany.js";
import { watchRecruiterChanges } from "./watchRecruiterChanges.js";
import { studentScan } from "./studentScan.js";

async function authorize({ sub, tokenVersion, exp, role, companyId, universityId }) {
  const user = await User.findById(sub);
  checkAccount(user, tokenVersion);
  if (user.role !== role || (universityId && universityId !== user.universityId)) {
    throw new ApiError(403, "Access denied.");
  }
  if (role === "recruiter") {
    const company = await companyFor(user);
    checkApproved(company);
    if (companyId && company.id !== companyId) throw new ApiError(403, "Membership changed.");
  }
  if (exp * 1000 <= Date.now()) throw new ApiError(401, "Expired access token.");
  return user;
}

function revoke(socket) {
  socket.emit("session.revoked", { reason: socket.data.exp * 1000 <= Date.now() ? "TOKEN_EXPIRED" : "ACCESS_CHANGED" });
  socket.disconnect(true);
}

// Recheck current permissions before sending any account or company data.
async function deliver(namespace, room, event, payload) {
  const recipients = await namespace.in(room).fetchSockets();
  await Promise.all(recipients.map(async socket => {
    try {
      await authorize(socket.data);
      if (event && socket.connected) socket.emit(event, payload);
    } catch {
      revoke(socket);
    }
  }));
}

function configure(namespace, role, ready) {
  namespace.use(async (socket, next) => {
    if (!ready()) return next(new Error("LIVE_UNAVAILABLE"));
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string") throw new Error("Missing token");
      const { sub, tokenVersion, exp } = verifyToken(token, "access");
      const claims = { sub, tokenVersion, exp, role };
      const user = await authorize(claims);
      socket.data = { ...claims, universityId: user.universityId, companyId: user.companyId?.toString() };
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  namespace.on("connection", socket => {
    const { sub, companyId, universityId, exp } = socket.data;
    socket.join(["user:" + sub, "university:" + universityId]);
    if (role === "recruiter") socket.join("company:" + companyId);
    else studentScan(socket, authorize, ready);
    let timer;
    function expire() {
      const remaining = exp * 1000 - Date.now();
      if (remaining <= 0) return revoke(socket);
      timer = setTimeout(expire, Math.min(remaining, 2147483647));
      timer.unref();
    }
    socket.once("disconnect", () => clearTimeout(timer));
    expire();
  });
}

export async function attachSockets(server, db) {
  const origin = new URL(process.env.FRONTEND_URL).origin;
  const io = new Server(server, {
    serveClient: false,
    transports: ["websocket"],
    cors: { origin },
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === origin),
    maxHttpBufferSize: 16384,
  });
  let ready = false;
  const students = io.of("/student");
  const namespaces = [io.sockets, students];
  configure(io.sockets, "recruiter", () => ready);
  configure(students, "student", () => ready);

  const stop = await watchRecruiterChanges(db, {
    publish(room, event, data) {
      return Promise.all(namespaces.filter(ns => ns.adapter.rooms.has(room))
        .map(ns => deliver(ns, room, event, data)));
    },
    occupied: room => io.sockets.adapter.rooms.has(room),
    availability(available) {
      ready = available;
      for (const ns of namespaces) ns.emit(available ? "sync.required" : "sync.interrupted");
    },
  });
  server.once("close", stop);
  return async () => {
    await stop();
    await io.close();
  };
}
