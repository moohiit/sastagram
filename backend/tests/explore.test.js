import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { Post } from '../models/post.model.js';
import { Like } from '../models/like.model.js';
import mongoose from 'mongoose';
import { createUserAndLogin } from './helpers.js';

let author;
let fans = [];

beforeAll(async () => {
  author = await createUserAndLogin({ username: 'expauthor', email: 'expauthor@example.com' });
  fans = await Promise.all([
    createUserAndLogin({ username: 'expfan1', email: 'expfan1@example.com' }),
    createUserAndLogin({ username: 'expfan2', email: 'expfan2@example.com' }),
    createUserAndLogin({ username: 'expfan3', email: 'expfan3@example.com' }),
  ]);
});

describe('GET /api/v1/post/explore', () => {
  it('ranks an engaged older post above a fresh unengaged one', async () => {
    await Post.deleteMany({});
    await Like.deleteMany({});
    const hot = await Post.create({
      caption: 'engaged post',
      image: 'https://example.com/hot.jpg',
      author: author.user._id,
      createdAt: new Date(Date.now() - 60 * 60 * 1000), // 1h old
    });
    await Like.create(fans.map((f) => ({ user: f.user._id, post: hot._id })));
    const fresh = await Post.create({
      caption: 'brand new, no likes',
      image: 'https://example.com/fresh.jpg',
      author: author.user._id,
    });

    const res = await request(app)
      .get('/api/v1/post/explore')
      .set('Cookie', fans[0].cookie);
    expect(res.status).toBe(200);
    const ids = res.body.posts.map((p) => p._id);
    expect(ids.indexOf(hot._id.toString())).toBeLessThan(ids.indexOf(fresh._id.toString()));

    const hotRow = res.body.posts.find((p) => p._id === hot._id.toString());
    expect(hotRow.likesCount).toBe(3);
    expect(hotRow.likedByMe).toBe(true);
    expect(hotRow.likes).toBeUndefined();
    expect(hotRow.embedding).toBeUndefined();
  });
});

describe('GET /api/v1/post/explore pages', () => {
  it('pages through the ranking without repeats, and refuses a bad cursor', async () => {
    await Post.deleteMany({});
    await Like.deleteMany({});
    const made = [];
    for (let i = 0; i < 5; i++) {
      made.push(
        await Post.create({
          caption: `explore page ${i}`,
          image: `https://example.com/p${i}.jpg`,
          author: author.user._id,
          createdAt: new Date(Date.now() - i * 60 * 60 * 1000),
        })
      );
    }
    const get = (query) =>
      request(app).get(`/api/v1/post/explore${query}`).set('Cookie', fans[0].cookie);

    const first = await get('?limit=2');
    expect(first.status).toBe(200);
    expect(first.body.posts).toHaveLength(2);
    expect(first.body.nextCursor).toMatch(/^\d+\.2$/);

    // A post made after the first page was ranked (its id is from a few
    // seconds later) waits for the next visit
    const later = await Post.create({
      caption: 'made while scrolling',
      image: 'https://example.com/later.jpg',
      author: author.user._id,
      _id: new mongoose.Types.ObjectId(Math.floor(Date.now() / 1000) + 5),
    });

    const second = await get(`?limit=2&cursor=${first.body.nextCursor}`);
    const third = await get(`?limit=2&cursor=${second.body.nextCursor}`);
    expect(third.body.posts).toHaveLength(1);
    expect(third.body.nextCursor).toBeNull();

    const seen = [...first.body.posts, ...second.body.posts, ...third.body.posts].map((p) => p._id);
    expect(new Set(seen).size).toBe(5);
    expect(seen.sort()).toEqual(made.map((p) => p._id.toString()).sort());
    expect(seen).not.toContain(later._id.toString());

    // Old clients that send no cursor still get one plain list
    await Post.deleteOne({ _id: later._id });
    const plain = await get('');
    expect(plain.body.posts).toHaveLength(5);
    expect(plain.body.nextCursor).toBeNull();

    for (const bad of ['abc', '123', `${Date.now() + 3_600_000}.0`, `${Date.now()}.500`]) {
      expect((await get(`?cursor=${bad}`)).status, bad).toBe(400);
    }
  });
});
