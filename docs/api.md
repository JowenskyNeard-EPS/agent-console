# API

All routes live under `/api`. Every visitor gets the scripted provider. With `MODEL_PROVIDER=live`, the live model can be opened for one browser at a time with a passcode, for a short window (see Live toggle below). Stop is open to anyone with the run id. Approval is too, except on a live run, where only the browser holding the live session may decide.

A run that proposes a refund waits in `awaiting_approval` after `approval_requested` until a decision arrives, the run is stopped, or `APPROVAL_TIMEOUT_MS` passes (default 10 minutes). A run waiting for approval still counts as active.

Defaults: at most 5 active runs, at most 20 open streams, event batches flush after 50 ms, a `: ping` comment every 15000 ms, and a stream ends after 300 s. Per-visitor limits and the settings that change these caps are under Demo limits below.

Every error body is `{ "error": "<code>" }` using one of these codes: `invalid_request`, `unknown_scenario`, `run_not_found`, `run_not_active`, `demo_busy`, `live_busy`, `visitor_busy`, `rate_limited`, `stream_limit`, `run_not_started`, `internal_error`, `not_found`, `approval_not_pending`, `amount_not_allowed`, `passcode_incorrect`, `live_session_required`. Only `rate_limited` has a second field: `{ "error": "rate_limited", "retryAfterSeconds": <n> }`. The server never copies exception text or a client address into that body. An unknown route is `404 { "error": "not_found" }`. A client error such as malformed JSON, a request that is too large, or an unsupported media type is `400 { "error": "invalid_request" }`. Any other unhandled failure is `500 { "error": "internal_error" }`.

`scenarioId`, `retryOf`, and `runId` are at most 100 characters. A longer id is `400 { "error": "invalid_request" }`.

## POST /api/runs

Start a demo run. The response is sent only after `run_started` is stored.

When stored runs are already at MAX_STORED_RUNS (default 2000), the response is `429 { "error": "demo_busy" }`. Events are never deleted.

A start from the browser holding the open live session is a live run (`run_started.mode` is `live`). Any other start is scripted, even while live is open. Only one live run may be active at a time: a live start while one is active is `429 { "error": "live_busy" }`. Scripted starts are not affected by a live run, except that it counts toward `MAX_ACTIVE_RUNS`.

A start is checked in this order: the global caps (`demo_busy`, `live_busy`), then the visitor's rate limit, then the visitor's active runs.

- Over `RATE_LIMIT_RUNS_PER_MINUTE` or `RATE_LIMIT_RUNS_PER_HOUR` starts is `429 { "error": "rate_limited", "retryAfterSeconds": <n> }` with a `Retry-After: <n>` header. `n` is whole seconds until the visitor can start again, at least 1.
- At `MAX_ACTIVE_RUNS_PER_VISITOR` active runs (a run waiting for approval counts) is `429 { "error": "visitor_busy" }`.
- A start rejected for any reason does not count against the rate limit.

Request:

```json
{ "scenarioId": "duplicate_charge", "retryOf": null }
```

`retryOf` is optional. When it is a string, that run must already exist.

| Status | Body                                                                  |
| ------ | --------------------------------------------------------------------- |
| 201    | `{ "runId": "<id>" }`                                                 |
| 400    | `{ "error": "invalid_request" }` or `{ "error": "unknown_scenario" }` |
| 429    | `demo_busy`, `live_busy`, `rate_limited` (see above), `visitor_busy`  |
| 500    | `{ "error": "run_not_started" }`                                      |

## GET /api/runs/:runId/events

Server-sent events for one run. An unknown run is `404 { "error": "run_not_found" }` as JSON, before the stream starts.

Cursor: the `Last-Event-ID` header, or `?after=<n>`. It must be a non-negative integer. The default is 0. The header wins over the query. A bad cursor is `400 { "error": "invalid_request" }`. A full stream cap, global or per visitor, is `429 { "error": "stream_limit" }`. A reconnect at or past a terminal event is `204` with no body.

Response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`.

Each stored event is one message:

```text
id: <event id>
event: run_event
data: <event json>

```

An unreadable row is `id: <n>` then `event: unreadable` with data `{"id": <n>}` only, so Last-Event-ID moves past it. A run that stopped without a terminal event is `event: stream_error` with data `{"code":"run_ended_unexpectedly"}`, then the stream ends. A terminal event (`run_completed`, `run_failed`, `run_interrupted`) also ends the stream.

Clients must close the stream when they receive a terminal event or a stream_error message. A browser EventSource reconnects on its own after any close; a 204 response to a reconnect past a terminal event tells it to stop.

Events already stored are sent first. Later events are batched: after a wake-up the server waits 50 ms, reads everything new, and writes that batch once. A reconnect with `Last-Event-ID` continues with no gaps and no duplicates. Heartbeats are `: ping` every 15000 ms. The stream ends after 300 s. Closing the connection does not stop the run.

## POST /api/runs/:runId/stop

| Status | Body                            |
| ------ | ------------------------------- |
| 202    | `{ "runId": "<id>" }`           |
| 404    | `{ "error": "run_not_found" }`  |
| 409    | `{ "error": "run_not_active" }` |

An active run is aborted. If it is between steps the runner stores run_interrupted; a run that finishes first keeps its own terminal event.

## POST /api/runs/:runId/approval

Decide the run's pending approval. The approval id comes from the `approval_requested` event. The only number the client may send is `amountCents`; leaving it out approves the proposed amount. The server checks the amount against the policy maximum it stored, never one from the client.

Request:

```json
{ "approvalId": "approval_call_3", "decision": "approved", "amountCents": 3000 }
```

```json
{ "approvalId": "approval_call_3", "decision": "rejected", "rejectionReason": "Separate order." }
```

`amountCents` is a positive integer and only allowed with `approved`. `rejectionReason` is at most 200 characters, may be null, and is only allowed with `rejected`. Unknown fields are rejected.

| Status | Body                                                      |
| ------ | --------------------------------------------------------- |
| 202    | `{ "runId": "<id>", "approvalId": "<id>" }`               |
| 400    | `{ "error": "invalid_request" }`                          |
| 403    | `{ "error": "live_session_required" }` (live run only)    |
| 404    | `{ "error": "run_not_found" }`                            |
| 409    | `{ "error": "approval_not_pending" }`                     |
| 422    | `{ "error": "amount_not_allowed" }` (approval stays open) |

`403` means the run is a live run and the request did not carry the open live session's cookie; the approval stays open. `409` covers a run with nothing pending, a different approval id, a second decision, and a run that has ended. `422` means the amount is below one cent or above the policy maximum; the client can show the maximum from `approval_requested.maxAllowedAmountCents`.

`202` means the decision was accepted. The stream then shows `approval_decided`, and for an approval the `issue_refund` tool result and `run_completed` with `refund_issued`. A rejection ends with `run_completed` and `rejected_by_human`. Stopping the run instead ends it with `run_interrupted` and no refund. No decision within `APPROVAL_TIMEOUT_MS` (default 10 minutes) ends it with `run_failed` and `approval_expired`.

## Demo limits

Per-visitor limits keep one visitor from using up the demo. There is no sign-in: a visitor is the client address Fastify reports as `request.ip`. An IPv4 address is one visitor. Every IPv6 address in the same /64 is one visitor, because one person usually holds a whole /64 and can switch addresses inside it; an IPv4-mapped IPv6 address counts as its IPv4 address. Addresses are kept in memory only, never in events, the database, error bodies or log lines (the request log line keeps only the method and url). Rate-limit memory is bounded: starts older than an hour are dropped, and at most 10000 visitors are tracked (the least recently seen is dropped first). Limits reset when the server restarts.

The server reads these at startup. A missing or blank value uses the default. Any other value outside the range stops startup with a message that names the variable.

| Name                           | Default  | Range            | Meaning                                                                                                     |
| ------------------------------ | -------- | ---------------- | ----------------------------------------------------------------------------------------------------------- |
| `TRUST_PROXY_HOPS`             | `0`      | 0 to 10          | Proxy hops to trust for the client address. With 0, `X-Forwarded-For` is ignored. Never "trust everything". |
| `RATE_LIMIT_RUNS_PER_MINUTE`   | `6`      | 1 to 1000000     | Run starts per visitor in any 60 seconds.                                                                   |
| `RATE_LIMIT_RUNS_PER_HOUR`     | `60`     | 1 to 1000000     | Run starts per visitor in any 60 minutes.                                                                   |
| `MAX_ACTIVE_RUNS_PER_VISITOR`  | `2`      | 1 to 1000000     | Active runs per visitor, counting runs waiting for approval.                                                |
| `MAX_OPEN_STREAMS_PER_VISITOR` | `4`      | 1 to 1000000     | Open event streams per visitor.                                                                             |
| `MAX_ACTIVE_RUNS`              | `5`      | 1 to 1000000     | Active runs across all visitors.                                                                            |
| `MAX_OPEN_STREAMS`             | `20`     | 1 to 1000000     | Open event streams across all visitors.                                                                     |
| `APPROVAL_TIMEOUT_MS`          | `600000` | 10000 to 3600000 | How long a pending approval waits before `approval_expired`. It holds an active-run slot until then.        |

`MAX_STORED_RUNS` (default 2000) is unchanged. When stored runs reach 90% of it, the server logs one warning per process. Events are never deleted; the runbook says how to reset the database.

## Run ids

The run loop assigns every tool call id itself: `call_1`, `call_2`, and so on, in the order the model asks for tools. A provider's own ids never reach an event. `approvalId` is `approval_<callId>` and the mock refund id is `refund_<runId>_<callId>`, so both come only from the server's ids.

## Live provider

Off by default. The public demo runs the scripted provider. The server reads these environment values at startup:

| Name                      | Meaning                                                      |
| ------------------------- | ------------------------------------------------------------ |
| `MODEL_PROVIDER`          | `scripted` (default) or `live`. Anything else stops startup. |
| `ANTHROPIC_API_KEY`       | API key. Read only when live.                                |
| `LIVE_MODEL`              | Model id. No default.                                        |
| `LIVE_MAX_OUTPUT_TOKENS`  | Output token cap sent on every model call.                   |
| `LIVE_MAX_STEPS`          | Most model calls in one run.                                 |
| `LIVE_DAILY_TOKEN_BUDGET` | Most input plus output tokens per UTC day, across all runs.  |
| `LIVE_PASSCODE`           | Opens the live model. 12 to 200 characters. Required.        |
| `LIVE_WINDOW_MINUTES`     | How long the live model stays open. 1 to 60, default 15.     |

With `live`, a missing or invalid value stops startup with a message that names the value, never its content.

- Before every model call the run loop checks the step cap and the day's budget. A blocked call is never sent.
- After every call the usage the API reports is added to the `token_usage` table (one row per UTC day), so a restart does not reset it. Input, cache-write and cache-read tokens count as input.
- Replies are streamed, so a call that fails, times out or is stopped after its reply has started still counts: before the run ends, its input tokens as the API reported them, plus `LIVE_MAX_OUTPUT_TOKENS` as its output. The API reports the output total only near the end of a reply, so the output cap, the most the reply could have produced, is counted instead and the budget never undercounts. A call that fails before its reply starts (an error status, or a connection that never got a reply) adds nothing, because the API reported no usage for it.
- When the output cap cuts a reply off in the middle of a tool call, no tool call is read from it and the run ends with `incomplete_turn`.
- A live run's `run_started` has `mode: "live"`.
- Each model call times out 60 seconds after it is sent, including the time spent streaming the reply, and is not retried. A timeout ends the run with `provider_error`.
- Stop aborts the in-flight model request, and the run ends with `run_interrupted`.
- Every run's first message names the ticket's charge id and then quotes the customer message as data (`api/src/agent/ticket-message.ts`). Besides the customer's own words, the id is the only charge fact in it: the model learns the rest from `lookup_charge` and `check_refund_policy`, which answer only for that charge. The scripted provider ignores the message.
- The model is offered `lookup_charge`, `check_refund_policy` and `issue_refund` with strict schemas from `shared/`. When it ends its turn without a tool call, the run completes with `no_action` and its last text as the summary.

New `run_failed` codes:

| `errorCode`              | `message`                                   |
| ------------------------ | ------------------------------------------- |
| `step_limit_reached`     | `The run reached its limit of model calls.` |
| `daily_budget_exhausted` | `Today's model budget is used up.`          |

Any provider error is the existing `provider_error` with `The model provider failed.` The server log gets a short description (status, error type, request id) and never the key or the response body.

## Live toggle

Live is closed by default. With `MODEL_PROVIDER=scripted` it can never open, and every passcode is wrong. With `MODEL_PROVIDER=live` it opens only for the browser that enters `LIVE_PASSCODE`, for `LIVE_WINDOW_MINUTES` (default 15). Every other visitor keeps the scripted agent.

- A correct passcode creates a random session token, held in server memory (only its hash) with its closing time, and sends it as the cookie `live_session` with `Path=/api; HttpOnly; Secure; SameSite=Strict` and a `Max-Age` of the window. Page scripts cannot read it, it is sent only over HTTPS, and other sites cannot send it.
- One live session at a time. A new correct passcode starts a fresh window and the earlier token stops working; a live run already going keeps running.
- The window closes at its end, on `DELETE /api/live/session` from the session's browser, or when the server restarts. Closing stops a live run still going: it ends with `run_interrupted` and `reason: "live_window_closed"`, a pending approval is voided, and no refund runs.
- A live run keeps every live cap: one live run at a time (`live_busy`), `LIVE_MAX_STEPS`, `LIVE_MAX_OUTPUT_TOKENS` and `LIVE_DAILY_TOKEN_BUDGET`.
- The passcode is compared in constant time. The passcode, the token and the API key never appear in events, the database, error bodies, log lines or startup messages.
- The cookie is marked `Secure`. When running locally over `http://127.0.0.1`, Chrome and Firefox keep it, but Safari (WebKit) may drop it, so the live model would not stay open there. Use Chrome or Firefox to try live locally.
- Wrong passcodes are limited per visitor: 3 a minute and 10 an hour. A correct passcode does not count. While limited, even the correct passcode is refused with `rate_limited`.

### GET /api/live

The live status for this browser. Always `200` with `Cache-Control: no-store`. The answer is the same on a scripted server, so it never tells a visitor whether live exists.

```json
{ "status": "closed" }
```

```json
{ "status": "open", "closesInSeconds": 873 }
```

### POST /api/live/session

Open the live model for this browser. Unknown fields are rejected; the passcode is at most 200 characters.

```json
{ "passcode": "<passcode>" }
```

| Status | Body                                                                       |
| ------ | -------------------------------------------------------------------------- |
| 200    | `{ "status": "open", "closesInSeconds": <n> }` and the `Set-Cookie` header |
| 400    | `{ "error": "invalid_request" }`                                           |
| 401    | `{ "error": "passcode_incorrect" }` (also on a scripted server)            |
| 429    | `{ "error": "rate_limited", "retryAfterSeconds": <n> }` with `Retry-After` |

### DELETE /api/live/session

Close the live model. Only the browser holding the session closes it; any other request changes nothing. Always `200 { "status": "closed" }` and a `Set-Cookie` header that clears the cookie in this browser.
