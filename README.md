# Bandle - Backend Server 🎵

> This repository contains the **backend** for Bandle, a daily music guessing game. It handles Spotify OAuth login, session management, game logic, leaderboards and Spotify playback control. The daily challenge and packs still use Deezer's public API and are currently hidden in the frontend. The React frontend lives in a separate repository.

## 🎮 Project Overview

Players hear clips from songs and race to identify them as fast as possible. Every wrong guess or skipped track adds a time penalty.

Two play modes are supported:
- **Daily challenge** — the same 5 songs for every player worldwide, reshuffled each midnight UTC using a seeded PRNG. Results are shareable.
- **Packs** — curated thematic collections (90s Rock, Reggaeton, etc.) with a fresh random shuffle on each play.

## ⚡ Key Engineering Features

### 1. Spotify OAuth

Users log in with Spotify (Authorization Code flow with a CSRF `state` cookie). Access and refresh tokens are stored **AES-256-GCM encrypted** together with their expiry, and refreshed automatically. A signed **JWT** is issued as an HttpOnly cookie.

- `GET /auth/login` — redirects to Spotify
- `GET /auth/callback` — exchanges the code, upserts the user, sets the JWT cookie
- `POST /auth/logout` — clears the JWT cookie

**Spotify Development Mode limits (since Feb 2026):** the app owner needs Premium, only users added in the dashboard can log in, and playlist tracks are only returned for playlists the user **owns or collaborates on**. Playback through the Web Playback SDK needs Premium.

The frontend proxies `/auth` and `/api` (Vercel rewrites / Vite proxy), so `SPOTIFY_REDIRECT_URI` must point at the **frontend** origin, e.g. `https://your-app.vercel.app/auth/callback` or `http://127.0.0.1:5173/auth/callback` locally (Spotify rejects `localhost`).

### 2. Spotify Web API

All Spotify calls go through `src/services/spotify.js`: the user's playlists (`/me/playlists`, filtered to owned/collaborative), playlist tracks (`/playlists/{id}/items`), search, and playback (`/me/player/play` / `pause`). Tracks are normalised to the album shape the frontend uses (`cover_small` / `cover_medium` / `cover_big`, `release_date`).

Playback targets the browser's Web Playback SDK device; without a `device_id` (mobile) it falls back to the user's active Spotify Connect device.

### 3. Shared Game Sessions

- **Session creation:** A user selects one of their Spotify playlists and track count. The server fetches, shuffles, and **freezes** the selection into a `GameSession`, so every player who joins plays the exact same songs.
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
| Auth | Spotify OAuth + JWT (HttpOnly cookie) |
| Integration | Spotify Web API (Deezer for daily/packs) |

## 📡 API Endpoints

### Auth
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/auth/login` | Redirect to Spotify authorisation |
| `GET` | `/auth/callback` | OAuth callback, sets JWT cookie |
| `POST` | `/auth/logout` | Clears the JWT cookie server-side |

### User
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/me` | ✅ | Authenticated user profile |
| `GET` | `/api/me/playlists` | ✅ | Your own and collaborative Spotify playlists |
| `GET` | `/api/me/token` | ✅ | Fresh access token for the Web Playback SDK |

### Spotify
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/spotify/search?q=` | ✅ | Track search for guesses |
| `PUT` | `/api/spotify/play` | ✅ | Play `uri` (optional `device_id`, `position_ms`) |
| `PUT` | `/api/spotify/pause` | ✅ | Pause playback |

### Sessions
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/session/create` | ✅ | Create a shareable custom session from one of your Spotify playlists |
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

- **User** — Spotify id + encrypted tokens (legacy email/password users are kept)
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

Copy `.env.example` to `.env` and fill in the values (Spotify client id/secret, redirect URI, `TOKEN_ENCRYPTION_KEY`, `JWT_SECRET`, `DATABASE_URL`, `CRON_SECRET`).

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
