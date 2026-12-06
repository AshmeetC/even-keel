# Even Keel local server

`server.py` serves this folder and adds two API calls. The app works without it (any static host will do);
with it, the app can pull the wearer's newest band data.

## Run

```
E:\sensorbio\research\venv\Scripts\python.exe webapp\server.py
```

Use that interpreter: it has what the Sensor Bio client needs (`httpx` with HTTP/2) and what the state builder
needs (numpy, pandas, lightgbm). The server itself uses the standard library plus this project's own modules.

| Option | Default | Meaning |
|---|---|---|
| `--port` | `8770` | Port to listen on. If the port is taken the server says so and exits; stop the other server first. |
| `--host` | `127.0.0.1` | Address to listen on. The default is this laptop only. |

`--host 0.0.0.0` lets a phone on the same wifi open the app at the address the server prints.
**It also shows the wearer's health data to everyone else on that network**, and lets them start a sync.
Use it only on a network you trust, and stop the server afterwards. The first time, Windows may ask whether
Python may accept connections: choose Allow, or the phone will not connect. (Not tried during the build, so
try it once before relying on it.)

Start the server about half a minute before it is needed. It warms up in the background (about 18 s, logged as
`warm-up done`); a sync asked for before that still works and simply waits for it.

## API

The app should feature-detect: on a plain static host `/api/health` is a 404, so hide the sync control.

**`GET /api/health`** returns `{"ok":true,"sync":true}`. `sync` is `false` when the server is up but cannot sync
(the key or wearer id is missing, or the earlier data is not on this machine); hide the sync control then too.

**`POST /api/sync`** takes no body and always answers with status 200 and one of (example values):

```
{"ok":true,"took_s":4.0,"last_rest_reading_ms":1796500000000,"nights":12,"new_nights":1,"new_readings":96}
{"ok":false,"error":"Could not reach the Sensor Bio API. Check the internet connection and try again."}
```

- `took_s`: seconds the sync took. Usually 4 to 10; the first one after start-up can take up to about 25.
- `last_rest_reading_ms`: time of the newest 5-minute reading now in `state.json` (`meta.last_rest_reading_ms`).
- `nights`: nights now in `state.json`. `new_nights`: how many of them the previous `state.json` did not have.
- `new_readings`: 5-minute readings added, against the previous `state.json` (`meta.sources.rest_readings`).
- `error`: one plain sentence, written to be read aloud. After `ok:true`, fetch `data/state.json` again.

Only one sync runs at a time; a second request meanwhile gets `{"ok":false,"error":"A sync is already running."}`.
A sync with nothing new is still `ok:true`, with zeros. A request sent from another website is refused (403).

## What a sync does

1. Reads the key and the wearer id through `sensorbio_client.py` (from `.env`), as every other script here does.
2. Pulls that one wearer's computed data from the Sensor Bio REST API: device info, 5-minute biometrics, steps,
   activities, sleep, sleep details, scores and the per-minute movement series. It looks back 4 days, or to where
   the earlier pull stops if that is further (30 days at most). Sleep, biometrics and steps must arrive; the rest
   is skipped if its endpoint fails. Each call times out (8 s to connect, 20 s to read), all calls together get 90 s.
3. Saves the pull in `E:\sensorbio\data\live\<user id>\`.
4. Merges it with the earlier pull in `E:\sensorbio\data\org\<nn>_<user id>\` using `merge_raw` from the twin
   benchmark tools: readings are united by timestamp; nights the earlier pull already holds stay exactly as they
   were, later nights come from the new pull. The merged files go to `E:\sensorbio\data\live\<user id>\merged\`.
5. Calls `build(user, computed=<merged folder>)` from `build_state.py` and replaces `data\state.json` in one step.

Guarantees:

- `E:\sensorbio\data\org` is only ever read. Every write goes under `E:\sensorbio\data\live` or to `state.json`.
- If any step fails, `state.json` is left as it was. A rebuilt file that would drop a key the old one had is refused.
- The key, the wearer id and stack traces never appear in a response or in the console log.
- A sync brings no new raw beat-to-beat readings (those come from the dashboard export), so the readings,
  recordings and rhythm screens change only when a new export is added and the server is restarted.
- To keep a rebuild to about 2 s instead of 20, the server remembers the breathing and rhythm score of each raw
  reading between builds. Those scores depend on the reading alone, so no number changes: a rebuild through the
  server gave the same `state.json` as `build_state.py` run by hand, apart from the two build-time fields in `meta`.

## Static files

Served from this folder with fixed types (`.js` as `text/javascript`, `.json`, `.woff2`, and the usual web types).
Other file types (`.py`, `.md`, `.tmp`, dot files) and folder listings are 404. `data\*.json` is sent with
`Cache-Control: no-store`; everything else with `no-cache` and an ETag, so an edited file shows on the next reload.
