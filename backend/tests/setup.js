import http from 'node:http';
import { beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import supertest from 'supertest';

// Must be set before backend/app.js is imported by any test file:
// NODE_ENV=test disables rate limiting, JWT_SECRET is needed to sign/verify
// auth cookies.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'vitest-jwt-secret';
process.env.URL = 'http://localhost:5173';
// No test may hit Cloudinary. utils/cloudinary.js calls dotenv.config(), which
// would load real credentials from a developer's local .env; dotenv never
// overrides a variable that is already set, so blank them here first.
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';
// Error reporting must stay off in tests as well.
process.env.ERROR_WEBHOOK_URL = '';
process.env.KEEP_ALIVE_URLS = '';
process.env.REDIS_URL = '';
// AI must be disabled in tests: no test may hit the Gemini API, and search
// tests assert the text-fallback path.
process.env.GEMINI_API_KEY = "";
// Web push must be disabled in tests: no test may hit a push service.
process.env.VAPID_PUBLIC_KEY = "";
process.env.VAPID_PRIVATE_KEY = "";

let mongod;

// One HTTP server per test file, bound to 127.0.0.1, shared by every
// request(app) call.
//
// On its own supertest starts a server per request with listen(0), which
// binds the IPv6 wildcard address, and then connects to 127.0.0.1. macOS can
// hand such a server a port number that another process (an editor, a
// database, a tunnel) already listens on at 127.0.0.1, and the request then
// reaches that process: tests failed at random with a 401, an empty 404 or a
// timeout that this app cannot produce. A server bound to 127.0.0.1 itself
// always gets a port that is free there.
let loopbackServer;
let expressApp;
const serverAddress = supertest.Test.prototype.serverAddress;
supertest.Test.prototype.serverAddress = function loopbackServerAddress(target, path) {
  const wrapsApp =
    loopbackServer && !target.address() && target.listeners('request')[0] === expressApp;
  if (!wrapsApp) return serverAddress.call(this, target, path);
  return `http://127.0.0.1:${loopbackServer.address().port}${path}`;
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
  // Imported here, not at the top: the environment above must be set first
  expressApp = (await import('../app.js')).default;
  loopbackServer = http.createServer(expressApp);
  await new Promise((resolve) => loopbackServer.listen(0, '127.0.0.1', resolve));
});

afterAll(async () => {
  if (loopbackServer) {
    loopbackServer.closeAllConnections();
    await new Promise((resolve) => loopbackServer.close(resolve));
  }
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
