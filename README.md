# lockerd

Plan and tasks (Notion, private): https://app.notion.com/p/443f4a116e8e81aa8e17c38469f7f168

Local web client for Locket, built on [locket.js](https://github.com/hmk8386/locket.js) (unofficial, PolyForm Noncommercial: non-commercial use only). The account may be restricted by Locket.

Docker (nothing else needed on the machine):

```bash
make up             # development: watchexec rebuilds and restarts; reload the page
make up MODE=prod   # production image, detached
make down           # add MODE=prod for the production stack
make test
```

Both listen on `127.0.0.1:3000` (settings and defaults: `.env.example`; restart after editing `.env`). You stay signed in across restarts.

### Deploy without Docker (the production server)

Every push to `main` runs the checks and then deploys (`.github/workflows/deploy.yml`). The app runs under systemd as the `lockerd` user, behind nginx and Cloudflare.

- Settings: `/opt/lockerd/.env` on the server; apply with `systemctl restart lockerd`.
- Logs: `journalctl -u lockerd`. Deploy by hand: `lockerd-deploy`. The two last releases are kept and a release that does not answer is rolled back.
- First setup: copy `deploy/` to the server, run `setup.sh`, write `.env`, install `nginx.conf`, add a CI key with `command="/usr/local/sbin/lockerd-deploy",restrict` and set the `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS` secrets.

### Deploy with Docker

1. On the server: clone, then copy `.env.example` to `.env` and set `PUBLIC_HOST` (name only, no `https://`). Anyone who can reach the site can log in with their own Locket account.
2. `make up MODE=prod`. The app listens on `127.0.0.1:${PORT}` of that server.
3. Point a tunnel or TLS proxy on the same server at it. It must keep the `Host` header (nginx: `proxy_set_header Host $host;`) and must not buffer `/api/chat/stream`.

With `PUBLIC_HOST` set the page is indexable and serves link preview tags, the guide popup text (the old `/guide` and `/huong-dan` addresses redirect home), `/robots.txt` and `/sitemap.xml`; otherwise it asks not to be indexed.

You stay signed in across deploys. The server keeps a sealed refresh token (never the password) that only the browser cookie can open; sessions end after 30 idle days or 90 days, or on logout.

Without Docker:

```bash
bun install
bun run start      # http://127.0.0.1:3000 (override with PORT)
bun run typecheck
bun test
```

Log in on the page. Screens: post a photo or video with note styles (only-me by default, or all or selected friends), history (video playback, detail view, reactions, comments, delete), chat, friends (look up, block, suggestions, groups), account (name, birthdate, avatar, notifications, emulated device, App Check, update check). A session ends after 30 idle days or 90 days, or on logout. With `SESSION_DIR` set it survives restarts as a sealed refresh token; the password is never stored. Login allows 5 failed attempts a minute. The server answers API calls only on `127.0.0.1`, `localhost` and `PUBLIC_HOST`. `src/server/locket.ts` disables the library's default App Check proxy; keep it that way. Video processing needs ffmpeg (bundled `ffmpeg-static` or a system binary); uploads are capped at 14 MB.

The interface is Vietnamese or English. A first visit follows the browser language; the VI/EN switch (login screen and Settings) is remembered in the browser and, once signed in, per account in `lang.db` (SQLite) beside the sessions, in memory only without `SESSION_DIR`. Texts live in `src/web/i18n.js`, keyed by the Vietnamese wording; `bun test` fails when one has no English.

UI is ReactLynx (`src/app/`), built for the web target and mounted by `src/web/host.js`. No native iOS/Android host yet.

## Redesigned interface at `/v2`

`/v2` is a second interface over the same API, session and settings. Each account picks v1 (`/`, the default) or v2 in Settings; the choice is kept in `lang.db` and a signed-in browser is sent to it. Signed out, both addresses stay as they are. It runs the screens in `src/app/` on React in the DOM, with their controls replaced by [React Bits](https://github.com/DavidHDev/react-bits) components, which cannot run inside the Lynx bundle. `bun run build` writes it to `dist/v2/` (`src/web-v2/build.ts`). It asks not to be indexed. Build-only packages it needs: `react`, `react-dom`, `motion`, `@hugeicons/react`, `@hugeicons/core-free-icons` and `gsap` (required by the components), `@lynx-js/web-elements` and `typescript5` (the build rewrites source with the TypeScript 5 API, which 7 does not have).

The build adapts the screens by replacing pieces of their source text and stops when a piece no longer matches: after changing markup in `src/app/screens/` or `App.tsx`, update `src/web-v2/build.ts`.

Effects in `/v2`: sparks on tap, a heart on other people's moments, swipe (or the row's keyboard toggle) on chat rows everywhere and friend rows on phones, an `i` button that flips a photo to its caption and time, a one-time title blur, and a rotating ring on the upload frame. Photo cards are built as they come near the screen. Cards and chat and friend rows slide in the first time a tab opens (AnimatedContent), the tab bar pill slides, and buttons shrink slightly while pressed. The choose-photo and take-photo buttons carry rotating rings of their own. With reduced motion on they are off or instant.

`src/web-v2/react-bits/` holds only the components in use, Copyright (c) 2026 David Haz, under MIT + Commons Clause (`LICENSE.md` there): usable as part of this app, not to be sold or redistributed on their own.

## Project layout

```
src/server/   Bun server and API routes
src/app/      ReactLynx interface
src/web/      web host page
src/web-v2/   the /v2 interface
tests/        automated tests
```

## License

lockerd is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE): use, change and share it for non-commercial purposes only.

## Disclaimer

- Unofficial project. Not affiliated with, endorsed by or supported by Locket or its owner.
- It talks to Locket through reverse-engineered APIs, which can break at any time. Using it may breach Locket's terms and get the account restricted or banned. Use it at your own risk, with your own account.
- Personal, non-commercial use only. `locket.js` is under PolyForm Noncommercial 1.0.0:
  - Required Notice: Copyright © 2026 Hmk8386.
  - Required Notice: Original project: locket.js (https://github.com/hmk8386/locket.js)
  - lockerd uses `locket.js` 1.0.0 as a dependency and does not modify it.
- The design started from a private study of `locket.binhake.dev` by Binhake. That code is not part of this repository.
- Provided "as is", without warranty of any kind.
