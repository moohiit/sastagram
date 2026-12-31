import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';

// Parses "a b; c d" into { a: ['b'], c: ['d'] }
const parseCsp = (header) =>
  Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...values]) => [name, values])
  );

describe('Content-Security-Policy', () => {
  it('lets the page load only from this site, Cloudinary and the demo photo host', async () => {
    const res = await request(app).get('/healthz').set('Host', 'sastagram.example.org');
    const csp = parseCsp(res.headers['content-security-policy']);
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['script-src-attr']).toEqual(["'none'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'self'"]);
    expect(csp['img-src']).toContain('https://res.cloudinary.com');
    expect(csp['media-src']).toContain('https://res.cloudinary.com');
    // The socket's own host, for browsers that do not count it as 'self'
    expect(csp['connect-src']).toEqual(["'self'", 'ws://sastagram.example.org']);
    // No inline or evaluated scripts anywhere
    expect(res.headers['content-security-policy']).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
  });

  it('does not echo a strange Host header into the policy', async () => {
    const res = await request(app).get('/healthz').set('Host', 'evil.example; script-src *');
    const csp = parseCsp(res.headers['content-security-policy']);
    expect(csp['connect-src']).toEqual(["'self'", "'self'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
  });
});

describe('removed routes', () => {
  it('GET /api/v1/post/userpost/all is gone (nothing used it)', async () => {
    const res = await request(app).get('/api/v1/post/userpost/all');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'Not found' });
  });
});
