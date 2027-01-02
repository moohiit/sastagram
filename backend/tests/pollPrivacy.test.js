import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { io as connectClient } from 'socket.io-client';
import { server } from '../socket.io/socket.io.js';
import { Post } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { Follow } from '../models/follow.model.js';
import { createUserAndLogin, request, app } from './helpers.js';

// Poll votes are stored as user ids. No answer may say who voted for what:
// every post a client receives carries per-option counts and, for the one
// asking, the option they chose. Live updates carry counts only, and a
// private account's poll updates reach only the people who can see it.

let author; // public account with a poll
let voter;
let priv; // private account with a poll
let follower; // follows priv
let outsider;
let poll;
let privatePoll;
let baseUrl;
const open = [];

const makePoll = (owner, caption) =>
  Post.create({
    caption,
    image: 'https://example.com/poll.jpg',
    author: owner.user._id,
    hashtags: ['pollprivacy'],
    poll: {
      question: 'Tea or coffee?',
      options: [
        { text: 'Tea', votes: [] },
        { text: 'Coffee', votes: [] },
      ],
    },
  });

// The voter's id must appear nowhere in an answer that carries the poll
const expectNoVoters = (body) => {
  expect(JSON.stringify(body)).not.toContain(voter.user._id);
};

const expectCountsOnly = (served, { userOption }) => {
  expect(served.poll.question).toBe('Tea or coffee?');
  expect(served.poll.options).toEqual([
    { text: 'Tea', count: 0 },
    { text: 'Coffee', count: 1 },
  ]);
  expect(served.poll.totalVotes).toBe(1);
  expect(served.poll.userOption).toBe(userOption);
};

const find = (posts, post) => posts.find((p) => String(p._id) === String(post._id));

beforeAll(async () => {
  author = await createUserAndLogin({ username: 'pollauthor', email: 'pollauthor@example.com' });
  voter = await createUserAndLogin({ username: 'pollvoter', email: 'pollvoter@example.com' });
  priv = await createUserAndLogin({ username: 'pollpriv', email: 'pollpriv@example.com' });
  follower = await createUserAndLogin({ username: 'pollfollower', email: 'pollfollower@example.com' });
  outsider = await createUserAndLogin({ username: 'polloutsider', email: 'polloutsider@example.com' });
  poll = await makePoll(author, 'a public pollprivacy poll');
  await User.updateOne({ _id: author.user._id }, { $push: { posts: poll._id } });
  const voted = await request(app)
    .post(`/api/v1/post/${poll._id}/vote`)
    .set('Cookie', voter.cookie)
    .send({ optionIndex: 1 });
  expect(voted.status).toBe(200);
  // The voter saves the post, so it shows in their bookmarks
  await request(app).post(`/api/v1/post/${poll._id}/bookmark`).set('Cookie', voter.cookie).expect(200);

  await User.updateOne({ _id: priv.user._id }, { isPrivate: true });
  await Follow.create({ follower: follower.user._id, following: priv.user._id });
  privatePoll = await makePoll(priv, 'a private poll');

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

describe('poll answers carry counts, never voters', () => {
  it('in the feed, for a guest and for the voter', async () => {
    const guest = await request(app).get('/api/v1/post/all?limit=30');
    expectCountsOnly(find(guest.body.posts, poll), { userOption: null });
    expectNoVoters(guest.body);

    const mine = await request(app).get('/api/v1/post/all?limit=30').set('Cookie', voter.cookie);
    expectCountsOnly(find(mine.body.posts, poll), { userOption: 1 });

    const theirs = await request(app).get('/api/v1/post/all?limit=30').set('Cookie', outsider.cookie);
    expectCountsOnly(find(theirs.body.posts, poll), { userOption: null });
    expectNoVoters(theirs.body);
  });

  it('on the post page, Explore, hashtag pages and search', async () => {
    const page = await request(app).get(`/api/v1/post/${poll._id}`);
    expectCountsOnly(page.body.post, { userOption: null });
    expectNoVoters(page.body);

    const explore = await request(app).get('/api/v1/post/explore');
    expectCountsOnly(find(explore.body.posts, poll), { userOption: null });
    expectNoVoters(explore.body);

    const tag = await request(app).get('/api/v1/post/tags/pollprivacy');
    expectCountsOnly(find(tag.body.posts, poll), { userOption: null });
    expectNoVoters(tag.body);

    const search = await request(app).get('/api/v1/post/search?q=pollprivacy');
    expectCountsOnly(find(search.body.posts, poll), { userOption: null });
    expectNoVoters(search.body);
  });

  it('on profiles, in bookmarks and in the sign-in answer', async () => {
    const profile = await request(app).get(`/api/v1/user/${author.user._id}/profile`);
    expectCountsOnly(find(profile.body.user.posts, poll), { userOption: null });
    expectNoVoters(profile.body);

    const byName = await request(app).get('/api/v1/user/search/pollauthor');
    expectCountsOnly(find(byName.body.user.posts, poll), { userOption: null });
    expectNoVoters(byName.body);

    const own = await request(app).get(`/api/v1/user/${voter.user._id}/profile`).set('Cookie', voter.cookie);
    expectCountsOnly(find(own.body.user.bookmarks, poll), { userOption: 1 });

    const login = await request(app)
      .post('/api/v1/user/login')
      .send({ email: 'pollauthor@example.com', password: 'password123' });
    expectCountsOnly(find(login.body.user.posts, poll), { userOption: null });
    expectNoVoters(login.body);
  });

  it('after a caption edit', async () => {
    const edited = await request(app)
      .put(`/api/v1/post/${poll._id}/caption`)
      .set('Cookie', author.cookie)
      .send({ caption: 'a public pollprivacy poll, edited' });
    expect(edited.status).toBe(200);
    expectCountsOnly(edited.body.post, { userOption: null });
    expectNoVoters(edited.body);
  });
});

describe('live poll updates', () => {
  const tokenCookie = (setCookie) => [].concat(setCookie)[0].split(';')[0];
  const connected = async (who) => {
    const socket = connectClient(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: { Cookie: tokenCookie(who.cookie) },
    });
    open.push(socket);
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    return socket;
  };
  const nextUpdate = (socket, ms = 600) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), ms);
      socket.once('pollUpdate', (payload) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

  it('a private account\'s poll reaches the account and its followers only, as counts', async () => {
    const [privSocket, followerSocket, outsiderSocket] = await Promise.all([
      connected(priv),
      connected(follower),
      connected(outsider),
    ]);
    const toPriv = nextUpdate(privSocket);
    const toFollower = nextUpdate(followerSocket);
    const toOutsider = nextUpdate(outsiderSocket);
    const voted = await request(app)
      .post(`/api/v1/post/${privatePoll._id}/vote`)
      .set('Cookie', follower.cookie)
      .send({ optionIndex: 0 });
    expect(voted.status).toBe(200);
    const expected = { postId: String(privatePoll._id), counts: [1, 0], totalVotes: 1 };
    expect(await toPriv).toEqual(expected);
    expect(await toFollower).toEqual(expected);
    expect(await toOutsider).toBeNull();
  });

  it('a public account\'s poll reaches everyone, as counts', async () => {
    const outsiderSocket = await connected(outsider);
    const toOutsider = nextUpdate(outsiderSocket);
    await request(app)
      .post(`/api/v1/post/${poll._id}/vote`)
      .set('Cookie', follower.cookie)
      .send({ optionIndex: 0 })
      .expect(200);
    expect(await toOutsider).toEqual({ postId: String(poll._id), counts: [1, 1], totalVotes: 2 });
  });
});
