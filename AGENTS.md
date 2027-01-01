# lockerd

Bun 1.5.0 + TypeScript. Local Locket web client. Entry point: `index.ts`. Default branch: `main`.

## Project map
- `src/server/`: Bun server (`index.ts`), API routes (`routes/`), session guard
- `src/server/locket.ts`: client factory; never enable the App Check proxy (it sends the ID token to a third party)
- `src/app/`: screens, written with ReactLynx tags (`screens/`, `ui.tsx`, `App.css`)
- `src/web/`: page template (`index.html`), browser handlers (`host.js`), icons, dictionary
- `src/web-v2/`: the interface served at `/` (`build.ts` adapts `src/app/` screens into `dist/`; `react-bits/` is vendored third-party code, do not edit)
- `tests/`: `bun test` files
- `deploy/`: systemd unit, nginx vhost, server setup and deploy scripts; `.github/workflows/deploy.yml` deploys `main`
- Root: configuration (`tsconfig.json`, `package.json`) and documents only; no source files
- `.agents/skills/`: local skills

## Commands
- Docker: `make up` (dev, watchexec), `make up MODE=prod`, `make down`, `make test`
- Install: `bun install`
- Run: `bun run start` (build the interface, then serve)
- Type check: `bun run typecheck`
- Lint: `bun lint`
- Test: `bun test`

## Bun conventions
- Use `bun`, `bunx`, `bun test`, `bun build` (the interface is built by `bun run build`); not node, npx, jest, vite, webpack, npm, yarn or pnpm.
- Built-ins first: `Bun.serve()` (no express), `bun:sqlite`, `Bun.sql`, `Bun.redis`, `WebSocket` (no ws), `Bun.file`, `Bun.$`.
- Bun loads `.env` itself; no dotenv.
- Frontend: HTML imports served by `Bun.serve()`.
- API docs: `node_modules/bun-types/docs/**.mdx`.

## Standing rules
Git
- English for commit messages, PR titles, bodies, comments and branch names; only `docs/` is Vietnamese.
- `type(scope): imperative`, subject <= 72 chars, body wrapped at 72. PR body: Summary / Changes / Verification / Not verified.
- `lint_git_msg.py` must exit 0 before commit, push or PR.
- No agent attribution, no Co-Authored-By; authorship is the user's git identity.
- No commit, push, PR or merge until the user says so. Never rewrite a merged branch; never bare `--force`.
- `git fetch` and branch from `origin/main` before coding. Git over SSH only.

Safety
- Back up before any change and keep it reversible. Never delete without a backup and a file list.
- Never print or commit secrets; never read `.env` (read `.env.example`). Report key names only.
- Do not stop or restart processes the user runs. "Investigate" means change nothing.
- Throwaway files go to a scratch dir; tools the project needs live in the repo.

Database and deploy (none yet; applies once added)
- Schema only through the schema file. No hand-written migration SQL; the agent runs no write SQL.
- Every exposed port comes from env; identical CI/CD flow across dev, stage and main; ingress untouched unless asked.

Work
- Finish everything doable in one pass; no low-stakes questions, no "next turn" promises.
- Sweep every place with the same pattern.
- Evidence is runtime output (command, log, response, screenshot). No success claim without it; always state what was NOT verified.
- Reports are short; in Vietnamese with "em/anh" when the user writes Vietnamese.
- Update `README.md` and this file in the same change when commands or settings change.

## Never
- Commit or push unasked, force-push, edit ingress, or claim success from a build alone.

## Skills

Local skills live in `.agents/skills/<name>/SKILL.md`. Before the work a skill covers, open its SKILL.md and follow it:
- `commit-pr-standard`: commits, pushes, PR titles/bodies
- `verify-before-done`: before reporting work as done

## Commits and PRs

Before any `git commit`, `git push` or `gh pr create`, load the `commit-pr-standard` skill (`.agents/skills/commit-pr-standard/`) and run
`python3 .agents/skills/commit-pr-standard/scripts/lint_git_msg.py --range origin/main..HEAD` (and `--title "<PR title>"` when opening a PR); the exit code must be 0.
Subject `type(scope): imperative`, at most 72 chars, English only, no agent attribution; do not commit until the user asks.

## Adaptations
- 2.0 linter | attribution regex ignores `CLAUDE.md`, `.claude/`, `.hermes/` | user order; false positive on a scratch repo
- 2.0 reference | dropped foreign history, install section; project scopes; repo path | prompt section 2; `git log`
- 3.C, 3.D | kept as short "once added" lines | no DB or deploy files in repo
- 3.G, 3.H | UI note only in verify skill, docs rules skipped | no UI, no `docs/`
- CLAUDE.md | Bun guidance condensed here, examples dropped | keep one source of rules
