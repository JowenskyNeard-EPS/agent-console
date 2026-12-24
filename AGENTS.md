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

- `issue_refund` must not run without a matching `approval_decided: approved` event. The check lives in `api/src/tools/issue-refund.ts`.
- Events are append-only; UI state is derived from the event list, never stored separately.
- Never send exception text or unreadable-event reasons to a client.
- No secrets in the repo; `.env` files are gitignored (only `.env.example` is tracked).
- Explicit variable names and simple code; see `.cursor/rules/20-code-style.mdc`.
- One task per branch; main is protected and needs a PR with CI verify and e2e green. Only the maintainer merges and installs dependencies. The Cursor editor never runs git at the laptop, while background agents (the Cursor cloud agent and Claude Duet) may create a branch, push it and open a draft PR, never push to main, and say so if they force-push their own branch. Every PR is reviewed by a separate QA agent before it opens, and passes only with CI 5 of 5 green on its head. CI (Linux, Node from .nvmrc) decides, so a test is never edited to pass on a local machine. Agents leave PR comments and descriptions alone.
- Run e2e in chromium, firefox and webkit before merging UI changes.

## Status

Merged:

- Repo skeleton, Cursor rules, UX spec v2
- Event model and SQLite store
- Scripted agent with mocked read tools
- Run start, stream and stop routes
- Run console UI: pick a scenario, watch the live stream, stop or retry, and inspect the trace and developer view.
- Foundation review fixes (error bodies, model outcomes, tool scope, store reads, stream ids)
- Deploy skeleton
- Approval gate: a refund proposal is checked by policy, waits for a human decision through `POST /api/runs/:runId/approval`, then runs the mock refund once. Stop voids a pending approval.
- Approval UI: the approval card on the run screen (`web/src/console/ApprovalCard.tsx`) with Approve, Edit amount (up to the policy maximum) and Reject (optional reason). The server decides; a refused amount shows an inline error and the card stays open. After a decision the card collapses to a summary row. On mobile the "Needs your decision" badge jumps to the card.
- Live provider: `api/src/agent/anthropic-provider.ts`, off by default (`MODEL_PROVIDER=scripted`). The run loop assigns every tool call id (`call_1`, `call_2`, ...), checks a step cap and a daily token budget (SQLite `token_usage` table) before every model call, and records reported usage after. Replies are streamed, so a call that fails, times out or is stopped after its reply starts still counts: its reported input tokens plus the output cap. One live run at a time (`429 live_busy`). Stop aborts the in-flight request. Config is validated at startup (`api/src/provider-config.ts`). The run's first message names the ticket's charge id and quotes the customer message (`api/src/agent/ticket-message.ts`), for the served app and `npm run eval:live` alike. The chosen live model is `claude-sonnet-5-5`, set as `LIVE_MODEL` in the host dashboard; the public demo stays scripted.
- Trace view: the flat trace list (`web/src/console/TracePanel.tsx`) shows plain-word summaries built from each event's fields (`web/src/state/trace-summaries.ts`), time since the run started, rows grouped and indented by model call step, and a "Needs attention" icon and text on failed tools, guard flags, failed runs and stopped runs. Web only; no event or schema change.
- Demo limits: per-visitor run-start rate limits (`429 rate_limited` with `Retry-After`), a per-visitor active-run cap (`429 visitor_busy`) and stream cap, and env-settable global caps and approval timeout, validated at startup (`api/src/limits-config.ts`). Web shows plain start notices. Runbook covers resetting the database and checking `TRUST_PROXY_HOPS`.
- Live toggle: with `MODEL_PROVIDER=live`, live stays closed until someone enters `LIVE_PASSCODE`, and then opens only for that browser (an HttpOnly, Secure, SameSite=Strict session cookie, token held in memory) for `LIVE_WINDOW_MINUTES` (default 15). Every other visitor stays scripted. When the window ends or is closed, a live run still going stops with `run_interrupted` reason `live_window_closed`. Live approvals need the session (`403 live_session_required`). Wrong passcodes are limited per visitor. Code: `api/src/live/`, `api/src/routes/live-routes.ts`, `web/src/console/LiveControl.tsx`. The runbook's toggle line stays unticked until verified on Render.
- Themes: light and dark tokens in `web/src/styles/tokens.css` and a System, Light, Dark control in the header (`web/src/console/ThemeControl.tsx`). The page is dark with nothing stored; System is stored like Light and Dark. The choice is kept in localStorage and applied by an inline script in `web/index.html` before the first paint. Colors follow the Storybook palette, lime only for the primary action, focus and selected states. `tokens-contrast.test.ts` checks AA in every theme path.
- State map and tabs: the Developer view draws one vertical state map from the transition table (`web/src/console/StateMap.tsx`). The inspector tabs are Trace, Developer, Transitions (the transition table) and Rules (read-only policy text, window from `REFUND_WINDOW_DAYS`), from one tab list (`web/src/console/tabs.ts`).

UX polish (case card, select chevron, eased motion, approval card in view), the same-width scenario dropdown (`web/src/components/Select.tsx`), the mobile header's shared right edge (status pill, Dark button and first tab row) and the approval honesty fixes (the refund row reads "Refund proposed" while waiting; an over-limit proposal disables Approve and steers to Edit amount, prefilled with the maximum) are merged. Next: final deploy.

Scripted evals: `npm run eval` scores every case through the real run loop (`api/src/evals/`, `docs/evals.md`). `npm run eval:live` is a hand-run command that plays the real model, needs `--model` and `--max-spend-usd`, spends real money, is never part of CI, and is documented in docs/evals.md.

## Key decisions

- One SQLite file, append-only events, single server instance.
- UI state is derived from the server's event list through a data transition table.
- Live updates use SSE with event ids and Last-Event-ID resume; the client uses fetch, not EventSource.
- Policy lives in one shared function; the model never sees it, only tool results.
- `issue_refund` runs only through the approval gate (`api/src/agent/refund-gate.ts`). The model only proposes. Policy sets the maximum, a human approves or edits within it, and the refund uses the approval's charge and final amount, never the model's. A proposal is refused unless `lookup_charge` succeeded for the run's own charge earlier in the same run (`api/src/agent/refund-evidence.ts`), so no human is asked to approve a refund on a charge the agent never read.
- The refund re-reads stored events for a matching `approval_decided: approved` and is recorded once per run and tool call (UNIQUE key in the `refunds` table). With no approval desk wired, it fails closed with `tool_not_available`.
- `refund_issued` and `rejected_by_human` are written by code after a decision, never by the model.
- A pending approval is held in memory per run. Stop voids it, a restart closes the run, and it expires after `APPROVAL_TIMEOUT_MS`, default 10 minutes (`approval_expired`), so an abandoned run frees its active-run slot.
- A visitor is the client address (`request.ip`), kept in memory only, never in events, the database, error bodies or logs. `TRUST_PROXY_HOPS` decides how many proxy hops to trust; never trust every proxy.
- Public demo uses the scripted provider. A live model is spend-capped, closed by default, and opens only for the passcode session for a short window.
- One tokens file (`web/src/styles/tokens.css`) holds all colors (a light and a dark value each), spacing and type.
- Host: Render, single service with a persistent disk (deployed and verified: disk persists across redeploys, streaming works through the proxy).
- No Docker, no router or state library, no CSS framework.

## Where details live

- `docs/ux.md`: screen behavior.
- `docs/api.md`: routes and stream format.
- `.cursor/rules/`: coding rules.
- `docs/evals.md`: eval cases, invariants and the live runner.
