import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { io as connectClient } from 'socket.io-client';
import { server } from '../socket.io/socket.io.js';
import { User } from '../models/user.model.js';
import { createUserAndLogin, request, app } from './helpers.js';

// Socket.io end to end: the real server on a free local port, and real
// socket.io clients that sign in with the same cookie the browser sends.

let baseUrl;
let alice;
let bob;
const open = []; // every client a test opens, closed after it

beforeAll(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  alice = await createUserAndLogin({ username: 'sockalice', email: 'sockalice@example.com' });
  bob = await createUserAndLogin({ username: 'sockbob', email: 'sockbob@example.com' });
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

const client = (cookie) => {
  const socket = connectClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    ...(cookie ? { extraHeaders: { Cookie: cookie } } : {}),
  });
  open.push(socket);
  return socket;
};

// Resolves with the payload of the next `event`, or fails after `ms`
const next = (socket, event, ms = 3000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${ms} ms`)), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

// Resolves true if `event` arrives within `ms`, false if it does not
const arrives = (socket, event, ms = 400) =>
  next(socket, event, ms).then(
    () => true,
    () => false
  );

const connected = async (cookie) => {
  const socket = client(cookie);
  const snapshot = next(socket, 'getOnlineUsers');
  await next(socket, 'connect');
  return { socket, online: await snapshot };
};

describe('socket.io sign-in', () => {
  it('refuses a connection without a session cookie', async () => {
    const error = await next(client(), 'connect_error');
    expect(error.message).toBe('Authentication required');
  });

  it('refuses a token that is not valid', async () => {
    const error = await next(client('token=not-a-jwt'), 'connect_error');
    expect(error.message).toBe('Authentication failed');
  });

  it('refuses a token signed with another secret', async () => {
    const forged = jwt.sign({ userId: alice.user._id, sv: 0 }, 'some-other-secret');
    const error = await next(client(`token=${forged}`), 'connect_error');
    expect(error.message).toBe('Authentication failed');
  });

  it('refuses a session that ended with a password change', async () => {
    const carol = await createUserAndLogin({ username: 'sockcarol', email: 'sockcarol@example.com' });
    const oldCookie = tokenCookie(carol.cookie);
    await User.updateOne({ _id: carol.user._id }, { $inc: { sessionVersion: 1 } });
    // The session check caches versions for a minute; a fresh user id has no
    // cache entry before its first check, so connect only now.
    const error = await next(client(oldCookie), 'connect_error');
    expect(error.message).toBe('Authentication failed');
  });

  it('accepts a signed-in user and sends the online list', async () => {
    const { socket, online } = await connected(tokenCookie(alice.cookie));
    expect(socket.connected).toBe(true);
    expect(online).toContain(alice.user._id);
  });
});

describe('socket.io presence, messages and typing', () => {
  it('tells others when a user comes online and goes offline', async () => {
    const { socket: aliceSocket } = await connected(tokenCookie(alice.cookie));
    const cameOnline = next(aliceSocket, 'userOnline');
    const { socket: bobSocket, online } = await connected(tokenCookie(bob.cookie));
    expect(await cameOnline).toBe(bob.user._id);
    expect(online).toEqual(expect.arrayContaining([alice.user._id, bob.user._id]));

    const wentOffline = next(aliceSocket, 'userOffline');
    bobSocket.close();
    expect(await wentOffline).toBe(bob.user._id);
  });

  it('does not relay typing between users who have never talked', async () => {
    const { socket: aliceSocket } = await connected(tokenCookie(alice.cookie));
    const { socket: bobSocket } = await connected(tokenCookie(bob.cookie));
    const relayed = arrives(bobSocket, 'typing');
    aliceSocket.emit('typing', { to: bob.user._id });
    expect(await relayed).toBe(false);
  });

  it('delivers a sent message to the recipient live, then relays typing', async () => {
    const { socket: aliceSocket } = await connected(tokenCookie(alice.cookie));
    const { socket: bobSocket } = await connected(tokenCookie(bob.cookie));

    const delivered = next(bobSocket, 'newMessage');
    const sent = await request(app)
      .post(`/api/v1/message/send/${bob.user._id}`)
      .set('Cookie', alice.cookie)
      .send({ message: 'hello over the socket' });
    expect(sent.status).toBe(201);
    const message = await delivered;
    expect(message.message).toBe('hello over the socket');
    expect(String(message.senderId)).toBe(alice.user._id);
    expect(String(message.recieverId)).toBe(bob.user._id);

    // Now a conversation exists, so typing is relayed, with the sender's
    // id taken from the session and never from the payload
    const typing = next(bobSocket, 'typing');
    aliceSocket.emit('typing', { to: bob.user._id, from: 'someone-else' });
    expect(await typing).toEqual({ from: alice.user._id });

    const stopped = next(bobSocket, 'stopTyping');
    aliceSocket.emit('stopTyping', { to: bob.user._id });
    expect(await stopped).toEqual({ from: alice.user._id });

    // The sender does not hear their own typing
    const echoed = arrives(aliceSocket, 'typing');
    aliceSocket.emit('typing', { to: bob.user._id });
    expect(await echoed).toBe(false);
  });

  it('relays group typing to members only', async () => {
    const dan = await createUserAndLogin({ username: 'sockdan', email: 'sockdan@example.com' });
    const erin = await createUserAndLogin({ username: 'sockerin', email: 'sockerin@example.com' });
    // Groups can be made only with people you follow; dan stays outside
    for (const member of [bob, erin]) {
      const followed = await request(app)
        .post(`/api/v1/user/followorunfollow/${member.user._id}`)
        .set('Cookie', alice.cookie);
      expect(followed.status).toBe(200);
    }
    const made = await request(app)
      .post('/api/v1/message/group')
      .set('Cookie', alice.cookie)
      .send({ name: 'Socket test', participantIds: [bob.user._id, erin.user._id] });
    expect(made.status).toBe(201);
    const groupId = made.body.group._id;

    const { socket: aliceSocket } = await connected(tokenCookie(alice.cookie));
    const { socket: bobSocket } = await connected(tokenCookie(bob.cookie));
    const { socket: danSocket } = await connected(tokenCookie(dan.cookie));

    const toBob = next(bobSocket, 'typingGroup');
    const toDan = arrives(danSocket, 'typingGroup');
    aliceSocket.emit('typingGroup', { groupId });
    expect(await toBob).toEqual({ groupId, from: alice.user._id });
    expect(await toDan).toBe(false);

    // A non-member cannot type into the group
    const fromOutsider = arrives(bobSocket, 'typingGroup');
    danSocket.emit('typingGroup', { groupId });
    expect(await fromOutsider).toBe(false);
  });
});
