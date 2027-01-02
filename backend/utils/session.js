// Session cookie helpers and the "signed in before the password changed" check.
//
// Sessions are JWTs in an httpOnly cookie, valid for a day. Each token carries
// the account's session version (`sv`). Changing or resetting the password
// raises user.sessionVersion, so every token issued before stops working.
// Tokens from before this field existed carry no `sv` and count as version 0.
// The version is cached per user for a minute so most requests skip the
// database; a change made on this instance clears its cache entry at once,
// other instances see it within a minute.
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_MS = 60 * 1000;
const cache = new Map(); // userId -> { version: number, at: number }

export function setAuthCookie(res, account, { demo = false } = {}) {
  const claims = { userId: String(account._id), sv: account.sessionVersion || 0, ...(demo ? { demo: true } : {}) };
  const token = jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: "1d" });
  return res.cookie("token", token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: DAY_MS,
  });
}

// A short fingerprint of a session token: tells one sign-in's sockets from
// another's without keeping the token itself around (socket.io/socket.io.js).
export const sessionTag = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("base64url").slice(0, 22);

// Call before saving a password change: every existing session ends.
export function endOtherSessions(user) {
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  cache.delete(String(user._id));
}

async function currentVersion(userId) {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.version;
  const row = await User.findById(userId).select("sessionVersion").lean();
  const version = row ? row.sessionVersion || 0 : -1;
  if (cache.size > 5000) cache.clear();
  cache.set(userId, { version, at: Date.now() });
  return version;
}

// Verifies a token and returns its claims, or null when it is invalid, expired,
// belongs to a deleted account, or predates the last password change.
export async function readSession(token) {
  if (!token) return null;
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
  if (!decoded?.userId) return null;
  const version = await currentVersion(String(decoded.userId));
  if (version === -1 || (decoded.sv || 0) !== version) return null;
  return decoded;
}
