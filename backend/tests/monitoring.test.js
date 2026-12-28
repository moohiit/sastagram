import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import { reportError, resetErrorReporter } from '../utils/errorReporter.js';

const WEBHOOK = 'https://hooks.example.com/errors';
// Reports are sent without being awaited by the request: wait for the
// expected number of webhook calls, then a little longer to catch extras.
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async (mock, expectedCalls = 0) => {
  for (let i = 0; i < 100 && mock && mock.mock.calls.length < expectedCalls; i += 1) {
    await pause(20);
  }
  await pause(50);
};

const stubWebhook = () => {
  const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  process.env.ERROR_WEBHOOK_URL = WEBHOOK;
  resetErrorReporter();
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
  process.env.ERROR_WEBHOOK_URL = '';
  resetErrorReporter();
});

describe('GET /healthz', () => {
  it('answers 200 while MongoDB is connected and 503 while it is not', async () => {
    const up = await request(app).get('/healthz');
    expect(up.status).toBe(200);
    expect(up.body).toEqual({ ok: true, db: 'up' });

    await mongoose.disconnect();
    try {
      const down = await request(app).get('/healthz');
      expect(down.status).toBe(503);
      expect(down.body).toEqual({ ok: false, db: 'down' });
    } finally {
      await mongoose.connect(process.env.MONGO_URI);
    }
    expect((await request(app).get('/healthz')).status).toBe(200);
  });
});

describe('unknown API paths', () => {
  it('answer with JSON 404', async () => {
    for (const path of ['/api/v1/nope', '/api/nope', '/api/public/v1/nope', '/api/v1/user/nope/deeper']) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(404);
      expect(res.headers['content-type'], path).toMatch(/application\/json/);
      expect(res.body.success, path).toBe(false);
    }
    const post = await request(app).post('/api/v1/nope').send({});
    expect(post.status).toBe(404);
  });

  it('answer malformed JSON with 400, not 500', async () => {
    const res = await request(app)
      .post('/api/v1/user/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

describe('error reporting', () => {
  it('does nothing when ERROR_WEBHOOK_URL is not set', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await reportError(new Error('boom'))).toBe(false);
    const res = await request(app)
      .post('/api/v1/client-error')
      .send({ message: 'TypeError: x is undefined', stack: 'at App' });
    expect(res.status, JSON.stringify(res.body)).toBe(204);
    await request(app).get('/api/v1/post/not-an-id/comment/all').expect(500);
    await settle(fetchMock);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('relays a browser crash to the webhook, once', async () => {
    const fetchMock = stubWebhook();
    const crash = {
      message: 'TypeError: x is undefined',
      stack: 'at Feed (index.js:1:1)',
      componentStack: 'in Feed',
      url: 'https://example.com/explore',
    };
    await request(app).post('/api/v1/client-error').send(crash).expect(204);
    await request(app).post('/api/v1/client-error').send(crash).expect(204);
    // Not a report at all
    await request(app).post('/api/v1/client-error').send({ message: 42 }).expect(204);
    await settle(fetchMock, 1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(WEBHOOK);
    expect(options.method).toBe('POST');
    const body = JSON.parse(options.body);
    expect(body.source).toBe('frontend');
    expect(body.message).toBe(crash.message);
    expect(body.stack).toBe(crash.stack);
    expect(body.context.url).toBe(crash.url);
    expect(body.text).toContain(crash.message);
    expect(body.content).toBe(body.text);
  });

  it('reports a 5xx answered by a route handler, by route pattern', async () => {
    const fetchMock = stubWebhook();
    await request(app).get('/api/v1/post/not-an-id/comment/all').expect(500);
    await request(app).get('/api/v1/post/another-bad-id/comment/all').expect(500);
    // Client errors and health checks are not reports
    await request(app).get('/api/v1/nope').expect(404);
    await settle(fetchMock, 1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.source).toBe('backend');
    expect(body.message).toBe('HTTP 500 on GET /api/v1/post/:id/comment/all');
  });

  it('never throws when the webhook is down', async () => {
    process.env.ERROR_WEBHOOK_URL = WEBHOOK;
    resetErrorReporter();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    expect(await reportError(new Error('boom'))).toBe(false);
  });
});
