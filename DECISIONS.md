# Decisions

## Entry template

- Feature:
- What broke:
- What changed:
- Tradeoff:

## 2026-12-11 — Monorepo with npm workspaces and a shared package

- Feature: Monorepo with npm workspaces and a shared package.
- What broke: n/a (pre-build decision)
- What changed: `shared`, `api`, and `web` are npm workspaces. Cross-package contracts live in `@console/shared`.
- Tradeoff: One install and one contract, with package boundaries enforced by the workspace layout.

## 2026-12-11 — TypeScript backend instead of Python/FastAPI

- Feature: TypeScript backend instead of Python/FastAPI.
- What broke: the schedule (Jan 5 deadline vs a new-language learning curve).
- What changed: The API is TypeScript. Reasons: the deadline, one schema source for events, and review speed.
- Tradeoff: No Python in this project. The event contract is schema-first so other languages can consume it later.

## 2026-12-11 — TypeScript 6 over 7

- Feature: TypeScript 6 over 7.
- What broke: n/a (pre-build decision)
- What changed: The compiler is TypeScript ~6.0 because typescript-eslint's peer range is `typescript >=4.8.4 <6.1.0`.
- Tradeoff: TypeScript 7 stays out until typescript-eslint supports it.

## 2026-12-11 — Playwright browser policy

- Feature: Playwright policy for which browsers run when.
- What broke: n/a (pre-build decision)
- What changed: Chromium runs on pull requests. Chromium, Firefox, and WebKit run on pushes to main, on the nightly schedule, and on manual dispatch.
- Tradeoff: A WebKit-only regression can merge before it is caught.

## 2026-12-11 — API routes under /api

- Feature: API routes live under /api.
- What broke: n/a (pre-build decision)
- What changed: Every API route is registered under the `/api` prefix. No CORS and no path rewrite in any environment.
- Tradeoff: The browser calls `/api` on the same origin in every environment, and the dev and preview proxies forward that prefix unchanged.

## 2026-12-13 — jsx-a11y left out

- Feature: jsx-a11y left out.
- What broke: eslint-plugin-jsx-a11y@6.10.2 peer range excludes ESLint 10, so it cannot be installed cleanly.
- What changed: jsx-a11y is not in the lint config; the axe scan in e2e covers rendered-page accessibility.
- Tradeoff: No static accessibility lint until the plugin declares ESLint 10 support; revisit then. Rejected: overrides or `--legacy-peer-deps` (hide real peer conflicts), and pinning ESLint 9 (end-of-life).

## 2026-12-13 — tsconfig.configs.json

- Feature: tsconfig.configs.json.
- What broke: n/a (pre-build decision)
- What changed: Root and tool config files are type-checked through a dedicated project included in the solution.
- Tradeoff: One extra tsconfig file.

## 2026-12-13 — Prettier format check

- Feature: Prettier format check.
- What broke: `npm run format:check` failed on 5 files. `.github/workflows/ci.yml` used double quotes on the cron entry; `package.json` kept `workspaces` on one line; `shared/package.json` kept `files` on one line; `README.md` and `VENDORED.md` had unaligned tables.
- What changed: `npm run format` rewrote those five files. `npm run format:check` then passed.
- Tradeoff: Short JSON arrays and markdown tables follow Prettier's layout.

## 2026-12-13 — React type declarations

- Feature: React type declarations.
- What broke: The editor reported missing React types before any check ran. `web/package.json` had no `@types/react` or `@types/react-dom`. `react@19.3.1` and `react-dom@19.3.1` ship no `.d.ts` files.
- What changed: Both packages were added as devDependencies of `@console/web` only.
- Tradeoff: The type packages are devDependencies of web only, not the root.

## 2026-12-13 — Health fetch test stubs

- Feature: Health fetch test stubs.
- What broke: `npm run lint` reported `@typescript-eslint/require-await` at `web/src/lib/health.test.ts` lines 12 and 22. Both `vi.fn(async () => new Response(...))` stubs were async and did not await.
- What changed: Each stub returns `Promise.resolve(new Response(...))` with no async function.
- Tradeoff: The mock is still a thenable `Response`. The `require-await` rule stays on.

## 2026-12-13 — Vitest also ran compiled tests

- Feature: Vitest file selection.
- What broke: After `tsc -b`, `vitest run` in `@console/api` executed both `src/app.test.ts` and `dist/app.test.js` (4 results for 2 tests). Vitest 5.1.2 does not exclude `dist` by default. `@console/shared` emits `health.test.js` the same way.
- What changed: `@console/api` includes only `src/**/*.test.ts`. `@console/shared` runs `vitest run src`.
- Tradeoff: Compiled test output is not executed. Source tests are.

## 2026-12-13 — Cursor project rules in the repo

- Feature: Cursor project rules.
- What broke: n/a (pre-build decision)
- What changed: Standing rules live in .cursor/rules/ (workflow and architecture always on; code style, testing and web UI by path). Code style requires explicit names and plain code.
- Tradeoff: Prompts stay short and the rules are versioned and reviewable. The repo is public, so the rules are neutral and contain nothing private.

## 2026-12-13 — UX spec before UI code

- Feature: UX spec.
- What broke: n/a (pre-build decision)
- What changed: docs/ux.md fixes layout, states, copy, focus order and the approval card before any UI is built. Key choices: one primary action slot that never moves; the approval card collapses to a summary after a decision; the agent's reasoning is labelled "not verified"; every outcome states whether money moved; the Developer view is open by default on desktop.
- Tradeoff: One more step before the UI task. In exchange the UI is built once from a written spec and the approval flow is reviewable on paper.

## 2026-12-14 — SQLite driver: better-sqlite3 over node:sqlite

- Feature: SQLite driver: better-sqlite3 over node:sqlite
- What broke: n/a (pre-build decision)
- What changed: The EventStore uses better-sqlite3 13.x (N-API, Node >= 22). node:sqlite is still Stability 1.1 (active development) on Node 24 and only becomes a release candidate in Node 25.7.
- Tradeoff: A native module; deploy must use a glibc image (not Alpine) unless verified. The community types package (@types/better-sqlite3) is versioned independently of the driver. The EventStore interface keeps the driver swappable.

## 2026-12-14 — Event store: per-run ids, append-only triggers, validation on read

- Feature: Event store: per-run ids, append-only triggers, validation on read
- What broke: n/a (pre-build decision)
- What changed: Event ids count 1..n per run. The database refuses UPDATE and DELETE. Bad rows read back as unreadable entries instead of throwing. The interface is async so a Postgres store can replace the SQLite one without changing callers.
- Tradeoff: Ids are not globally unique, so the pair (runId, id) is the key. Async wrappers around a synchronous driver add a little noise.

## 2026-12-14 — Prettier on the new event files

- Feature: Event model formatting.
- What broke: `npm run format:check` failed on `shared/src/events.ts`, `shared/src/events.test.ts`, and `api/src/events/sqlite-event-store.test.ts` before those files matched Prettier's line breaks.
- What changed: `npx prettier --write` rewrapped those three files. The schemas, store, and tests were not otherwise changed.
- Tradeoff: The new files follow Prettier's print width.

## 2026-12-14 — Review fixes on the event model

- Feature: Event schemas and SQLite store.
- What broke: Review found two gaps. An approved decision with a changed amount could be recorded as edited:false, hiding the edit in the audit trail. The store copied every event field by hand in 110 lines, so a new schema field would be silently dropped from storage.
- What changed: approval_decided now requires edited to match the amount change when approved. The store writes every field except type, and a test round-trips all 11 event types.
- Tradeoff: One more consistency rule in the schema. The store trusts the validated event shape instead of listing fields.

## 2026-12-14 — Scenarios use a fixed reference date

- Feature: Scenarios use a fixed reference date
- What broke: n/a (pre-build decision)
- What changed: Demo runs use SCENARIO_REFERENCE_DATE as now, so the 60-day window never drifts.
- Tradeoff: Dates in the demo are not today's date.

## 2026-12-14 — issue_refund fails closed until the approval gate exists

- Feature: issue_refund fails closed until the approval gate exists
- What broke: n/a (pre-build decision)
- What changed: The runner records the tool call and fails the run; it never executes unknown tools.
- Tradeoff: Two scenarios end in run_failed until task 7 replaces this.

## 2026-12-14 — Injection guard is a tripwire, not the defense

- Feature: Injection guard is a tripwire, not the defense
- What broke: n/a (pre-build decision)
- What changed: A phrase list flags suspicious tool output in the trace.
- Tradeoff: Easy to evade; the real protection is server-side policy plus human approval.

## 2026-12-14 — Prettier on the scripted agent files

- Feature: Scripted agent formatting.
- What broke: `npm run format:check` failed on `api/src/agent/run-agent.ts`, `api/src/agent/scripted-provider.ts`, `api/src/agent/scripted-provider.test.ts`, `api/src/agent/scripted-scenarios.ts`, `api/src/tools/check-refund-policy.ts`, and `shared/src/charges.test.ts` before those files matched Prettier's line breaks.
- What changed: `npx prettier --write` rewrapped those six files only. The logic was not otherwise changed.
- Tradeoff: The new files follow Prettier's print width.

## 2026-12-14 — Stream-throw test cannot be an empty generator

- Feature: Provider error when the model stream throws.
- What broke: `npm run lint` reported `require-yield` at `api/src/agent/run-agent.test.ts` line 257. The throwing-stream provider was an `async` generator that rejected before any `yield`.
- What changed: `streamTurn` returns an async iterator whose `next()` rejects with `The stream failed`. The runner still records `provider_error` from that rejection.
- Tradeoff: The test iterable is a small hand-written iterator. The `require-yield` rule stays on.

## 2026-12-14 — Abort test must pass the signal it aborts

- Feature: Stop a demo run before the second model turn.
- What broke: The interrupt test aborted an `AbortController` that `runAgent` never received. The run continued through `issue_refund` and ended in `run_failed` instead of `run_interrupted`.
- What changed: The test passes `controller.signal` into `runAgent`. The runner already checks `signal.aborted` before each model turn and before each tool call.
- Tradeoff: The test wrapper still aborts from the event store, after the first `tool_result` is stored.

## 2026-12-14 — Review fixes on the scripted agent

- Feature: Scripted agent tools and policy.
- What broke: Review found three gaps. The api package imported zod without declaring it, so it only worked through hoisting from shared. A hand-copied outcome list could drift from the event schema. A charge dated in the future counted as inside the refund window.
- What changed: zod is a declared dependency of @console/api at the same range as shared. RunOutcome comes from the shared schema. The policy function throws when chargedAt is after now. The two tools share one JSON helper and shared findCharge.
- Tradeoff: A malformed charge now fails the tool call instead of being treated as eligible.

## 2026-12-14 — Provider errors are not shown to visitors

- Feature: Run failure text.
- What broke: Audit found the runner copied the provider's error message into a stored event that the UI shows. A live provider error could carry request details.
- What changed: The event carries a fixed message. The original error goes to an optional reportError callback.
- Tradeoff: Visitors see less detail. Debugging relies on the server-side report until logging exists.

## 2026-12-15 — UX spec v2: scenario picker, reload and resume

- Feature: UX spec update before building the UI.
- What broke: n/a (spec gaps found while planning task 5): no way to choose a scenario, no defined behavior on reload, no mobile cue for a pending approval.
- What changed: Added the scenario picker, reload and resume rules, and the mobile "Needs your decision" badge.
- Tradeoff: Shareable run links mean anyone with a demo link can act on that run's approval. Acceptable for a scripted demo with no real side effects.

## 2026-12-15 — Cursor-based SSE with Last-Event-ID

- Feature: Live run events over SSE.
- What broke: n/a (pre-build decision)
- What changed: `GET /api/runs/:runId/events` replays stored events after a cursor, then follows new appends. The cursor is the `Last-Event-ID` header, or `?after=<n>` when the header is absent. The header wins. Each event is one SSE message whose id is the stored event id, so a reconnect asks for everything after the last id it saw.
- Tradeoff: The client must keep the last id. In return a dropped connection does not duplicate or skip events, and a finished run can be replayed without a separate history route.

## 2026-12-15 — In-memory run registry, one process

- Feature: Active run handles.
- What broke: n/a (pre-build decision)
- What changed: The process keeps an in-memory map of run id to abort controller and the run's finished promise. `maxActiveRuns` (default 5) counts only runs in that map. Shutdown aborts those runs and then closes the store.
- Tradeoff: A second server process cannot see this process's active runs, so stop and the demo-busy cap are single-instance. The event log itself stays in SQLite and can be replayed from any process that can read the file.

## 2026-12-15 — Stop is open to anyone with the run id

- Feature: `POST /api/runs/:runId/stop`.
- What broke: n/a (pre-build decision)
- What changed: Anyone who knows the run id can abort that demo run. The same rule already applies to viewing a run and, in the UX spec, to acting on its approval. The route returns 202 when it aborts, 409 when the run exists but is not active here, and 404 when the id is unknown.
- Tradeoff: A shared demo link is enough to stop the run. Acceptable while every tool is mocked and there is no passcode session. Live mode is not built in this task.

## 2026-12-15 — Fixed stream errors, and 201 only after run_started

- Feature: Run start and stream failure text.
- What broke: n/a (pre-build decision)
- What changed: `POST /api/runs` returns 201 only after `run_started` is stored, so the browser can open the stream immediately and not get 404. If that event cannot be stored, the response is 500 `run_not_started`. A run that then dies without a terminal event ends the stream with the fixed payload `{"code":"run_ended_unexpectedly"}`. Store and provider errors are logged on the server. They are not copied into the stream or the JSON error body.
- Tradeoff: The client cannot tell a database failure from a crash, and start waits for the first append. Visitors never see exception text, and the stream does not race the insert.

## 2026-12-15 — Prettier on the run stream files

- Feature: Run stream formatting.
- What broke: `npm run format:check` failed on `api/src/runs/run-registry.ts`, `docs/api.md`, and `shared/src/runs-api.test.ts` before those files matched Prettier's line breaks. `docs/api.md` also had an unaligned status table.
- What changed: `npx prettier --write` rewrapped those three files only. The routes, schemas, and docs were not otherwise changed.
- Tradeoff: The new files follow Prettier's print width and markdown table layout.

## 2026-12-15 — Lint on the stream test reader

- Feature: SSE test reader.
- What broke: `npm run lint` failed in `api/src/runs/event-notifier.ts` (`prefer-const` on a timer that is assigned once) and in `api/src/test-helpers/read-sse.ts`. `TextDecoder` and `ReadableStreamDefaultReader` did not resolve under the API tsconfig (`lib` is ES2024, no DOM), so `no-unsafe-*` fired on `decode`. `preserve-caught-error` fired on a timeout error thrown from a catch with no `cause`.
- What changed: The wait timer is a `const`. The test reader decodes chunks with `Buffer` and a small structural reader type. The timeout error keeps the caught error as `cause`.
- Tradeoff: Multi-byte UTF-8 split across chunks is not reassembled. The scripted event payloads are JSON text, so the tests still read them.

## 2026-12-15 — 204 for reconnects past the end of a run

- Feature: SSE reconnect after a finished run.
- What broke: Review found that a browser EventSource reconnects after every server close. After a terminal event it would reconnect forever.
- What changed: A reconnect with a cursor at or past the terminal event gets 204 No Content. The notifier also drops empty watch entries.
- Tradeoff: The client must still close on stream_error, which has no event id and cannot be detected by the server.

## 2026-12-16 — One notes file for every coding agent

- Feature: AGENTS.md project notes.
- What broke: n/a (pre-build decision). Rules lived in Cursor rules and chat, so a fresh agent session started without project context.
- What changed: AGENTS.md holds a short index (layout, commands, never-break rules, status). CLAUDE.md points to it so there is one source. DECISIONS.md stays the detailed log.
- Tradeoff: The Status section can go stale. The workflow rule makes updating it part of finishing a task.

## 2026-12-16 — Independent review of the foundation

- Feature: Foundation review before the UI.
- What broke: A second model reviewed shared/ and api/. Findings: Fastify's default handler returned raw exception text to clients; the runner stored the model's own run outcome, so a model could record refund_issued without approval; tools accepted any charge id from the model; stored-row parsing let payload fields override the envelope; unreadable stream messages had no id so reconnects replayed them; docs and one scenario title disagreed with the code.
- What changed: One error handler with fixed bodies; the runner accepts only no_action and credit_proposed from a model; tools are scoped to the scenario's charge; envelope wins on read; synchronous FULL and immediate transactions; unreadable messages carry an id; duplicates removed; docs fixed.
- Tradeoff: Fixed error bodies hide detail from clients, so debugging relies on server logs. Deferred on purpose: insert-order trigger and approval rules (task 7), step cap and abort signal to the provider (task 9), restart sweep for runs left open (task 6), schema version map (before the first bump), stream backpressure.

## 2026-12-16 — Over-long run ids bypassed the error handler

- Feature: Input caps and fixed error bodies.
- What broke: `npm test` failed `rejects an over-long run id` with status 414. Fastify's default `maxParamLength` is 100, and that rejection writes the raw URL. It does not call `setErrorHandler`. `npm run typecheck` also failed because `setErrorHandler` types its error as `unknown`, not `FastifyError`.
- What changed: `routerOptions.maxParamLength` is 256 so a 101-character run id reaches the schema and returns `invalid_request`. The top-level option is deprecated. `frameworkErrors` uses the same fixed body when the router still rejects the path. The client-error check reads `statusCode` from an unknown value.
- Tradeoff: A path longer than 256 characters is still rejected before the route, and the client only sees `invalid_request`.
