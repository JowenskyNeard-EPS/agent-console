# Agent Console: project notes

## What this is

- A billing-dispute AI agent console with mocked tools, human approval, and an event trace.
- All tools are mocked; no real money moves.

## Layout

- `shared/`: `@console/shared`, the Zod contracts and types used by api and web.
- `api/`: `@console/api`, the Fastify server.
- `web/`: `@console/web`, React and Vite. Colors, spacing, type size, and radius live in `web/src/styles/tokens.css`. Rename those variables to restyle the app.
- `e2e/`: Playwright tests.
- `docs/`: UX spec, API reference, repo settings, runbook.
- `.cursor/rules/`: coding and workflow rules.

## Commands

Run from the repo root. Node.js 24 (`.nvmrc`).

- Format check: `npm run format:check`
- Lint: `npm run lint`
- Typecheck: `npm run typecheck`
- Test: `npm run test`
- Build: `npm run build`
- API and web together: `npm run dev`
- API only: `npm run dev -w @console/api` (needs `npm run build -w @console/shared` first)
- Web only: `npm run dev -w @console/web`
- Ports: API 8787, web 5173. Use `127.0.0.1`, never `localhost`.

## Rules that must never be broken

- `issue_refund` must not run without a matching `approval_decided: approved` event (gate arrives in a later task).
- Events are append-only; UI state is derived from the event list, never stored separately.
- Never send exception text or unreadable-event reasons to a client.
- No secrets in the repo; `.env` files are gitignored (only `.env.example` is tracked).
- Explicit variable names and simple code; see `.cursor/rules/20-code-style.mdc`.
- One task per branch; main is protected; the maintainer runs git, installs and commits.

## Status

Merged:

- Repo skeleton
- Cursor rules
- UX spec v2
- Event model and SQLite store
- Scripted agent with mocked read tools
- Run start, stream and stop routes
- Run console UI: pick a scenario, watch the live stream, stop or retry, and inspect the trace and developer view. Approval buttons are not on this screen.

On `fix/foundation-review` (not merged): foundation review fixes for error bodies, model outcomes, tool scope, store reads, and stream ids.

Next:

- Approval gate
- Live provider
- Trace view
- Evals
- Demo limits
- Deploy

## Where details live

- `DECISIONS.md` is a local, untracked log kept by the maintainer.
- `docs/ux.md`: screen behavior.
- `docs/api.md`: routes and stream format.
- `.cursor/rules/`: coding rules.
