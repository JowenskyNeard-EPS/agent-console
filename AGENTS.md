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
- Run e2e in chromium, firefox and webkit before merging UI changes.

## Status

Merged:

- Repo skeleton
- Cursor rules
- UX spec v2
- Event model and SQLite store
- Scripted agent with mocked read tools
- Run start, stream and stop routes
- Run console UI: pick a scenario, watch the live stream, stop or retry, and inspect the trace and developer view. Approval buttons are not on this screen.
- Foundation review fixes (error bodies, model outcomes, tool scope, store reads, stream ids)
- Deploy skeleton

Next:

- Approval gate
- Approval UI
- Live provider
- Trace view
- Evals
- Demo limits
- Final deploy

## Key decisions

- One SQLite file, append-only events, single server instance.
- UI state is derived from the server's event list through a data transition table.
- Live updates use SSE with event ids and Last-Event-ID resume; the client uses fetch, not EventSource.
- Policy lives in one shared function; the model never sees it, only tool results.
- `issue_refund` is approval-gated and fails closed until the gate exists.
- Public demo uses the scripted provider only; a live model stays off by default and is spend-capped.
- One tokens file (`web/src/styles/tokens.css`) holds all colors, spacing and type.
- Host: Render, single service with a persistent disk (deployed and verified: disk persists across redeploys, streaming works through the proxy).
- No Docker, no router or state library, no CSS framework.

## Where details live

- `docs/ux.md`: screen behavior.
- `docs/api.md`: routes and stream format.
- `.cursor/rules/`: coding rules.
