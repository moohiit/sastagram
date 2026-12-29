import { User } from "../models/user.model.js";
import { Follow } from "../models/follow.model.js";

/**
 * Who may see whose posts. A private account's posts are visible to the
 * account itself and to its followers; everyone else's posts to anyone.
 * Every route that returns or touches a post goes through these.
 */

// May this viewer see posts from `author`? (author may be a doc or an id)
export const canViewAuthor = async (authorId, viewerId) => {
  const author = await User.findById(authorId).select("isPrivate");
  if (!author?.isPrivate) return true;
  if (viewerId && viewerId.toString() === authorId.toString()) return true;
  if (!viewerId) return false;
  return Boolean(await Follow.exists({ follower: viewerId, following: authorId }));
};

/**
 * Of these author ids, the ones whose posts the viewer may NOT see. One query
 * for the private flags and one for the follow edges, whatever the count.
 */
export const hiddenAmong = async (authorIds, viewerId) => {
  const ids = [...new Set(authorIds.map(String))].filter(
    (id) => !viewerId || id !== String(viewerId)
  );
  if (!ids.length) return new Set();
  const privateOnes = await User.find({ _id: { $in: ids }, isPrivate: true })
    .select("_id")
    .lean();
  if (!privateOnes.length) return new Set();
  const followed = viewerId
    ? await Follow.find({
        follower: viewerId,
        following: { $in: privateOnes.map((u) => u._id) },
      })
        .select("following")
        .lean()
    : [];
  const allowed = new Set(followed.map((f) => String(f.following)));
  return new Set(
    privateOnes.map((u) => String(u._id)).filter((id) => !allowed.has(id))
  );
};

/**
 * Messages as one viewer may see them. A post shared into a chat from a
 * private account the viewer does not follow keeps only who posted it
 * ({ _id, hidden: true, author }); its picture and caption are dropped.
 * Takes mongoose docs or plain objects, returns plain objects.
 */
export const withSharedPostsFor = async (messages, viewerId) => {
  const list = messages.map((m) => (typeof m?.toObject === "function" ? m.toObject() : m));
  const authorOf = (m) => m?.post?.author?._id ?? m?.post?.author;
  const hidden = await hiddenAmong(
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
    return { ...m, post: { _id: m.post._id, hidden: true, author } };
  });
};
