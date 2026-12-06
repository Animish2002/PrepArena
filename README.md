# PrepArena

Personal interview-preparation platform: a question bank (DSA, SQL, Java, OOP,
Spring Boot, JavaScript, React, Angular, RxJS, System Design) with spaced
revision, YouTube course playlists with watch-progress tracking, and a browser
extension that records accepted LeetCode submissions.

Develop locally; deployed on Cloudflare at https://prep-arena.animishchopade.in
(API: https://preparena-api.animishchopade123.workers.dev).

## Stack

| Layer | Tech |
|-------|------|
| Frontend | React 19 + Vite + TypeScript, Tailwind CSS v4, Zustand, React Router v7 |
| Backend | Hono on Cloudflare Workers, run locally with `wrangler dev` |
| Database | Cloudflare D1 (SQLite) via Drizzle ORM — stored in `apps/api/.wrangler/state` |
| Video | YouTube Data API v3 + IFrame Player API |
| Shared contract | `@preParena/shared` (subject list, API types) |
| Extension | Chrome MV3, esbuild |

```
PrepArena/
├── apps/web/          React frontend          → http://localhost:5173
├── apps/api/          Hono API (wrangler dev) → http://localhost:8787
├── packages/shared/   Types and constants shared by api + web
└── extension/         LeetCode → PrepArena sync
```

## First-time setup

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then set JWT_SECRET and YOUTUBE_API_KEY
cp apps/web/.env.example apps/web/.env.local
npm run setup        # migrate + seed the local database, build the extension
```

`YOUTUBE_API_KEY`: Google Cloud Console → enable **YouTube Data API v3** →
Credentials → API key (restrict it to that API). Only needed for importing playlists.

## Daily use

```bash
npm run dev          # API + web together
```

Open http://localhost:5173 and use **Continue locally** with any email
(available only while `ENVIRONMENT=development` is set in `.dev.vars`).

## Your data

Everything you record lives in the local D1 database. Back it up regularly:

```bash
npm run db:backup                          # → ../PrepArena-backups/preparena-<date>.sql (keeps 30)
npm run db:restore -- <path-to-backup.sql> # stop `npm run dev` first; current DB is backed up before restoring
```

Set `PREPARENA_BACKUP_DIR` to back up somewhere else, such as a synced Drive/OneDrive folder.

## Deploying

```bash
npm run check
npm run db:backup:remote --workspace=apps/api    # back up production first
npm run db:migrate:remote --workspace=apps/api
npm run deploy:api
npm run deploy:web    # builds with apps/web/.env.production, deploys to the production branch
```

Production secrets are set with `wrangler secret put <NAME>` (list in `apps/api/wrangler.toml`).
Never set `ENVIRONMENT=development` in production — it enables passwordless dev login.

## Other commands

| Command | What it does |
|---------|--------------|
| `npm run check` | API typecheck + tests, web build + lint |
| `npm run build:extension` | Rebuild `extension/dist` (then reload it in `chrome://extensions`) |
| `npm run db:generate --workspace=apps/api` | Create a migration after editing `apps/api/src/db/schema.ts` |

Friends, chat, battles, groups and leaderboards are hidden from navigation; set
`VITE_SOCIAL_FEATURES=true` in `apps/web/.env.local` to show them.

The browser extension has its own guide: [extension/README.md](extension/README.md).
