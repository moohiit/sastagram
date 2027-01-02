import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    // fullname: { type: String},
    username: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    profilePicture: { type: String, default: "" },
    bio: { type: String, default: "" },
    gender: { type: String, enum: ["male", "female", "other"] },
    // Stage 3 (MIGRATION.md): follower/following edges live exclusively in
    // the Follow collection — the embedded arrays are gone.
    posts: [{ type: mongoose.Schema.Types.ObjectId, ref: "Post" }],
    lastActiveAt: { type: Date },
    bookmarks: [{ type: mongoose.Schema.Types.ObjectId, ref: "Post" }],
    // Private accounts require an accepted follow request to see posts
    isPrivate: { type: Boolean, default: false },
    // Users this account has blocked (small list; never exposed to others)
    blocked: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Demo sandbox (backend/demo/): the one shared demo account, and the
    // fictional sample accounts around it. Only the demo-login flow sets
    // these; neither kind of account can be logged into with a password.
    isDemo: { type: Boolean },
    isDemoPersona: { type: Boolean },
    // Stable key that maps a seeded account to its definition in seedData.js
    demoKey: { type: String, select: false },
    // Raised on every password change; older sessions are refused (utils/session.js)
    sessionVersion: { type: Number, default: 0 },
    // Forgot password: SHA-256 of the one-time token sent by email, and when it expires
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

// Sparse: only the handful of demo-world accounts are indexed
userSchema.index({ isDemo: 1 }, { sparse: true });
userSchema.index({ isDemoPersona: 1 }, { sparse: true });
userSchema.index({ resetTokenHash: 1 }, { sparse: true });
// "Who blocked this user?" (utils/visibility.js blockedUserIds), once per request
userSchema.index({ blocked: 1 });

export const User = mongoose.model("User", userSchema);