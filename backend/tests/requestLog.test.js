import { describe, it, expect, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import requestLogger, { requestLoggingEnabled } from '../middlewares/requestLogger.js';

// The logger is switched off under test in app.js, so it is tried here on a
// small app of its own.
const appWithLogger = () => {
  const app = express();
  app.use(requestLogger);
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/assets/app.js', (req, res) => res.type('js').send(''));
  app.post('/api/v1/user/login', (req, res) => res.status(401).json({ success: false }));
  app.get('/api/v1/post/:id', (req, res) => res.json({ success: true }));
  return app;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('request log', () => {
  it('writes one short line per API request, without query, cookies or body', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = appWithLogger();
    await request(app)
      .post('/api/v1/user/login?next=%2Fsecret')
      .set('Cookie', 'token=abc.def.ghi')
      .set('Authorization', 'Bearer xyz')
      .send({ email: 'a@example.com', password: 'hunter22' });
    await request(app).get('/api/v1/post/123?token=leak');

    const lines = log.mock.calls.map((call) => call.join(' '));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^POST \/api\/v1\/user\/login 401 \d+ms$/);
    expect(lines[1]).toMatch(/^GET \/api\/v1\/post\/123 200 \d+ms$/);
    for (const secret of ['secret', 'abc.def', 'xyz', 'hunter22', 'a@example.com', 'leak']) {
      expect(lines.join('\n')).not.toContain(secret);
    }
  });

  it('skips the health check, static files and the app shell', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = appWithLogger();
    await request(app).get('/healthz');
    await request(app).get('/assets/app.js');
    await request(app).get('/profile/someone');
    expect(log).not.toHaveBeenCalled();
  });

  it('is off under test and when REQUEST_LOG=off', () => {
    expect(requestLoggingEnabled()).toBe(false);
    const saved = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(requestLoggingEnabled()).toBe(true);
      process.env.REQUEST_LOG = 'off';
      expect(requestLoggingEnabled()).toBe(false);
    } finally {
      process.env.NODE_ENV = saved;
      delete process.env.REQUEST_LOG;
    }
  });
});
