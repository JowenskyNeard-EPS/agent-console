# Task 9: live provider (brief for the agent doing this task)

## Goal

Add a `ModelProvider` that talks to a real model. It is built and tested, but off in production. The public demo keeps using the scripted provider. Cost safety matters more than features here.

## Read first

`AGENTS.md`, all five files in `.cursor/rules/`, `docs/api.md`, and in `api/src/agent/`: `model-provider.ts`, `scripted-provider.ts`, `run-agent.ts`, `tool-results.ts`, `refund-gate.ts`.

## Build

1. `api/src/agent/anthropic-provider.ts` implements `ModelProvider` with `@anthropic-ai/sdk`. The maintainer installs the SDK on the branch before you start. No SDK type leaves this file.
2. One validated config module (Zod) reads these environment values: `MODEL_PROVIDER` (`scripted` or `live`, default `scripted`), `ANTHROPIC_API_KEY`, `LIVE_MODEL` (model id, no default), `LIVE_MAX_OUTPUT_TOKENS`, `LIVE_MAX_STEPS`, `LIVE_DAILY_TOKEN_BUDGET`. With `live`, a missing key, model or limit stops startup with a plain message that never prints the key. Add the names to `.env.example` with safe values (`MODEL_PROVIDER=scripted`, no key).
3. Call ids: the run loop assigns every `callId` itself (`call_1`, `call_2`, and so on). Ids from the model stay inside the provider, which maps them both ways. Approval and refund ids derive only from the server's ids.
4. Tools offered to the model: the three existing tools with strict schemas from `shared/`. The system prompt is one short constant in code with no policy numbers and no policy code.
5. Step cap: a run stops after `LIVE_MAX_STEPS` model calls with a `run_failed` event and a plain message.
6. Output cap: `LIVE_MAX_OUTPUT_TOKENS` is sent on every call.
7. Daily budget: a SQLite table (STRICT) with input and output tokens per UTC day. Check it before every call; record the usage the API reports after. Over budget gives `run_failed` and no call is made. It survives a restart.
8. One live run at a time. A second one gets `429 live_busy`, in the same style as `demo_busy`.
9. Stop aborts the in-flight request: pass an `AbortSignal` through `ModelRequest`.
10. Any provider error becomes the existing generic failure message. Details go to the server log without secrets, never to events or clients.
11. Web: add plain copy for every new failure code. `web/src/state/run-copy.ts` is near the 300-line lint limit: first move the failure copy into its own file (a pure move), then add the new copy. Never raise the limit.
12. Update `docs/api.md` and the Status section of `AGENTS.md`.

## Do not

- Never read, print, request or store an API key. Never open a `.env` file. Never call the real API: not in tests, not by hand.
- Do not edit `render.yaml`. The maintainer sets environment values in the host dashboard.
- Do not turn the live provider on by default or in any deploy setting.
- Do not change the policy function, the refund gate, the approval desk, the `issue_refund` tool, their tests, or the architecture rules.
- Add no dependency except `@anthropic-ai/sdk`.
- Do not pick or hard-code a model. The maintainer chooses it after the evals.
- Do not merge or push to main. Open one pull request from one branch.
- If something is unclear, stop and write the question in the pull request. Do not guess.

## Tests (no network; use a fake client)

- Text and tool-call steps from the model map to `ModelStep` values.
- The run loop's ids are used for events, approvals and refunds, never the model's.
- The step cap stops a run.
- The daily budget blocks a call, and survives closing and reopening the store.
- `MODEL_PROVIDER` defaults to `scripted`; live without a key, model or limit fails at startup.
- A secret-looking test key never appears in any event, error body, log line or startup message.
- Provider errors are sanitized.
- Stop aborts the request.
- A second live run gets `live_busy`.

## Proof pass (required in the pull request)

For each of these, break the rule, show the test fail, revert by hand, and show an identical diff hash: budget check, step cap, server call ids, default `scripted`, key never leaked, `live_busy`. Report a table: file, change, failing tests, hash equal after revert.

## Pull request

Commit and pull request text: no Co-Authored-By, no "Generated with" footer, commits authored as the maintainer. The description has What, Changes, Notes, the proof table, and any open questions. Do not tick "CI passes".
