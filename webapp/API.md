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
| `--live-token` | `$EK_LIVE_TOKEN`, else none | Live pushes must carry this in the `X-EK-Token` header. Set it whenever `--host` is not `127.0.0.1`. |
| `--live-dir` | `E:\sensorbio\out\live` | Where `POST /api/live/save` writes sessions. |
| `--no-sync` | off | Skip loading the sync tools and the key (`/api/health` then says `"sync":false`). For tests and live-only use. |

`--host 0.0.0.0` lets a phone on the same wifi open the app at the address the server prints, and is what the
live relay needs (the phone has to reach the laptop). **It also shows the wearer's health data to everyone else
on that network**: the app and `data\state.json`, the live heartbeats (`/api/live/stream`, `/status`, `/beats`
need no token, because a browser's EventSource cannot send one), and it lets them start a sync and save the live
session to disk. Without `--live-token` anyone on the network can also push made-up beats into the live view; with
it, only a sender that knows the token can. So with `0.0.0.0` always pass `--live-token <something long and
random>` and type the same value into the phone. Use it only on a network you trust, and stop the server afterwards. The first time, Windows may ask whether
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

## Live relay

The band streams beats only through the phone SDK, and only during a recording the app starts. The phone pushes
them here once a second; browsers read them as Server-Sent Events. Everything is held in memory (the last
15 minutes, counted by arrival) and is gone when the server stops, unless a session is saved.

**`POST /api/live/push`** (the phone). Header `Content-Type: application/json`, a `Content-Length` (chunked bodies
are refused with 411), and `X-EK-Token: <token>` when the server has one. Body:

```
{"session":"<1-64 of A-Z a-z 0-9 - _, new per recording>","seq":0,"t_ms":1796500000000,
 "beats":[{"t_ms":1796499999412,"rr_ms":857}],"hr":70.1,"snr":12.3,"worn":true,"pacer_bpm":6,
 "event":"start","ppg":{"t0_ms":1796499999000,"hz":50,"green":[1003.1, ...]}}
```

- Required: `session`, `seq` (whole number, +1 per push), `t_ms` (phone clock, Unix ms), `beats` (may be `[]`).
  Each beat: `t_ms` (Unix ms of the beat) and `rr_ms` (the interval ending at it, 1..10000; rounded to whole ms).
- Optional, `null` or left out: `hr` (0..400), `snr`, `worn` (true/false), `pacer_bpm` (0..60), `event`
  (`"start"`, `"stop"`), `ppg` (at most 6000 samples). Unknown keys are ignored. `NaN` and `Infinity` are refused.
- At most 2000 beats and 256 KB per push (413 above that).
- Answers: `200 {"ok":true,"server_ms":n,"accepted":n}` (`accepted`: beats it did not already hold), plus
  `"duplicate":true` when that `seq` was seen before (nothing is passed on). Refusals carry
  `{"ok":false,"error":"<sentence>"}` with 400 (bad body), 401 (token missing or wrong), 403 (sent by a web page
  on another site, only when there is no token), 411, 413.
- Repeated `seq` is ignored; out-of-order `seq` is accepted and passed on as it arrives. A beat within 2 ms of one
  already held is the same beat and is dropped, so **a push that failed can simply be folded into the next one**.
- A `session` id the server has not seen becomes the current session at once. Pushes for an older session are
  stored but not streamed.

**`GET /api/live/stream`** (browsers; `?ppg=1` to include the PPG block). `text/event-stream`, starting with
`retry: 2000`. Events:

| event | data | when |
|---|---|---|
| `hello` | `{"server_ms":n}` | first, on every (re)connection |
| `status` | `{"connected":bool,"session":id\|null,"last_push_ms":n\|null,"stopped":bool}` | right after hello, on every change of connected/session/stopped, and every 5 s |
| `beats` | `{"session","seq","beats":[{"t_ms","rr_ms"}],"hr","snr","worn","pacer_bpm","event","server_ms"}` (+`"ppg"` with `?ppg=1`) | each accepted push of the current session |

A `: keep-alive` comment comes every 5 s. Additions to the agreed contract, all safe to ignore: `stopped` in
`status` (a `"stop"` push arrived), `event` and `server_ms` (arrival, server clock) in `beats`.

- `connected` is true while a push arrived within the last 5 s. The page's three states:
  **waiting** = `session` null; **live** = `connected`; **stalled** = not `connected`, `session` set and not
  `stopped`; **finished** = `stopped` (stays `connected` for up to 5 s after the stop push).
- `beats` inside one event are in time order and never repeat a beat sent before, but an event that was late on
  the network can carry beats older than the previous event's. **Insert by `t_ms`; do not just append.**
- `beats` may be `[]` (the start push, a re-sent push, a second with no beat).
- Beat and push `t_ms` are the **phone's** clock; `server_ms` is the laptop's. Draw the beats on their own clock
  (e.g. relative to the session's first beat) and never compare them to the browser's `Date.now()`.
- Beats reach the page in 1-second batches, about 1 to 1.5 s after they happen. To animate smoothly, draw about
  2 s behind the newest beat.
- On every `hello` after the first (EventSource reconnected), fetch `/api/live/beats?since_ms=<newest t_ms held>`
  to fill the gap; events missed while disconnected are not resent.
- Open one EventSource per page. A browser that stops reading is dropped within 5 s.

**`GET /api/live/status`** returns `{"connected":bool,"last_push_ms":n|null,"session":id|null,"beats_buffered":n,
"stopped":bool,"pacer_bpm":n|null,"browsers":n}` (`beats_buffered`: beats held for the current session).

**`GET /api/live/beats[?session=<id>][&since_ms=<n>]`** (an addition) returns the session's beats so far,
in time order: `{"ok":true,"session","beats":[...],"pacer_bpm","stopped","first_push_ms","last_push_ms"}`, or
`{"ok":false,...}` when there is no such session. Use it for a page opened mid-session and after a reconnect.

**`POST /api/live/save`** (the page). Body `{}` or `{"session":id,"as_recording":true,"paced_bpm":6}`; every key
optional, `session` defaults to the current one, `paced_bpm` to the last `pacer_bpm` the phone sent. Writes
`<live dir>\<session>.json` (`{"session","saved_ms","first_push_ms","last_push_ms","stopped","pacer_bpm",
"pacer_changes":[{"t_ms","pacer_bpm"}],"beats":[...]}`, replaced if saved again) and answers
`{"ok":true,"session","file":"<session>.json","beats":n}`, plus with `as_recording` a `recording` in the shape of
`state.json`'s `recordings[]`: `{"t_ms","dur_s","paced_bpm","beat_s","rr_ms","source":"live"}`, cut the way
`build_state.py` cuts them (`t_ms` = first beat, `beat_s` counted from the first beat minus its interval, intervals
outside 300..2000 ms left out; unlike `state.json` it is not cut at 300 s and has no precomputed `pacer`). Score
it like a stored recording: six 30 s windows of `beat_s` from 0, `pacer_session(windows, paced_bpm, 30, 3)`.
404 when there is nothing to save, 403 from another website, 500 if the file cannot be written.

The server only relays. Whether the heart rhythm followed the pacer is worked out in the page with
`js/sb/pacer.js`, under the wording rules in `features\RESULTS.md`.

### For the phone app (not in the contract, but needed)

- Info.plist: `NSAppTransportSecurity` → `NSAllowsLocalNetworking = YES` (plain `http://` to the laptop), and
  `NSLocalNetworkUsageDescription` (iOS asks once for local-network access; if refused, every push fails with a
  network error and nothing reaches the laptop: Settings → Privacy → Local Network to turn it back on).
- The laptop address (`http://<laptop ip>:8770`, printed by the server at start-up) and the token are typed in on
  the phone; keep the token with the key in the Keychain, never in the source.
- Keep a pending list: beats from a push that failed stay in it and go out in the next push; clear it on
  `ok:true`. `seq` still goes up for every attempt. A 3 s request timeout and one request in flight at a time
  are enough; never wait on the network inside the SDK callback.
- Send `"event":"start"` with the first push (beats may be `[]`) and `"stop"` with the last, then pick a new
  `session` id (a UUID is fine) for the next recording.
- Send integer `t_ms` for beats and keep them identical when re-sending (de-duplication allows 2 ms).
  JSON cannot hold `NaN`: send `null` for a missing `hr` or `snr`.
- Every response is HTTP/1.0 and closes the connection; that is expected.
- Laptop side: Windows Firewall must allow Python on private networks, and venue wifi often blocks one device
  from reaching another. If the phone cannot reach `/api/health` in Safari, put both on the phone's hotspot.

### Trying it without the phone

```
python webapp\server.py --port 8772 --no-sync --live-token test123
python webapp\tools\fake_phone.py --url http://127.0.0.1:8772 --token test123 --mode follow --rate 6
python webapp\tools\fake_phone.py ... --mode off | --mode switch --after 90 | --mode recording --index 1
python webapp\tools\test_live.py            # starts its own server on 8772; about 90 s; exit code 0 = all passed
```

`fake_phone.py` options: `--speed 10` (ten times real time), `--flaky` (lost, late, repeated and re-sent
pushes), `--ppg`, `--no-stop` (vanishes, to see "stalled"), `--duration`, `--session`, `--seed`. Synthetic beats
are made up, not anyone's data.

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
