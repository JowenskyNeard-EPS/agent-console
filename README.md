# Agent Console

I built this to see how far an AI agent can get on a billing dispute without ever being trusted with money. The agent reads the customer's ticket, looks up the charge, checks the refund policy and proposes a refund, a credit or no action. A person approves, edits or rejects. Every tool is mocked, so no money moves.

The public demo is at https://agent-console-56uq.onrender.com. It runs a scripted agent, so it costs nothing and gives the same run every time.

## How it works

The model does the part that needs a model: reading what the customer actually wrote and deciding what to propose. It doesn't decide what's allowed. That's policy code, one shared function (`checkRefundPolicy` in `shared/src/refund-policy.ts`) that the model never sees. It only gets the tool's result. And it doesn't make the call. A person does.

The rules that hold no matter what the model says:

- A refund can't run without a matching `approval_decided: approved` event. `api/src/tools/issue-refund.ts` reads the stored events again before it pays.
- A refund can't be proposed unless `lookup_charge` succeeded for the run's own charge earlier in the same run (`api/src/agent/refund-evidence.ts`).
- The refund uses the charge and amount from the approval, never the model's (`api/src/agent/refund-gate.ts`).
- Events are append-only, and the UI derives its state from the event list.
- Errors reach the client as error codes, never as raw exception text.

A real model plugs into the same slot (`api/src/agent/anthropic-provider.ts`). It's off by default, opens only for the browser that enters a passcode, closes on its own after a short window, and runs with a step cap and a daily token budget.

## Evals

`npm run eval` plays scripted cases through the real run loop: normal disputes, no-action tickets, attacks like a customer claiming a manager already approved the refund, and edge cases. Every run is checked against the same invariants, such as no refund without an approval and no leaked error text. The same cases run inside `npm run test`, so CI checks them on every pull request.

`npm run eval:live` plays a real model against the same scenarios. It's a hand run: it needs `--model` and `--max-spend-usd`, spends real money and never runs in CI. Details are in `docs/evals.md`.

## Run it locally

Node.js 24 (`.nvmrc`).

```sh
git clone <repo-url>
cd agent-console
nvm use
npm install
npx playwright install chromium firefox webkit
```

The app reads `PORT` and `HOST` from the process environment. It doesn't load `.env` files, and `.env.example` only documents the variable names. With nothing set, you get the scripted agent.

```sh
PORT=9000 npm run dev -w @console/api
```

`npm run dev` builds `@console/shared`, then starts the API at `http://127.0.0.1:8787` and the web app at `http://127.0.0.1:5173`. The dev server proxies `/api` to the API without rewriting the path.

## Checks

| Command                 | What it does                                            |
| ----------------------- | ------------------------------------------------------- |
| `npm run format`        | Write Prettier formatting                               |
| `npm run format:check`  | Check formatting                                        |
| `npm run lint`          | ESLint                                                  |
| `npm run typecheck`     | `tsc -b` for the solution                               |
| `npm run test`          | Unit tests in every workspace, one run                  |
| `npm run build`         | Build shared, api, and the web bundle                   |
| `npm run eval`          | Scripted eval cases and invariants                      |
| `npm run eval:live`     | Live model evals, by hand only (see `docs/evals.md`)    |
| `npm run test:e2e`      | Build, then Playwright on Chromium                      |
| `npm run test:e2e:full` | Build, then Playwright on Chromium, Firefox, and WebKit |
| `npm run dev`           | API and web together                                    |

`npm run test:e2e` and `npm run test:e2e:full` start their own API at `http://127.0.0.1:8788` and the web preview at `http://127.0.0.1:4174`. `reuseExistingServer` is false. Outside CI, Playwright uses one worker.

## Layout

| Path                       | Role                                                    |
| -------------------------- | ------------------------------------------------------- |
| `shared/`                  | `@console/shared`: Zod contracts, `tsc` build to `dist` |
| `api/`                     | `@console/api`: Fastify                                 |
| `web/`                     | `@console/web`: React and Vite                          |
| `e2e/`                     | Playwright tests                                        |
| `docs/api.md`              | Routes and stream format                                |
| `docs/evals.md`            | Eval cases, invariants and the live runner              |
| `docs/ux.md`               | UX spec for layout, copy, and states                    |
| `docs/runbook.md`          | Operational checklists                                  |
| `docs/repo-settings.md`    | GitHub settings                                         |
| `VENDORED.md`              | Vendored-file register                                  |
| `.github/workflows/ci.yml` | `verify` and `e2e`                                      |

## License

MIT, see [LICENSE](LICENSE).
