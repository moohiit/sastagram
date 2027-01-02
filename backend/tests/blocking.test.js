import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { Post } from '../models/post.model.js';
import { Comment } from '../models/comment.model.js';
import { Notification } from '../models/notification.model.js';
import { Conversation } from '../models/conversation.model.js';
import { createUserAndLogin } from './helpers.js';

// A block, in either direction, reaches past profiles, DMs and stories: each
// person's posts, comments and notifications disappear for the other, and the
// two cannot end up in one group chat.

let ann; // blocks ben
let ben; // blocked by ann
let cat; // a third person both of them know
let dan;
let annPost;
let benPost;
let catPost;
let benComment;
let benReply;
let catComment;

const makePost = (author, caption) =>
  Post.create({ caption, image: 'https://example.com/b.jpg', author: author.user._id, hashtags: ['blocktag'] });

const comment = async (who, post, text, parentId) => {
  const res = await request(app)
    .post(`/api/v1/post/${post._id}/comment`)
    .set('Cookie', who.cookie)
    .send({ text, ...(parentId ? { parentId } : {}) });
  expect(res.status).toBe(201);
  return res.body.comment;
};

const idsOf = (posts) => posts.map((p) => String(p._id));

beforeAll(async () => {
  ann = await createUserAndLogin({ username: 'blkann', email: 'blkann@example.com' });
  ben = await createUserAndLogin({ username: 'blkben', email: 'blkben@example.com' });
  cat = await createUserAndLogin({ username: 'blkcat', email: 'blkcat@example.com' });
  dan = await createUserAndLogin({ username: 'blkdan', email: 'blkdan@example.com' });
  annPost = await makePost(ann, 'ann posts #blocktag');
  benPost = await makePost(ben, 'ben posts #blocktag');
  catPost = await makePost(cat, 'cat posts #blocktag');
  // Before the block: ben follows ann (a notification for ann) and both of
  // them comment under cat's post
  await request(app).post(`/api/v1/user/followorunfollow/${ann.user._id}`).set('Cookie', ben.cookie).expect(200);
  catComment = await comment(cat, catPost, 'first!');
  benComment = await comment(ben, catPost, 'ben was here');
  benReply = await comment(ben, catPost, 'ben replies to cat', catComment._id);
  await comment(ann, catPost, 'ann was here');
  await comment(dan, catPost, 'dan replies to ben', benComment._id);
  expect(await Notification.exists({ recipient: ann.user._id, sender: ben.user._id })).not.toBeNull();

  await request(app).post(`/api/v1/user/block/${ben.user._id}`).set('Cookie', ann.cookie).expect(200);
});

describe('blocking: notifications', () => {
  it('hides what the other person did before the block from the notification list', async () => {
    const res = await request(app).get('/api/v1/notification').set('Cookie', ann.cookie);
    expect(res.status).toBe(200);
    expect(res.body.notifications.some((n) => String(n.sender._id) === ben.user._id)).toBe(false);
    const unread = await Notification.countDocuments({ recipient: ann.user._id, sender: { $ne: ben.user._id }, read: false });
    expect(res.body.unreadCount).toBe(unread);
  });

  it('sends no notification for a mention, a comment like or a reply across a block', async () => {
    const before = await Notification.countDocuments({ recipient: ann.user._id, sender: ben.user._id });
    // ben @mentions ann under cat's post
    await comment(ben, catPost, 'hey @blkann look');
    // ben likes ann's comment under cat's post
    const annComment = await Comment.findOne({ author: ann.user._id, post: catPost._id });
    await request(app).post(`/api/v1/post/comment/${annComment._id}/like`).set('Cookie', ben.cookie).expect(200);
    // and the other way round: ann replies to ben's comment
    await comment(ann, catPost, 'ann replies to ben', benComment._id);
    expect(await Notification.countDocuments({ recipient: ann.user._id, sender: ben.user._id })).toBe(before);
    expect(await Notification.countDocuments({ recipient: ben.user._id, sender: ann.user._id })).toBe(0);
    // cat still hears from both
    expect(await Notification.countDocuments({ recipient: cat.user._id, sender: ben.user._id })).toBeGreaterThan(0);
  });
});

describe('blocking: posts and comments', () => {
  it('leaves each other\'s posts out of the feed, Explore, hashtags and search, both ways', async () => {
    for (const [viewer, hidden, shown] of [
      [ann, benPost, catPost],
      [ben, annPost, catPost],
    ]) {
      const feed = await request(app).get('/api/v1/post/all?limit=30').set('Cookie', viewer.cookie);
      expect(idsOf(feed.body.posts)).not.toContain(String(hidden._id));
      expect(idsOf(feed.body.posts)).toContain(String(shown._id));

      const explore = await request(app).get('/api/v1/post/explore').set('Cookie', viewer.cookie);
      expect(idsOf(explore.body.posts)).not.toContain(String(hidden._id));
      expect(idsOf(explore.body.posts)).toContain(String(shown._id));

      const tag = await request(app).get('/api/v1/post/tags/blocktag').set('Cookie', viewer.cookie);
      expect(idsOf(tag.body.posts)).not.toContain(String(hidden._id));
      expect(idsOf(tag.body.posts)).toContain(String(shown._id));

      const search = await request(app).get('/api/v1/post/search?q=posts').set('Cookie', viewer.cookie);
      expect(idsOf(search.body.posts)).not.toContain(String(hidden._id));
      expect(idsOf(search.body.posts)).toContain(String(shown._id));
    }
    // Someone outside the block still sees both
    const feed = await request(app).get('/api/v1/post/all?limit=30').set('Cookie', cat.cookie);
    expect(idsOf(feed.body.posts)).toEqual(expect.arrayContaining([String(annPost._id), String(benPost._id)]));
  });

  it('answers "not found" for the other person\'s post page, likes, comments and votes', async () => {
    const page = await request(app).get(`/api/v1/post/${annPost._id}`).set('Cookie', ben.cookie);
    expect(page.status).toBe(404);
    const back = await request(app).get(`/api/v1/post/${benPost._id}`).set('Cookie', ann.cookie);
    expect(back.status).toBe(404);
    const like = await request(app).post(`/api/v1/post/${annPost._id}/like`).set('Cookie', ben.cookie);
    expect(like.status).toBe(404);
    const thread = await request(app).get(`/api/v1/post/${annPost._id}/comment/all`).set('Cookie', ben.cookie);
    expect(thread.status).toBe(404);
    const reply = await request(app)
      .post(`/api/v1/post/${annPost._id}/comment`)
      .set('Cookie', ben.cookie)
      .send({ text: 'let me in' });
    expect(reply.status).toBe(404);
    // A guest and cat still see ann's post
    expect((await request(app).get(`/api/v1/post/${annPost._id}`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/post/${annPost._id}`).set('Cookie', cat.cookie)).status).toBe(200);
  });

  it('leaves the other person\'s comments (and the replies under them) out of threads and previews', async () => {
    const thread = await request(app).get(`/api/v1/post/${catPost._id}/comment/all`).set('Cookie', ann.cookie);
    expect(thread.status).toBe(200);
    const ids = thread.body.comments.map((c) => String(c._id));
    expect(ids).not.toContain(String(benComment._id));
    expect(ids).not.toContain(String(benReply._id));
    expect(thread.body.comments.some((c) => c.text === 'dan replies to ben')).toBe(false);
    expect(ids).toContain(String(catComment._id));
    expect(thread.body.comments.every((c) => String(c.author._id) !== ben.user._id)).toBe(true);

    const page = await request(app).get(`/api/v1/post/${catPost._id}`).set('Cookie', ann.cookie);
    expect(page.body.post.comments.every((c) => String(c.author._id) !== ben.user._id)).toBe(true);
    const feed = await request(app).get('/api/v1/post/all?limit=30').set('Cookie', ann.cookie);
    const preview = feed.body.posts.find((p) => String(p._id) === String(catPost._id));
    expect(preview.comments.length).toBeGreaterThan(0);
    expect(preview.comments.every((c) => String(c.author._id) !== ben.user._id)).toBe(true);

    // ben does not see ann's comments either; cat sees everyone's
    const bens = await request(app).get(`/api/v1/post/${catPost._id}/comment/all`).set('Cookie', ben.cookie);
    expect(bens.body.comments.every((c) => String(c.author._id) !== ann.user._id)).toBe(true);
    const cats = await request(app).get(`/api/v1/post/${catPost._id}/comment/all`).set('Cookie', cat.cookie);
    expect(cats.body.comments.some((c) => String(c.author._id) === ben.user._id)).toBe(true);
    expect(cats.body.comments.some((c) => String(c.author._id) === ann.user._id)).toBe(true);
  });

  it('does not suggest or find the other person', async () => {
    const suggested = await request(app).get('/api/v1/user/suggested?limit=20').set('Cookie', ann.cookie);
    expect(suggested.status).toBe(200);
    expect(suggested.body.users.map((u) => String(u._id))).not.toContain(ben.user._id);
    const theirs = await request(app).get('/api/v1/user/suggested?limit=20').set('Cookie', ben.cookie);
    expect(theirs.body.users.map((u) => String(u._id))).not.toContain(ann.user._id);

    const search = await request(app).get('/api/v1/user/search?q=blk').set('Cookie', ben.cookie);
    const names = search.body.users.map((u) => u.username);
    expect(names).not.toContain('blkann');
    expect(names).toContain('blkcat');
  });

  it('shows a post shared into a chat by a third person as unavailable, without its author', async () => {
    const sent = await request(app)
      .post(`/api/v1/message/send/${ann.user._id}`)
      .set('Cookie', cat.cookie)
      .send({ postId: String(benPost._id) });
    expect(sent.status).toBe(201);
    const thread = await request(app).get(`/api/v1/message/all/${cat.user._id}`).set('Cookie', ann.cookie);
    const shared = thread.body.messages.find((m) => m.post);
    expect(shared.post).toEqual({ _id: String(benPost._id), hidden: true });
  });
});

describe('blocking: group chats', () => {
  it('refuses a new group with two people on either side of a block', async () => {
    const made = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', cat.cookie)
      .send({ name: 'awkward', participantIds: [ann.user._id, ben.user._id] });
    expect(made.status).toBe(403);
    expect(made.body.message).not.toMatch(/blkann|blkben/);
    expect(await Conversation.exists({ name: 'awkward' })).toBeNull();

    // The creator being the blocked one is refused as well
    const own = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', ben.cookie)
      .send({ name: 'mine', participantIds: [ann.user._id, cat.user._id] });
    expect(own.status).toBe(403);
  });

  it('refuses to add someone who is on either side of a block with any member', async () => {
    const made = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', cat.cookie)
      .send({ name: 'with ann', participantIds: [ann.user._id, dan.user._id] });
    expect(made.status).toBe(201);
    const groupId = made.body.group._id;

    // cat (the admin) has no block with ben, but ann, a member, does
    const added = await request(app)
      .post(`/api/v1/message/group/${groupId}/members`)
      .set('Cookie', cat.cookie)
      .send({ userId: ben.user._id });
    expect(added.status).toBe(403);
    const group = await Conversation.findById(groupId);
    expect(group.participants.map(String)).not.toContain(ben.user._id);

    // Without a block the same add works
    const eve = await createUserAndLogin({ username: 'blkeve', email: 'blkeve@example.com' });
    const ok = await request(app)
      .post(`/api/v1/message/group/${groupId}/members`)
      .set('Cookie', cat.cookie)
      .send({ userId: eve.user._id });
    expect(ok.status).toBe(200);
  });
});

describe('blocking: unblock', () => {
  it('brings the posts and comments back', async () => {
    await request(app).post(`/api/v1/user/unblock/${ben.user._id}`).set('Cookie', ann.cookie).expect(200);
    const feed = await request(app).get('/api/v1/post/all?limit=30').set('Cookie', ann.cookie);
    expect(idsOf(feed.body.posts)).toContain(String(benPost._id));
    const thread = await request(app).get(`/api/v1/post/${catPost._id}/comment/all`).set('Cookie', ann.cookie);
    expect(thread.body.comments.map((c) => String(c._id))).toContain(String(benComment._id));
  });
});
