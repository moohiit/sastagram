import crypto from "crypto";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "../models/user.model.js";
import { Post } from "../models/post.model.js";
import { Comment } from "../models/comment.model.js";
import { Like } from "../models/like.model.js";
import { Follow } from "../models/follow.model.js";
import { FollowRequest } from "../models/followRequest.model.js";
import { Notification } from "../models/notification.model.js";
import { Story } from "../models/story.model.js";
import { Message } from "../models/message.model.js";
import { Conversation, conversationKey } from "../models/conversation.model.js";
import { PushSubscription } from "../models/pushSubscription.model.js";
import { extractHashtags } from "../utils/textEntities.js";
import {
  DEMO_ACCOUNT,
  PERSONAS,
  PERSONA_FOLLOWS,
  POSTS,
  STORIES,
  DEMO_LIKES,
  DEMO_BOOKMARKS,
  NOTIFICATIONS,
  DIRECT_CHATS,
  GROUP_CHAT,
} from "./seedData.js";
import { resolveSeedMedia, destroyUploadedMedia } from "./media.js";
import { setDemoRegistry } from "./registry.js";

// The demo world, in one idempotent pass.
//
// syncDemoWorld() runs on every demo login. It creates whatever is missing
// (accounts, sample posts, media), throws away everything earlier visitors did
// with the demo account, puts the account back to its baseline and moves all
// dates so the content is recent. The first run copies the media and takes a
// few seconds; later runs are a handful of bulk writes.
//
// Sample posts keep their _id (and their place in the feed, which is ordered
// by _id) and keep whatever real people did with them; only their dates move.
// A real post made after the first run therefore sits above the samples.

const ObjectId = mongoose.Types.ObjectId;

// Stable id for seeded documents that are addressed by key (comments, the
// group chat), so a reset can upsert them without reading them first.
const seedObjectId = (key) =>
  new ObjectId(
    crypto.createHash("sha256").update(`sastagram-demo:${key}`).digest("hex").slice(0, 24)
  );

const isDuplicate = (error, field) =>
  error?.code === 11000 && Object.keys(error.keyPattern || {}).includes(field);

const createAccount = async (def, flags) => {
  // Nobody knows this password. The demo account is entered through demo
  // login only, and the sample accounts are never logged into at all.
  const password = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
  const suffix = () => crypto.randomBytes(3).toString("hex");
  // A real account may already own a wanted name; never take it over.
  const usernames = [
    ...def.usernames,
    `${def.usernames[0]}.${suffix()}`,
    `${def.usernames[0]}.${suffix()}`,
  ];
  let email = def.email;
  for (const username of usernames) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await User.create({ username, email, password, demoKey: def.key, ...flags });
      } catch (error) {
        if (isDuplicate(error, "email")) {
          email = def.email.replace("@", `.${suffix()}@`);
          continue;
        }
        if (isDuplicate(error, "username")) break;
        throw error;
      }
    }
  }
  throw new Error(`Could not create the demo account "${def.key}"`);
};

const ensureAccounts = async () => {
  const existing = await User.find({ $or: [{ isDemo: true }, { isDemoPersona: true }] }).select(
    "+demoKey"
  );
  const accounts = new Map();
  for (const account of existing) {
    if (account.demoKey && !accounts.has(account.demoKey)) accounts.set(account.demoKey, account);
  }
  if (!accounts.has(DEMO_ACCOUNT.key)) {
    accounts.set(DEMO_ACCOUNT.key, await createAccount(DEMO_ACCOUNT, { isDemo: true, isPrivate: true }));
  }
  for (const persona of PERSONAS) {
    if (!accounts.has(persona.key)) {
      accounts.set(persona.key, await createAccount(persona, { isDemoPersona: true }));
    }
  }
  return accounts;
};

const runSync = async () => {
  const now = Date.now();
  const at = (minutesAgo) => new Date(now - minutesAgo * 60_000);

  // ---- 1. Accounts ---------------------------------------------------------
  const accounts = await ensureAccounts();
  const idOf = (key) => accounts.get(key)._id;
  const demoId = idOf(DEMO_ACCOUNT.key);
  const personaIds = PERSONAS.map((persona) => idOf(persona.key));
  const fill = (text) =>
    text.replace(/@\{(\w+)\}/g, (_, key) => `@${accounts.get(key)?.username ?? key}`);
  setDemoRegistry({ demoId, personaIds });

  // ---- 2. Media and what is there now ---------------------------------------
  const postKeys = POSTS.map((post) => post.key);
  const groupId = seedObjectId(`group:${GROUP_CHAT.key}`);
  const directKeys = DIRECT_CHATS.map((chat) => conversationKey(demoId, idOf(chat.with)));
  const [media, existingPosts, strayPosts, demoStories, strayConversations] = await Promise.all([
    resolveSeedMedia(),
    Post.find({ demoKey: { $in: postKeys } }).select("+demoKey"),
    // Everything the demo account posted beyond its baseline
    Post.find({ author: { $in: [demoId, ...personaIds] }, demoKey: { $nin: postKeys } }).select(
      "image video mediaType"
    ),
    Story.find({ author: demoId }).select("image"),
    Conversation.find({
      participants: demoId,
      _id: { $ne: groupId },
      key: { $nin: directKeys },
    }).select("_id"),
  ]);

  // New sample posts get their ids oldest first, so the feed (newest _id
  // first) shows them in date order.
  const postIdByKey = new Map(existingPosts.map((post) => [post.demoKey, post._id]));
  for (const def of [...POSTS].sort((a, b) => b.minutesAgo - a.minutesAgo)) {
    if (!postIdByKey.has(def.key)) postIdByKey.set(def.key, new ObjectId());
  }
  const postId = (key) => postIdByKey.get(key);
  const commentId = (key) => seedObjectId(`comment:${key}`);
  const isDemoPost = (def) => def.author === DEMO_ACCOUNT.key;

  const strayPostIds = strayPosts.map((post) => post._id);
  const demoPostIds = POSTS.filter(isDemoPost).map((def) => postId(def.key));
  const seededCommentIds = POSTS.flatMap((def) => def.comments.map((c) => commentId(c.key)));
  const strayConversationIds = strayConversations.map((c) => c._id);

  // ---- 3. Throw away what earlier visitors did -------------------------------
  await Promise.all([
    Post.deleteMany({ _id: { $in: strayPostIds } }),
    Comment.deleteMany({
      $or: [
        { author: demoId },
        { post: { $in: strayPostIds } },
        { post: { $in: demoPostIds }, _id: { $nin: seededCommentIds } },
      ],
    }),
    Like.deleteMany({
      $or: [
        { user: demoId },
        { post: { $in: strayPostIds } },
        { post: { $in: demoPostIds }, user: { $nin: personaIds } },
      ],
    }),
    Comment.updateMany({ likes: demoId }, { $pull: { likes: demoId } }),
    Post.updateMany(
      { "poll.options.votes": demoId },
      { $pull: { "poll.options.$[].votes": demoId } },
      { timestamps: false }
    ),
    strayPostIds.length
      ? User.updateMany(
          { bookmarks: { $in: strayPostIds } },
          { $pull: { bookmarks: { $in: strayPostIds } } }
        )
      : null,
    Follow.deleteMany({
      $or: [
        { follower: demoId, following: { $nin: personaIds } },
        { following: demoId, follower: { $nin: personaIds } },
      ],
    }),
    FollowRequest.deleteMany({ $or: [{ from: demoId }, { to: demoId }] }),
    Notification.deleteMany({ $or: [{ recipient: demoId }, { sender: demoId }] }),
    Story.deleteMany({ author: { $in: [demoId, ...personaIds] } }),
    Message.deleteMany({
      $or: [
        { senderId: demoId },
        { recieverId: demoId },
        { conversation: { $in: [groupId, ...strayConversationIds] } },
      ],
    }),
    Conversation.deleteMany({ _id: { $in: strayConversationIds } }),
    PushSubscription.deleteMany({ user: demoId }),
  ]);

  // ---- 4. Write the baseline -------------------------------------------------
  // Posts and comments go through the driver: Mongoose treats createdAt as
  // immutable and would silently drop the refreshed dates from an update.
  const postOps = POSTS.map((def) => {
    const item = media.get(def.media);
    const caption = fill(def.caption);
    const createdAt = at(def.minutesAgo);
    const commentIds = def.comments.map((c) => commentId(c.key));
    const set = {
      author: idOf(def.author),
      caption,
      hashtags: extractHashtags(caption),
      altText: def.altText,
      image: item.image,
      mediaType: item.video ? "video" : "image",
      createdAt,
      updatedAt: createdAt,
    };
    const update = { $set: set, $setOnInsert: { _id: postId(def.key), __v: 0 } };
    if (item.video) set.video = item.video;
    else update.$unset = { video: "" };
    if (def.poll) {
      // Insert only: votes real people cast on a sample poll are kept
      update.$setOnInsert.poll = {
        question: def.poll.question,
        options: def.poll.options.map((option) => ({
          text: option.text,
          votes: option.votes.map(idOf),
        })),
      };
    }
    // The demo account's own posts go back to exactly the seeded comments;
    // sample posts keep what real people wrote under them.
    if (isDemoPost(def)) set.comments = commentIds;
    else update.$addToSet = { comments: { $each: commentIds } };
    return { updateOne: { filter: { demoKey: def.key }, update, upsert: true } };
  });

  const commentOps = POSTS.flatMap((def) =>
    def.comments.map((c) => {
      const createdAt = at(def.minutesAgo - c.after);
      return {
        updateOne: {
          filter: { _id: commentId(c.key) },
          update: {
            $set: {
              text: fill(c.text),
              author: idOf(c.by),
              post: postId(def.key),
              parent: c.parent ? commentId(c.parent) : null,
              createdAt,
              updatedAt: createdAt,
            },
            $setOnInsert: { likes: (c.likes || []).map(idOf), __v: 0 },
          },
          upsert: true,
        },
      };
    })
  );

  const edge = (filter) => ({
    updateOne: { filter, update: { $setOnInsert: filter }, upsert: true },
  });
  const likeOps = [
    ...POSTS.flatMap((def) =>
      def.likes.map((key) => edge({ user: idOf(key), post: postId(def.key) }))
    ),
    ...DEMO_LIKES.map((key) => edge({ user: demoId, post: postId(key) })),
  ];
  const followOps = [
    ...PERSONA_FOLLOWS.map(([from, to]) => edge({ follower: idOf(from), following: idOf(to) })),
    ...personaIds.flatMap((personaId) => [
      edge({ follower: demoId, following: personaId }),
      edge({ follower: personaId, following: demoId }),
    ]),
  ];

  // Oldest first, so the newest notification gets the newest _id
  const notifications = [...NOTIFICATIONS]
    .sort((a, b) => b.minutesAgo - a.minutesAgo)
    .map((n) => {
      const createdAt = at(n.minutesAgo);
      return {
        recipient: demoId,
        sender: idOf(n.from),
        type: n.type,
        ...(n.post ? { post: postId(n.post) } : {}),
        text: n.text,
        read: n.read,
        createdAt,
        updatedAt: createdAt,
      };
    });

  const stories = [...STORIES]
    .sort((a, b) => b.minutesAgo - a.minutesAgo)
    .map((story) => ({
      author: idOf(story.by),
      image: media.get(story.media).image,
      seenBy: story.seenBy.map(idOf),
      createdAt: at(story.minutesAgo),
    }));

  // Messages for every chat, ids handed out in time order
  const directMessages = DIRECT_CHATS.flatMap((chat) =>
    chat.messages.map((m) => ({ ...m, chat, group: false }))
  );
  const groupMessages = GROUP_CHAT.messages.map((m) => ({ ...m, group: true }));
  const messageIdsByChat = new Map(); // conversation key or "group" -> [ids]
  const messages = [...directMessages, ...groupMessages]
    .sort((a, b) => b.minutesAgo - a.minutesAgo)
    .map((m) => {
      const _id = new ObjectId();
      const createdAt = at(m.minutesAgo);
      const fromDemo = m.from === DEMO_ACCOUNT.key;
      const base = {
        _id,
        senderId: fromDemo ? demoId : idOf(m.from),
        message: m.text,
        ...(m.post ? { post: postId(m.post) } : {}),
        createdAt,
        updatedAt: createdAt,
      };
      if (m.group) {
        messageIdsByChat.set("group", [...(messageIdsByChat.get("group") || []), _id]);
        return { ...base, conversation: groupId };
      }
      const other = idOf(m.chat.with);
      const key = conversationKey(demoId, other);
      messageIdsByChat.set(key, [...(messageIdsByChat.get(key) || []), _id]);
      return {
        ...base,
        recieverId: fromDemo ? other : demoId,
        read: !m.unread,
        ...(m.reaction ? { reactions: [{ user: other, emoji: m.reaction }] } : {}),
      };
    });

  const conversationOps = [
    ...DIRECT_CHATS.map((chat) => {
      const key = conversationKey(demoId, idOf(chat.with));
      return {
        updateOne: {
          filter: { key },
          update: {
            $set: {
              isGroup: false,
              participants: [demoId, idOf(chat.with)],
              messages: messageIdsByChat.get(key) || [],
            },
          },
          upsert: true,
        },
      };
    }),
    {
      updateOne: {
        filter: { _id: groupId },
        update: {
          $set: {
            isGroup: true,
            name: GROUP_CHAT.name,
            admin: idOf(GROUP_CHAT.admin),
            participants: [...GROUP_CHAT.members.map(idOf), demoId],
            reads: [{ user: demoId, at: at(GROUP_CHAT.readMinutesAgo) }],
            messages: messageIdsByChat.get("group") || [],
          },
        },
        upsert: true,
      },
    },
  ];

  const postsOf = (key) =>
    [...POSTS]
      .filter((def) => def.author === key)
      .sort((a, b) => b.minutesAgo - a.minutesAgo)
      .map((def) => postId(def.key));
  const accountOps = [
    {
      updateOne: {
        filter: { _id: demoId },
        update: {
          $set: {
            bio: DEMO_ACCOUNT.bio,
            profilePicture: DEMO_ACCOUNT.avatar,
            isPrivate: true,
            blocked: [],
            bookmarks: DEMO_BOOKMARKS.map(postId),
            posts: postsOf(DEMO_ACCOUNT.key),
            lastActiveAt: new Date(now),
          },
          $unset: { gender: "" },
        },
      },
    },
    ...PERSONAS.map((persona) => ({
      updateOne: {
        filter: { _id: idOf(persona.key) },
        update: {
          $set: {
            bio: persona.bio,
            profilePicture: persona.avatar,
            isPrivate: false,
            blocked: [],
            bookmarks: [],
            posts: postsOf(persona.key),
            lastActiveAt: at(persona.lastActiveMinutesAgo),
          },
        },
      },
    })),
  ];

  await Promise.all([
    Post.collection.bulkWrite(postOps),
    Comment.collection.bulkWrite(commentOps),
    Like.bulkWrite(likeOps),
    Follow.bulkWrite(followOps),
    Notification.insertMany(notifications),
    Story.insertMany(stories),
    Message.insertMany(messages),
    Conversation.bulkWrite(conversationOps),
    User.bulkWrite(accountOps),
  ]);

  // ---- 5. Media the visitors uploaded ----------------------------------------
  await destroyUploadedMedia([
    ...strayPosts.map((post) => (post.mediaType === "video" ? post.video : post.image)),
    ...demoStories.map((story) => story.image),
  ]);

  return {
    demo: await User.findById(demoId),
    accounts,
    postIdByKey,
    groupId,
  };
};

// One sync at a time: two visitors arriving together must not interleave
// their deletes and inserts.
let queue = Promise.resolve();

export const syncDemoWorld = () => {
  const run = queue.then(runSync);
  queue = run.catch(() => {});
  return run;
};
