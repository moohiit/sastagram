// Admin: remove an abusive account and everything it made (posts and their
// media, comments, likes, stories, messages, follows; it leaves group chats,
// which carry on for the others). Shows what it would remove first; nothing
// changes without --yes. The demo accounts cannot be removed this way.
//
//   node backend/scripts/removeAccount.js <username or email>          # look first
//   node backend/scripts/removeAccount.js <username or email> --yes    # remove it
//
// Reads MONGO_URI (and the Cloudinary keys, for the media) from .env.
import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";
import { User } from "../models/user.model.js";
import { Post } from "../models/post.model.js";
import { Comment } from "../models/comment.model.js";
import { Story } from "../models/story.model.js";
import { Message } from "../models/message.model.js";
import { removeAccount } from "../utils/removal.js";

const [who, flag] = process.argv.slice(2);
if (!who) {
  console.error("Usage: node backend/scripts/removeAccount.js <username or email> [--yes]");
  process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI);
try {
  const field = who.includes("@") ? "email" : "username";
  const user = await User.findOne({ [field]: who.trim() }).collation({ locale: "en", strength: 2 });
  if (!user) {
    console.log(`No account with ${field} "${who}".`);
  } else if (user.isDemo || user.isDemoPersona) {
    console.log(`@${user.username} is part of the demo world and is reset on every demo login; not removed.`);
  } else {
    const [posts, comments, stories, messages] = await Promise.all([
      Post.countDocuments({ author: user._id }),
      Comment.countDocuments({ author: user._id }),
      Story.countDocuments({ author: user._id }),
      Message.countDocuments({ senderId: user._id }),
    ]);
    console.log(`@${user.username} <${user.email}>, joined ${user.createdAt?.toISOString().slice(0, 10)}`);
    console.log(`  ${posts} post(s), ${comments} comment(s), ${stories} story(ies), ${messages} message(s) sent`);
    if (flag === "--yes") {
      await removeAccount(user);
      console.log("Removed.");
    } else {
      console.log("\nNothing changed. Run again with --yes to remove the account and all of the above.");
    }
  }
} finally {
  await mongoose.disconnect();
}
