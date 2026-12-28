import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';

// The Cloudinary client is replaced by a recorder, so this file can run the
// "credentials are configured" path of the demo world without any network.
vi.mock('../utils/cloudinary.js', () => {
  const uploads = [];
  const uploader = {
    upload_stream: vi.fn((options, callback) => ({
      end: (buffer) => {
        uploads.push({ options, buffer });
        const ext = options.resource_type === 'video' ? 'mp4' : 'jpg';
        setImmediate(() =>
          callback(null, {
            secure_url: `https://res.cloudinary.com/testcloud/${options.resource_type}/upload/v1/${options.folder}/${options.public_id}.${ext}`,
          })
        );
      },
    })),
    upload: vi.fn(),
    destroy: vi.fn(async () => ({ result: 'ok' })),
  };
  return { default: { uploader, uploads } };
});

import cloudinary from '../utils/cloudinary.js';
import app from '../app.js';
import { User } from '../models/user.model.js';
import { Post } from '../models/post.model.js';
import { Story } from '../models/story.model.js';
import { DemoMedia } from '../models/demoMedia.model.js';
import { SEED_MEDIA, SEED_FOLDER, resetSeedMediaRetry } from '../demo/media.js';

const MEDIA_KEYS = Object.keys(SEED_MEDIA);
const failing = new Set();
const fetchMock = vi.fn(async (url) => {
  if (failing.has(String(url))) return new Response('unavailable', { status: 503 });
  const type = String(url).endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
  return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': type } });
});

const demoLogin = async () => {
  const res = await request(app).post('/api/v1/user/demo-login');
  expect(res.status).toBe(200);
  return { cookie: res.headers['set-cookie'], user: res.body.user };
};

beforeAll(() => {
  process.env.CLOUDINARY_CLOUD_NAME = 'testcloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = 'test-secret';
  vi.stubGlobal('fetch', fetchMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
  process.env.CLOUDINARY_CLOUD_NAME = '';
  process.env.CLOUDINARY_API_KEY = '';
  process.env.CLOUDINARY_API_SECRET = '';
});

describe('demo seed media with Cloudinary configured', () => {
  it('copies every item into the app folder and survives failing sources', async () => {
    // One photo and the video cannot be downloaded on the first run
    failing.add(SEED_MEDIA.latte.image);
    failing.add(SEED_MEDIA.walk.video);

    await demoLogin();

    const { uploads } = cloudinary;
    expect(uploads.map((u) => u.options.public_id).sort()).toEqual([...MEDIA_KEYS].sort());
    expect(uploads.every((u) => u.options.folder === SEED_FOLDER && u.options.overwrite)).toBe(true);
    // The failed photo was replaced by a locally drawn JPEG
    const latte = uploads.find((u) => u.options.public_id === 'latte');
    expect(latte.buffer.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(latte.buffer.length).toBeGreaterThan(1000);
    // The failed video became a plain image post
    expect(uploads.find((u) => u.options.public_id === 'walk').options.resource_type).toBe('image');
    const walkPost = await Post.findOne({ demoKey: 'p03' });
    expect(walkPost.mediaType).toBe('image');
    expect(walkPost.video).toBeUndefined();

    // Every seeded post now points at this app's own Cloudinary folder
    const posts = await Post.find({ demoKey: { $exists: true } });
    expect(posts.length).toBeGreaterThan(0);
    for (const post of posts) {
      expect(post.image).toMatch(/^https:\/\/res\.cloudinary\.com\/testcloud\/image\/upload\/v1\/sastagram-demo\//);
    }
    // Stand-ins are not remembered, clean copies are
    expect(await DemoMedia.countDocuments({})).toBe(MEDIA_KEYS.length - 2);
  });

  it('does not copy again on later logins', async () => {
    const fetches = fetchMock.mock.calls.length;
    const uploads = cloudinary.uploads.length;
    await demoLogin();
    await demoLogin();
    expect(fetchMock.mock.calls.length).toBe(fetches);
    expect(cloudinary.uploads.length).toBe(uploads);
  });

  it('retries only the missing items once the sources are back', async () => {
    failing.clear();
    resetSeedMediaRetry();
    const uploads = cloudinary.uploads.length;

    await demoLogin();

    const retried = cloudinary.uploads.slice(uploads);
    expect(retried.map((u) => u.options.public_id).sort()).toEqual(['latte', 'walk']);
    expect(retried.find((u) => u.options.public_id === 'walk').options.resource_type).toBe('video');
    expect(await DemoMedia.countDocuments({})).toBe(MEDIA_KEYS.length);
    const walkPost = await Post.findOne({ demoKey: 'p03' });
    expect(walkPost.mediaType).toBe('video');
    expect(walkPost.video).toBe('https://res.cloudinary.com/testcloud/video/upload/v1/sastagram-demo/walk.mp4');
    expect(walkPost.image).toBe('https://res.cloudinary.com/testcloud/video/upload/v1/sastagram-demo/walk.jpg');
  });

  it('deletes what visitors uploaded on reset, and never the seed media', async () => {
    const { user } = await demoLogin();
    await Post.create([
      {
        caption: 'visitor photo',
        image: 'https://res.cloudinary.com/testcloud/image/upload/v123/abc123.jpg',
        author: user._id,
      },
      {
        caption: 'visitor video',
        mediaType: 'video',
        video: 'https://res.cloudinary.com/testcloud/video/upload/v5/vid9.mp4',
        image: 'https://res.cloudinary.com/testcloud/video/upload/v5/vid9.jpg',
        author: user._id,
      },
      {
        caption: 'hosted somewhere else',
        image: 'https://res.cloudinary.com/othercloud/image/upload/v1/foreign.jpg',
        author: user._id,
      },
    ]);
    await Story.create({
      image: 'https://res.cloudinary.com/testcloud/image/upload/v7/story77.jpg',
      author: user._id,
    });
    cloudinary.uploader.destroy.mockClear();

    await demoLogin();

    const destroyed = cloudinary.uploader.destroy.mock.calls
      .map(([publicId, options]) => `${options.resource_type}:${publicId}`)
      .sort();
    expect(destroyed).toEqual(['image:abc123', 'image:story77', 'video:vid9']);
    expect(await Post.countDocuments({ author: user._id, demoKey: { $exists: false } })).toBe(0);
  });

  it('keeps seed media when the visitor deletes a baseline post, and restores the post', async () => {
    const { cookie, user } = await demoLogin();
    const baseline = await Post.findOne({ demoKey: 'd01' });
    cloudinary.uploader.destroy.mockClear();

    await request(app)
      .delete(`/api/v1/post/delete/${baseline._id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
    expect(await Post.findOne({ demoKey: 'd01' })).toBeNull();

    await demoLogin();
    const restored = await Post.findOne({ demoKey: 'd01' });
    expect(restored).not.toBeNull();
    expect(restored.image).toBe(baseline.image);
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
    expect((await User.findById(user._id)).posts.map(String)).toContain(restored._id.toString());
  });
});
