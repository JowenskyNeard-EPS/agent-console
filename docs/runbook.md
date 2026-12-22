# Runbook

## Spend controls

Complete this checklist in the live-provider task.

- [ ] provider monthly limit verified manually in the provider console (record the limit and the date)
- [ ] auto-reload off
- [ ] dedicated key for this project only
- [ ] live mode closed by default, toggle auto-off verified
- [ ] key added to production only after the provider limit is verified
- [ ] host billing alert set

The daily budget (`LIVE_DAILY_TOKEN_BUDGET`) counts the tokens the API reports, including for calls that fail, time out or are stopped after their reply has started. Such a cut-off call counts its input tokens plus `LIVE_MAX_OUTPUT_TOKENS` as output, so the count can run over the real spend but not under it. A call that fails before its reply starts counts nothing. Keep the provider's monthly limit as the hard cap.

## Live toggle on the host

The live model stays closed for every visitor. It opens only for the browser that enters the passcode, and closes on its own after `LIVE_WINDOW_MINUTES` (default 15), stopping a live run still going. Details are in `docs/api.md` (Live toggle).

Do this only after the spend checklist above is done, apart from its toggle line.

1. In the host dashboard, set `LIVE_PASSCODE` to a long random value (12 to 200 characters, for example 32 from a password manager's generator, not used anywhere else). Wrong guesses are limited per visitor, not across visitors, so many addresses could keep guessing a short or guessable one. For another window length, also set `LIVE_WINDOW_MINUTES` (1 to 60). Then set `MODEL_PROVIDER=live` and the other live values. A missing or invalid value stops startup and the log names it, never its content.
2. From a second browser or a private window, open the site. It shows "Live model: closed." and the demo banner, and a run's trace says "Demo run".
3. In your browser, enter the passcode. It shows "Live model: open in this browser" with time left and the live banner. Start a run: its trace says "Live run". Check the second browser still gets "Demo run".
4. Start a live run and leave it waiting (for example at an approval). When the window ends, the run stops with "Run stopped: the live window closed." and the control shows closed. Record the date, then tick the toggle line in the spend checklist.
5. A wrong passcode three times in a minute answers "Too many tries". That limit is per visitor and resets on restart.

The session lives in server memory only, so a restart or redeploy closes it. The page notices when the tab comes back into view or a run starts, and says the live model closed on its own.

To try live on your own machine, use Chrome or Firefox: the session cookie is marked Secure, and Safari may drop it on `http://127.0.0.1`. The passcode, the session token and the key never appear in events, the database, error bodies or logs.

## Secrets inventory

## Deploy (Render)

- [x] In the Render Dashboard, choose New, then Blueprint. Select this repo and apply `render.yaml` from the repo root. That creates one Node web service named `agent-console` (region `oregon` unless you change the comment in the file).
- [x] Open the service, then Disks. Confirm a disk named `data` is attached at `/var/data`.
- [x] Find the billing alert. From the workspace home, open Billing (usage and invoices) and Integrations, then Notifications (deploy failures and disk-usage notices). Record where a spend alert is, or that none exists. Render's notification list has no spend-threshold billing alert.
- [x] Open `https://<the service host>/api/health`. It returns 200 and `{ "status": "ok" }`.
- [x] On the live URL, run one scripted scenario. Confirm events arrive one by one, not all at the end.
- [x] Redeploy once. Open an earlier run with its `?run=` link and confirm the run still loads.
- [x] Read the service logs and confirm there are no buffering warnings.

## Demo limits on the host

Set these in the host dashboard (values and suggestions are in the demo limits PR and in `docs/api.md`). An invalid value stops startup and the log names the variable.

### Check TRUST_PROXY_HOPS

Recorded value on Render: `TRUST_PROXY_HOPS=2`, checked on Dec 21, 2026.

With `TRUST_PROXY_HOPS=1` and with `0`, seven starts in a row from one network all answered `201`: every request looked like a new visitor, so the per-visitor limits never applied. With `2`, all three checks below passed. From those results, Render seems to put two proxy layers in front of the service, with the addresses nearest the service changing from one request to the next. That is worked out from the Dec 21 results, not confirmed by Render.

Do not guess the number. Run this check again after any change to the host or its proxy setup, starting from the recorded value.

1. Confirm `TRUST_PROXY_HOPS` on the host is the recorded value. If you changed it, redeploy.
2. From one network (for example home Wi-Fi), send 7 starts, 3 seconds apart. 7 is one more than the default `RATE_LIMIT_RUNS_PER_MINUTE` of 6; if the host sets a different value, use one more than that. `outside_window` ends without waiting for an approval, so it holds no active-run slot and the last start shows the rate limit, not `visitor_busy`.

   ```sh
   for i in 1 2 3 4 5 6 7; do
     curl -s -w ' %{http_code}\n' -X POST https://<the service host>/api/runs \
       -H 'content-type: application/json' -d '{"scenarioId":"outside_window"}'
     sleep 3
   done
   ```

   Each line prints the response body and the status. The first six end in `201` and the last is `{"error":"rate_limited",...} 429`. A `429` with `demo_busy` is a global cap, not the rate limit: see [Reset the demo database](#reset-the-demo-database) and check again. If every line ends in `201`, every request looks like a new visitor and the hop count is wrong (on Render, `1` and `0` both did this). Record what you saw and ask before changing the number.

3. Right after the loop, check the count is not too high. The limit lifts about a minute after the first start, so do this before the next step. From the same network, send a start with a made-up header: `curl -i -X POST https://<the service host>/api/runs -H 'content-type: application/json' -H 'X-Forwarded-For: 192.0.2.123' -d '{"scenarioId":"outside_window"}'`. It must still answer `429` with `rate_limited`. If it starts a run, anyone can fake their address: set `TRUST_PROXY_HOPS` back to 0 and ask before trying another number. If it answers `429` with anything other than `rate_limited`, or more than a minute has passed, run the loop again and repeat this step.
4. Then, from a second network (for example a phone on mobile data, Wi-Fi off), start a run on the live URL. It must start. If it is also limited, every visitor shares one address and the hop count is too low. Do not raise the limits to hide it; record what you saw and ask before changing the number.
5. Record the value and the date in the line at the top of this section.

What `TRUST_PROXY_HOPS=0` does depends on the proxy. Behind one proxy with a fixed address, every visitor counts as one visitor, so the limits apply to everyone together. On Render the Dec 21 results suggest the nearest address changes per request, so with `0` every request counts as a new visitor and only the global caps (`MAX_ACTIVE_RUNS`, `MAX_OPEN_STREAMS`, `MAX_STORED_RUNS`) still apply. With `0` the server ignores `X-Forwarded-For`, so a made-up header changes nothing, which is why it is the value to fall back to.

## Reset the demo database

Events are append-only and never deleted. When stored runs reach `MAX_STORED_RUNS` (default 2000), new runs get "demo busy". The server logs `Stored runs reached 90% of MAX_STORED_RUNS` once per process before that.

When: the warning is in the logs, or starts answer demo busy because of the stored-run cap.

This deletes every stored run, its events, and the live provider's token usage for the day. Old `?run=` links stop working. It cannot be undone.

1. Stop the service so nothing writes to the database.
2. Remove the database file at `DATABASE_PATH` on the disk (`/var/data/agent-console.sqlite` in `render.yaml`) together with its `-wal` and `-shm` files: `rm /var/data/agent-console.sqlite /var/data/agent-console.sqlite-wal /var/data/agent-console.sqlite-shm`.
3. Start the service. It creates an empty database on startup.
4. Open `/api/health` and run one scenario to confirm.

On Render the disk is reachable only from the running service's Shell, so a fully stopped service cannot be reached. In that case run step 2 from the Shell and restart the service straight away (Manual Deploy, or Restart). Anything written between the `rm` and the restart goes to the removed file and is lost with it. Not yet tried on the host: record the date and what you did the first time.
