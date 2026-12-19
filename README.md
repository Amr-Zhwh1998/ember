# Ember — dating & social discovery, without the swipe

A full-stack, production-shaped app: real database, real auth, real-time chat, file storage and an admin panel.

## Product

| Area | What's in it |
|---|---|
| **Discovery** | Responsive profile grid, infinite scroll, compatibility score (shared interests + goals + age + distance), sort by match / active / new / nearest |
| **Search & filters** | Free-text search, age range, gender, relationship goal, city + radius (km), interests, online-now, verified, has-story; active-filter chips; filters persist per session |
| **Categories** | 10 lifestyle categories (admin-editable) → browse people by category or single interest |
| **Profiles** | Up to 6 photos with gallery, bio, conversation-starter prompt, details, interests (shared ones highlighted), mutual friends, like, report, block |
| **Stories** | Photo stories with captions, 24-hour expiry, viewer with progress bars / tap / hold-to-pause, replies go to chat, owners see who viewed |
| **Friends** | Requests, accept/decline/cancel, mutual friends, suggestions ranked by mutuals |
| **Chat** | Real-time (WebSocket) text + images, online/last-seen, typing indicator, read receipts, unread badges, icebreakers; message anyone |
| **Notifications** | Live toasts + activity feed: messages, friend requests/accepts, likes, mutual matches, moderation notices |
| **Auth** | Email + password (scrypt), 30-day revocable sessions in httpOnly cookies, 18+ gate, rate limits, change password, delete account |
| **Admin** | Stats + 14-day charts + activity feed, user search/verify/suspend/promote/delete, report queue (dismiss / warn / suspend), category & interest CRUD |

## Stack

- **Node 22 + Express**, **SQLite** (`node:sqlite`, WAL) — zero external services, one file to back up
- **ws** WebSockets for chat, presence, typing, notifications
- **Vanilla ES-module SPA** (no build step), CSS design system with light/dark themes, mobile-first
- Uploads on local disk (`$DATA_DIR/uploads`), magic-byte validated, client-side resized to ≤1600px, served immutable with a sandbox CSP

## Run locally

```bash
npm install
npm start          # http://localhost:3000
npm test           # API smoke test (15 checks)
```

First boot seeds categories, an admin account and 44 demo profiles (`SEED_DEMO=0` to skip). If `ADMIN_PASSWORD` isn't set, a random one is printed once and saved to `data/ADMIN_CREDENTIALS.txt`.

## Configuration

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | 3000 | HTTP port |
| `DATA_DIR` | `./data` | SQLite DB + uploads. **Must be a persistent volume in production** |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@ember.app` / random | Initial admin account (created only if no admin exists) |
| `SEED_DEMO` | 1 | `0` = don't create demo profiles |
| `NODE_ENV` | — | `production` enables HTTPS redirect + Secure cookies behind a proxy |

## Deploy

The app is a single container with one persistent volume. Pick one:

- **Render** — push to GitHub, *New → Blueprint*, pick the repo (`render.yaml` included). Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Needs a paid instance for the disk.
- **Fly.io** — commands are at the top of `fly.toml`.
- **Railway / any Docker host** — build the `Dockerfile`, mount a volume at `/data`, set env vars.

## Scaling notes (honest limits)

This is built to run beautifully on one instance. To go further: move SQLite → Postgres, uploads → S3/R2 + CDN, and add Redis pub/sub for WebSocket fan-out across instances. Discovery currently filters in-process, which is comfortable up to roughly 10–20k profiles.
Not included (needs third-party accounts): email verification / password reset (SMTP), photo moderation, push notifications, payments.
