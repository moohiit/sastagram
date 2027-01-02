import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { io as connectClient } from 'socket.io-client';
import { server } from '../socket.io/socket.io.js';
import { User } from '../models/user.model.js';
import { PushSubscription } from '../models/pushSubscription.model.js';
import { createUserAndLogin, request, app, PASSWORD } from './helpers.js';

// A signed-out browser must stop hearing from the account: logging out
// forgets this browser's push subscription and closes its sockets (every
// tab), and a password change or reset does the same for every other device.
// Push endpoints are limited to the browsers' own push services.

let baseUrl;
const open = [];

beforeAll(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  while (open.length) open.pop().close();
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
});

// "token=<jwt>" from a login response's Set-Cookie header
const tokenCookie = (setCookie) => [].concat(setCookie)[0].split(';')[0];

// A second sign-in of the same account (another device). Signed with an
// earlier iat, so its token differs from one issued in the same second.
const otherDevice = (user, secondsAgo = 30) =>
  `token=${jwt.sign(
    { userId: String(user._id), sv: 0, iat: Math.floor(Date.now() / 1000) - secondsAgo },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  )}`;

const connected = async (cookie) => {
  const socket = connectClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    extraHeaders: { Cookie: cookie },
  });
  open.push(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
};

// Resolves with the disconnect reason, or null if the socket stays up for `ms`
const disconnection = (socket, ms = 600) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    socket.once('disconnect', (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });

const keys = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };
const subscription = (user, endpoint) => PushSubscription.create({ user: user._id, endpoint, keys });
const fcm = () => `https://fcm.googleapis.com/fcm/send/${crypto.randomBytes(8).toString('hex')}`;

describe('push subscription endpoints', () => {
  let amy;
  beforeAll(async () => {
    amy = await createUserAndLogin({ username: 'outamy', email: 'outamy@example.com' });
  });

  it('accepts the browsers\' push services', async () => {
    for (const endpoint of [
      fcm(),
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABk',
      'https://wns2-pn1p.notify.windows.com/w/?token=BQYAAAB',
      'https://web.push.apple.com/QGuQyavXutnMH',
    ]) {
      const res = await request(app)
        .post('/api/v1/push/subscribe')
        .set('Cookie', amy.cookie)
        .send({ endpoint, keys });
      expect(res.status, endpoint).toBe(201);
    }
  });

  it('refuses any other address, so the server never posts anywhere else', async () => {
    for (const endpoint of [
      'https://evil.example.com/collect',
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.example.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://user:pw@fcm.googleapis.com/fcm/send/abc',
      'https://127.0.0.1/fcm/send/abc',
      'https://notify.windows.com.evil.example/w',
      'not a url',
      `https://fcm.googleapis.com/${'a'.repeat(3000)}`,
    ]) {
      const res = await request(app)
        .post('/api/v1/push/subscribe')
        .set('Cookie', amy.cookie)
        .send({ endpoint, keys });
      expect(res.status, endpoint).toBe(400);
      expect(await PushSubscription.exists({ endpoint })).toBeNull();
    }
    const objectKeys = await request(app)
      .post('/api/v1/push/subscribe')
      .set('Cookie', amy.cookie)
      .send({ endpoint: fcm(), keys: { p256dh: { $ne: '' }, auth: 'x' } });
    expect(objectKeys.status).toBe(400);
  });
});

describe('logout', () => {
  it('forgets this browser\'s push subscription and no other', async () => {
    const bea = await createUserAndLogin({ username: 'outbea', email: 'outbea@example.com' });
    const mine = fcm();
    const theirs = fcm();
    await subscription(bea.user, mine);
    await subscription(bea.user, theirs);

    const res = await request(app)
      .post('/api/v1/user/logout')
      .set('Cookie', bea.cookie)
      .send({ pushEndpoint: mine });
    expect(res.status).toBe(200);
    expect(await PushSubscription.exists({ endpoint: mine })).toBeNull();
    expect(await PushSubscription.exists({ endpoint: theirs })).not.toBeNull();
  });

  it('does not let a logout remove another account\'s subscription, or work without a session', async () => {
    const cid = await createUserAndLogin({ username: 'outcid', email: 'outcid@example.com' });
    const dee = await createUserAndLogin({ username: 'outdee', email: 'outdee@example.com' });
    const deesEndpoint = fcm();
    await subscription(dee.user, deesEndpoint);
    await request(app).post('/api/v1/user/logout').set('Cookie', cid.cookie).send({ pushEndpoint: deesEndpoint }).expect(200);
    await request(app).post('/api/v1/user/logout').send({ pushEndpoint: deesEndpoint }).expect(200);
    expect(await PushSubscription.exists({ endpoint: deesEndpoint })).not.toBeNull();
  });

  it('closes every socket of this browser\'s session (all tabs), not another device\'s', async () => {
    const eli = await createUserAndLogin({ username: 'outeli', email: 'outeli@example.com' });
    const here = tokenCookie(eli.cookie);
    const tabOne = await connected(here);
    const tabTwo = await connected(here);
    const phone = await connected(otherDevice(eli.user));
    const closedOne = disconnection(tabOne);
    const closedTwo = disconnection(tabTwo);
    const phoneClosed = disconnection(phone);

    await request(app).post('/api/v1/user/logout').set('Cookie', here).send({}).expect(200);
    expect(await closedOne).toBe('io server disconnect');
    expect(await closedTwo).toBe('io server disconnect');
    expect(await phoneClosed).toBeNull();
    expect(phone.connected).toBe(true);
  });
});

describe('password change', () => {
  it('deletes the other devices\' push subscriptions and closes their sockets, keeping this browser\'s', async () => {
    const fay = await createUserAndLogin({ username: 'outfay', email: 'outfay@example.com' });
    const here = tokenCookie(fay.cookie);
    const mine = fcm();
    const theirs = fcm();
    await subscription(fay.user, mine);
    await subscription(fay.user, theirs);
    const thisTab = await connected(here);
    const laptop = await connected(otherDevice(fay.user));
    const thisTabClosed = disconnection(thisTab);
    const laptopClosed = disconnection(laptop);

    const res = await request(app)
      .post('/api/v1/user/password/change')
      .set('Cookie', here)
      .send({ currentPassword: PASSWORD, newPassword: 'changed-pass-9', pushEndpoint: mine });
    expect(res.status).toBe(200);
    expect(await laptopClosed).toBe('io server disconnect');
    expect(await thisTabClosed).toBeNull();
    expect(thisTab.connected).toBe(true);
    expect(await PushSubscription.exists({ endpoint: theirs })).toBeNull();
    expect(await PushSubscription.exists({ endpoint: mine })).not.toBeNull();
  });

  it('deletes every subscription when the browser sends none of its own', async () => {
    const gil = await createUserAndLogin({ username: 'outgil', email: 'outgil@example.com' });
    await subscription(gil.user, fcm());
    await subscription(gil.user, fcm());
    await request(app)
      .post('/api/v1/user/password/change')
      .set('Cookie', gil.cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'changed-pass-9' })
      .expect(200);
    expect(await PushSubscription.countDocuments({ user: gil.user._id })).toBe(0);
  });
});

describe('password reset', () => {
  it('deletes every push subscription and closes the open sockets', async () => {
    const hal = await createUserAndLogin({ username: 'outhal', email: 'outhal@example.com' });
    await subscription(hal.user, fcm());
    await subscription(hal.user, fcm());
    const laptop = await connected(tokenCookie(hal.cookie));
    const phone = await connected(otherDevice(hal.user));
    const laptopClosed = disconnection(laptop);
    const phoneClosed = disconnection(phone);

    // As if the reset link had been emailed (see passwordReset.test.js)
    const token = crypto.randomBytes(32).toString('base64url');
    await User.updateOne(
      { _id: hal.user._id },
      {
        resetTokenHash: crypto.createHash('sha256').update(token).digest('hex'),
        resetTokenExpires: new Date(Date.now() + 10 * 60 * 1000),
      }
    );
    const res = await request(app).post('/api/v1/user/password/reset').send({ token, password: 'brand-new-pass-9' });
    expect(res.status).toBe(200);
    expect(await laptopClosed).toBe('io server disconnect');
    expect(await phoneClosed).toBe('io server disconnect');
    expect(await PushSubscription.countDocuments({ user: hal.user._id })).toBe(0);
  });
});
