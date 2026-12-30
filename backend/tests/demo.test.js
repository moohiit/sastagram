import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import { User } from '../models/user.model.js';
import { Post } from '../models/post.model.js';
import { Comment } from '../models/comment.model.js';
import { Like } from '../models/like.model.js';
import { Follow } from '../models/follow.model.js';
import { FollowRequest } from '../models/followRequest.model.js';
import { Notification } from '../models/notification.model.js';
import { Story } from '../models/story.model.js';
import { Message } from '../models/message.model.js';
import { Conversation } from '../models/conversation.model.js';
import {
  DEMO_ACCOUNT,
  PERSONAS,
  POSTS,
  STORIES,
  NOTIFICATIONS,
  DIRECT_CHATS,
  GROUP_CHAT,
  DEMO_LIKES,
  DEMO_BOOKMARKS,
} from '../demo/seedData.js';
import { createUserAndLogin } from './helpers.js';

// Cloudinary is not configured in tests, so the demo world uses its source
// URLs and nothing here touches the network.

const DEMO_LOGIN = '/api/v1/user/demo-login';
const SEEDED_COMMENTS = POSTS.reduce((n, post) => n + post.comments.length, 0);
const SEEDED_MESSAGES =
  DIRECT_CHATS.reduce((n, chat) => n + chat.messages.length, 0) + GROUP_CHAT.messages.length;
const MINUTE = 60 * 1000;

const demoLogin = async () => {
  const res = await request(app).post(DEMO_LOGIN);
  expect(res.status).toBe(200);
  return { cookie: res.headers['set-cookie'], user: res.body.user, body: res.body };
};

const seededPost = (key) => Post.findOne({ demoKey: key });
const persona = (key) => User.findOne({ isDemoPersona: true, demoKey: key });

// Every post the given viewer can reach through the paginated home feed
const feedFor = async (cookie) => {
  const posts = [];
  let cursor = null;
  do {
    const req = request(app).get(`/api/v1/post/all?limit=30${cursor ? `&cursor=${cursor}` : ''}`);
    if (cookie) req.set('Cookie', cookie);
    const res = await req;
    expect(res.status).toBe(200);
    posts.push(...res.body.posts);
    cursor = res.body.nextCursor;
  } while (cursor);
  return posts;
};

let real; // an ordinary public account
let privateReal; // an ordinary private account

beforeAll(async () => {
  real = await createUserAndLogin({ username: 'realrita', email: 'realrita@example.com' });
  privateReal = await createUserAndLogin({ username: 'realpriv', email: 'realpriv@example.com' });
  await request(app)
    .patch('/api/v1/user/privacy')
    .set('Cookie', privateReal.cookie)
    .send({ isPrivate: true })
    .expect(200);
});

describe('POST /api/v1/user/demo-login', () => {
  it('creates the demo world on first use and logs in like a normal login', async () => {
    expect(await User.countDocuments({ isDemo: true })).toBe(0);

    const { cookie, user, body } = await demoLogin();
    expect(body.success).toBe(true);
    expect(body.isDemo).toBe(true);
    expect(cookie.join(';')).toMatch(/token=.+HttpOnly/);

    // Same user shape as POST /login, plus the demo marker
    const normal = await request(app)
      .post('/api/v1/user/login')
      .send({ email: 'realrita@example.com', password: 'password123' });
    expect(Object.keys(user).sort()).toEqual([...Object.keys(normal.body.user), 'isDemo'].sort());
    expect(user.isDemo).toBe(true);
    expect(user.username).toBe(DEMO_ACCOUNT.usernames[0]);
    expect(user.following).toHaveLength(PERSONAS.length);
    expect(user.followers).toHaveLength(PERSONAS.length);

    // The session works and identifies the demo account
    const me = await request(app).get('/api/v1/user/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.isDemo).toBe(true);
    expect(me.body.user.isPrivate).toBe(true);

    expect(await User.countDocuments({ isDemo: true })).toBe(1);
    expect(await User.countDocuments({ isDemoPersona: true })).toBe(PERSONAS.length);
    expect(await Post.countDocuments({ demoKey: { $exists: true } })).toBe(POSTS.length);
    expect(await Story.countDocuments({})).toBe(STORIES.length);
    expect(await Notification.countDocuments({ recipient: user._id })).toBe(NOTIFICATIONS.length);
    expect(await Message.countDocuments({})).toBe(SEEDED_MESSAGES);
  });

  it('is idempotent: a second login adds nothing and keeps the same documents', async () => {
    const before = {
      users: await User.countDocuments({}),
      posts: (await Post.find({}).select('_id').sort({ _id: 1 })).map((p) => p._id.toString()),
      comments: await Comment.countDocuments({}),
      likes: await Like.countDocuments({}),
      follows: await Follow.countDocuments({}),
      conversations: (await Conversation.find({}).select('_id').sort({ _id: 1 })).map((c) =>
        c._id.toString()
      ),
    };
    const first = await demoLogin();
    const second = await demoLogin();
    expect(second.user._id).toBe(first.user._id);

    expect(await User.countDocuments({})).toBe(before.users);
    expect((await Post.find({}).select('_id').sort({ _id: 1 })).map((p) => p._id.toString())).toEqual(
      before.posts
    );
    expect(await Comment.countDocuments({})).toBe(before.comments);
    expect(before.comments).toBe(SEEDED_COMMENTS);
    expect(await Like.countDocuments({})).toBe(before.likes);
    expect(await Follow.countDocuments({})).toBe(before.follows);
    expect(
      (await Conversation.find({}).select('_id').sort({ _id: 1 })).map((c) => c._id.toString())
    ).toEqual(before.conversations);
    expect(await Story.countDocuments({})).toBe(STORIES.length);
    expect(await Notification.countDocuments({})).toBe(NOTIFICATIONS.length);
    expect(await Message.countDocuments({})).toBe(SEEDED_MESSAGES);
  });

  it('keeps the content recent on every login', async () => {
    // Age everything, as if nobody had used the demo for a month
    const old = new Date(Date.now() - 30 * 24 * 60 * MINUTE);
    await Post.collection.updateMany({}, { $set: { createdAt: old } });
    await Comment.collection.updateMany({}, { $set: { createdAt: old } });
    await Story.deleteMany({});

    await demoLogin();

    const newest = await seededPost('p01');
    const age = Date.now() - newest.createdAt.getTime();
    expect(age).toBeGreaterThanOrEqual(25 * MINUTE);
    expect(age).toBeLessThan(27 * MINUTE);
    const oldest = await Post.findOne({}).sort({ createdAt: 1 });
    expect(Date.now() - oldest.createdAt.getTime()).toBeLessThan(7 * 24 * 60 * MINUTE);
    // Comments are never older than their post or newer than now
    for (const comment of await Comment.find({})) {
      const post = await Post.findById(comment.post);
      expect(comment.createdAt.getTime()).toBeGreaterThanOrEqual(post.createdAt.getTime());
      expect(comment.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
    }
    // Stories are all inside the 24 hour window
    const stories = await Story.find({});
    expect(stories).toHaveLength(STORIES.length);
    for (const story of stories) {
      expect(Date.now() - story.createdAt.getTime()).toBeLessThan(24 * 60 * MINUTE);
    }
    // The feed order (newest _id first) matches the dates
    const feed = (await Post.find({}).sort({ _id: -1 })).map((p) => p.createdAt.getTime());
    expect(feed).toEqual([...feed].sort((a, b) => b - a));
  });

  it('gives the visitor a world with every feature in it', async () => {
    const { cookie, user } = await demoLogin();

    const feed = await feedFor(cookie);
    expect(feed).toHaveLength(POSTS.length);
    expect(feed.some((p) => p.mediaType === 'video' && p.video)).toBe(true);
    expect(feed.filter((p) => p.poll).length).toBeGreaterThanOrEqual(1);
    expect(feed.every((p) => p.altText && p.hashtags.length > 0)).toBe(true);
    expect(feed.filter((p) => p.likedByMe).map((p) => p._id).sort()).toEqual(
      (await Promise.all(DEMO_LIKES.map(seededPost))).map((p) => p._id.toString()).sort()
    );
    // The @mention in a caption points at the demo account's real username
    expect(feed.some((p) => p.caption.includes(`@${user.username}`))).toBe(true);
    expect(user.bookmarks).toHaveLength(DEMO_BOOKMARKS.length);

    const tag = await request(app).get('/api/v1/post/tags/coffee').set('Cookie', cookie);
    expect(tag.body.posts.length).toBeGreaterThan(1);

    const stories = await request(app).get('/api/v1/story/feed').set('Cookie', cookie);
    expect(stories.body.groups).toHaveLength(new Set(STORIES.map((s) => s.by)).size);
    expect(stories.body.groups.every((g) => !g.allSeen)).toBe(true);

    const notifications = await request(app).get('/api/v1/notification').set('Cookie', cookie);
    expect(notifications.body.notifications).toHaveLength(NOTIFICATIONS.length);
    expect(notifications.body.unreadCount).toBe(NOTIFICATIONS.filter((n) => !n.read).length);
    expect(notifications.body.notifications[0].type).toBe(NOTIFICATIONS[0].type);
    // Seeded dates survive the insert (newest notification is minutes old)
    const newestAge = Date.now() - new Date(notifications.body.notifications[0].createdAt).getTime();
    expect(newestAge).toBeGreaterThanOrEqual(NOTIFICATIONS[0].minutesAgo * MINUTE);
    expect(newestAge).toBeLessThan((NOTIFICATIONS[0].minutesAgo + 2) * MINUTE);

    const conversations = await request(app)
      .get('/api/v1/message/conversations')
      .set('Cookie', cookie);
    expect(conversations.body.conversations).toHaveLength(DIRECT_CHATS.length);
    expect(conversations.body.conversations[0].unread).toBe(1);
    const tara = await persona('tara');
    const thread = await request(app).get(`/api/v1/message/all/${tara._id}`).set('Cookie', cookie);
    expect(thread.body.messages).toHaveLength(DIRECT_CHATS.find((c) => c.with === 'tara').messages.length);
    expect(thread.body.messages.some((m) => m.post?.image)).toBe(true);
    expect(thread.body.messages.some((m) => m.reactions.length === 1)).toBe(true);
    const lastMessageAge = Date.now() - new Date(thread.body.messages.at(-1).createdAt).getTime();
    expect(lastMessageAge).toBeGreaterThanOrEqual(35 * MINUTE);
    expect(lastMessageAge).toBeLessThan(37 * MINUTE);

    const groups = await request(app).get('/api/v1/message/group').set('Cookie', cookie);
    expect(groups.body.groups).toHaveLength(1);
    expect(groups.body.groups[0].name).toBe(GROUP_CHAT.name);
    expect(groups.body.groups[0].unread).toBe(2);
    const groupThread = await request(app)
      .get(`/api/v1/message/group/${groups.body.groups[0]._id}`)
      .set('Cookie', cookie);
    expect(groupThread.body.messages).toHaveLength(GROUP_CHAT.messages.length);

    const profile = await request(app).get(`/api/v1/user/${user._id}/profile`).set('Cookie', cookie);
    expect(profile.body.user.posts).toHaveLength(POSTS.filter((p) => p.author === 'demo').length);
    expect(profile.body.user.followersCount).toBe(PERSONAS.length);
  });

  it('cannot be entered with a password', async () => {
    const demo = await User.findOne({ isDemo: true });
    const res = await request(app)
      .post('/api/v1/user/login')
      .send({ email: demo.email, password: 'password123' });
    expect(res.status).toBe(401);
  });
});

describe('demo reset', () => {
  it('removes what the previous visitor did and restores the baseline', async () => {
    const { cookie, user } = await demoLogin();
    const ownPost = await seededPost('d01');
    const samplePost = await seededPost('p05');
    const pollPost = await seededPost('p04');
    const tara = await persona('tara');
    const group = await Conversation.findOne({ isGroup: true });

    // A post (made through the model: the HTTP path uploads to Cloudinary)
    const visitorPost = await Post.create({
      caption: 'visitor was here',
      image: 'https://example.com/visitor.jpg',
      author: user._id,
    });
    await User.updateOne({ _id: user._id }, { $push: { posts: visitorPost._id } });
    await Story.create({ image: 'https://example.com/visitor-story.jpg', author: user._id });

    // Everything else through the API, as a visitor would
    const comment = await request(app)
      .post(`/api/v1/post/${ownPost._id}/comment`)
      .set('Cookie', cookie)
      .send({ text: 'my own comment' });
    expect(comment.status).toBe(201);
    const message = await request(app)
      .post(`/api/v1/message/send/${tara._id}`)
      .set('Cookie', cookie)
      .send({ message: 'visitor message' });
    expect(message.status).toBe(201);
    const groupMessage = await request(app)
      .post(`/api/v1/message/group/${group._id}/send`)
      .set('Cookie', cookie)
      .send({ message: 'visitor in the group' });
    expect(groupMessage.status).toBe(201);
    await request(app).post(`/api/v1/post/${samplePost._id}/like`).set('Cookie', cookie).expect(200);
    await request(app).post(`/api/v1/post/${samplePost._id}/bookmark`).set('Cookie', cookie).expect(200);
    await request(app)
      .post(`/api/v1/post/${pollPost._id}/vote`)
      .set('Cookie', cookie)
      .send({ optionIndex: 0 })
      .expect(200);
    const follow = await request(app)
      .post(`/api/v1/user/followorunfollow/${real.user._id}`)
      .set('Cookie', cookie);
    expect(follow.body.type).toBe('follow');
    // The visitor also damages the baseline: unsends a seeded message,
    // deletes a seeded comment under its own post, unfollows a sample account
    const seededOwnMessage = await Message.findOne({ senderId: user._id, recieverId: tara._id });
    await request(app).delete(`/api/v1/message/${seededOwnMessage._id}`).set('Cookie', cookie).expect(200);
    const seededComment = await Comment.findOne({ post: ownPost._id, author: { $ne: user._id } });
    await request(app)
      .delete(`/api/v1/post/comment/${seededComment._id}`)
      .set('Cookie', cookie)
      .expect(200);
    await request(app).post(`/api/v1/user/followorunfollow/${tara._id}`).set('Cookie', cookie).expect(200);

    const votesBefore = (await Post.findById(pollPost._id)).poll.options[0].votes.length;
    expect(await Like.exists({ user: user._id, post: samplePost._id })).not.toBeNull();

    // The next visitor arrives
    const next = await demoLogin();
    expect(next.user._id).toBe(user._id);

    expect(await Post.findById(visitorPost._id)).toBeNull();
    expect(await Post.countDocuments({ author: user._id })).toBe(
      POSTS.filter((p) => p.author === 'demo').length
    );
    expect(await Story.countDocuments({ author: user._id })).toBe(0);
    expect(await Comment.findById(comment.body.comment._id)).toBeNull();
    expect(await Comment.countDocuments({})).toBe(SEEDED_COMMENTS);
    expect(await Comment.findById(seededComment._id)).not.toBeNull();
    expect((await Post.findById(ownPost._id)).comments).toHaveLength(
      POSTS.find((p) => p.key === 'd01').comments.length
    );
    expect(await Message.findById(message.body.newMessage._id)).toBeNull();
    expect(await Message.findById(groupMessage.body.newMessage._id)).toBeNull();
    expect(await Message.countDocuments({})).toBe(SEEDED_MESSAGES);
    expect(await Message.countDocuments({ deleted: true })).toBe(0);
    expect(await Like.exists({ user: user._id, post: samplePost._id })).toBeNull();
    expect(await Like.countDocuments({ user: user._id })).toBe(DEMO_LIKES.length);
    expect(next.user.bookmarks).toHaveLength(DEMO_BOOKMARKS.length);
    expect(next.user.bookmarks).not.toContain(samplePost._id.toString());
    expect((await Post.findById(pollPost._id)).poll.options[0].votes.length).toBe(votesBefore - 1);
    expect(await Follow.exists({ follower: user._id, following: real.user._id })).toBeNull();
    expect(await Follow.exists({ follower: user._id, following: tara._id })).not.toBeNull();
    expect(await Follow.countDocuments({ follower: user._id })).toBe(PERSONAS.length);
    expect(await Notification.countDocuments({ recipient: user._id })).toBe(NOTIFICATIONS.length);
    expect(await Notification.countDocuments({ recipient: user._id, read: false })).toBe(
      NOTIFICATIONS.filter((n) => !n.read).length
    );
    expect(await User.countDocuments({ isDemo: true })).toBe(1);
  });

  it('leaves real people and what they did with sample posts alone', async () => {
    const samplePost = await seededPost('p08');
    const pollPost = await seededPost('p07');
    await request(app).post(`/api/v1/post/${samplePost._id}/like`).set('Cookie', real.cookie).expect(200);
    const comment = await request(app)
      .post(`/api/v1/post/${samplePost._id}/comment`)
      .set('Cookie', real.cookie)
      .send({ text: 'a real comment' });
    expect(comment.status).toBe(201);
    await request(app)
      .post(`/api/v1/post/${pollPost._id}/vote`)
      .set('Cookie', real.cookie)
      .send({ optionIndex: 1 })
      .expect(200);
    const realPost = await Post.create({
      caption: 'a real public post',
      image: 'https://example.com/real.jpg',
      author: real.user._id,
    });

    await demoLogin();

    expect(await Like.exists({ user: real.user._id, post: samplePost._id })).not.toBeNull();
    expect(await Comment.findById(comment.body.comment._id)).not.toBeNull();
    expect((await Post.findById(samplePost._id)).comments.map(String)).toContain(
      comment.body.comment._id
    );
    expect(
      (await Post.findById(pollPost._id)).poll.options[1].votes.map(String)
    ).toContain(real.user._id);
    expect(await Post.findById(realPost._id)).not.toBeNull();
    expect(await User.findById(real.user._id)).not.toBeNull();
  });
});

describe('demo guards', () => {
  let demo;
  let ownPost;
  let samplePost;
  let realPost;

  beforeAll(async () => {
    demo = await demoLogin();
    ownPost = await seededPost('d01');
    samplePost = await seededPost('p01');
    realPost = await Post.create({
      caption: 'guard target',
      image: 'https://example.com/guard.jpg',
      author: real.user._id,
    });
  });

  const expectRefused = (res) => {
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.demo).toBe(true);
    expect(res.body.message).toMatch(/demo/i);
  };

  it('refuses account changes', async () => {
    expectRefused(
      await request(app)
        .post('/api/v1/user/password/change')
        .set('Cookie', demo.cookie)
        .send({ currentPassword: 'whatever1', newPassword: 'whatever2' })
    );
    expectRefused(
      await request(app)
        .post('/api/v1/user/profile/edit')
        .set('Cookie', demo.cookie)
        .field('bio', 'defaced')
    );
    expectRefused(
      await request(app)
        .patch('/api/v1/user/privacy')
        .set('Cookie', demo.cookie)
        .send({ isPrivate: false })
    );
    expectRefused(
      await request(app)
        .delete('/api/v1/user/account')
        .set('Cookie', demo.cookie)
        .send({ password: 'whatever1' })
    );
    expectRefused(
      await request(app)
        .post(`/api/v1/user/follow-requests/${new mongoose.Types.ObjectId()}/accept`)
        .set('Cookie', demo.cookie)
    );
    expectRefused(
      await request(app)
        .post('/api/v1/push/subscribe')
        .set('Cookie', demo.cookie)
        .send({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'a', auth: 'b' } })
    );

    const account = await User.findOne({ isDemo: true });
    expect(account.bio).toBe(DEMO_ACCOUNT.bio);
    expect(account.isPrivate).toBe(true);
  });

  it('lets it comment on its own posts only', async () => {
    expectRefused(
      await request(app)
        .post(`/api/v1/post/${samplePost._id}/comment`)
        .set('Cookie', demo.cookie)
        .send({ text: 'on a sample post' })
    );
    expectRefused(
      await request(app)
        .post(`/api/v1/post/${realPost._id}/comment`)
        .set('Cookie', demo.cookie)
        .send({ text: 'on a real post' })
    );
    expect(await Comment.countDocuments({ author: demo.user._id })).toBe(0);

    const own = await request(app)
      .post(`/api/v1/post/${ownPost._id}/comment`)
      .set('Cookie', demo.cookie)
      .send({ text: 'on my own post' });
    expect(own.status).toBe(201);
  });

  it('lets it message sample accounts only, and keeps its one group as it is', async () => {
    expectRefused(
      await request(app)
        .post(`/api/v1/message/send/${real.user._id}`)
        .set('Cookie', demo.cookie)
        .send({ message: 'hello real person' })
    );
    expect(await Message.countDocuments({ recieverId: real.user._id })).toBe(0);

    const meera = await persona('meera');
    const aarav = await persona('aarav');
    const ok = await request(app)
      .post(`/api/v1/message/send/${meera._id}`)
      .set('Cookie', demo.cookie)
      .send({ message: 'hello sample account' });
    expect(ok.status).toBe(201);

    expectRefused(
      await request(app)
        .post('/api/v1/message/group')
        .set('Cookie', demo.cookie)
        .send({ name: 'new group', participantIds: [meera._id, aarav._id] })
    );
    const group = await Conversation.findOne({ isGroup: true });
    expectRefused(
      await request(app)
        .post(`/api/v1/message/group/${group._id}/members`)
        .set('Cookie', demo.cookie)
        .send({ userId: real.user._id })
    );
    expectRefused(
      await request(app)
        .delete(`/api/v1/message/group/${group._id}/members/me`)
        .set('Cookie', demo.cookie)
    );
    expect(await Conversation.countDocuments({ isGroup: true })).toBe(1);
  });

  it('never sends follow requests, and cannot reply to a real story', async () => {
    expectRefused(
      await request(app)
        .post(`/api/v1/user/followorunfollow/${privateReal.user._id}`)
        .set('Cookie', demo.cookie)
    );
    expect(await FollowRequest.countDocuments({ from: demo.user._id })).toBe(0);

    // Following a public account is fine, but a story reply is a message
    await request(app)
      .post(`/api/v1/user/followorunfollow/${real.user._id}`)
      .set('Cookie', demo.cookie)
      .expect(200);
    const story = await Story.create({ image: 'https://example.com/s.jpg', author: real.user._id });
    expectRefused(
      await request(app)
        .post(`/api/v1/story/${story._id}/reply`)
        .set('Cookie', demo.cookie)
        .send({ message: 'nice story' })
    );
  });

  it('may like, bookmark, vote and follow, without notifying real people', async () => {
    await request(app).post(`/api/v1/post/${realPost._id}/like`).set('Cookie', demo.cookie).expect(200);
    await request(app).post(`/api/v1/post/${realPost._id}/bookmark`).set('Cookie', demo.cookie).expect(200);
    const pollPost = await seededPost('p04');
    await request(app)
      .post(`/api/v1/post/${pollPost._id}/vote`)
      .set('Cookie', demo.cookie)
      .send({ optionIndex: 2 })
      .expect(200);
    expect(await Like.exists({ user: demo.user._id, post: realPost._id })).not.toBeNull();
    // The like and the follow above reached the real account silently
    expect(await Notification.countDocuments({ recipient: real.user._id })).toBe(0);
    expect(await Notification.countDocuments({ sender: demo.user._id })).toBe(0);
  });
});

describe('the demo account is invisible to everyone else', () => {
  let demo;
  let secret; // an extra post by the demo account
  let ownPost;

  const viewers = () => [
    ['a guest', null],
    ['a normal user', real.cookie],
  ];
  const get = (url, cookie) => {
    const req = request(app).get(url);
    if (cookie) req.set('Cookie', cookie);
    return req;
  };

  beforeAll(async () => {
    demo = await demoLogin();
    ownPost = await seededPost('d01');
    secret = await Post.create({
      caption: 'demosecret caption #demosecret',
      hashtags: ['demosecret'],
      image: 'https://example.com/secret.jpg',
      author: demo.user._id,
      poll: { question: 'q?', options: [{ text: 'a', votes: [] }, { text: 'b', votes: [] }] },
    });
    await User.updateOne({ _id: demo.user._id }, { $push: { posts: secret._id } });
  });

  it('never shows its posts in feed, explore, search, hashtags or the public API', async () => {
    const hiddenIds = (await Post.find({ author: demo.user._id })).map((p) => p._id.toString());
    expect(hiddenIds.length).toBeGreaterThanOrEqual(3);
    const containsHidden = (posts) =>
      posts.some((p) => hiddenIds.includes((p._id || p.id).toString()));

    // The demo account itself does see them
    expect(containsHidden(await feedFor(demo.cookie))).toBe(true);

    for (const [who, cookie] of viewers()) {
      expect(containsHidden(await feedFor(cookie)), `${who}: feed`).toBe(false);

      const explore = await get('/api/v1/post/explore?limit=60', cookie);
      expect(explore.body.posts.length).toBeGreaterThan(0);
      expect(containsHidden(explore.body.posts), `${who}: explore`).toBe(false);

      for (const q of ['demosecret', 'Sunday view', 'Testing the waters']) {
        const search = await get(`/api/v1/post/search?q=${encodeURIComponent(q)}`, cookie);
        expect(search.status).toBe(200);
        expect(containsHidden(search.body.posts), `${who}: search "${q}"`).toBe(false);
      }
      for (const tag of ['demosecret', 'weekend', 'firstpost']) {
        const tagged = await get(`/api/v1/post/tags/${tag}`, cookie);
        expect(tagged.status).toBe(200);
        expect(containsHidden(tagged.body.posts), `${who}: #${tag}`).toBe(false);
      }

      expect((await get(`/api/v1/post/${secret._id}`, cookie)).status, `${who}: post`).toBe(404);
      expect((await get(`/api/v1/post/${ownPost._id}/comment/all`, cookie)).status, `${who}: comments`).toBe(404);
      expect((await get(`/api/v1/post/${secret._id}/similar`, cookie)).status, `${who}: similar`).toBe(404);

      const profile = await get(`/api/v1/user/${demo.user._id}/profile`, cookie);
      expect(profile.body.user.restricted, `${who}: profile`).toBe(true);
      expect(profile.body.user.posts).toEqual([]);
    }

    // Public API (never authenticated)
    const publicPosts = [];
    let cursor = null;
    do {
      const page = await get(`/api/public/v1/posts?limit=20${cursor ? `&cursor=${cursor}` : ''}`);
      publicPosts.push(...page.body.posts);
      cursor = page.body.nextCursor;
    } while (cursor);
    expect(publicPosts.length).toBeGreaterThan(0);
    expect(containsHidden(publicPosts)).toBe(false);
    const publicSearch = await get('/api/public/v1/search/posts?q=demosecret');
    expect(publicSearch.body.posts).toEqual([]);
    expect((await get(`/api/public/v1/posts/${secret._id}`)).status).toBe(404);
    expect((await get(`/api/public/v1/users/${demo.user.username}`)).status).toBe(404);
  });

  it('cannot be liked, commented on, saved or voted on by anyone else', async () => {
    expect(
      (await get(`/api/v1/post/${secret._id}/like`, real.cookie)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/post/${secret._id}/comment`)
          .set('Cookie', real.cookie)
          .send({ text: 'graffiti' })
      ).status
    ).toBe(404);
    expect((await get(`/api/v1/post/${secret._id}/bookmark`, real.cookie)).status).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/post/${secret._id}/vote`)
          .set('Cookie', real.cookie)
          .send({ optionIndex: 0 })
      ).status
    ).toBe(404);
    expect(await Like.countDocuments({ post: secret._id })).toBe(0);
    expect(await Comment.countDocuments({ post: secret._id })).toBe(0);
    expect((await User.findById(real.user._id)).bookmarks).toHaveLength(0);
  });

  it('cannot be followed or messaged by a real user', async () => {
    const follow = await request(app).post(`/api/v1/user/followorunfollow/${demo.user._id}`).set("Cookie", real.cookie);
    expect(follow.status).toBe(403);
    expect(await Follow.exists({ follower: real.user._id, following: demo.user._id })).toBeNull();
    expect(await FollowRequest.countDocuments({ to: demo.user._id })).toBe(0);

    const message = await request(app)
      .post(`/api/v1/message/send/${demo.user._id}`)
      .set('Cookie', real.cookie)
      .send({ message: 'hello demo' });
    expect(message.status).toBe(403);
    expect(await Message.countDocuments({ senderId: real.user._id })).toBe(0);

    const group = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', real.cookie)
      .send({ name: 'trap', participantIds: [demo.user._id, privateReal.user._id] });
    expect(group.status).toBe(403);

    const suggested = await get('/api/v1/user/suggested?limit=20', real.cookie);
    expect(suggested.body.users.map((u) => u._id)).not.toContain(demo.user._id);
  });

  it('sample accounts can be followed but take no messages', async () => {
    const tara = await persona('tara');
    const follow = await request(app).post(`/api/v1/user/followorunfollow/${tara._id}`).set("Cookie", real.cookie);
    expect(follow.status).toBe(200);
    expect(follow.body.type).toBe('follow');
    // ...and nobody is notified, because nobody reads a sample account
    expect(await Notification.countDocuments({ recipient: tara._id })).toBe(0);

    const message = await request(app)
      .post(`/api/v1/message/send/${tara._id}`)
      .set('Cookie', real.cookie)
      .send({ message: 'hello tara' });
    expect(message.status).toBe(403);

    const login = await request(app)
      .post('/api/v1/user/login')
      .send({ email: tara.email, password: 'password123' });
    expect(login.status).toBe(401);
  });

  it('does not take over a real account that already owns the name "demo"', async () => {
    // Remove the demo world's accounts, let a real person register "demo",
    // then start the demo again.
    const before = await User.findOne({ isDemo: true });
    await User.deleteMany({ $or: [{ isDemo: true }, { isDemoPersona: true }] });
    const squatter = await createUserAndLogin({ username: 'demo', email: 'squatter@example.com' });

    const fresh = await demoLogin();
    expect(fresh.user._id).not.toBe(squatter.user._id);
    expect(fresh.user._id).not.toBe(before._id.toString());
    expect(fresh.user.username).toBe(DEMO_ACCOUNT.usernames[1]);
    const untouched = await User.findById(squatter.user._id);
    expect(untouched.isDemo).toBeUndefined();
    expect(untouched.isPrivate).toBe(false);
    expect(await User.countDocuments({ isDemo: true })).toBe(1);
  });
});
