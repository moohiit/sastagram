import express, { urlencoded } from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import userRoutes from "./routes/user.routes.js";
import postRoutes from './routes/post.routes.js';
import messageRoutes from './routes/message.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import storyRoutes from './routes/story.routes.js';
import aiRoutes from './routes/ai.routes.js';
import pushRoutes from './routes/push.routes.js';
import publicApiRoutes from './routes/publicApi.routes.js';
import swaggerUi from 'swagger-ui-express';
import openapiSpec from './docs/openapi.js';
import errorHandler from './middlewares/errorHandler.js';
import requestLogger, { requestLoggingEnabled } from './middlewares/requestLogger.js';
import { reportError } from './utils/errorReporter.js';
import { app } from './socket.io/socket.io.js'
import path from 'path'

// The express app instance is created in socket.io/socket.io.js (it is shared
// with the http server that socket.io attaches to). This module only wires up
// middleware and routes — it never listens, so tests can import it directly.

const isProduction = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";
const __dirname = path.resolve();

// Behind Render's proxy every request arrives from the proxy's socket
// address; without this, req.ip is the proxy IP and every rate limiter
// shares a single global bucket (one user's 20 failed logins would lock
// out everyone).
if (isProduction) app.set("trust proxy", 1);

// Content-Security-Policy: the browser may only load what the app really
// uses. Scripts come from this site only (the Vite bundle, the service worker
// and the Swagger UI files). Styles also allow inline <style>, because Sonner,
// the Radix dialogs and Swagger UI insert their own at run time. Pictures and
// video come from Cloudinary, plus Lorem Picsum for the demo world when it
// runs without Cloudinary; blob: and data: are upload previews. The socket is
// WebSocket only, and some older Safari versions do not count a wss:// URL on
// the same host as 'self', so the page's own host is named for it as well.
const ownSocketOrigin = (req) => {
  const host = req.get("host") || "";
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return "'self'";
  return `${req.secure ? "wss" : "ws"}://${host}`;
};
export const cspDirectives = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  scriptSrc: ["'self'"],
  scriptSrcAttr: ["'none'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", "data:", "blob:", "https://res.cloudinary.com", "https://picsum.photos", "https://fastly.picsum.photos"],
  mediaSrc: ["'self'", "blob:", "https://res.cloudinary.com"],
  fontSrc: ["'self'", "data:"],
  connectSrc: ["'self'", ownSocketOrigin],
  workerSrc: ["'self'"],
  manifestSrc: ["'self'"],
  objectSrc: ["'none'"],
  frameSrc: ["'none'"],
  frameAncestors: ["'self'"],
  formAction: ["'self'"],
  // Every source above is this site or https already. Left out so the
  // production build can also be tried over plain http on localhost.
  upgradeInsecureRequests: null,
};

//Middlewares
// First, so the time it logs covers everything below (API requests only)
if (requestLoggingEnabled()) app.use(requestLogger);
app.use(helmet({
  contentSecurityPolicy: { useDefaults: false, directives: cspDirectives },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(urlencoded({ extended: true }))
app.use(mongoSanitize());

// In production the frontend is served same-origin, so CORS only matters for
// local development (Vite on :5173) or an explicitly configured origin.
const corsOptions = {
  origin: process.env.URL || "http://localhost:5173",
  credentials: true,
}
app.use(cors(corsOptions));

// Rate limits: strict on auth endpoints, generous on the rest of the API.
// Disabled under test — rapid-fire supertest requests would trip them.
if (!isTest) {
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many attempts, please try again later" },
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  // The public read-only API gets its own, tighter budget (per IP)
  const publicApiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests, please try again later" },
  });
  // Every demo login resets the shared demo account, so it gets a small
  // budget of its own (per IP).
  const demoLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many demo logins, please try again in a few minutes" },
  });
  // Browser crash reports (unauthenticated): a handful per client is plenty
  const clientErrorLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests, please try again later" },
  });
  app.use('/api/v1/user/register', authLimiter);
  app.use('/api/v1/user/login', authLimiter);
  app.use('/api/v1/user/demo-login', demoLoginLimiter);
  const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many attempts, please try again later" },
  });
  app.use('/api/v1/user/password/forgot', passwordResetLimiter);
  app.use('/api/v1/user/password/reset', passwordResetLimiter);
  app.use('/api/v1/client-error', clientErrorLimiter);
  app.use('/api/v1', apiLimiter);
  app.use('/api/public/v1', publicApiLimiter);
}

// Health check for uptime monitors and the keep-alive pings. Answers 503
// while MongoDB is not connected, so a monitor notices a dead database and
// not only a dead process. It reads the driver's connection state and makes
// no query, so it stays cheap to call every few minutes.
app.get('/healthz', (req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  res.status(dbConnected ? 200 : 503).json({ ok: dbConnected, db: dbConnected ? "up" : "down" });
});

// Most handlers catch their own errors and answer 5xx themselves, so the
// global error handler never sees those. Report them from the response
// (a no-op unless ERROR_WEBHOOK_URL is set; see utils/errorReporter.js).
app.use((req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode < 500 || res.locals.errorReported || req.path === '/healthz') return;
    // Route pattern, not the concrete URL, so repeats are deduplicated
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    reportError(new Error(`HTTP ${res.statusCode} on ${req.method} ${route}`), { source: 'backend' });
  });
  next();
});

// Browser crash reports from the frontend error boundaries, relayed to the
// same webhook so its URL never has to be shipped to the browser.
const clip = (value, max) => (typeof value === 'string' ? value.slice(0, max) : undefined);
app.post('/api/v1/client-error', (req, res) => {
  const { message, stack, componentStack, url } = req.body || {};
  if (typeof message === 'string' && message.trim()) {
    reportError(
      { message: clip(message, 500), stack: clip(stack, 4000) },
      {
        source: 'frontend',
        url: clip(url, 300),
        componentStack: clip(componentStack, 2000),
        userAgent: clip(req.get('user-agent'), 200),
      }
    );
  }
  res.status(204).end();
});

// All Api Call here
app.use('/api/v1/user', userRoutes);
app.use('/api/v1/post', postRoutes);
app.use('/api/v1/message', messageRoutes);
app.use('/api/v1/notification', notificationRoutes);
app.use('/api/v1/story', storyRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/push', pushRoutes);

// Public read-only API (unauthenticated, own rate limiter above) + docs.
// Swagger UI works under the Content-Security-Policy above: its scripts are
// files served from here and only its styles are inline. Both routes are
// mounted before the SPA catch-all.
app.use('/api/public/v1', publicApiRoutes);
app.use('/api/public/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));

// Unknown API paths answer with JSON, never with the single-page app below
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: "Not found" });
});

//Serve the static frontend build (production single-service deploy)
if (isProduction) {
  app.use(express.static(path.join(__dirname, "/frontend/dist"), {
    setHeaders: (res, filePath) => {
      // helmet marks every response "same-origin only". The link-preview
      // image and the icons must also load when another site embeds them.
      if (/\.(png|svg)$/.test(filePath)) {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      }
      // Vite puts a content hash in every file name under /assets, so those
      // never change and can be kept for a year. Everything else (index.html,
      // the service worker, icons) is checked again on each visit.
      if (/[\\/]assets[\\/]/.test(filePath)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  }))
  app.get('*', (req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.resolve(__dirname, "frontend", "dist", "index.html"));
  })
}

// Global error handler (multer errors, mongo duplicates, everything else)
app.use(errorHandler);

export default app;
