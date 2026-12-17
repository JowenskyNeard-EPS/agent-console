# API

All routes live under `/api`. Demo mode is the only mode. Stop and approval are open to anyone with the run id in demo mode.

Defaults: at most 5 active runs, at most 20 open streams, event batches flush after 50 ms, a `: ping` comment every 15000 ms, and a stream ends after 300 s.

Every error body is `{ "error": "<code>" }` using one of these codes: `invalid_request`, `unknown_scenario`, `run_not_found`, `run_not_active`, `demo_busy`, `stream_limit`, `run_not_started`, `internal_error`, `not_found`. The server never copies exception text into that body. An unknown route is `404 { "error": "not_found" }`. A client error such as malformed JSON, a request that is too large, or an unsupported media type is `400 { "error": "invalid_request" }`. Any other unhandled failure is `500 { "error": "internal_error" }`.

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
