import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import cloudinary from '../utils/cloudinary.js';
import { Post } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { Follow } from '../models/follow.model.js';
import { Comment } from '../models/comment.model.js';
import { Conversation } from '../models/conversation.model.js';
import { Story } from '../models/story.model.js';
import { MediaCleanup } from '../models/mediaCleanup.model.js';
import { sweepExpiredMedia } from '../utils/mediaCleanup.js';
import { createUserAndLogin, PASSWORD } from './helpers.js';

// Fixes from the 2026-12-26 audit that were still open: private posts that
// leaked through chats and comment likes, limits on text and uploads,
// account deletion, media clean-up and sign-in answers.

let n = 0;
const fresh = (name) => {
  n += 1;
  return createUserAndLogin({ username: `${name}${n}`, email: `${name}${n}@example.com` });
};

const makePrivate = (account) =>
  request(app).patch('/api/v1/user/privacy').set('Cookie', account.cookie).send({ isPrivate: true });

const postBy = (account, extra = {}) =>
  Post.create({
    caption: 'a post',
    image: 'https://example.com/p.jpg',
    author: account.user._id,
    ...extra,
  });

const follow = (who, whom) => Follow.create({ follower: who.user._id, following: whom.user._id });

// Lets a test see which Cloudinary assets would be deleted, without any
// network call: a fake cloud name and keys, and a stubbed destroy().
const fakeCloudinary = () => {
  const saved = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'].map(
    (k) => [k, process.env[k]]
  );
  process.env.CLOUDINARY_CLOUD_NAME = 'testcloud';
  process.env.CLOUDINARY_API_KEY = 'k';
  process.env.CLOUDINARY_API_SECRET = 's';
  const destroy = vi.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
  return {
    destroy,
    restore: () => {
      for (const [k, v] of saved) process.env[k] = v;
      destroy.mockRestore();
    },
  };
};
const asset = (type, id) => `https://res.cloudinary.com/testcloud/${type}/upload/v1/${id}.${type === 'video' ? 'mp4' : 'jpg'}`;

let cleanup = null;
afterEach(() => {
  cleanup?.restore();
  cleanup = null;
});

describe('posts shared into chats', () => {
  let owner;
  let friend;
  let stranger;
  let secret;

  beforeAll(async () => {
    owner = await fresh('shareowner');
    friend = await fresh('sharefriend');
    stranger = await fresh('sharestranger');
    await makePrivate(owner);
    await follow(friend, owner);
    secret = await postBy(owner, { caption: 'only for followers' });
  });

  it('cannot be shared by someone who cannot see the post', async () => {
    const res = await request(app)
      .post(`/api/v1/message/send/${friend.user._id}`)
      .set('Cookie', stranger.cookie)
      .send({ postId: secret._id });
    expect(res.status).toBe(404);
  });

  it('reach a recipient who does not follow the account only as "private"', async () => {
    const sent = await request(app)
      .post(`/api/v1/message/send/${stranger.user._id}`)
      .set('Cookie', friend.cookie)
      .send({ postId: secret._id });
    expect(sent.status).toBe(201);
    // The sender may see it, so the sender's copy is complete
    expect(sent.body.newMessage.post.caption).toBe('only for followers');
    expect(sent.body.newMessage.post.author.isPrivate).toBeUndefined();

    const thread = await request(app)
      .get(`/api/v1/message/all/${friend.user._id}`)
      .set('Cookie', stranger.cookie);
    const shared = thread.body.messages.find((m) => m.post);
    expect(shared.post.hidden).toBe(true);
    expect(shared.post.image).toBeUndefined();
    expect(shared.post.caption).toBeUndefined();
    expect(shared.post.author.username).toBe(owner.user.username);
  });

  it('stay visible to a recipient who follows the account', async () => {
    const other = await fresh('sharefollower');
    await follow(other, owner);
    await request(app)
      .post(`/api/v1/message/send/${other.user._id}`)
      .set('Cookie', friend.cookie)
      .send({ postId: secret._id })
      .expect(201);
    const thread = await request(app)
      .get(`/api/v1/message/all/${friend.user._id}`)
      .set('Cookie', other.cookie);
    const shared = thread.body.messages.find((m) => m.post);
    expect(shared.post.hidden).toBeUndefined();
    expect(shared.post.caption).toBe('only for followers');
  });

  it('are hidden in group chats the same way', async () => {
    const group = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', friend.cookie)
      .send({ name: 'mixed', participantIds: [stranger.user._id, (await fresh('sharegroup')).user._id] });
    expect(group.status).toBe(201);
    const groupId = group.body.group._id;
    await request(app)
      .post(`/api/v1/message/group/${groupId}/send`)
      .set('Cookie', friend.cookie)
      .send({ postId: secret._id })
      .expect(201);
    const seen = await request(app)
      .get(`/api/v1/message/group/${groupId}`)
      .set('Cookie', stranger.cookie);
    const shared = seen.body.messages.find((m) => m.post);
    expect(shared.post.hidden).toBe(true);
    expect(shared.post.image).toBeUndefined();
  });
});

describe('private posts elsewhere', () => {
  it('a comment under one cannot be liked by a non-follower', async () => {
    const owner = await fresh('cl_owner');
    const outsider = await fresh('cl_out');
    await makePrivate(owner);
    const post = await postBy(owner);
    const comment = await Comment.create({ text: 'hi', author: owner.user._id, post: post._id });
    const res = await request(app)
      .post(`/api/v1/post/comment/${comment._id}/like`)
      .set('Cookie', outsider.cookie);
    expect(res.status).toBe(404);
    expect((await Comment.findById(comment._id)).likes).toHaveLength(0);

    const own = await request(app)
      .post(`/api/v1/post/comment/${comment._id}/like`)
      .set('Cookie', owner.cookie);
    expect(own.status).toBe(200);
  });

  it('a saved one is not shown after you stop following the account', async () => {
    const owner = await fresh('bm_owner');
    const reader = await fresh('bm_reader');
    await makePrivate(owner);
    const edge = await follow(reader, owner);
    const post = await postBy(owner);
    const pub = await postBy(reader, { caption: 'my own' });
    await User.updateOne({ _id: reader.user._id }, { $set: { bookmarks: [post._id, pub._id] } });

    const before = await request(app)
      .get(`/api/v1/user/${reader.user._id}/profile`)
      .set('Cookie', reader.cookie);
    expect(before.body.user.bookmarks.map((p) => p._id)).toContain(post._id.toString());

    await Follow.deleteOne({ _id: edge._id });
    const after = await request(app)
      .get(`/api/v1/user/${reader.user._id}/profile`)
      .set('Cookie', reader.cookie);
    const ids = after.body.user.bookmarks.map((p) => p._id);
    expect(ids).not.toContain(post._id.toString());
    expect(ids).toContain(pub._id.toString());
  });
});

describe('text limits on the server', () => {
  let a;
  let b;
  let post;
  beforeAll(async () => {
    a = await fresh('lim_a');
    b = await fresh('lim_b');
    post = await postBy(a);
  });

  it('messages must be text of at most 2000 characters', async () => {
    const send = (message) =>
      request(app).post(`/api/v1/message/send/${b.user._id}`).set('Cookie', a.cookie).send({ message });
    expect((await send({ text: 'x' })).status).toBe(400);
    expect((await send(42)).status).toBe(400);
    expect((await send('x'.repeat(2001))).status).toBe(400);
    expect((await send('x'.repeat(2000))).status).toBe(201);
  });

  it('comments must be text of at most 1000 characters', async () => {
    const comment = (text) =>
      request(app).post(`/api/v1/post/${post._id}/comment`).set('Cookie', b.cookie).send({ text });
    expect((await comment({ evil: true })).status).toBe(400);
    expect((await comment('y'.repeat(1001))).status).toBe(400);
    expect((await comment('  fine  ')).status).toBe(201);
    const saved = await Comment.findOne({ post: post._id }).sort({ createdAt: -1 });
    expect(saved.text).toBe('fine');
  });

  it('an edited caption is limited to 2200 characters', async () => {
    const edit = (caption) =>
      request(app).put(`/api/v1/post/${post._id}/caption`).set('Cookie', a.cookie).send({ caption });
    expect((await edit('z'.repeat(2201))).status).toBe(400);
    expect((await edit('z'.repeat(2200))).status).toBe(200);
  });
});

describe('uploads', () => {
  it('an avatar over 10 MB is refused with the real limit in the message', async () => {
    const me = await fresh('upl');
    const big = Buffer.alloc(11 * 1024 * 1024, 1);
    const res = await request(app)
      .post('/api/v1/user/profile/edit')
      .set('Cookie', me.cookie)
      .attach('profilePicture', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/10 MB/);
  });

  it('a story must be an image', async () => {
    const me = await fresh('uplstory');
    const res = await request(app)
      .post('/api/v1/story')
      .set('Cookie', me.cookie)
      .attach('image', Buffer.from('fake'), { filename: 'clip.mp4', contentType: 'video/mp4' });
    expect(res.status).toBe(400);
  });
});

describe('deleting an account', () => {
  it('leaves group chats running for everyone else', async () => {
    const leaving = await fresh('del_leaving');
    const staying = await fresh('del_staying');
    const third = await fresh('del_third');
    const group = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', leaving.cookie)
      .send({ name: 'friends', participantIds: [staying.user._id, third.user._id] });
    const groupId = group.body.group._id;
    await request(app)
      .post(`/api/v1/message/send/${staying.user._id}`)
      .set('Cookie', leaving.cookie)
      .send({ message: 'bye' })
      .expect(201);

    await request(app)
      .delete('/api/v1/user/account')
      .set('Cookie', leaving.cookie)
      .send({ password: PASSWORD })
      .expect(200);

    const kept = await Conversation.findById(groupId);
    expect(kept).not.toBeNull();
    const members = kept.participants.map(String);
    expect(members).not.toContain(String(leaving.user._id));
    expect(members).toEqual(expect.arrayContaining([String(staying.user._id), String(third.user._id)]));
    // The admin role passed to someone still in the group
    expect(members).toContain(String(kept.admin));
    // The direct conversation with the deleted account is gone
    expect(
      await Conversation.exists({ isGroup: { $ne: true }, participants: leaving.user._id })
    ).toBeNull();
  });

  it('removes its pictures, videos, stories and avatar from Cloudinary', async () => {
    const me = await fresh('del_media');
    await User.updateOne({ _id: me.user._id }, { $set: { profilePicture: asset('image', 'avatar1') } });
    await postBy(me, { image: asset('image', 'poster1'), video: asset('video', 'clip1'), mediaType: 'video' });
    await Story.create({ author: me.user._id, image: asset('image', 'story1') });
    cleanup = fakeCloudinary();

    await request(app)
      .delete('/api/v1/user/account')
      .set('Cookie', me.cookie)
      .send({ password: PASSWORD })
      .expect(200);

    const calls = cleanup.destroy.mock.calls.map(([id, opts]) => `${opts?.resource_type}:${id}`);
    expect(calls).toEqual(
      expect.arrayContaining(['image:avatar1', 'image:poster1', 'video:clip1', 'image:story1'])
    );
  });
});

describe('expired story pictures', () => {
  it('are deleted from Cloudinary once due, and only then', async () => {
    cleanup = fakeCloudinary();
    const now = new Date();
    await MediaCleanup.create([
      { url: asset('image', 'old-story'), deleteAfter: new Date(now.getTime() - 1000) },
      { url: asset('image', 'new-story'), deleteAfter: new Date(now.getTime() + 60 * 60 * 1000) },
    ]);
    const handled = await sweepExpiredMedia({ now });
    expect(handled).toBe(1);
    const ids = cleanup.destroy.mock.calls.map(([id]) => id);
    expect(ids).toContain('old-story');
    expect(ids).not.toContain('new-story');
    expect(await MediaCleanup.countDocuments({ url: asset('image', 'new-story') })).toBe(1);
    expect(await MediaCleanup.countDocuments({ url: asset('image', 'old-story') })).toBe(0);
  });
});

describe('accounts and sign-in', () => {
  it('sign-up signs the new account in', async () => {
    const res = await request(app)
      .post('/api/v1/user/register')
      .send({ username: 'straightin', email: 'StraightIn@Example.com', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.user.username).toBe('straightin');
    expect(res.body.user.email).toBe('straightin@example.com');
    expect(String(res.headers['set-cookie'])).toMatch(/token=/);
  });

  it('usernames and emails are unique whatever their case', async () => {
    const dupName = await request(app)
      .post('/api/v1/user/register')
      .send({ username: 'STRAIGHTIN', email: 'other1@example.com', password: PASSWORD });
    expect(dupName.status).toBe(409);
    const dupMail = await request(app)
      .post('/api/v1/user/register')
      .send({ username: 'someoneelse', email: 'STRAIGHTIN@example.COM', password: PASSWORD });
    expect(dupMail.status).toBe(409);
  });

  it('an email address signs in whatever its case', async () => {
    const res = await request(app)
      .post('/api/v1/user/login')
      .send({ email: 'StraightIn@EXAMPLE.com', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('an unknown address and a wrong password get the same answer', async () => {
    const unknown = await request(app)
      .post('/api/v1/user/login')
      .send({ email: 'nobody-at-all@example.com', password: PASSWORD });
    const wrong = await request(app)
      .post('/api/v1/user/login')
      .send({ email: 'straightin@example.com', password: 'not-the-password' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });
});
