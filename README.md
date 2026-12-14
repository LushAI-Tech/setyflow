# Setyflow

Setyflow is a setlist app for bands and solo musicians. It keeps your songs, your shows and your band in one place, then gives you a full-screen live mode for the stage.

## Features

- **Song library**: each song keeps its key, BPM, time signature, length, capo, tuning, tags, notes, a reference link and writer credits. A library belongs to you or to a band. Songs can be archived, and you can copy them between libraries.
- **Chord charts**: write lyrics and chords in ChordPro with the chart editor. Charts transpose to the key you play the song in at a show.
- **Setlist builder**: add songs, one-off titles, breaks, set dividers, encores and notes, and drag them into order. Each song can stop, pause or segue into the next one. You can change the key, BPM, length, capo or tuning for one show without touching the library song.
- **Running time**: the app adds up each set as you build it and compares the total with the show's target length.
- **Bands and sharing**: bands have owner, admin and member roles. You can share a setlist with a person or a whole band as editor or viewer, or send a read-only public link (`/s/:token`).
- **Live mode**: full screen, with the chart for the current song. It works with page-turner pedals and the keyboard, keeps the screen awake, and tracks which songs were played or skipped. Live state syncs to other devices and to public-link viewers in real time over Server-Sent Events.
- **Song catalog**: a shared catalog of well-known songs that users can search and add to their own library. Admins curate it. An importer pulls candidates from MusicBrainz, uses Claude to clean them up, and saves them as drafts for an admin to review.
- **Status tracking**: a setlist moves from `draft` to `ready` to `performed`. Duplicate a setlist to reuse it for another show.

## Repository layout

| Path | What | Stack |
|---|---|---|
| [`backend/`](backend/) | REST API, auth, live sync, catalog importer | NestJS 12, Drizzle ORM, PostgreSQL 17, Zod, Vitest |
| [`frontend/`](frontend/) | The web app | React 19, Vite, React Router, TanStack Query, Zustand, Tailwind CSS 4, dnd-kit |
| [`website/`](website/) | Marketing site (home, features, how it works) | Next.js 16, Tailwind CSS 4 |
| [`packages/design-system/`](packages/design-system/) | Shared UI components and theme (`@setlist/design-system`) | React 19 |

`frontend`, `website` and `packages/*` are Yarn workspaces of the root `package.json`. `backend` is a separate project with its own `yarn.lock`.

## Getting started

Prerequisites: Node.js 24+, Yarn 1.x, and Docker (for the local database).

### 1. Backend (API on port 3020)

```bash
cd backend
yarn install
cp .env.example .env   # DATABASE_URL, FRONTEND_ORIGINS, PORT, storage and importer settings
yarn db:up             # starts Postgres 17 in Docker
yarn db:migrate        # applies the migrations in drizzle/
yarn start:dev
```

To let a user curate the catalog, run `yarn admin:grant <email>`. Add `--revoke` to remove the right.

### 2. Frontend (web app on port 5173)

From the repository root:

```bash
yarn install
yarn dev:frontend
```

The Vite dev server proxies `/api/*` to the backend, so the browser sees a single origin and the session cookie works without CORS setup. To use a backend at another address, set `API_PROXY_TARGET`.

### 3. Website (marketing site on port 3000, optional)

```bash
cp website/.env.example website/.env.local   # NEXT_PUBLIC_FRONTEND_URL, store links
yarn dev:website
```

## Configuration

Backend settings go in `backend/.env`. See [`backend/.env.example`](backend/.env.example) for the full list.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (required) |
| `FRONTEND_ORIGINS` | Comma-separated web app origins that may sign in with the session cookie |
| `PORT` | HTTP port (default `3020`) |
| `MUSICBRAINZ_USER_AGENT`, `ANTHROPIC_API_KEY` | Turn on the catalog importer. Without them the importer returns 503 and the rest of the catalog still works. |
| `STORAGE_DRIVER` | `local` (development) or `s3` (S3, R2, MinIO), for profile pictures and band covers |
| `MEDIA_PUBLIC_URL` | Where browsers load images from (defaults to `/api/media`) |

## Common scripts

| Where | Command | Does |
|---|---|---|
| `backend/` | `yarn test` / `yarn test:e2e` | Unit and end-to-end tests. They run against in-memory Postgres (PGlite), never your `DATABASE_URL`. |
| `backend/` | `yarn lint` / `yarn format` | Oxlint / Prettier |
| `backend/` | `yarn db:generate --name <change>` | Generates a migration after you change `src/db/schema.ts` |
| `backend/` | `yarn db:studio` | Browser UI for the database |
| `frontend/` | `yarn test` / `yarn lint` | Vitest / Oxlint |
| root | `yarn build` | Builds the website and the frontend |

## Further reading

- [`backend/README.md`](backend/README.md) covers the database tables, auth and session rules, and every setlist, song, band and catalog route with its access rules.
- [`backend/AGENTS.md`](backend/AGENTS.md) and [`website/AGENTS.md`](website/AGENTS.md) hold notes for coding agents.
