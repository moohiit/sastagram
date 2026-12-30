// Admin: remove an abusive post, with its media, comments, likes, notifications
// and bookmarks. Shows what it would remove first; nothing changes without --yes.
//
//   node backend/scripts/removePost.js <postId>          # look first
//   node backend/scripts/removePost.js <postId> --yes    # remove it
//
// Reads MONGO_URI (and the Cloudinary keys, for the media) from .env.
import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";
import { Post } from "../models/post.model.js";
import { User } from "../models/user.model.js";
import { Comment } from "../models/comment.model.js";
import { Like } from "../models/like.model.js";
import { removePost } from "../utils/removal.js";

const [id, flag] = process.argv.slice(2);
if (!id || !mongoose.isValidObjectId(id)) {
  console.error("Usage: node backend/scripts/removePost.js <postId> [--yes]");
  process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI);
try {
  const post = await Post.findById(id);
  if (!post) {
    console.log(`No post with id ${id}.`);
  } else {
    const [author, comments, likes] = await Promise.all([
      User.findById(post.author).select("username email"),
      Comment.countDocuments({ post: post._id }),
      Like.countDocuments({ post: post._id }),
    ]);
    console.log(`Post ${post._id} by @${author?.username ?? "(deleted account)"}, ${post.createdAt?.toISOString()}`);
    console.log(`  caption: ${(post.caption || "").slice(0, 200)}`);
    console.log(`  media:   ${post.video || post.image || "(none)"}`);
    console.log(`  ${comments} comment(s), ${likes} like(s)`);
    if (flag === "--yes") {
      await removePost(post);
      console.log("Removed.");
    } else {
      console.log("\nNothing changed. Run again with --yes to remove it.");
    }
  }
} finally {
  await mongoose.disconnect();
}
