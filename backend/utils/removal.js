// Deleting a post or a whole account, with everything that refers to it.
// Used by the delete routes and by the admin scripts in backend/scripts/.
import { User } from "../models/user.model.js";
import { Post } from "../models/post.model.js";
import { Comment } from "../models/comment.model.js";
import { Like } from "../models/like.model.js";
import { Follow } from "../models/follow.model.js";
import { FollowRequest } from "../models/followRequest.model.js";
import { Notification } from "../models/notification.model.js";
import { Story } from "../models/story.model.js";
import { Message } from "../models/message.model.js";
import { Conversation } from "../models/conversation.model.js";
import { PushSubscription } from "../models/pushSubscription.model.js";
import { destroyUploadedMedia } from "../demo/media.js";

// A post, its picture or video in Cloudinary (never shared demo seed media),
// its comments and likes, notifications about it and other people's bookmarks.
export async function removePost(post) {
  await Post.deleteOne({ _id: post._id });
  try {
    await destroyUploadedMedia([post.image, post.video]);
  } catch (e) {
    console.error("Cloudinary cleanup failed:", e.message);
  }
  // Atomic $pull: a concurrent addNewPost $push can't be clobbered
  await User.updateOne({ _id: post.author }, { $pull: { posts: post._id } });
  await Comment.deleteMany({ post: post._id });
  await Promise.all([
    Like.deleteMany({ post: post._id }).catch((e) => console.error("Like cleanup failed:", e.message)),
    Notification.deleteMany({ post: post._id }).catch((e) => console.error("Notification cleanup failed:", e.message)),
    User.updateMany({ bookmarks: post._id }, { $pull: { bookmarks: post._id } }).catch((e) =>
      console.error("Bookmark cleanup failed:", e.message)
    ),
  ]);
}

// An account and everything it made. Group chats go on for the other members:
// the account leaves each one (passing on the admin role) and only an empty
// group is deleted. Direct conversations with the account are deleted.
export async function removeAccount(user) {
  const userId = user._id;
  const [posts, stories] = await Promise.all([
    Post.find({ author: userId }).select("_id image video"),
    Story.find({ author: userId }).select("image"),
  ]);
  const postIds = posts.map((p) => p._id);

  // Best-effort Cloudinary cleanup, never blocking the deletion.
  try {
    await destroyUploadedMedia([
      ...posts.flatMap((p) => [p.image, p.video]),
      ...stories.map((s) => s.image),
      user.profilePicture,
    ]);
  } catch (e) {
    console.error("Cloudinary cleanup failed:", e.message);
  }

  const groups = await Conversation.find({ isGroup: true, participants: userId }).select("participants admin");
  for (const group of groups) {
    const remaining = group.participants.filter((p) => p.toString() !== userId.toString());
    if (remaining.length === 0) {
      await Message.deleteMany({ conversation: group._id });
      await Conversation.deleteOne({ _id: group._id });
      continue;
    }
    const update = { $pull: { participants: userId, reads: { user: userId } } };
    if (group.admin?.toString() === userId.toString()) update.$set = { admin: remaining[0] };
    await Conversation.updateOne({ _id: group._id }, update);
  }

  await Promise.all([
    Post.deleteMany({ author: userId }),
    Comment.deleteMany({ $or: [{ author: userId }, { post: { $in: postIds } }] }),
    Like.deleteMany({ $or: [{ user: userId }, { post: { $in: postIds } }] }),
    Follow.deleteMany({ $or: [{ follower: userId }, { following: userId }] }),
    FollowRequest.deleteMany({ $or: [{ from: userId }, { to: userId }] }),
    Notification.deleteMany({ $or: [{ recipient: userId }, { sender: userId }] }),
    Story.deleteMany({ author: userId }),
    Message.deleteMany({ $or: [{ senderId: userId }, { recieverId: userId }] }),
    Conversation.deleteMany({ isGroup: { $ne: true }, participants: userId }),
    PushSubscription.deleteMany({ user: userId }),
    User.updateMany({ blocked: userId }, { $pull: { blocked: userId } }),
    User.updateMany({ bookmarks: { $in: postIds } }, { $pull: { bookmarks: { $in: postIds } } }),
  ]);
  await User.deleteOne({ _id: userId });
}
