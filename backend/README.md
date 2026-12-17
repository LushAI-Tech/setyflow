<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ yarn install
```

## Database

PostgreSQL via [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md). The schema lives in `src/db/schema.ts`; generated SQL migrations live in `drizzle/` and are committed.

```bash
$ cp .env.example .env      # sets DATABASE_URL (the app refuses to start without it)
$ yarn db:up                # local Postgres 17 in Docker (or point DATABASE_URL at your own)
$ yarn db:migrate           # apply migrations
```

After changing `src/db/schema.ts`, run `yarn db:generate --name <change>` and commit the new folder in `drizzle/`. Migrations are applied as a separate step, not on app startup. `yarn db:studio` opens a browser UI for the data.

Tables:

- `users`: one row per person. Email is unique case-insensitively. `password_hash` (argon2id) is null for users who only sign in with Google.
- `oauth_accounts`: links a user to an external identity (`provider` = `google`, `provider_account_id` = Google's `sub`). Unique per provider identity; deleted with its user.
- `sessions`: browser sign-in sessions for `@nestjs/authentication` (only the SHA-256 of the cookie token is stored). Deleted with their user.
- `bands`, `band_members`: bands and their members (`owner` / `admin` / `member`).
- `songs`: a song library owned by **a band or one person** (exactly one; enforced by `songs_one_owner`). Defaults for key, BPM, time signature, duration, capo, tuning, ChordPro `chart`, tags. Songs used in a setlist can't be deleted, only archived (`archived_at`).
- `setlists`: one show, owned by **a band or one person** (`setlists_one_owner`), with date, venue, target length and `draft` / `ready` / `performed` status.
- `setlist_shares`: shares a setlist with **a person or a whole band** as `editor` or `viewer`, once per grantee. Band shares follow the band's current members.
- `setlist_items`: ordered rows (`position`) of type `song` (library song or one-off title), `break`, `set_divider`, `encore` or `note`, with per-show overrides (key, BPM, duration, capo, tuning), lead vocal, notes, `transition` (stop/segue/pause) and live-mode `live_status`.
- `writers`: **one shared directory of authors / composers for all users**, so a name is entered once and reused. Unique ignoring case (`writers_name_unique`); the API trims and collapses spaces. Only names are shared: which songs credit a writer stays private to each library. No rename or delete through the API yet.
- `song_writers`: a song's credits, in order, each with a role: `words_and_music`, `words` or `music`. Deleted with the song.
- `catalog_songs`: **the global song catalog**: shared facts about well-known songs (title, original artist, year, key, BPM, time signature, length, link). A chart only for songs marked `public_domain` (`catalog_songs_chart_public_domain`). `status` is `draft` (imported, waiting for review), `published` (visible to everyone) or `rejected`. `source_ref` dedupes imports.
- `catalog_song_writers`: a catalog song's credits, like `song_writers`.
- `catalog_imports`, and `musicbrainz_id` / `import_id` on `catalog_songs`: unused since the MusicBrainz importer was removed; to be dropped in the release after that.
- `songs.catalog_song_id`: the catalog entry a library song was added from (cleared if the entry is deleted). `users.is_admin`: may curate the catalog; set with `yarn admin:grant <email>` (`--revoke` to remove).

## Auth

[`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md) with cookie sessions. **Every route requires a signed-in user unless marked `@Public()`.**

| Route | Body | Result |
|---|---|---|
| `POST /auth/sign-up` | `{ email, password, displayName }` | `201` user + session cookie; `409` email taken; `400` validation |
| `POST /auth/login` | `{ email, password }` | `200` user + session cookie; `401` "Invalid email or password" |
| `POST /auth/logout` | – | `204`, cookie cleared |
| `POST /auth/password/forgot` | `{ email }` | `204` whether or not the address has an account; if it does, a link to `/reset-password` is emailed (works once, for 1 hour) |
| `POST /auth/password/reset` | `{ token, password }` | `200` user + session cookie, every other session ended; `400` expired or used link |
| `GET /auth/me` | – | `200` signed-in user; `401` without a session |

- Passwords: 8–256 characters, hashed with scrypt (`PasswordHasher`). Emails are stored lowercased; login is case-insensitive.
- Sessions: `__Host-sid` cookie (`HttpOnly`, `Secure`, `SameSite=Lax`), 30 days max, 7 days idle.
- Rate limits per IP: sign-up 5 / 15 min, login 10 / 15 min, forgot password 5 / 15 min, reset 10 / 15 min, everything else 100 / min (in-memory, single instance).
- `FRONTEND_ORIGINS` (comma-separated) lists the web app origins allowed to sign in with the cookie.
- Tests run against in-memory Postgres (PGlite) with the real migrations, never your `DATABASE_URL`.

## Compile and run the project

```bash
# development
$ yarn run start

# watch mode
$ yarn run start:dev

# production mode
$ yarn run start:prod
```

## Run tests

```bash
# unit tests
$ yarn run test

# e2e tests
$ yarn run test:e2e

# test coverage
$ yarn run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ yarn install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Setlists API

Every route needs a signed-in session. "No access" is always a **404** (ids don't leak); access that is too weak is a **403**.

**Setlist roles** (`SetlistAccess`, `src/setlists/setlist-access.service.ts`): the strongest of
- personal setlist owner, or owner/admin of the setlist's band → `owner`
- any other member of the setlist's band → `editor`
- a share with you, or with a band you're currently in → that share's role

`viewer` reads the setlist, items and their songs (charts included). `editor` also edits the setlist details and items, reorders, and runs live mode. `owner` also deletes, duplicates and manages shares.

| Route | Who |
|---|---|
| `GET/POST /bands`, `GET/PATCH/DELETE /bands/:id` | members read; owner/admin rename; owner deletes |
| `POST /bands/:id/members` `{email, role}`, `PATCH/DELETE /bands/:id/members/:userId` | owner/admin (only the owner manages admins); anyone may remove themselves (leave), except the owner |
| `GET /songs?bandId=&q=&archived=active\|archived\|all&writerId=`, `POST /songs` | your personal library, or a band's (members) |
| `GET/PATCH/DELETE /songs/:id` | `PATCH {archived: true}` archives; `DELETE` is 409 when a setlist uses the song |
| `POST /songs/:id/copy` `{bandId?}` | copies the song (fields and writers) into another library you use: a band, or your personal one when `bandId` is omitted or null; 400 for its own library |
| `GET /writers?q=` | any signed-in user; names only, exact and prefix matches first (max 20) |
| `POST /writers` `{name}` | any signed-in user; 201 new, 200 when that name (any casing) exists |
| `GET /catalog?q=` | any signed-in user; published catalog songs matching title, artist or writer (max 25) |
| `POST /catalog/:id/add` `{bandId?}` | copies a published catalog song into your personal library or a band's; 201 with the new song |
| `GET/POST /admin/catalog`, `PATCH/DELETE /admin/catalog/:id` | admins: list by `?status=draft\|published\|rejected&q=&sort=newest\|oldest\|title\|title_desc\|artist\|updated&limit=&offset=` (published songs newest first by default, others by title; 25 a page, up to 100; answers `{songs, total}`), create (published at once), edit, publish or reject (`{status}`), delete; 409 on a duplicate title + artist unless `allowDuplicate` |
| `POST /admin/catalog/from-link` `{url, publicDomain?}` | admins: publish the song on a supported site's page. Its lyrics are kept only with `publicDomain: true` |
| `GET /admin/catalog/summary` | admins: counts per status |
| `GET /admin/catalog/imports` | admins: the bundled public-domain collections, with how many songs each has and how many are imported |
| `POST /admin/catalog/imports` `{collection}` | admins: add a collection's songs as drafts, skipping any imported before; answers `{created, skipped}` |
| `GET /setlists` | yours, your bands', and shared with you, each with `myRole` and `source` |
| `POST /setlists`, `GET /setlists/:id` | `GET` returns items with `song`, `effective` values and a `summary` of set lengths |
| `PATCH /setlists/:id` | editor |
| `DELETE /setlists/:id`, `POST /setlists/:id/duplicate` | owner |
| `POST /setlists/:id/items`, `PATCH/DELETE /setlists/:id/items/:itemId` | editor |
| `GET /setlists/:id/library?q=` | editor; up to 25 active songs of the setlist's library (the song picker, guests included) |
| `PUT /setlists/:id/items/order` `{itemIds}` | editor; every item id exactly once |
| `POST /setlists/:id/live/reset` | editor; all items back to `planned` |
| `GET /setlists/:id/shares` | anyone with access |
| `POST /setlists/:id/shares` `{email \| bandId, role}`, `PATCH /setlists/:id/shares/:shareId` | owner; a band share needs you to be in that band |
| `DELETE /setlists/:id/shares/:shareId` | owner, or the guest removing their own share |

Item writes return the whole setlist, so the client can replace its copy in one go.

### Adding songs from a link

`POST /songs/from-link` `{url, bandId?}` reads a song's page (title, singer, writers, lyrics) and adds it to a library; 409 if it's there already. `GET /song-links/sites` lists the supported sites. The server only fetches pages from those sites.

To support another site, write its `SongSite` (host names, which addresses are song pages, how to read one) in `src/song-links/sites/` and add it to the list in `sites/index.ts`. The web app picks it up from the API.

### Public-domain import

The app ships with public-domain songs in `src/catalog/public-domain/songs.json`, in two collections an admin can import:

- `christmas-songs`: carols in ChordPro from [pathawks/christmas-songs](https://github.com/pathawks/christmas-songs), some with chords.
- `open-hymnal`: hymn lyrics from the [Open Hymnal Project](https://github.com/mzealey/openhymnal). Only files marked "copyright: public domain" are included. Lyrics only, except ten hymns whose chords the build script works out from the four-part music (`WITH_CHORDS`); their notes ask for a play-through before publishing.

Songs arrive as **drafts**, with the source's credits in the review note, and stay hidden until an admin publishes them. Importing again only adds songs that aren't there yet; rejected ones stay rejected. Delete a song and it can be imported again. Public domain differs between countries, so check the notes before publishing.

To rebuild the file from newer sources, clone both repositories and run `yarn catalog:build-public-domain <openhymnal> <christmas-songs>`. The script explains how it turns sheet music into verses.

