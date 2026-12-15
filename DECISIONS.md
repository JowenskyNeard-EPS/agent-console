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
