# SastaGram

An Instagram-style social app with photo and video posts, stories, polls and real-time chat, built with React, Express, Socket.io and MongoDB.

**Live:** https://sastagram.mohitpatel.org

**Try the demo:** open the live site, go to **Log in** and press **Try the demo**. No sign-up. You are logged in to a shared sample account that already has a feed, stories, chats and notifications. Anything you post there is private and is wiped for the next visitor.

[![CI](https://github.com/moohiit/sastagram/actions/workflows/ci.yml/badge.svg)](https://github.com/moohiit/sastagram/actions/workflows/ci.yml)

![The login page: a 3D scene of photo cards, hearts and a chat bubble next to the sign-in form and its Try the demo button](docs/screenshots/landing.jpg)

| Feed and stories | Chat | Explore |
|---|---|---|
| ![Home feed with stories](docs/screenshots/feed.jpg) | ![A chat with a shared post](docs/screenshots/chat.jpg) | ![Explore grid of photos and a video](docs/screenshots/explore.jpg) |

The pictures show the demo account and its sample accounts.

---

## Features

### Posts and feed
- Photo posts (JPEG, PNG, WEBP, GIF up to 10 MB, resized with Sharp) and video posts (MP4, MOV, WEBM up to 50 MB), stored on Cloudinary
- Captions with `#hashtags` (tag pages at `/tags/:tag`) and `@mentions` (the mentioned user is notified)
- Polls on posts: 2 to 4 options, one vote each, changeable, with live results
- Likes, bookmarks, caption editing, deleting your own posts
- Comments with one level of replies, comment likes and deletion by the comment author or the post owner. Long threads load 30 comments at a time with **Load more comments**
- Home feed with cursor pagination, an Explore page ranked by recent engagement that loads more as you scroll, and a page per post with a shareable link
- Search for accounts and for posts

### Stories
- Photo stories that disappear after 24 hours, with a ring that shows what you have not seen yet
- Replies and quick emoji reactions, which arrive as direct messages with a snapshot of the story

### Accounts
- Sign up, log in and log out with a JWT in an httpOnly cookie
- Forgot password: a one-time link by email (Resend) that works for 30 minutes; only a hash of it is stored. Resetting or changing the password signs out every other device
- Profiles with photo and bio, follower and following lists, suggested accounts
- Private accounts with follow requests, blocking, password change and account deletion. A private account's posts stay private everywhere: in the feed, on post pages, in comments and likes, in saved posts, and when shared into a chat (a non-follower sees only who posted it)
- Deleting an account removes its posts, videos, stories and avatar from Cloudinary too; group chats carry on for the other members
- Guests can browse the feed, Explore, search, profiles, post pages and hashtags without logging in. The home page greets them with a 3D scene of a feed (photo cards, hearts, a story ring and a chat bubble), a **Try the demo** button and sign-up; the login page shows the same scene on large screens. The scene loads after the page, only where WebGL works, pauses off screen and stays still for reduced motion
- Light and dark theme
- Installable as an app (web app manifest with regular and maskable icons)

### Chat and notifications (Socket.io)
- One-to-one chat with typing indicators, "Seen" receipts, unread counts, online and last-active status
- Emoji reactions on messages, unsend, and sharing a post into a chat
- Group chats: create a group, leave it (the admin role passes on), unread badges, typing indicators, sharing posts
- Notifications for likes, comments, follows, follow requests and mentions, stored and delivered live
- Optional web push notifications (service worker and VAPID keys)

### Optional AI features (Google Gemini)
Hidden automatically when `GEMINI_API_KEY` is not set.
- Caption suggestions for a photo in three styles
- Alt text written for each uploaded photo
- Semantic post search and "More like this" (needs MongoDB Atlas Vector Search; falls back to text search and shared hashtags). Each distinct search is embedded once a day at most, comments are checked once per distinct text, and both have a daily cap, so visitors cannot use up the free Gemini quota
- A warning before posting a comment that looks hurtful
- Suggested replies in chat

### For developers and operators
- Public read-only API at `/api/public/v1` with Swagger docs at `/api/public/docs` (60 requests per minute per IP)
- One-click demo: `POST /api/v1/user/demo-login` creates a set of fictional sample accounts on first use, resets the shared demo account to its baseline and logs in. The demo account is private, cannot be followed or messaged, and cannot change its password or profile
- `/healthz` answers 503 while MongoDB is not connected
- One log line per API request: method, path without the query string, status and time (`GET /api/v1/post/all 200 34ms`). Headers, cookies, tokens and bodies are never logged; `/healthz`, static files and the app shell are skipped. `REQUEST_LOG=off` turns it off
- A Content-Security-Policy that allows scripts from the site only, and pictures and video from the site, Cloudinary and the demo photo host (`backend/app.js`)
- `render.yaml` describes the Render service (names of its variables only, never values)
- Optional error reporting to a webhook (`ERROR_WEBHOOK_URL`)
- Optional Redis adapter so Socket.io works across several server instances
- Rate limits on login, sign-up, demo login, the API, the public API and the AI endpoints

---

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 18.3, Vite 5.4, React Router 6.30, Redux Toolkit 2.2 with Redux Persist 6, Tailwind CSS 3.4, shadcn/ui components on Radix UI, Axios 1.23, Socket.io Client 4.8, Sonner 2, Lucide icons, React Three Fiber 8 with three.js for the 3D welcome |
| Backend | Node.js 20.9 or newer, Express 4.22, Socket.io 4.8, Multer 1.4, Sharp 0.35, Cloudinary SDK 2.12, web-push 3.6, Swagger UI Express 5 |
| Database | MongoDB with Mongoose 8.24 |
| Auth and safety | jsonwebtoken 9, bcryptjs 2.4, Helmet 7, express-rate-limit 7, express-mongo-sanitize 2 |
| Tests and CI | Vitest 4, Supertest 7, mongodb-memory-server 11, Socket.io client 4.8, ESLint 9, GitHub Actions |

---

## Project structure

```
sastagram/
├── backend/
│   ├── controllers/     # users, posts, stories, messages, notifications, AI, public API
│   ├── demo/            # the demo world: sample content, media, reset
│   ├── docs/            # OpenAPI document for the public API
│   ├── middlewares/     # auth, uploads, demo rules, error handler
│   ├── models/          # Mongoose models
│   ├── routes/          # /api/v1 and /api/public/v1 routers
│   ├── scripts/         # one-off data migrations (see MIGRATION.md)
│   ├── socket.io/       # Socket.io server, presence, typing
│   ├── tests/           # Vitest + Supertest API tests (in-memory MongoDB)
│   ├── utils/           # database, Cloudinary, Gemini, web push, error reporting
│   ├── app.js           # Express app: middleware and routes, no listen
│   └── server.js        # Entry point: listen, connect, graceful shutdown
├── frontend/
│   ├── public/          # icons, link-preview image, service worker
│   └── src/
│       ├── components/  # pages and UI
│       ├── hooks/       # data fetching and real-time hooks
│       ├── redux/       # auth, post, chat and notification slices
│       └── lib/         # helpers
└── package.json         # root scripts (dev, build, start, test)
```

---

## Getting started

### Prerequisites
- Node.js 20.9 or newer (20.19 or newer to run the tests)
- MongoDB, local or Atlas
- A Cloudinary account for uploads (everything else runs without one)

### Install and run

```bash
git clone https://github.com/moohiit/sastagram.git
cd sastagram

npm install
npm install --prefix frontend

cp .env.example .env
# edit .env: set MONGO_URI and JWT_SECRET, and the Cloudinary keys if you want uploads

npm run dev
```

`npm run dev` starts the API on http://localhost:8000 and the Vite dev server on http://localhost:5173, which proxies `/api` and `/socket.io` to the API. Open http://localhost:5173.

### Production

```bash
npm run build                    # installs both packages and builds the frontend
NODE_ENV=production npm start    # one server: API, Socket.io and frontend/dist
```

The built frontend is served only when `NODE_ENV=production`.

### Environment variables

Copy `.env.example` to `.env` in the project root.

| Variable | Needed | Purpose |
|---|---|---|
| `MONGO_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret that signs the session token, for example `openssl rand -hex 32` |
| `PORT` | No | Port to listen on (default `8000`) |
| `URL` | No | Frontend origin allowed by CORS (default `http://localhost:5173`) |
| `NODE_ENV` | No | `production` serves `frontend/dist` and sets secure cookies |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | For uploads | Media storage. Without them the demo world uses its source image URLs |
| `GEMINI_API_KEY` | No | Turns on the AI features |
| `GEMINI_MODEL` | No | Gemini model for captions, alt text, moderation and replies (default `gemini-2.5-flash-lite`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | No | Turn on web push. Create a pair with `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | No | Contact address sent to push services, as `mailto:...` |
| `REDIS_URL` | No | Turns on the Socket.io Redis adapter |
| `KEEP_ALIVE_URLS` | No | Comma-separated URLs this server requests every 10 minutes from 10:00 to 19:00 IST (04:30-13:30 UTC), to keep free hosting awake inside Render's 750 free hours a month (`backend/utils/keepAlive.js`) |
| `ERROR_WEBHOOK_URL` | No | Server errors and relayed browser crashes are sent here as a JSON POST |
| `REQUEST_LOG` | No | `off` stops the one-line log of each API request (on by default, always off in tests) |
| `VITE_ERROR_REPORT_URL` | No | Read when the frontend is built: where the browser sends crash reports. Use `/api/v1/client-error` to relay them through the backend. Another site's address would also need adding to `connect-src` in the Content-Security-Policy |
| `VITE_PROXY_TARGET` | No | Development only: backend address for the Vite proxy (default `http://localhost:8000`) |

The two `VITE_` variables are read by Vite, from the environment of the build or from `frontend/.env`, not from the root `.env`.

---

## Testing

```bash
npm test
```

The backend tests use [Vitest](https://vitest.dev/) and [Supertest](https://github.com/ladjs/supertest) against an in-memory MongoDB ([mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server), which downloads a MongoDB binary on the first run). No database, Cloudinary, Gemini or push credentials are needed, and rate limiting is off when `NODE_ENV=test`.

They cover sign-up and login (sign-up signs you in; email and username are unique whatever their case), posts, comments and replies, hashtags, polls and Explore ranking, stories, direct and group messages, message reactions and unsend, private accounts and blocking, the follow and like collections, the public API, the demo account (creation, reset, every rule, privacy), the health check and error reporting, text and upload limits, the clean-up of media in Cloudinary, comment and Explore pages, the request log and the Content-Security-Policy.

`backend/tests/socket.test.js` starts the real server on a free local port and connects real Socket.io clients: a connection without a valid session is refused (no cookie, a bad or forged token, a session ended by a password change), a sent message reaches the other person live, and online, offline and typing events (direct and group) reach the right people only.

The frontend has no automated tests; `npm run lint --prefix frontend` checks it with ESLint.

## Continuous integration

Every push and pull request to `main` or `upgrade/**` runs the backend tests, the frontend lint (ESLint, which must report no errors) and a frontend production build (`.github/workflows/ci.yml`).

---

## Admin scripts

Run from the project root with the production `MONGO_URI` (and the Cloudinary keys, so media is deleted too) in `.env`. Each shows what it would do first and changes nothing without `--yes`.

| Command | What it does |
|---|---|
| `npm run admin:remove-post -- <postId> [--yes]` | Removes a post with its picture or video, comments, likes, notifications and bookmarks |
| `npm run admin:remove-account -- <username or email> [--yes]` | Removes an account and everything it made; it leaves its group chats, which carry on |
| `npm run backfill:ai -- [--dry-run] [--limit N]` | Adds alt text and search embeddings to posts that lack them, newest first, slowly enough for Gemini's free tier |

## API overview

Application endpoints are under `/api/v1` and use the session cookie.

| Group | Base path |
|---|---|
| Users, follows, privacy, demo login | `/api/v1/user` |
| Posts, comments, polls, hashtags, search | `/api/v1/post` |
| Stories | `/api/v1/story` |
| Direct and group messages | `/api/v1/message` |
| Notifications | `/api/v1/notification` |
| AI helpers | `/api/v1/ai` |
| Web push subscriptions | `/api/v1/push` |
| Health check | `/healthz` |

Unknown paths under `/api` answer with a JSON 404.

Paged lists take `?limit=` and `?cursor=`, where the cursor is the `nextCursor` of the previous answer (`null` on the last page). Without a cursor each answers its first page in the same shape as before:

| Endpoint | Page size | Order |
|---|---|---|
| `GET /api/v1/post/all` | 10 (at most 30) | Newest first |
| `GET /api/v1/post/explore` | 30 (at most 60) | By engagement, from the newest 500 posts. The ranking is fixed when the first page is made, so later pages do not shift; posts made after that appear on the next visit |
| `GET /api/v1/post/:id/comment/all` | 50 top-level comments (at most 100), each with all its replies | Oldest first |
| `GET /api/v1/post/tags/:tag` | 30 (at most 100) | Newest first |

Socket.io events sent by the server: `getOnlineUsers`, `userOnline`, `userOffline`, `newMessage`, `messagesRead`, `typing`, `stopTyping`, `messageReaction`, `messageUnsent`, `newGroupMessage`, `groupCreated`, `groupUpdated`, `typingGroup`, `stopTypingGroup`, `notification` and `pollUpdate`.

## Public API

A versioned, read-only API that needs no authentication. Base URL: `/api/public/v1` (live: `https://sastagram.mohitpatel.org/api/public/v1`).

| Endpoint | Description |
|---|---|
| `GET /posts?cursor&limit` | Public feed, cursor-paginated (limit up to 20) |
| `GET /posts/:id` | Single post |
| `GET /users/:username` | Public profile with post, follower and following counts |
| `GET /search/posts?q=` | Post search (semantic when AI is enabled, caption text otherwise) |

Interactive docs (Swagger UI): [`/api/public/docs`](https://sastagram.mohitpatel.org/api/public/docs).

Rate limit: 60 requests per minute per IP, with standard `RateLimit-*` headers and `429` when exceeded. Responses hold public data only: posts from private accounts never appear, and liker ids, comment text and embeddings are never included.

---

## License

[MIT](LICENSE)

## More projects

- [AI Playground](https://github.com/moohiit/ai-playground): ten GenAI tools in one Next.js app, plus Splitzy, its AI expense tracker [on Google Play](https://play.google.com/store/apps/details?id=com.moohiit.expensetracker) · [live](https://aiplayground.mohitpatel.org)
- [PrivateChat](https://github.com/moohiit/PrivateChat): one-to-one chat encrypted in the browser; the servers relay only ciphertext · [live demo](https://chat.mohitpatel.org/demo)
- [ShopEase](https://github.com/moohiit/e-com-shop): multi-vendor marketplace with one-click shopper, seller and admin demos · [live](https://shopease.mohitpatel.org)
- [Portfolio](https://github.com/moohiit/portfolio): every project above with its build story · [mohitpatel.org](https://mohitpatel.org)

## Author

**Mohit Patel** · https://mohitpatel.org · GitHub [@moohiit](https://github.com/moohiit)
