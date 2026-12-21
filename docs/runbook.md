# Runbook

## Spend controls

Complete this checklist in the live-provider task.

- [ ] provider monthly limit verified manually in the provider console (record the limit and the date)
- [ ] auto-reload off
- [ ] dedicated key for this project only
- [ ] live mode closed by default, toggle auto-off verified
- [ ] key added to production only after the provider limit is verified
- [ ] host billing alert set

## Secrets inventory

## Deploy (Render)

Do not share the URL publicly until demo limits (per-visitor) are done.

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

Do not guess the number. Render puts a proxy in front of the service, so the socket address is the proxy's.

1. Set `TRUST_PROXY_HOPS=1` and redeploy.
2. From one network (for example home Wi-Fi), start runs on the live URL until you see "Too many runs. Try again in N seconds."
3. Right away, from a second network (for example a phone on mobile data, Wi-Fi off), start a run. It must start.
4. If the second network is also limited, every visitor shares one address: the hop count is too low. Do not raise the limits to hide it; record what you saw and ask before changing the number.
5. Check the count is not too high. From the first network, while it is still limited, send a start with a made-up header: `curl -i -X POST https://<the service host>/api/runs -H 'content-type: application/json' -H 'X-Forwarded-For: 192.0.2.123' -d '{"scenarioId":"duplicate_charge"}'`. It must still answer `429` with `rate_limited`. If it starts a run, anyone can fake their address: set `TRUST_PROXY_HOPS` back to 0 and ask before trying another number.
6. Record the value and the date here.

With `TRUST_PROXY_HOPS=0` every visitor behind the proxy counts as one visitor, so the limits apply to everyone together.

## Reset the demo database

Events are append-only and never deleted. When stored runs reach `MAX_STORED_RUNS` (default 2000), new runs get "demo busy". The server logs `Stored runs reached 90% of MAX_STORED_RUNS` once per process before that.

When: the warning is in the logs, or starts answer demo busy because of the stored-run cap.

This deletes every stored run, its events, and the live provider's token usage for the day. Old `?run=` links stop working. It cannot be undone.

1. Stop the service so nothing writes to the database.
2. Remove the database file at `DATABASE_PATH` on the disk (`/var/data/agent-console.sqlite` in `render.yaml`) together with its `-wal` and `-shm` files: `rm /var/data/agent-console.sqlite /var/data/agent-console.sqlite-wal /var/data/agent-console.sqlite-shm`.
3. Start the service. It creates an empty database on startup.
4. Open `/api/health` and run one scenario to confirm.

On Render the disk is reachable only from the running service's Shell, so a fully stopped service cannot be reached. In that case run step 2 from the Shell and restart the service straight away (Manual Deploy, or Restart). Anything written between the `rm` and the restart goes to the removed file and is lost with it. Not yet tried on the host: record the date and what you did the first time.
