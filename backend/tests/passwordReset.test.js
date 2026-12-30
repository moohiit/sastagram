import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { app, request, createUserAndLogin, PASSWORD } from './helpers.js';
import { User } from '../models/user.model.js';
import { Post } from '../models/post.model.js';

// Capture outgoing mail instead of sending it.
const sent = [];
vi.mock('../utils/email.js', async () => {
  const actual = await vi.importActual('../utils/email.js');
  return {
    ...actual,
    sendEmail: vi.fn(async (msg) => {
      sent.push(msg);
      return { sent: true };
    }),
  };
});

const ANSWER = /If an account uses that address/;
const tokenFrom = (msg) => msg.text.match(/#token=([A-Za-z0-9_-]+)/)[1];

describe('forgot and reset password', () => {
  let alice;

  beforeAll(async () => {
    alice = await createUserAndLogin({ username: 'resetalice', email: 'reset.alice@example.com' });
  });

  beforeEach(async () => {
    sent.length = 0;
    // Each test starts without a pending reset, so the once-a-minute rule does not carry over.
    await User.updateOne({ _id: alice.user._id }, { $unset: { resetTokenHash: 1, resetTokenExpires: 1 } });
  });

  it('gives the same answer for an unknown address and sends nothing', async () => {
    const res = await request(app).post('/api/v1/user/password/forgot').send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(ANSWER);
    expect(sent).toHaveLength(0);
  });

  it('rejects a missing or malformed address', async () => {
    for (const body of [{}, { email: 'not-an-email' }, { email: { $ne: '' } }]) {
      const res = await request(app).post('/api/v1/user/password/forgot').send(body);
      expect(res.status).toBe(400);
    }
    expect(sent).toHaveLength(0);
  });

  it('emails a one-time link (any letter case), stores only a hash, and sends at most once a minute', async () => {
    const res = await request(app).post('/api/v1/user/password/forgot').send({ email: 'Reset.Alice@Example.com' });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(ANSWER);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('reset.alice@example.com');
    expect(sent[0].text).toContain('http://localhost:5173/reset-password#token=');
    const token = tokenFrom(sent[0]);
    const stored = await User.findById(alice.user._id).select('+resetTokenHash +resetTokenExpires');
    expect(stored.resetTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.resetTokenHash).not.toContain(token);
    expect(stored.resetTokenExpires.getTime()).toBeGreaterThan(Date.now() + 25 * 60 * 1000);

    const again = await request(app).post('/api/v1/user/password/forgot').send({ email: 'reset.alice@example.com' });
    expect(again.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it('resets the password once, signs this browser in and signs every older session out', async () => {
    const oldSession = await request(app).post('/api/v1/user/login').send({ email: 'reset.alice@example.com', password: PASSWORD });
    const oldCookie = oldSession.headers['set-cookie'];
    expect((await request(app).get('/api/v1/user/me').set('Cookie', oldCookie)).status).toBe(200);

    await request(app).post('/api/v1/user/password/forgot').send({ email: 'reset.alice@example.com' });
    const token = tokenFrom(sent[0]);

    const short = await request(app).post('/api/v1/user/password/reset').send({ token, password: 'short' });
    expect(short.status).toBe(400);

    const res = await request(app).post('/api/v1/user/password/reset').send({ token, password: 'brand-new-pass-1' });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('resetalice');
    const newCookie = res.headers['set-cookie'];
    expect((await request(app).get('/api/v1/user/me').set('Cookie', newCookie)).status).toBe(200);
    expect((await request(app).get('/api/v1/user/me').set('Cookie', oldCookie)).status).toBe(401);

    const reuse = await request(app).post('/api/v1/user/password/reset').send({ token, password: 'another-pass-2' });
    expect(reuse.status).toBe(400);

    const oldPw = await request(app).post('/api/v1/user/login').send({ email: 'reset.alice@example.com', password: PASSWORD });
    expect(oldPw.status).toBe(401);
    const newPw = await request(app).post('/api/v1/user/login').send({ email: 'reset.alice@example.com', password: 'brand-new-pass-1' });
    expect(newPw.status).toBe(200);
    alice.cookie = newPw.headers['set-cookie'];
    // Put the shared password back for the tests below.
    await request(app).post('/api/v1/user/password/change').set('Cookie', alice.cookie)
      .send({ currentPassword: 'brand-new-pass-1', newPassword: PASSWORD }).expect(200);
  });

  it('refuses an expired or unknown token', async () => {
    await request(app).post('/api/v1/user/password/forgot').send({ email: 'reset.alice@example.com' });
    const token = tokenFrom(sent[0]);
    await User.updateOne({ _id: alice.user._id }, { resetTokenExpires: new Date(Date.now() - 1000) });
    const expired = await request(app).post('/api/v1/user/password/reset').send({ token, password: 'brand-new-pass-1' });
    expect(expired.status).toBe(400);
    const unknown = await request(app).post('/api/v1/user/password/reset').send({ token: 'x'.repeat(43), password: 'brand-new-pass-1' });
    expect(unknown.status).toBe(400);
    const bad = await request(app).post('/api/v1/user/password/reset').send({ token: { $ne: '' }, password: 'brand-new-pass-1' });
    expect(bad.status).toBe(400);
  });

  it('changing the password keeps this session and signs out the others', async () => {
    const a = await request(app).post('/api/v1/user/login').send({ email: 'reset.alice@example.com', password: PASSWORD });
    const b = await request(app).post('/api/v1/user/login').send({ email: 'reset.alice@example.com', password: PASSWORD });
    const change = await request(app).post('/api/v1/user/password/change').set('Cookie', a.headers['set-cookie'])
      .send({ currentPassword: PASSWORD, newPassword: 'changed-pass-3' });
    expect(change.status).toBe(200);
    const fresh = change.headers['set-cookie'];
    expect((await request(app).get('/api/v1/user/me').set('Cookie', fresh)).status).toBe(200);
    expect((await request(app).get('/api/v1/user/me').set('Cookie', b.headers['set-cookie'])).status).toBe(401);
    await request(app).post('/api/v1/user/password/change').set('Cookie', fresh)
      .send({ currentPassword: 'changed-pass-3', newPassword: PASSWORD }).expect(200);
  });
});

describe('actions that change data need POST', () => {
  it('a GET to like, bookmark, follow or log out does nothing', async () => {
    const bob = await createUserAndLogin({ username: 'getbob', email: 'get.bob@example.com' });
    const carol = await createUserAndLogin({ username: 'getcarol', email: 'get.carol@example.com' });
    const post = await Post.create({ caption: 'hello', author: carol.user._id, image: 'https://example.com/a.jpg' });
    for (const url of [`/api/v1/post/${post._id}/like`, `/api/v1/post/${post._id}/bookmark`, `/api/v1/user/followorunfollow/${carol.user._id}`, '/api/v1/user/logout']) {
      const res = await request(app).get(url).set('Cookie', bob.cookie);
      expect(res.status, url).toBe(404);
    }
    const me = await request(app).get('/api/v1/user/me').set('Cookie', bob.cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.bookmarks || []).toHaveLength(0);
    const like = await request(app).post(`/api/v1/post/${post._id}/like`).set('Cookie', bob.cookie);
    expect(like.status).toBe(200);
  });
});
