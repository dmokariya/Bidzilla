# Lifecycle — PowerStation

BidZilla is registered in the local **PowerStation** switchboard and must be started/stopped
there. PowerStation is the single owner of the app's process lifecycle.

## Configuration

| Item | Value |
|---|---|
| PowerStation folder | `/Users/dinesh/Documents/GitHub/PowerStation` |
| PowerStation UI | <http://127.0.0.1:1111> |
| App id | `bidzilla` |
| App directory | `/Users/dinesh/Documents/GitHub/Bidzilla` |
| Start command | `npm run dev` |
| Port | `4444` |
| LaunchAgent | `com.bidzilla.server` |
| Agent plist | `~/Library/LaunchAgents/com.bidzilla.server.plist` |
| Source copy | `PowerStation/launchd/com.bidzilla.server.plist` |
| Log | `~/Library/Logs/bidzilla.log` |

PowerStation starts/stops the LaunchAgent. It also shows CPU, memory, uptime and the latest
log line, and remembers whether BidZilla is intended to be on or off.

## Rules

1. **Do not run a second dev server** (`npm run dev`), `nohup`, `screen`, or a background
   supervisor while PowerStation manages BidZilla. A second process causes port conflicts and
   keeps CPU/memory alive after the app is switched off.
2. **Live sync is manual.** There is no watcher by default. Start BidZilla through
   PowerStation, press **Sync live data** on the dashboard (or run `npm run live:sync`) when
   you want fresh trade data, and stop the app when finished.
3. **Backups are manual.** `npm run backup` writes a consistent SQLite snapshot to
   `.runtime/backups/` (14-day retention). This can run while the app is on or off.
4. **Data is persistent.** Switching the app off does not delete SQLite, evidence, tenders,
   products or the pipeline.

## Start / stop

Use the BidZilla card/switch in the PowerStation UI. The equivalent API (PowerStation must be
running) is:

```bash
curl -X POST http://127.0.0.1:1111/api/apps/bidzilla/start
curl -X POST http://127.0.0.1:1111/api/apps/bidzilla/stop
```

After starting, verify:

```bash
curl -s http://localhost:4444/api/health
```

The first start after a code change can take ~30 seconds while Next.js compiles; PowerStation
may show “starting” until port 4444 opens.

## LaunchAgent note (important)

The BidZilla agent initially exited at “Starting…” because its plist had no `HOME`/`TMPDIR`
under launchd. That has been fixed in both the installed plist and PowerStation's source copy.
The agent now includes:

```
HOME=<user home>
PATH=/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
TMPDIR=/tmp/
```

Do not remove those entries. If the app stops opening after a PowerStation/agent update,
check `~/Library/Logs/bidzilla.log` first.

## What not to do

- Do not install a second LaunchAgent for BidZilla.
- Do not use the old supervisor scripts; they were removed.
- Do not leave `npm run live:watch` running after you switch BidZilla off.
- Do not expose port 4444 publicly; there is no authentication.

## Health payload

`GET http://localhost:4444/api/health` returns DB counts, last trade capture, adapter states,
and:

```json
{
  "managedBy": "PowerStation",
  "lifecycle": {
    "appId": "bidzilla",
    "port": 4444,
    "agent": "com.bidzilla.server"
  }
}
```

The endpoint does not require a supervisor heartbeat; PowerStation is the supervisor.
