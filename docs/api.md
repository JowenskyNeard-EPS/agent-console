# API

All routes live under `/api`. Demo mode is the only mode. Stop and approval are open to anyone with the run id in demo mode.

A run that proposes a refund waits in `awaiting_approval` after `approval_requested` until a decision arrives, the run is stopped, or 10 minutes pass. A run waiting for approval still counts as active.

Defaults: at most 5 active runs, at most 20 open streams, event batches flush after 50 ms, a `: ping` comment every 15000 ms, and a stream ends after 300 s.

Every error body is `{ "error": "<code>" }` using one of these codes: `invalid_request`, `unknown_scenario`, `run_not_found`, `run_not_active`, `demo_busy`, `stream_limit`, `run_not_started`, `internal_error`, `not_found`, `approval_not_pending`, `amount_not_allowed`. The server never copies exception text into that body. An unknown route is `404 { "error": "not_found" }`. A client error such as malformed JSON, a request that is too large, or an unsupported media type is `400 { "error": "invalid_request" }`. Any other unhandled failure is `500 { "error": "internal_error" }`.

`scenarioId`, `retryOf`, and `runId` are at most 100 characters. A longer id is `400 { "error": "invalid_request" }`.

## POST /api/runs

Start a demo run. The response is sent only after `run_started` is stored.

When stored runs are already at MAX_STORED_RUNS (default 2000), the response is `429 { "error": "demo_busy" }`. Events are never deleted.

Request:

```json
{ "scenarioId": "duplicate_charge", "retryOf": null }
```

`retryOf` is optional. When it is a string, that run must already exist.

| Status | Body                                                                  |
| ------ | --------------------------------------------------------------------- |
| 201    | `{ "runId": "<id>" }`                                                 |
| 400    | `{ "error": "invalid_request" }` or `{ "error": "unknown_scenario" }` |
| 429    | `{ "error": "demo_busy" }`                                            |
| 500    | `{ "error": "run_not_started" }`                                      |

## GET /api/runs/:runId/events

Server-sent events for one run. An unknown run is `404 { "error": "run_not_found" }` as JSON, before the stream starts.

Cursor: the `Last-Event-ID` header, or `?after=<n>`. It must be a non-negative integer. The default is 0. The header wins over the query. A bad cursor is `400 { "error": "invalid_request" }`. A full stream cap is `429 { "error": "stream_limit" }`. A reconnect at or past a terminal event is `204` with no body.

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
| 404    | `{ "error": "run_not_found" }`                            |
| 409    | `{ "error": "approval_not_pending" }`                     |
| 422    | `{ "error": "amount_not_allowed" }` (approval stays open) |

`409` covers a run with nothing pending, a different approval id, a second decision, and a run that has ended. `422` means the amount is below one cent or above the policy maximum; the client can show the maximum from `approval_requested.maxAllowedAmountCents`.

`202` means the decision was accepted. The stream then shows `approval_decided`, and for an approval the `issue_refund` tool result and `run_completed` with `refund_issued`. A rejection ends with `run_completed` and `rejected_by_human`. Stopping the run instead ends it with `run_interrupted` and no refund. No decision within 10 minutes ends it with `run_failed` and `approval_expired`.
