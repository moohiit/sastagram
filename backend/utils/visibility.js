import mongoose from "mongoose";
import { User } from "../models/user.model.js";
import { Follow } from "../models/follow.model.js";

/**
 * Who may see whose posts. A private account's posts are visible to the
 * account itself and to its followers; everyone else's posts to anyone.
 * A block, in either direction, hides each person's posts, comments and
 * notifications from the other. Every route that returns or touches a post
 * goes through these.
 */

// Either direction of a block makes the pair invisible to each other
export const isBlockedEitherWay = async (a, b) => {
  const users = await User.find({
    $or: [
      { _id: a, blocked: b },
      { _id: b, blocked: a },
    ],
  }).select("_id");
  return users.length > 0;
};

/**
 * Everyone on the other side of a block with this user: the accounts they
 * blocked and the accounts that blocked them. One query (blocked is indexed).
 * ObjectIds, so the list works in find() and aggregate() filters alike.
 * Empty for a guest.
 */
export const blockedUserIds = async (userId) => {
  if (!userId || !mongoose.isValidObjectId(userId)) return [];
  const me = String(userId);
  const rows = await User.find({ $or: [{ _id: userId }, { blocked: userId }] })
    .select("blocked")
    .lean();
  const ids = new Map();
  for (const row of rows) {
    const others = String(row._id) === me ? row.blocked || [] : [row._id];
    for (const id of others) if (String(id) !== me) ids.set(String(id), id);
  }
  return [...ids.values()];
};

// May this viewer see posts from `author`? (author may be a doc or an id)
export const canViewAuthor = async (author, viewerId) => {
  const authorId = author?._id ?? author;
  if (viewerId && String(viewerId) === String(authorId)) return true;
  if (!viewerId) {
    const row = await User.findById(authorId).select("isPrivate").lean();
    return !row?.isPrivate;
  }
  // Both people in one query: the author's private flag and both block lists
  const people = await User.find({ _id: { $in: [authorId, viewerId] } })
    .select("isPrivate blocked")
    .lean();
  const byId = new Map(people.map((u) => [String(u._id), u]));
  const blocks = (who, whom) =>
    (byId.get(String(who))?.blocked || []).some((id) => String(id) === String(whom));
  if (blocks(authorId, viewerId) || blocks(viewerId, authorId)) return false;
  if (!byId.get(String(authorId))?.isPrivate) return true;
  return Boolean(await Follow.exists({ follower: viewerId, following: authorId }));
};

// hiddenAmong, with the authors hidden by a block kept apart from the rest
const hiddenAmongWithBlocks = async (authorIds, viewerId) => {
  const ids = [...new Set(authorIds.map(String))].filter(
    (id) => !viewerId || id !== String(viewerId)
  );
  if (!ids.length) return { hidden: new Set(), blocked: new Set() };
  const [privateOnes, blockedIds] = await Promise.all([
    User.find({ _id: { $in: ids }, isPrivate: true }).select("_id").lean(),
    blockedUserIds(viewerId),
  ]);
  const wanted = new Set(ids);
  const blocked = new Set(blockedIds.map(String).filter((id) => wanted.has(id)));
  const hidden = new Set(blocked);
  if (!privateOnes.length) return { hidden, blocked };
  const followed = viewerId
    ? await Follow.find({
        follower: viewerId,
        following: { $in: privateOnes.map((u) => u._id) },
      })
        .select("following")
        .lean()
    : [];
  const allowed = new Set(followed.map((f) => String(f.following)));
  for (const u of privateOnes) {
    if (!allowed.has(String(u._id))) hidden.add(String(u._id));
  }
  return { hidden, blocked };
};

/**
 * Of these author ids, the ones whose posts the viewer may NOT see: private
 * accounts they don't follow, and anyone on the other side of a block. One
 * query each for the private flags, the block lists and the follow edges,
 * whatever the count.
 */
export const hiddenAmong = async (authorIds, viewerId) =>
  (await hiddenAmongWithBlocks(authorIds, viewerId)).hidden;

/**
 * A post's poll as one viewer may see it: the question, each option's text
 * and vote count, the total, and the option this viewer chose (null when they
 * have not voted, and for guests). Who voted for what is never sent: votes
 * are stored as user ids (models/post.model.js) and stay on the server.
 */
export const pollFor = (poll, viewerId) => {
  if (!poll || !Array.isArray(poll.options)) return poll;
  const viewer = viewerId ? String(viewerId) : null;
  let userOption = null;
  const options = poll.options.map((option, index) => {
    const votes = option.votes || [];
    if (viewer && userOption === null && votes.some((id) => String(id) === viewer)) {
      userOption = index;
    }
    return { text: option.text, count: votes.length };
  });
  const totalVotes = options.reduce((sum, option) => sum + option.count, 0);
  return { question: poll.question, options, totalVotes, userOption };
};

/**
 * Posts as one viewer may see their polls (see pollFor). Takes mongoose docs
 * or plain objects; a post with a poll comes back as a plain object. Anything
 * else (a post without a poll, an unpopulated id, a null left by a deleted
 * post) passes through as it is.
 */
export const withPollsFor = (posts, viewerId) =>
  (posts || []).map((p) => {
    if (!p?.poll) return p;
    const obj = typeof p.toObject === "function" ? p.toObject() : { ...p };
    obj.poll = pollFor(obj.poll, viewerId);
    return obj;
  });

/**
 * Messages as one viewer may see them. A post shared into a chat from a
 * private account the viewer does not follow keeps only who posted it
 * ({ _id, hidden: true, author }); its picture and caption are dropped. A post
 * by someone on the other side of a block keeps only { _id, hidden: true }.
 * Takes mongoose docs or plain objects, returns plain objects.
 */
export const withSharedPostsFor = async (messages, viewerId) => {
  const list = messages.map((m) => (typeof m?.toObject === "function" ? m.toObject() : m));
  const authorOf = (m) => m?.post?.author?._id ?? m?.post?.author;
  const { hidden, blocked } = await hiddenAmongWithBlocks(
    list.filter((m) => m?.post && authorOf(m)).map(authorOf),
    viewerId
  );
  // Who posted it, without the private flag that was read to decide this.
  const publicAuthor = (author) =>
    author && typeof author === "object"
      ? { _id: author._id, username: author.username, profilePicture: author.profilePicture }
      : author;
  return list.map((m) => {
    if (!m?.post || typeof m.post !== "object") return m;
    const author = publicAuthor(m.post.author);
    if (!hidden.has(String(authorOf(m)))) return { ...m, post: { ...m.post, author } };
    // Behind a block nothing of the post is sent, not even who posted it
    if (blocked.has(String(authorOf(m)))) return { ...m, post: { _id: m.post._id, hidden: true } };
    return { ...m, post: { _id: m.post._id, hidden: true, author } };
  });
};
