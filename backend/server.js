// Load environment variables before anything else — app.js reads process.env
// (CORS origin, NODE_ENV) at import time, and ESM imports are hoisted.
import 'dotenv/config';
import mongoose from 'mongoose';
import connectDb from './utils/db.js';
import { server, initRedisAdapter } from './socket.io/socket.io.js';
import { reportError } from './utils/errorReporter.js';
import './app.js'; // wires all middleware/routes onto the shared express app
import { startMediaCleanup } from "./utils/mediaCleanup.js";

// Fail fast on missing critical config instead of crashing on first request
for (const key of ["MONGO_URI", "JWT_SECRET"]) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const PORT = process.env.PORT || 8000;
const isProduction = process.env.NODE_ENV === "production";

//Listen the app on a port
server.listen(PORT, () => {
  connectDb();
  initRedisAdapter();
  console.log(`Server is running at port ${PORT} (${isProduction ? "production" : "development"})`);
})

// Graceful shutdown: stop accepting connections, close the DB, then exit.
// A 10s force-exit fallback guards against hung connections.
let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received — shutting down gracefully...`);

  const forceExit = setTimeout(() => {
    console.error("Forced shutdown after 10s timeout");
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close(async () => {
    console.log("HTTP server closed");
    try {
      // Force-close, bounded: a connection stuck mid-retry (DB unreachable)
      // would otherwise block close() until the driver's selection timeout.
      await Promise.race([
        mongoose.connection.close(true),
        new Promise((resolve) => setTimeout(resolve, 5_000).unref()),
      ]);
      console.log("MongoDB connection closed");
      process.exit(0);
    } catch (err) {
      console.error("Error during shutdown:", err);
      process.exit(1);
    }
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Last-resort crash telemetry. An unhandled rejection is logged but does not
// kill the process (Express catches route errors; anything reaching here is a
// stray background promise). An uncaught exception means unknown state — log
// and restart via the platform supervisor. Both are also sent to the error
// webhook when ERROR_WEBHOOK_URL is set (utils/errorReporter.js; a no-op
// otherwise). The report is bounded to a few seconds, so it cannot hold up
// the shutdown.
process.on('unhandledRejection', (reason) => {
  console.error('UNHANDLED REJECTION:', reason);
  reportError(reason, { source: 'unhandledRejection' });
});
process.on('uncaughtException', (error) => {
  console.error('UNCAUGHT EXCEPTION:', error);
  reportError(error, { source: 'uncaughtException' }).finally(() =>
    shutdown('uncaughtException')
  );
});

// Render free-tier keep-alive: once this instance is awake, ping the listed
// public URLs (our own site and any sibling sites) every 10 minutes during
// 03:00-14:59 UTC (~08:30-20:30 IST). Inbound traffic through Render's proxy
// resets its 15-minute sleep timer, so the loop is self-sustaining all day —
// something outside only has to wake us once each morning (a daily Vercel
// Cron job in the ai-playground repo: app/api/cron/wake). Outside the
// window nothing is pinged and the instance sleeps, keeping two services
// within the shared 750 free instance-hours/month.
//
// Configure on Render:
//   KEEP_ALIVE_URLS=https://sastagram.mohitpatel.org/healthz,https://shopease.mohitpatel.org/healthz
// Pictures of expired stories (and other media scheduled for deletion) are
// removed from Cloudinary every 15 minutes (utils/mediaCleanup.js).
if (process.env.NODE_ENV !== "test") startMediaCleanup();

const keepAliveUrls = (process.env.KEEP_ALIVE_URLS || "")
  .split(",")
  .map((u) => u.trim())
  .filter(Boolean);
if (keepAliveUrls.length > 0) {
  const tick = () => {
    const hourUtc = new Date().getUTCHours();
    if (hourUtc < 3 || hourUtc >= 15) return;
    for (const url of keepAliveUrls) {
      fetch(url, { signal: AbortSignal.timeout(60_000) }).catch((error) =>
        console.error(`keep-alive ping failed (${url}):`, error.message)
      );
    }
  };
  tick();
  setInterval(tick, 10 * 60 * 1000).unref();
  console.log(`Keep-alive pinging ${keepAliveUrls.length} URL(s) during the IST daytime window`);
}
