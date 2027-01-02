import { Server } from "socket.io";
import express from "express";
import http from "http";
import { readSession, sessionTag } from "../utils/session.js";
import cookie from "cookie";
import { User } from "../models/user.model.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    // Read lazily via callback — dotenv runs after this module is imported
    origin: (origin, cb) => cb(null, process.env.URL || "http://localhost:5173"),
    methods: ["POST", "GET"],
    credentials: true,
  },
});

// Optional horizontal scaling: with REDIS_URL configured, the Redis adapter
// broadcasts events across every server instance. Called from server.js after
// boot; a failed Redis connection falls back to the in-memory adapter.
export const initRedisAdapter = async () => {
  if (!process.env.REDIS_URL) return false;
  try {
    const { createClient } = await import("redis");
    const { createAdapter } = await import("@socket.io/redis-adapter");
    const pubClient = createClient({ url: process.env.REDIS_URL });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    console.log("socket.io: Redis adapter enabled");
    return true;
  } catch (error) {
    console.error("socket.io: Redis adapter failed, using in-memory:", error.message);
    return false;
  }
};

// Delivery uses per-user rooms (user:<id>) — correct across instances when the
// Redis adapter is active. The local map only powers the online-users list and
// presence checks (approximate under multi-instance; documented trade-off).
const localSockets = {}; // userId => Set<socketId> (this instance only)

export const userRoom = (userId) => `user:${userId}`;
export const emitToUser = (userId, event, payload) => {
  io.to(userRoom(userId)).emit(event, payload);
};
export const isUserOnline = (userId) => Boolean(localSockets[userId]?.size);

/**
 * Close a user's open sockets, on every instance (fetchSockets goes through
 * the Redis adapter). With `except`, sockets signed in with that session token
 * stay open; with `only`, just those close. A socket closed by the server does
 * not reconnect by itself, and a reconnect with an ended session is refused.
 * Never throws.
 */
export const disconnectUserSockets = async (userId, { except, only } = {}) => {
  try {
    const keep = except ? sessionTag(except) : null;
    const target = only ? sessionTag(only) : null;
    const sockets = await io.in(userRoom(String(userId))).fetchSockets();
    for (const socket of sockets) {
      if (keep && socket.data.session === keep) continue;
      if (target && socket.data.session !== target) continue;
      socket.disconnect(true);
    }
  } catch (error) {
    console.error("socket disconnect failed:", error.message);
  }
};

// Authenticate every socket connection with the same JWT cookie the REST API
// uses. The client-supplied query userId is never trusted.
io.use(async (socket, next) => {
  try {
    const rawCookies = socket.handshake.headers.cookie;
    if (!rawCookies) return next(new Error("Authentication required"));
    const { token } = cookie.parse(rawCookies);
    if (!token) return next(new Error("Authentication required"));
    // Same check as the REST API: refused after a password change or account deletion.
    const decoded = await readSession(token);
    if (!decoded) return next(new Error("Authentication failed"));
    socket.userId = decoded.userId;
    // Which sign-in this socket belongs to, so a logout or a password change
    // can close the right ones (see disconnectUserSockets)
    socket.data.session = sessionTag(token);
    return next();
  } catch {
    return next(new Error("Authentication failed"));
  }
});

io.on("connection", (socket) => {
  const userId = socket.userId;
  socket.join(userRoom(userId));
  const firstSocket = !localSockets[userId]?.size;
  (localSockets[userId] ||= new Set()).add(socket.id);

  // Presence is delta-based: the connecting socket gets one full snapshot,
  // everyone else only hears about transitions. The old full-list io.emit on
  // every connect/disconnect was O(users²) payload under churn.
  socket.emit("getOnlineUsers", Object.keys(localSockets));
  if (firstSocket) socket.broadcast.emit("userOnline", userId);

  // Typing indicators: relay to the target user only, sender identity from
  // JWT. Only relayed once a conversation between the pair exists, so
  // arbitrary users can't paint phantom typing bubbles into strangers' chats.
  const typingApproved = new Set();
  const relayTyping = async (event, to) => {
    if (!to || typeof to !== "string") return;
    if (!typingApproved.has(to)) {
      const { Conversation } = await import("../models/conversation.model.js");
      const exists = await Conversation.exists({
        participants: { $all: [userId, to] },
      }).catch(() => null);
      if (!exists) return;
      typingApproved.add(to);
    }
    emitToUser(to, event, { from: userId });
  };
  socket.on("typing", ({ to } = {}) => relayTyping("typing", to));
  socket.on("stopTyping", ({ to } = {}) => relayTyping("stopTyping", to));

  // Group typing: relayed to every other member after a membership check
  // (cached per socket). Payload: { groupId }.
  const groupMembersCache = new Map(); // groupId -> [memberId]
  const relayGroupTyping = async (event, groupId) => {
    if (!groupId || typeof groupId !== "string") return;
    if (!groupMembersCache.has(groupId)) {
      const { Conversation } = await import("../models/conversation.model.js");
      const group = await Conversation.findOne({ _id: groupId, isGroup: true })
        .select("participants")
        .catch(() => null);
      const members = (group?.participants || []).map((p) => p.toString());
      if (!members.includes(userId)) return;
      groupMembersCache.set(groupId, members);
    }
    const members = groupMembersCache.get(groupId);
    if (!members.includes(userId)) return;
    for (const member of members) {
      if (member !== userId) {
        emitToUser(member, event, { groupId, from: userId });
      }
    }
  };
  socket.on("typingGroup", ({ groupId } = {}) => relayGroupTyping("typingGroup", groupId));
  socket.on("stopTypingGroup", ({ groupId } = {}) => relayGroupTyping("stopTypingGroup", groupId));

  socket.on("disconnect", () => {
    localSockets[userId]?.delete(socket.id);
    if (!localSockets[userId]?.size) {
      delete localSockets[userId];
      socket.broadcast.emit("userOffline", userId);
      // Best-effort last-active stamp for "Active Xm ago" in DMs
      User.findByIdAndUpdate(userId, { lastActiveAt: new Date() }).catch(() => {});
    }
  });
});

export { app, server, io };
