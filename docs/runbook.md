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
