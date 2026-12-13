# Agent Console

Agent Console is a billing-dispute agent console. Tools are mocked, and the app has no real side effects.

## Design constraints (enforced in later tasks)

- The public demo uses the scripted provider only.
- The live model is closed by default in production and opens only through a passcode plus a timed admin toggle, with provider and app spend caps.
- Per-IP rate limit and a concurrent-stream cap.
- All tools are mocked.

## Local setup

Node.js 24 (`.nvmrc`).

```sh
git clone <repo-url>
cd agent-console
nvm use
npm install
npx playwright install chromium firefox webkit
```

The app reads `PORT` and `HOST` from the process environment. `.env` files are NOT loaded automatically. `.env.example` only documents the variable names.

```sh
PORT=9000 npm run dev -w @console/api
```

`npm run dev` builds `@console/shared`, then starts the API at `http://127.0.0.1:8787` and the web app at `http://127.0.0.1:5173`. The dev server proxies `/api` to the API and does not rewrite the path.

## Checks

| Command                 | What it does                                            |
| ----------------------- | ------------------------------------------------------- |
| `npm run format`        | Write Prettier formatting                               |
| `npm run format:check`  | Check formatting                                        |
| `npm run lint`          | ESLint                                                  |
| `npm run typecheck`     | `tsc -b` for the solution                               |
| `npm run test`          | Unit tests in every workspace, one run                  |
| `npm run build`         | Build shared, api, and the web bundle                   |
| `npm run test:e2e`      | Build, then Playwright on Chromium                      |
| `npm run test:e2e:full` | Build, then Playwright on Chromium, Firefox, and WebKit |
| `npm run dev`           | API and web together                                    |

`npm run test:e2e` and `npm run test:e2e:full` start their own API at `http://127.0.0.1:8788` and the web preview at `http://127.0.0.1:4174`. `reuseExistingServer` is false. Outside CI, Playwright uses one worker.

## Layout

| Path                       | Role                                                      |
| -------------------------- | --------------------------------------------------------- |
| `package.json`             | Private npm workspace root                                |
| `tsconfig.configs.json`    | Type-checks the root and tool config files under `tsc -b` |
| `shared/`                  | `@console/shared`: Zod contracts, `tsc` build to `dist`   |
| `api/`                     | `@console/api`: Fastify                                   |
| `web/`                     | `@console/web`: React and Vite                            |
| `e2e/`                     | Playwright tests; dependencies are root devDependencies   |
| `docs/repo-settings.md`    | GitHub settings                                           |
| `docs/runbook.md`          | Operational checklists                                    |
| `docs/ux.md`               | UX spec for layout, copy, and states                      |
| `DECISIONS.md`             | Decision log                                              |
| `VENDORED.md`              | Vendored-file register                                    |
| `.github/workflows/ci.yml` | `verify` and `e2e`                                        |

## License

MIT, see [LICENSE](LICENSE).
