import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { Post } from '../models/post.model.js';
import { Like } from '../models/like.model.js';
import { createUserAndLogin } from './helpers.js';

let author; // { cookie, user }
let other; // second user, for authorization checks

beforeAll(async () => {
  author = await createUserAndLogin({ username: 'postauthor', email: 'author@example.com' });
  other = await createUserAndLogin({ username: 'otheruser', email: 'other@example.com' });
});

// Create a post directly via the model (the HTTP addpost path uploads to
// Cloudinary, which tests must not touch).
const makePost = (caption) =>
  Post.create({
    caption,
    image: 'https://example.com/fake-image.jpg',
    author: author.user._id,
  });

describe('GET /api/v1/post/all pagination', () => {
  it('returns 10 posts + nextCursor, then the remaining 5 with a null cursor', async () => {
    await Post.deleteMany({});
    for (let i = 1; i <= 15; i++) {
      await makePost(`post ${i}`);
    }

    const page1 = await request(app).get('/api/v1/post/all').set('Cookie', author.cookie);
    expect(page1.status).toBe(200);
    expect(page1.body.posts).toHaveLength(10);
    expect(page1.body.nextCursor).toBeTruthy();
    // Newest first
    expect(page1.body.posts[0].caption).toBe('post 15');

    const page2 = await request(app)
      .get(`/api/v1/post/all?cursor=${page1.body.nextCursor}`)
      .set('Cookie', author.cookie);
    expect(page2.status).toBe(200);
    expect(page2.body.posts).toHaveLength(5);
    expect(page2.body.nextCursor).toBeNull();
    expect(page2.body.posts[4].caption).toBe('post 1');

    // No overlap between pages
    const ids1 = page1.body.posts.map((p) => p._id);
    const ids2 = page2.body.posts.map((p) => p._id);
    expect(ids1.filter((id) => ids2.includes(id))).toHaveLength(0);
  });
});

describe('like / dislike', () => {
  it('likes then dislikes a post', async () => {
    const post = await makePost('likeable');

    const like = await request(app)
      .post(`/api/v1/post/${post._id}/like`)
      .set('Cookie', other.cookie);
    expect(like.status).toBe(200);
    expect(like.body.success).toBe(true);
    // Stage 3: likes live in the Like collection only
    expect(await Like.countDocuments({ post: post._id, user: other.user._id })).toBe(1);

    const dislike = await request(app)
      .post(`/api/v1/post/${post._id}/dislike`)
      .set('Cookie', other.cookie);
    expect(dislike.status).toBe(200);
    expect(await Like.countDocuments({ post: post._id, user: other.user._id })).toBe(0);
  });
});

describe('comments', () => {
  it('adds a comment', async () => {
    const post = await makePost('commentable');
    const res = await request(app)
      .post(`/api/v1/post/${post._id}/comment`)
      .set('Cookie', other.cookie)
      .send({ text: 'nice post' });
    expect(res.status).toBe(201);
    expect(res.body.comment.text).toBe('nice post');
    expect(res.body.comment.author.username).toBe('otheruser');
  });

  it('forbids a non-author (non-post-owner) from deleting a comment', async () => {
    const post = await makePost('protected comments');
    const created = await request(app)
      .post(`/api/v1/post/${post._id}/comment`)
      .set('Cookie', author.cookie)
      .send({ text: 'my own comment' });
    const commentId = created.body.comment._id;

    // "other" is neither the comment author nor the post owner
    const res = await request(app)
      .delete(`/api/v1/post/comment/${commentId}`)
      .set('Cookie', other.cookie);
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);

    // The comment author can delete it
    const ok = await request(app)
      .delete(`/api/v1/post/comment/${commentId}`)
      .set('Cookie', author.cookie);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });
});

describe('GET /api/v1/post/search', () => {
  // No GEMINI_API_KEY in the test env → isAiEnabled() is false, so the
  // endpoint must serve the caption-regex fallback with mode "text".
  it('returns regex-fallback results with mode "text" when AI is disabled', async () => {
    await Post.deleteMany({});
    await makePost('sunset at the beach');
    await makePost('mountain Sunset hike');
    await makePost('city skyline at night');

    const res = await request(app).get('/api/v1/post/search?q=sunset');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.mode).toBe('text');
    expect(res.body.posts).toHaveLength(2);
    // Newest first
    expect(res.body.posts[0].caption).toBe('mountain Sunset hike');
    expect(res.body.posts[1].caption).toBe('sunset at the beach');
    // Author populated, embedding never exposed
    expect(res.body.posts[0].author.username).toBe('postauthor');
    expect(res.body.posts[0].embedding).toBeUndefined();
  });

  it('escapes regex metacharacters and returns [] for an empty query', async () => {
    await Post.deleteMany({});
    await makePost('literal (parens) caption');

    const meta = await request(app).get('/api/v1/post/search').query({ q: '(parens)' });
    expect(meta.status).toBe(200);
    expect(meta.body.mode).toBe('text');
    expect(meta.body.posts).toHaveLength(1);

    const empty = await request(app).get('/api/v1/post/search?q=');
    expect(empty.status).toBe(200);
    expect(empty.body.posts).toEqual([]);
    expect(empty.body.mode).toBe('text');
  });
});

describe('polls', () => {
  // Poll posts are created via the model (HTTP addpost touches Cloudinary)
  const makePollPost = () =>
    Post.create({
      caption: 'poll post',
      image: 'https://example.com/fake-image.jpg',
      author: author.user._id,
      poll: {
        question: 'Best season?',
        options: [
          { text: 'Summer', votes: [] },
          { text: 'Winter', votes: [] },
          { text: 'Monsoon', votes: [] },
        ],
      },
    });

  it('stores a poll on the post and serves it in the feed', async () => {
    await Post.deleteMany({});
    const post = await makePollPost();
    expect(post.poll.question).toBe('Best season?');
    expect(post.poll.options).toHaveLength(3);

    const feed = await request(app).get('/api/v1/post/all').set('Cookie', author.cookie);
    const served = feed.body.posts.find((p) => p._id === post._id.toString());
    expect(served.poll.options.map((o) => o.text)).toEqual(['Summer', 'Winter', 'Monsoon']);
  });

  it('records a vote and returns counts + userOption', async () => {
    const post = await makePollPost();
    const res = await request(app)
      .post(`/api/v1/post/${post._id}/vote`)
      .set('Cookie', other.cookie)
      .send({ optionIndex: 1 });
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual([0, 1, 0]);
    expect(res.body.totalVotes).toBe(1);
    expect(res.body.userOption).toBe(1);

    const fresh = await Post.findById(post._id);
    expect(fresh.poll.options[1].votes.map(String)).toContain(other.user._id);
  });

  it('re-voting switches the option instead of double counting', async () => {
    const post = await makePollPost();
    await request(app)
      .post(`/api/v1/post/${post._id}/vote`)
      .set('Cookie', other.cookie)
      .send({ optionIndex: 0 });
    const res = await request(app)
      .post(`/api/v1/post/${post._id}/vote`)
      .set('Cookie', other.cookie)
      .send({ optionIndex: 2 });
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual([0, 0, 1]);
    expect(res.body.totalVotes).toBe(1);

    const fresh = await Post.findById(post._id);
    expect(fresh.poll.options[0].votes).toHaveLength(0);
    expect(fresh.poll.options[2].votes.map(String)).toContain(other.user._id);
  });

  it('rejects an out-of-range or non-integer option index with 400', async () => {
    const post = await makePollPost();
    for (const optionIndex of [3, -1, 'abc']) {
      const res = await request(app)
        .post(`/api/v1/post/${post._id}/vote`)
        .set('Cookie', other.cookie)
        .send({ optionIndex });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    }
  });

  it('rejects voting on a post without a poll with 400', async () => {
    const post = await makePost('no poll here');
    const res = await request(app)
      .post(`/api/v1/post/${post._id}/vote`)
      .set('Cookie', other.cookie)
      .send({ optionIndex: 0 });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

describe('PUT /api/v1/post/:id/caption', () => {
  it('forbids a non-author from editing the caption', async () => {
    const post = await makePost('original caption');
    const res = await request(app)
      .put(`/api/v1/post/${post._id}/caption`)
      .set('Cookie', other.cookie)
      .send({ caption: 'hijacked' });
    expect(res.status).toBe(403);
    const fresh = await Post.findById(post._id);
    expect(fresh.caption).toBe('original caption');
  });

  it('lets the author edit the caption', async () => {
    const post = await makePost('before edit');
    const res = await request(app)
      .put(`/api/v1/post/${post._id}/caption`)
      .set('Cookie', author.cookie)
      .send({ caption: 'after edit' });
    expect(res.status).toBe(200);
    expect(res.body.post.caption).toBe('after edit');
  });
});
