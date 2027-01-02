import crypto from "node:crypto";
import mongoose from "mongoose";
import { User } from "../models/user.model.js";
import bcrypt from "bcryptjs";
import cloudinary from "../utils/cloudinary.js";
import { Post } from "../models/post.model.js";
import { Follow } from "../models/follow.model.js";
import { FollowRequest } from "../models/followRequest.model.js";
import { Comment } from "../models/comment.model.js";
import { Like } from "../models/like.model.js";
import { Notification } from "../models/notification.model.js";
import { blockedUserIds, hiddenAmong, isBlockedEitherWay, withPollsFor } from "../utils/visibility.js";
import { destroyUploadedMedia } from "../demo/media.js";

// Email and username comparisons ignore case (strength 2: "A" equals "a").
const CASE_INSENSITIVE = { locale: "en", strength: 2 };

// A bcrypt hash of random bytes that were thrown away: no password matches
// it. Comparing against it when there is no usable account makes a failed
// sign-in take as long whether or not the address exists.
const NO_ACCOUNT_HASH = "$2a$10$YRwASv8isYuY4ga5P0tg9.jMPAVkQUd78g7WvngPN3MUkW2AW8zkS";
import { Story } from "../models/story.model.js";
import { Message } from "../models/message.model.js";
import { Conversation } from "../models/conversation.model.js";
import { PushSubscription } from "../models/pushSubscription.model.js";
import { notify } from "../utils/notify.js";
import { refuseDemo } from "../middlewares/demoGuard.js";
import { syncDemoWorld } from "../demo/world.js";
import { endOtherSessions, readSession, setAuthCookie } from "../utils/session.js";
import { disconnectUserSockets } from "../socket.io/socket.io.js";
import { emailEnabled, escapeHtml, sendEmail } from "../utils/email.js";
import { removeAccount } from "../utils/removal.js";

// Either direction of a block makes the pair invisible to each other. Lives
// in utils/visibility.js; re-exported for existing imports.
export { isBlockedEitherWay };

// Stage 2 (see MIGRATION.md): reads come from the Follow collection; the
// embedded arrays are still dual-written as the rollback path.
export const getFollowerIds = async (userId) =>
  (await Follow.find({ following: userId }).select("follower").lean()).map(
    (e) => e.follower
  );
export const getFollowingIds = async (userId) =>
  (await Follow.find({ follower: userId }).select("following").lean()).map(
    (e) => e.following
  );

//register Controller
export const register = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    //Validate the data — require plain strings (guards NoSQL-injection payloads)
    if (typeof username !== "string" || typeof email !== "string" || typeof password !== "string" ||
      !username.trim() || !email.trim() || !password) {
      return res.status(400).json({
        message: "All fields are required",
        success: false,
      });
    }
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) {
      return res.status(400).json({
        message: "Username must be 3-30 characters (letters, numbers, . _ -)",
        success: false,
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({
        message: "Please enter a valid email address",
        success: false,
      });
    }
    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters",
        success: false,
      });
    }

    // Already used? Compared without regard to case, so "Mohit" and "mohit",
    // or two spellings of one email address, cannot become two accounts.
    // New addresses are stored in lower case.
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({
      $or: [{ username: cleanUsername }, { email: cleanEmail }],
    }).collation(CASE_INSENSITIVE);
    if (existingUser) {
      const field =
        existingUser.username.toLowerCase() === cleanUsername.toLowerCase() ? "Username" : "Email";
      return res.status(409).json({
        message: `${field} already exists! Try another one`,
        success: false,
      });
    }
    //Hash the password for security
    const hashedPassword = await bcrypt.hash(password, 10);
    //Create a new user
    const created = await User.create({
      username: cleanUsername,
      email: cleanEmail,
      password: hashedPassword,
    });
    // Signed in straight away, as after a login.
    return await sendSession(res, created, { status: 201, message: "User created successfully" });
  } catch (error) {
    // Unique-index race: two concurrent registers can both pass the
    // existingUser check; the loser's insert fires E11000.
    if (error?.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0] || "Account";
      return res.status(409).json({
        message: `${field.charAt(0).toUpperCase() + field.slice(1)} already exists! Try another one`,
        success: false,
      });
    }
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

//Login Controller
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    //Validate the data — require plain strings (guards NoSQL-injection payloads)
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return res.status(400).json({
        message: "All fields are required",
        success: false,
      });
    }
    // The address is matched without regard to case. An unknown address and a
    // wrong password get the same answer, after the same bcrypt work, so the
    // form does not tell anyone which addresses have accounts.
    const user = await User.findOne({ email: email.trim() }).collation(CASE_INSENSITIVE);
    // Compare the user Password. The demo account and the sample accounts
    // have no usable password and are never entered through this route.
    const usable = user && !user.isDemo && !user.isDemoPersona;
    const isPasswordMatch = await bcrypt.compare(
      password,
      usable ? user.password : NO_ACCOUNT_HASH
    );
    if (!usable || !isPasswordMatch) {
      return res.status(401).json({
        message: "Incorrect Email or Password",
        success: false,
      });
    }
    return await sendSession(res, user);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Shared by login and demo login: build the session user, sign the JWT and
// set the auth cookie. `demo` marks the token so the guards in
// middlewares/demoGuard.js know the caller without a database lookup.
const sendSession = async (
  res,
  account,
  { demo = false, status = 200, message } = {}
) => {
  // Single query instead of one findById per post (N+1). Social graph is
  // read from the Follow collection (Stage 2).
  const [populatedPosts, followers, following] = await Promise.all([
    Post.find({ author: account._id })
      .sort({ _id: -1 })
      .populate({ path: "author", select: "username profilePicture" }),
    getFollowerIds(account._id),
    getFollowingIds(account._id),
  ]);

  const user = {
    _id: account._id,
    username: account.username,
    email: account.email,
    profilePicture: account.profilePicture,
    bio: account.bio,
    followers,
    following,
    posts: withPollsFor(populatedPosts, account._id),
    bookmarks: account.bookmarks,
    ...(demo ? { isDemo: true } : {}),
  };
  setAuthCookie(res, account, { demo });
  return res
    .status(status)
    .json({
      message: message || (demo ? "Welcome to the demo" : `Welcome back ${user.username}`),
      success: true,
      user,
      ...(demo ? { isDemo: true } : {}),
    });
};

// POST /api/v1/user/demo-login — one-click demo. Makes sure the demo world
// exists, puts the shared demo account back to its baseline (see
// backend/demo/world.js) and then logs in exactly like a normal login.
export const demoLogin = async (req, res) => {
  try {
    const { demo } = await syncDemoWorld();
    return await sendSession(res, demo, { demo: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "The demo could not be started. Please try again.",
    });
  }
};

//Logout Controller
// Body (optional): { pushEndpoint } — this browser's push subscription, which
// the server forgets so nothing more is pushed to a signed-out browser. The
// live connections of this browser's session (every open tab) close as well.
export const logout = async (req, res) => {
  try {
    const token = req.cookies?.token;
    const session = await readSession(token);
    if (session) {
      const { pushEndpoint } = req.body || {};
      if (typeof pushEndpoint === "string" && pushEndpoint) {
        await PushSubscription.deleteOne({ endpoint: pushEndpoint, user: session.userId });
      }
      await disconnectUserSockets(session.userId, { only: token });
    }
    return res.cookie("token", "", { maxAge: 0 }).json({
      message: "Logged out successfully.",
      success: true,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

//get user profile Controller
export const getProfile = async (req, res) => {
  try {
    const userId = req.params.id;
    const isOwnProfile = userId === req.id;
    // Email is private — only returned on your own profile. Follower data
    // comes from the Follow collection (Stage 2) as counts, not arrays.
    let query = User.findById(userId)
      .populate({
        path: "posts",
        options: { sort: { createdAt: -1 } },
      })
      .select(isOwnProfile ? "-password" : "-password -email");
    // Bookmarks are private — only include them on your own profile
    if (isOwnProfile) query = query.populate("bookmarks");
    const user = await query;
    if (user && !isOwnProfile) user.bookmarks = undefined;
    // Blocked either way → the profile does not exist for this viewer
    if (user && !isOwnProfile && req.id && (await isBlockedEitherWay(req.id, userId))) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    let payload = user;
    if (user) {
      const [followersCount, followingCount] = await Promise.all([
        Follow.countDocuments({ following: user._id }),
        Follow.countDocuments({ follower: user._id }),
      ]);
      payload = { ...user.toObject(), followersCount, followingCount };
      // A saved post from a private account you no longer follow stays saved
      // but is not shown until you can see that account's posts again.
      if (isOwnProfile && Array.isArray(payload.bookmarks) && payload.bookmarks.length) {
        const hidden = await hiddenAmong(
          payload.bookmarks.filter(Boolean).map((p) => p.author),
          req.id
        );
        if (hidden.size) {
          payload.bookmarks = payload.bookmarks.filter(
            (p) => p && !hidden.has(String(p.author))
          );
        }
      }
      // Private accounts hide their posts from non-followers
      if (user.isPrivate && !isOwnProfile) {
        const isFollower = req.id
          ? Boolean(await Follow.exists({ follower: req.id, following: userId }))
          : false;
        if (!isFollower) {
          payload.postsCount = payload.posts?.length ?? 0;
          payload.posts = [];
          payload.restricted = true;
          payload.requestedByMe = req.id
            ? Boolean(await FollowRequest.exists({ from: req.id, to: userId }))
            : false;
        }
      }
      // Polls carry vote counts, never who voted
      payload.posts = withPollsFor(payload.posts, req.id);
      if (Array.isArray(payload.bookmarks)) payload.bookmarks = withPollsFor(payload.bookmarks, req.id);
    }
    return res.status(200).json({
      user: payload,
      success: true,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
//get user profile Controller
export const searchProfile = async (req, res) => {
  try {
    const username = req.params.id;
    const user = await User.findOne({ username: username })
      .populate({
        path: "posts",
        options: { sort: { createdAt: -1 } },
      })
      .select("-password -email");
    // Bookmarks are private — never exposed via username search
    if (user && user._id.toString() !== req.id) user.bookmarks = undefined;
    let payload = user;
    if (user) {
      const isOwn = user._id.toString() === req.id;
      if (!isOwn && req.id && (await isBlockedEitherWay(req.id, user._id))) {
        return res.status(404).json({ success: false, message: "User not found" });
      }
      const [followersCount, followingCount] = await Promise.all([
        Follow.countDocuments({ following: user._id }),
        Follow.countDocuments({ follower: user._id }),
      ]);
      payload = { ...user.toObject(), followersCount, followingCount };
      if (user.isPrivate && !isOwn) {
        const isFollower = req.id
          ? Boolean(await Follow.exists({ follower: req.id, following: user._id }))
          : false;
        if (!isFollower) {
          payload.postsCount = payload.posts?.length ?? 0;
          payload.posts = [];
          payload.restricted = true;
        }
      }
      payload.posts = withPollsFor(payload.posts, req.id);
    }
    return res.status(200).json({
      user: payload,
      success: true,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

//Edit profile Controller
export const editProfile = async (req, res) => {
  try {
    const userId = req.id;
    const { bio, gender } = req.body;
    if (bio !== undefined && (typeof bio !== "string" || bio.length > 300)) {
      return res.status(400).json({
        message: "Bio must be a string of at most 300 characters",
        success: false,
      });
    }
    if (gender !== undefined && !["", "male", "female", "other"].includes(gender)) {
      return res.status(400).json({
        message: "Invalid gender value",
        success: false,
      });
    }
    const profilePicture = req.file;
    if (profilePicture && !profilePicture.mimetype?.startsWith("image/")) {
      return res.status(400).json({ message: "Profile picture must be an image", success: false });
    }
    let cloudResponse;
    if (profilePicture) {
      // Optimize avatars the same way post images are optimized
      const sharp = (await import("sharp")).default;
      const optimized = await sharp(profilePicture.buffer)
        .resize(400, 400, { fit: "cover" })
        .toFormat("jpeg", { quality: 85 })
        .toBuffer();
      const fileUri = `data:image/jpeg;base64,${optimized.toString("base64")}`;
      cloudResponse = await cloudinary.uploader.upload(fileUri);
    }
    const user = await User.findById(userId).select("-password");
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }
    //Check the below in case it not work
    const previousPicture = user.profilePicture;
    user.bio = bio || user.bio;
    user.gender = gender || user.gender;
    user.profilePicture = cloudResponse?.secure_url || user.profilePicture;

    //Save the changes in the database
    await user.save();
    // The replaced picture is no longer used anywhere: delete it (best-effort;
    // only this app's own Cloudinary uploads are touched).
    if (cloudResponse?.secure_url && previousPicture && previousPicture !== user.profilePicture) {
      destroyUploadedMedia([previousPicture]).catch((e) =>
        console.error("Old avatar cleanup failed:", e.message)
      );
    }
    return res.status(200).json({
      message: "Profile updated successfully",
      success: true,
      user,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Get suggested User
export const getSuggestedUsers = async (req, res) => {
  try {
    // Following list from the Follow collection (Stage 2)
    const [followingIds, blocked] = await Promise.all([
      getFollowingIds(req.id),
      blockedUserIds(req.id),
    ]);

    // Exclude the logged-in user, the users they are following and anyone on
    // either side of a block. Capped + minimal fields — this used to return
    // every user in the DB with all their arrays.
    const limit = Math.min(parseInt(req.query.limit, 10) || 8, 20);
    const suggestedUsers = await User.find({
      _id: { $nin: [...followingIds, ...blocked, req.id] },
      // The shared demo account cannot be followed, so never suggest it
      isDemo: { $ne: true },
    })
      .select("username profilePicture bio")
      .limit(limit);

    if (suggestedUsers.length === 0) {
      return res.status(404).json({
        message: "No suggested users found",
        success: false,
      });
    }

    return res.status(200).json({
      message: "Suggested users fetched successfully",
      success: true,
      users: suggestedUsers,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

//follow and Unfollow Controller
export const followOrUnfollow = async (req, res) => {
  try {
    // Getting the user id whom the logged in user wants to follow Or Unfollow
    const userToFollowOrUnfollowId = req.params.id;
    // Logged in user id
    const userId = req.id;
    // Check if the user is trying to follow himself
    if (userId === userToFollowOrUnfollowId) {
      // console.log("You cannot follow yourself");
      return res.status(400).json({
        message: "You cannot follow yourself",
        success: false,
      });
    }
    // Find the user to follow and the logged in user
    const userToFollowOrUnfollow = await User.findById(
      userToFollowOrUnfollowId
    );
    const user = await User.findById(userId);
    if (!userToFollowOrUnfollow || !user) {
      // console.log("User not found");
      return res.status(400).json({
        message: "User not found",
        success: false,
      });
    }
    // Blocks (either direction) sever the relationship entirely
    if (await isBlockedEitherWay(userId, userToFollowOrUnfollowId)) {
      return res.status(403).json({
        message: "You cannot follow this user",
        success: false,
      });
    }
    // The shared demo account never gains followers, so what visitors post
    // with it stays invisible to everyone else.
    if (userToFollowOrUnfollow.isDemo) {
      return refuseDemo(res, "This is the shared demo account, so it cannot be followed.");
    }
    // Stage 2: the Follow collection is the read source of truth
    const isFollowing = Boolean(
      await Follow.exists({
        follower: userId,
        following: userToFollowOrUnfollowId,
      })
    );
    // The demo account follows public accounts only: an accepted request
    // would show a private person's posts to every visitor.
    if (req.isDemo && !isFollowing && userToFollowOrUnfollow.isPrivate) {
      return refuseDemo(
        res,
        "Follow requests are switched off in the demo. Create a free account to try them."
      );
    }
    // Private accounts: following goes through a request. A pending request
    // toggles off (cancel) on a second tap.
    if (!isFollowing && userToFollowOrUnfollow.isPrivate) {
      const pending = await FollowRequest.findOneAndDelete({
        from: userId,
        to: userToFollowOrUnfollowId,
      });
      if (pending) {
        return res.status(200).json({
          message: "Follow request canceled",
          type: "unrequested",
          success: true,
        });
      }
      await FollowRequest.updateOne(
        { from: userId, to: userToFollowOrUnfollowId },
        { $setOnInsert: { from: userId, to: userToFollowOrUnfollowId } },
        { upsert: true }
      );
      await notify({
        recipient: userToFollowOrUnfollowId,
        sender: userId,
        type: "follow_request",
        text: "requested to follow you",
      });
      return res.status(200).json({
        message: "Follow request sent",
        type: "requested",
        success: true,
      });
    }
    if (isFollowing) {
      // Stage 3 (MIGRATION.md): the Follow collection is the only store
      await Follow.deleteOne({
        follower: userId,
        following: userToFollowOrUnfollowId,
      });
      return res.status(200).json({
        message: "User unfollowed successfully",
        type: "unfollow",
        success: true,
      });
    } else {
      // Idempotent upsert on the unique {follower, following} index —
      // upsertedCount tells us whether this request actually created the
      // edge, so the notification fires exactly once even on double-taps.
      const result = await Follow.updateOne(
        { follower: userId, following: userToFollowOrUnfollowId },
        {
          $setOnInsert: {
            follower: userId,
            following: userToFollowOrUnfollowId,
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount > 0) {
        // Persisted + realtime notification
        await notify({
          recipient: userToFollowOrUnfollowId,
          sender: userId,
          type: "follow",
          text: "started following you",
        });
      }
      return res.status(200).json({
        message: "User followed successfully",
        type: "follow",
        success: true,
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Shared by getFollowers/getFollowing: cursor-paginate the Follow collection
// (Stage 2 — no more unbounded populate on the embedded arrays).
const getFollowEdges = async (req, res, edgeField, populateField, responseKey) => {
  try {
    const userId = req.params.id;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user id" });
    }
    const userExists = await User.exists({ _id: userId });
    if (!userExists) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 200);
    const { cursor } = req.query;
    if (cursor && !mongoose.isValidObjectId(cursor)) {
      return res.status(400).json({ success: false, message: "Invalid cursor" });
    }
    const query = { [edgeField]: userId };
    if (cursor) query._id = { $lt: cursor };
    const edges = await Follow.find(query)
      .sort({ _id: -1 })
      .limit(limit + 1)
      // isDemoPersona lets the client mark sample accounts (demo sandbox)
      .populate(populateField, "username profilePicture bio isDemoPersona");
    const hasMore = edges.length > limit;
    if (hasMore) edges.pop();
    return res.status(200).json({
      success: true,
      [responseKey]: edges.map((e) => e[populateField]).filter(Boolean),
      nextCursor: hasMore ? edges[edges.length - 1]._id : null,
      message: `${responseKey} fetched successfully`,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

//getFollowers Controller
export const getFollowers = (req, res) =>
  getFollowEdges(req, res, "following", "follower", "followers");

//getFollowing Controller
export const getFollowing = (req, res) =>
  getFollowEdges(req, res, "follower", "following", "following");

// GET /api/v1/user/me — fresh identity for route guarding / session checks
export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found", success: false });
    }
    // Social graph from the Follow collection (Stage 2)
    const [followers, following] = await Promise.all([
      getFollowerIds(user._id),
      getFollowingIds(user._id),
    ]);
    return res.status(200).json({
      success: true,
      user: { ...user.toObject(), followers, following },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// GET /api/v1/user/search?q= — case-insensitive username prefix/substring search
export const searchUsers = async (req, res) => {
  try {
    const q = (req.query.q || "").toString().trim();
    if (!q) return res.status(200).json({ success: true, users: [] });
    // Escape regex metacharacters from user input
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // People on either side of a block do not find each other
    const blocked = await blockedUserIds(req.id);
    const users = await User.find({
      username: { $regex: safe, $options: "i" },
      ...(blocked.length ? { _id: { $nin: blocked } } : {}),
    })
      .select("username profilePicture bio")
      .limit(10);
    return res.status(200).json({ success: true, users });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ---------------------------------------------------------------------------
// Account settings & privacy
// ---------------------------------------------------------------------------

// POST /api/v1/user/password/change
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({ success: false, message: "Both passwords are required" });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: "New password must be at least 8 characters" });
    }
    const user = await User.findById(req.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    const matches = await bcrypt.compare(currentPassword, user.password);
    if (!matches) {
      return res.status(401).json({ success: false, message: "Current password is incorrect" });
    }
    user.password = await bcrypt.hash(newPassword, 10);
    // Signs out every other session; this one gets a fresh cookie.
    endOtherSessions(user);
    await user.save();
    setAuthCookie(res, user);
    // This browser keeps its push subscription (the client sends its
    // endpoint) and its live connection; the other devices lose both.
    const { pushEndpoint } = req.body;
    await signOutOtherDevices(user._id, {
      keepToken: req.cookies?.token,
      keepEndpoint: typeof pushEndpoint === "string" ? pushEndpoint : null,
    });
    return res.status(200).json({ success: true, message: "Password updated. Other devices have been signed out." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// After a password change or reset, the signed-out devices must stop hearing
// from the account at once: their push subscriptions are deleted and their
// open sockets closed (a closed socket cannot reconnect with the old session).
// `keepToken` spares the sockets of the browser that made the change, and
// `keepEndpoint` its push subscription.
const signOutOtherDevices = async (userId, { keepToken = null, keepEndpoint = null } = {}) => {
  await PushSubscription.deleteMany({
    user: userId,
    ...(keepEndpoint ? { endpoint: { $ne: keepEndpoint } } : {}),
  });
  await disconnectUserSockets(userId, keepToken ? { except: keepToken } : {});
};

// PATCH /api/v1/user/privacy { isPrivate } — switching to public auto-accepts
// every pending follow request (IG behavior).
export const setPrivacy = async (req, res) => {
  try {
    const { isPrivate } = req.body;
    if (typeof isPrivate !== "boolean") {
      return res.status(400).json({ success: false, message: "isPrivate must be a boolean" });
    }
    await User.updateOne({ _id: req.id }, { $set: { isPrivate } });
    if (!isPrivate) {
      const pending = await FollowRequest.find({ to: req.id });
      for (const request of pending) {
        await acceptRequestInternal(request);
      }
    }
    return res.status(200).json({
      success: true,
      isPrivate,
      message: isPrivate ? "Your account is now private" : "Your account is now public",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// Create the follow edge for an accepted request (Stage-2 collection write +
// dual-written arrays), delete the request, and notify the requester.
const acceptRequestInternal = async (request) => {
  await Follow.updateOne(
    { follower: request.from, following: request.to },
    { $setOnInsert: { follower: request.from, following: request.to } },
    { upsert: true }
  );
  await FollowRequest.deleteOne({ _id: request._id });
  await notify({
    recipient: request.from,
    sender: request.to,
    type: "follow",
    text: "accepted your follow request",
  });
};

// GET /api/v1/user/follow-requests — incoming requests, newest first
export const getFollowRequests = async (req, res) => {
  try {
    const requests = await FollowRequest.find({ to: req.id })
      .sort({ _id: -1 })
      .limit(100)
      .populate("from", "username profilePicture bio");
    return res.status(200).json({
      success: true,
      requests: requests
        .filter((r) => r.from)
        .map((r) => ({ _id: r._id, from: r.from, createdAt: r.createdAt })),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// POST /api/v1/user/follow-requests/:id/accept
export const acceptFollowRequest = async (req, res) => {
  try {
    const request = await FollowRequest.findOne({ _id: req.params.id, to: req.id });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }
    await acceptRequestInternal(request);
    return res.status(200).json({ success: true, message: "Follow request accepted" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// POST /api/v1/user/follow-requests/:id/decline
export const declineFollowRequest = async (req, res) => {
  try {
    const request = await FollowRequest.findOneAndDelete({ _id: req.params.id, to: req.id });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }
    return res.status(200).json({ success: true, message: "Follow request declined" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// POST /api/v1/user/block/:id — blocking severs the relationship both ways
export const blockUser = async (req, res) => {
  try {
    const targetId = req.params.id;
    if (!mongoose.isValidObjectId(targetId) || targetId === req.id) {
      return res.status(400).json({ success: false, message: "Invalid user" });
    }
    const target = await User.exists({ _id: targetId });
    if (!target) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    await User.updateOne({ _id: req.id }, { $addToSet: { blocked: targetId } });
    // Remove every follow edge and pending request in both directions
    await Promise.all([
      Follow.deleteMany({
        $or: [
          { follower: req.id, following: targetId },
          { follower: targetId, following: req.id },
        ],
      }),
      FollowRequest.deleteMany({
        $or: [
          { from: req.id, to: targetId },
          { from: targetId, to: req.id },
        ],
      }),
    ]);
    return res.status(200).json({ success: true, message: "User blocked" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// POST /api/v1/user/unblock/:id
export const unblockUser = async (req, res) => {
  try {
    const targetId = req.params.id;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ success: false, message: "Invalid user" });
    }
    await User.updateOne({ _id: req.id }, { $pull: { blocked: targetId } });
    return res.status(200).json({ success: true, message: "User unblocked" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// GET /api/v1/user/blocked
export const getBlockedUsers = async (req, res) => {
  try {
    const user = await User.findById(req.id).populate(
      "blocked",
      "username profilePicture bio"
    );
    return res.status(200).json({ success: true, blocked: user?.blocked || [] });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// DELETE /api/v1/user/account { password } — permanent, removes all user data
export const deleteAccount = async (req, res) => {
  try {
    const { password } = req.body || {};
    if (typeof password !== "string") {
      return res.status(400).json({ success: false, message: "Password is required" });
    }
    const user = await User.findById(req.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    const matches = await bcrypt.compare(password, user.password);
    if (!matches) {
      return res.status(401).json({ success: false, message: "Password is incorrect" });
    }

    await removeAccount(user);

    return res
      .cookie("token", "", { maxAge: 0 })
      .status(200)
      .json({ success: true, message: "Account deleted" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ---------------------------------------------------------------- forgot password
// POST /api/v1/user/password/forgot { email }
// Always gives the same answer, so the form does not reveal which addresses have
// accounts. For a real account it emails a link with a one-time token that works
// for 30 minutes; only the token's SHA-256 is stored.
const RESET_TTL_MS = 30 * 60 * 1000;
const RESET_RESEND_MS = 60 * 1000;
const FORGOT_ANSWER = "If an account uses that address, we've emailed a link to reset the password. It works for 30 minutes.";
const hashToken = (t) => crypto.createHash("sha256").update(t).digest("hex");

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ success: false, message: "Please enter a valid email address" });
    }
    // No mail service configured on a live server: say so rather than pretend.
    if (process.env.NODE_ENV === "production" && !emailEnabled()) {
      return res.status(503).json({ success: false, message: "Password reset by email isn't available right now. Please try again later." });
    }
    const user = await User.findOne({ email: email.trim() })
      .collation(CASE_INSENSITIVE)
      .select("+resetTokenExpires");
    const usable = user && !user.isDemo && !user.isDemoPersona;
    // One email a minute per account at most.
    const recentlySent =
      usable && user.resetTokenExpires && user.resetTokenExpires.getTime() - RESET_TTL_MS > Date.now() - RESET_RESEND_MS;
    if (usable && !recentlySent) {
      const token = crypto.randomBytes(32).toString("base64url");
      user.resetTokenHash = hashToken(token);
      user.resetTokenExpires = new Date(Date.now() + RESET_TTL_MS);
      await user.save();
      // The token travels after "#", so it never reaches a server log or a Referer header.
      const link = `${(process.env.URL || "").replace(/\/$/, "")}/reset-password#token=${token}`;
      const name = escapeHtml(user.username);
      try {
        await sendEmail({
          to: user.email,
          subject: "Reset your SastaGram password",
          text: `Hi ${user.username},\n\nSomeone asked to reset the password of your SastaGram account. Open this link to choose a new one (it works for 30 minutes):\n\n${link}\n\nIf it wasn't you, ignore this email; your password stays the same.`,
          html: `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111">
<h2 style="margin:0 0 12px">Reset your password</h2>
<p>Hi ${name},</p>
<p>Someone asked to reset the password of your SastaGram account. The button works for 30 minutes.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#e1306c;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Choose a new password</a></p>
<p style="color:#555;font-size:13px">If it wasn't you, ignore this email; your password stays the same.</p>
</div>`,
        });
      } catch (err) {
        console.error("[forgot-password] email failed:", err.message);
      }
    }
    return res.status(200).json({ success: true, message: FORGOT_ANSWER });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// POST /api/v1/user/password/reset { token, password }
// Sets the new password, signs out every other session and signs this browser in.
export const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (typeof token !== "string" || token.length < 20 || token.length > 100) {
      return res.status(400).json({ success: false, message: "This reset link is not valid. Ask for a new one." });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters" });
    }
    const user = await User.findOne({
      resetTokenHash: hashToken(token),
      resetTokenExpires: { $gt: new Date() },
    }).select("+resetTokenHash +resetTokenExpires");
    if (!user || user.isDemo || user.isDemoPersona) {
      return res.status(400).json({ success: false, message: "This reset link has expired or was already used. Ask for a new one." });
    }
    user.password = await bcrypt.hash(password, 10);
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    endOtherSessions(user);
    await user.save();
    // Every device stops getting pushes, and every open socket closes except
    // this browser's own, if it was already signed in to this account.
    await signOutOtherDevices(user._id, { keepToken: req.cookies?.token });
    return await sendSession(res, user, { message: "Password changed. You're signed in." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
