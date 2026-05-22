# Bandle - Backend Server 🎵

> This repository contains the **backend** for Bandle, a daily music guessing game. It handles email/password authentication, session management, game logic, leaderboards, and the daily challenge system using Deezer's public API. The React frontend lives in a separate repository.

## 🎮 Project Overview

Players hear clips from songs and race to identify them as fast as possible. Every wrong guess or skipped track adds a time penalty.

Two play modes are supported:
- **Daily challenge** — the same 5 songs for every player worldwide, reshuffled each midnight UTC using a seeded PRNG. Results are shareable.
- **Packs** — curated thematic collections (90s Rock, Reggaeton, etc.) with a fresh random shuffle on each play.

## ⚡ Key Engineering Features

### 1. Email / Password Authentication

Users register with email, username and password. Passwords are hashed with **bcrypt** before storage. A signed **JWT** is issued as an HttpOnly cookie for stateless session management.

- `POST /auth/register` — create account, sets JWT cookie
- `POST /auth/login` — log in, sets JWT cookie
- `POST /auth/logout` — clears the JWT cookie

### 2. Deezer API Integration

Track data is fetched server-side from the public Deezer API. The browser never calls Deezer directly — all playlist fetches go through the backend, which returns the already-processed track list with preview URLs.

### 3. Shared Game Sessions

- **Session creation:** A user selects a Deezer playlist and track count. The server fetches, shuffles, and **freezes** the selection into a `GameSession`, so every player who joins plays the exact same songs.
- **Idempotent join:** `POST /api/session/:id/join` reuses an existing `Game` record if the user has already joined — it never creates duplicates regardless of how many times it is called.
- **Per-user tracking:** Each participant gets their own `Game` record linked to the session, storing per-track results (`guessed`, `timeTaken`).
- **Shareable link:** Each session generates a unique URL (`/session/:id`) that can be shared with other users.

### 4. Daily Challenge System

- **Deterministic shuffle:** Each day's track selection uses a seeded Fisher-Yates shuffle (Mulberry32 PRNG seeded from the date string). Every player in the world gets the same tracks in the same order.
- **On-the-fly generation:** If no session exists for today (e.g. during development), `GET /api/daily` generates one automatically. In production, a cron job calls `POST /api/daily/generate` at 23:55 UTC to pre-generate the next day's session.
- **One play per day:** The endpoint returns `alreadyCompleted: true` if the user has already finished today's session, so the frontend can block replays without a separate check.

### 5. Pack System

- **Catalogue management:** Packs are defined in the `Pack` table with fields for `tier` (`free` / `premium`), `price`, `currency`, and `isActive`. Access is tracked per user in `UserPack` with an optional `expiresAt` for time-limited access.
- **Monetisation-ready:** `POST /api/packs/:slug/unlock` accepts a `paymentToken` body parameter. The Stripe verification step is stubbed with a clear `TODO` — plugging in the real check requires one function call.
- **Fresh shuffle per play:** Unlike daily sessions, each pack play generates a new `GameSession` with a random seed so the track order is never the same twice.

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| Runtime | Node.js 18+ |
| Framework | Express 4 |
| Database | PostgreSQL (Supabase) |
| ORM | Prisma 5 |
| Auth | bcrypt + JWT (HttpOnly cookie) |
| Integration | Deezer public API |

## 📡 API Endpoints

### Auth
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/auth/register` | Create account (email + username + password), sets JWT cookie |
| `POST` | `/auth/login` | Log in (email + password), sets JWT cookie |
| `POST` | `/auth/logout` | Clears the JWT cookie server-side |

### User
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/me` | ✅ | Authenticated user profile |

### Sessions
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/session/create` | ✅ | Create a shareable custom session from a Deezer playlist |
| `GET` | `/api/session/:id` | ✅ | Session metadata and frozen track list |
| `POST` | `/api/session/:id/join` | ✅ | Join a session (idempotent) |

### Game
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/game/save` | ✅ | Persist final results. Returns 409 if already saved |

### Daily
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/daily` | ✅ | Today's session + user's game record |
| `POST` | `/api/daily/generate` | `x-cron-secret` | Pre-generate tomorrow's session (cron job) |

### Packs
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/packs` | ✅ | Pack catalogue with per-user `unlocked` status |
| `GET` | `/api/packs/:slug` | ✅ | Single pack detail |
| `POST` | `/api/packs/:slug/play` | ✅ | Start a new shuffled session from a pack |
| `POST` | `/api/packs/:slug/unlock` | ✅ | Unlock a pack (Stripe stub for premium) |

### Leaderboards
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/leaderboard/global` | ✅ | Top 20 by average time (min 3 tracks) |
| `GET` | `/api/leaderboard/session/:id` | ✅ | Full ranking for a session |
| `GET` | `/api/leaderboard/game/:gameId` | ✅ | Track-by-track breakdown for a single completed game |
| `GET` | `/api/leaderboard/me` | ✅ | Personal history and stats, segmented by source (daily / pack / custom) |

## 🗄️ Data Model

```
User ──< Game >── GameSession ──< SessionTrack
              └──────────────< GameTrack
Pack ──< GameSession
User ──< UserPack >── Pack
```

- **User** — Email + bcrypt-hashed password
- **GameSession** — A frozen, shareable set of tracks (`source`: `daily` | `pack` | `custom`)
- **SessionTrack** — Tracks locked into a session with full metadata + `previewUrl`
- **Game** — One user's run of a session
- **GameTrack** — Per-track result (`guessed`, `skipped`, `timeTaken`)
- **Pack** — Curated collection with `tier` (`free` / `premium`), `price`, and `isActive`
- **UserPack** — Per-user access record with optional `expiresAt` for subscriptions

## 🚀 How to Run

### Prerequisites
- Node.js v18+
- A PostgreSQL database

### Installation
```bash
git clone https://github.com/OscarFermu13/spotify-game-backend.git
cd spotify-game-backend
npm install
```

### Configuration

Create a `.env` file in the root:
```env
JWT_SECRET=a_long_random_secret_string
DATABASE_URL=postgresql://user:password@host:5432/dbname

FRONTEND_URL=http://localhost:5173
PORT=4000

# Daily challenge — Deezer playlist URL
DAILY_PLAYLIST_URL=https://deezer.com/playlist/your_playlist_id
DAILY_TRACK_COUNT=5
CRON_SECRET=a_random_secret_for_the_cron_endpoint
```

### Database setup
```bash
npx prisma migrate deploy
npx prisma generate
```

### Start the server
```bash
# Development (with hot reload)
npm run dev

# Production
npm start
```

The server will be available at `http://localhost:4000`.

### Daily challenge cron

Set up a cron job to pre-generate each day's session the night before:
```bash
# 23:55 UTC daily
curl -X POST https://your-api/api/daily/generate \
  -H "x-cron-secret: $CRON_SECRET"
```
