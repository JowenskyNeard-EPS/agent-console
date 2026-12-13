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
