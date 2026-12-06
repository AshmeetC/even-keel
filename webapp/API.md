# Even Keel local server

`server.py` serves this folder and adds two API calls and a live relay. The app works without it (any static host will do);
with it, the app can pull the wearer's newest band data.

## Run

```
E:\sensorbio\research\venv\Scripts\python.exe webapp\server.py
```

For the pitch, use `webapp\run_demo.ps1` instead (see `REHEARSAL.md`): it starts the server for the phone on
`0.0.0.0:8770` with a fresh token and prints the laptop's address, the token and the URLs to open.

Use that interpreter: it has what the Sensor Bio client needs (`httpx` with HTTP/2) and what the state builder
needs (numpy, pandas, lightgbm). The server itself uses the standard library plus this project's own modules.

| Option | Default | Meaning |
|---|---|---|
| `--port` | `8770` | Port to listen on. If the port is taken the server says so and exits; stop the other server first. |
| `--host` | `127.0.0.1` | Address to listen on. The default is this laptop only. Anything else turns on the shared-network rules below. |
| `--live-token` | `$EK_LIVE_TOKEN`, else none | Live pushes must carry this in the `X-EK-Token` header. On a shared network one is made up and printed if none is given. |
| `--live-dir` | `E:\sensorbio\out\live` | Where finished live sessions are kept (automatically, and by `POST /api/live/save`). |
| `--no-sync` | off | Skip loading the sync tools and the key (`/api/health` then says `"sync":false`). For tests and live-only use. |

### On a shared network (`--host` other than loopback)

`--host 0.0.0.0` lets a phone on the same network reach the laptop, which the live relay needs (for the pitch, the
network is the phone's own hotspot, with the laptop joined to it). Whenever `--host` is not
a loopback address (`127.0.0.1`, `localhost`, `::1`), the server is **read-only for everyone but this laptop and
the phone that knows the token**:

| Call | From this laptop | From another device on the network |
|---|---|---|
| `POST /api/sync` | accepted (still refused from another website, 403) | refused, 403 `"A sync can only be started on the laptop itself."` |
| `POST /api/live/push` | token required (401 without it) | token required (401 without it) |
| `POST /api/live/save` | token required (401 without it) | token required (401 without it) |
| every `GET` / `HEAD` (the app, `data\*.json`, `/api/live/stream`, `/status`, `/beats`, `/sessions`) | open | open, read only |

"This laptop" means a request from a loopback address or from one of the laptop's own addresses (found at start-up).
If no `--live-token` is given, the server makes up an 8-character one for that run and prints it, so the relay is
never open to anyone on the network. The token is compared in constant time and is scrubbed from log lines when it
was given on the command line or in `$EK_LIVE_TOKEN`.

**Reading is still open to everyone on that network**: the app shows the wearer's health data (the app,
`data\state.json`, the live heartbeats; a browser's EventSource cannot send a token). Use it only on a network
you trust, and stop the server afterwards.

Windows Firewall on the pitch laptop allows Python on **Private** networks and **blocks it on Public** ones.
The pitch network is the phone's own hotspot: the laptop joins it and marks that network Private (Settings, Network
and Internet, the hotspot's properties, Network profile Private; no administrator needed), then starts
`webapp\run_demo.ps1`. `run_demo.ps1` warns when the network is marked Public; mark it Private, Ctrl+C and run it again.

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
15 minutes, counted by arrival); each finished session is also written to the live folder by itself (below).

**`POST /api/live/push`** (the phone). Header `Content-Type: application/json`, a `Content-Length` (chunked bodies
are refused with 411), and `X-EK-Token: <token>` when the server has one. Body:

```
{"session":"<1-64 of A-Z a-z 0-9 - _, new per recording>","seq":1,"t_ms":1796500000000,
 "beats":[{"t_ms":1796499999412,"rr_ms":857}],"hr":70.1,"snr":12.3,"worn":true,"pacer_bpm":6,
 "event":"start","ppg":{"t0_ms":1796499999000,"hz":50,"green":[1003.1, ...]}}
```

- Required: `session`, `seq` (whole number, 0 or more; the phone starts at 1 for each session and adds 1 per new
  payload, and a resent payload keeps its `seq`), `t_ms` (phone clock, Unix ms), `beats` (may be `[]`).
  Each beat: `t_ms` (Unix ms of the beat) and `rr_ms` (the interval ending at it, 1..10000; rounded to whole ms).
- Optional, `null` or left out: `hr` (0..400), `snr`, `worn` (true/false), `pacer_bpm` (0..60), `event`
  (`"start"`, `"stop"`), `ppg` (at most 6000 samples). Unknown keys are ignored. `NaN` and `Infinity` are refused.
- At most 2000 beats and 256 KB per push (413 above that).
- Answers: `200 {"ok":true,"server_ms":n,"accepted":n}` (`accepted`: beats it did not already hold), plus
  `"duplicate":true` when that `seq` was seen before (nothing is passed on). Refusals carry
  `{"ok":false,"error":"<sentence>"}` with 400 (bad body), 401 (token missing or wrong), 403 (sent by a web page
  on another site, only when there is no token), 411, 413.
- A repeated `seq` (same session) is accepted as a duplicate: `200`, `"duplicate":true`, `"accepted":0`, nothing
  passed on (it still counts as a sign of life for `connected`). So **a push that failed is resent unchanged, with
  the same `seq`**, whether or not the first try reached the server. Out-of-order `seq` is accepted and passed on as
  it arrives. A beat within 2 ms of one already held is the same beat and is dropped.
- A `session` id the server has not seen becomes the current session at once. Pushes for an older session are
  stored but not streamed.
- `"simulated": true` (optional) marks a session of made-up beats. The stand-in phone (`tools\fake_phone.py`)
  always sends it. Ids starting `fake-` or `ek-sim-`, or containing `-sim-`, count as simulated too. Once a
  session is simulated it stays so; `status`, `beats` events, `/api/live/beats`, `/api/live/sessions` and the saved
  file all carry `"simulated":true`. **A page must show such a session as SIMULATED, never as the band.**
- Kind, from the id the phone makes (`ek-<kind>-<8 base36>`): `ek-breathe-` breathe, `ek-rhythm-` rhythm (the
  phone's rhythm checks), `ek-link-` link, `ek-replay-` replay of a saved recording (not live), `ek-sim-` sim;
  anything else `other`.

**`GET /api/live/stream`** (browsers; `?ppg=1` to include the PPG block). `text/event-stream`, starting with
`retry: 2000`. Events:

| event | data | when |
|---|---|---|
| `hello` | `{"server_ms":n}` | first, on every (re)connection |
| `status` | `{"connected":bool,"session":id\|null,"last_push_ms":n\|null,"stopped":bool,"simulated":bool,"kind":k\|null}` | right after hello, on every change of connected/session/stopped, and every 5 s |
| `beats` | `{"session","seq","t_ms","beats":[{"t_ms","rr_ms"}],"hr","snr","worn","pacer_bpm","event","server_ms","simulated"}` (+`"ppg"` with `?ppg=1`) | each accepted push of the current session |

A `: keep-alive` comment comes every 5 s. Additions to the agreed contract: `stopped` in `status` (a `"stop"` push
arrived), `kind`, `event` and `server_ms` (arrival, server clock) are safe to ignore; `simulated` is not (see above).

- `connected` is true while a push arrived within the last 5 s. The page's three states:
  **waiting** = `session` null; **live** = `connected`; **stalled** = not `connected`, `session` set and not
  `stopped`; **finished** = `stopped` (stays `connected` for up to 5 s after the stop push).
- `beats` inside one event are in time order and never repeat a beat sent before, but an event that was late on
  the network can carry beats older than the previous event's. **Insert by `t_ms`; do not just append.**
- `beats` may be `[]` (the start push, a re-sent push, a second with no beat).
- Beat and push `t_ms` are the **phone's** clock (the `beats` event carries the push's own `t_ms`, so a session can be pinned before its first beat); `server_ms` is the laptop's. Draw the beats on their own clock
  (e.g. relative to the session's first beat) and never compare them to the browser's `Date.now()`.
- Beats reach the page in 1-second batches, about 1 to 1.5 s after they happen. To animate smoothly, draw about
  2 s behind the newest beat.
- On every `hello` after the first (EventSource reconnected), fetch `/api/live/beats?since_ms=<newest t_ms held>`
  to fill the gap; events missed while disconnected are not resent.
- Open one EventSource per page. A browser that stops reading is dropped within 5 s.

**`GET /api/live/status`** returns `{"connected":bool,"last_push_ms":n|null,"session":id|null,"beats_buffered":n,
"stopped":bool,"simulated":bool,"kind":k|null,"pacer_bpm":n|null,"browsers":n}` (`beats_buffered`: beats held for
the current session).

**`GET /api/live/beats[?session=<id>][&since_ms=<n>]`** (an addition) returns the session's beats so far,
in time order: `{"ok":true,"session","beats":[...],"pacer_bpm","stopped","first_push_ms","last_push_ms","simulated",
"kind"}`, or
`{"ok":false,...}` when there is no such session. Use it for a page opened mid-session and after a reconnect.

**`GET /api/live/sessions`** returns the sessions held in memory and those kept in the live folder, newest first
(by first beat), at most 20:

```
{"sessions":[{"session":"ek-rhythm-mxc5cg00","kind":"rhythm","t_ms":1796580000000,"dur_s":32.4,
              "beats":[{"t_ms":1796580000000,"rr_ms":812}, ...],"pacer_bpm":null,
              "stopped":true,"simulated":false,"source":"saved"}]}
```

`t_ms` is the first beat (phone clock), `dur_s` first to last beat. `source` is `memory` or `saved`; a session in
both is listed once, from the copy with more beats. Only sessions with at least one beat are listed. Saved files
of simulated sessions are not listed (see below), so after a restart the list holds only what a phone sent.

**Finished sessions are kept by themselves.** Once a session has had its `"stop"` push, or no push for 10 s, the
server writes it to `<live dir>\<session>.json` without being asked (and again if late beats arrive), so a phone
rhythm check (`ek-rhythm-...`) survives a server restart. Simulated sessions go to `<live dir>\simulated\` instead.
The file: `{"session","kind","simulated","saved_ms","first_push_ms","last_push_ms","stopped","pacer_bpm",
"pacer_changes":[{"t_ms","pacer_bpm"}],"beats":[...]}`.

**`POST /api/live/save`** (the page). Body `{}` or `{"session":id,"as_recording":true,"paced_bpm":6}`; every key
optional, `session` defaults to the current one, `paced_bpm` to the last `pacer_bpm` the phone sent. Writes the
same file as the automatic save (replaced if saved again) and answers
`{"ok":true,"session","file":"<session>.json","beats":n,"simulated":bool}`, plus with `as_recording` a `recording` in the shape of
`state.json`'s `recordings[]`: `{"t_ms","dur_s","paced_bpm","beat_s","rr_ms","source":"live"}`, cut the way
`build_state.py` cuts them (`t_ms` = first beat, `beat_s` counted from the first beat minus its interval, intervals
outside 300..2000 ms left out; unlike `state.json` it is not cut at 300 s and has no precomputed `pacer`). Score
it like a stored recording: six 30 s windows of `beat_s` from 0, `pacer_session(windows, paced_bpm, 30, 4)`: following when at least 4 of the 6 windows pass
(`state.json` `thresholds.pacer_min_pass` is 4, as in the app; `pacer.js`'s default `min_pass` of 3 is not the rule).
404 when there is nothing to save, 403 from another website, 401 without the token on a shared network, 500 if
the file cannot be written.

The server only relays. Whether the heart rhythm followed the pacer is worked out in the page with
`js/sb/pacer.js`, under the wording rules in `features\RESULTS.md`.

### For the phone app (not in the contract, but needed)

- Info.plist: `NSAppTransportSecurity` → `NSAllowsArbitraryLoads = YES` alone (plain `http://` to the laptop's
  numeric address), as `app\ios\SensrCalm\Info.plist` ships it. Do not add `NSAllowsLocalNetworking` beside it
  (iOS then ignores `NSAllowsArbitraryLoads` and the push fails with -1022). Also
  `NSLocalNetworkUsageDescription` (iOS asks once for local-network access; if refused, every push fails with a
  network error and nothing reaches the laptop: Settings → Privacy → Local Network to turn it back on).
- The laptop address (`http://<laptop ip>:8770`, printed by the server at start-up) and the token are typed in on
  the phone; keep the token with the key in the Keychain, never in the source.
- Keep a queue of sealed payloads (one a second). A push that failed (network error, timeout, no JSON answer) is
  resent unchanged: the same bytes, the same `seq` and `t_ms`; new beats go into later payloads behind it. `seq`
  starts at 1 for each session and goes up by 1 per new payload, never per attempt; the server answers a repeat
  as a duplicate. A 2 s request timeout and one request in flight at a time are enough; never wait on the network
  inside the SDK callback (`app\ios\SPEC\CONTRACTS.md` 1.3 has the full rules).
- Send `"event":"start"` with the first push (beats may be `[]`) and `"stop"` with the last, then pick a new
  `session` id for the next recording, starting again at `seq` 1.
- Send integer `t_ms` for beats and keep them identical when re-sending (de-duplication allows 2 ms).
  JSON cannot hold `NaN`: send `null` for a missing `hr` or `snr`.
- Every response is HTTP/1.0 and closes the connection; that is expected.
- Laptop side: the plan is the phone's own hotspot, with the laptop joined to it and that network marked Private
  (Windows Firewall allows Python on Private networks and blocks it on Public), started with
  `webapp\run_demo.ps1` (`app\ios\SPEC\MAC_DAY.md`, L2). The phone checks `/api/health` in Safari first. Venue
  wifi often keeps devices apart and is not used for the link.

### Trying it without the phone

```
python webapp\server.py --port 8772 --no-sync --live-token test123
python webapp\tools\fake_phone.py --url http://127.0.0.1:8772 --token test123 --mode follow --rate 6
python webapp\tools\fake_phone.py ... --mode off | --mode switch --after 90 | --mode recording --index 1
python webapp\tools\test_live.py            # starts its own server on 8772; about 90 s; exit code 0 = all passed
```

`fake_phone.py` options: `--speed 10` (ten times real time), `--flaky` (lost, late, repeated and re-sent
pushes), `--ppg`, `--no-stop` (vanishes, to see "stalled"), `--duration`, `--session`, `--kind breathe|rhythm|link`
(id `ek-<kind>-sim-<n>`), `--seed`. Synthetic beats are made up, not anyone's data: every push says
`"simulated":true` and the server marks the session SIMULATED everywhere.

`test_live.py` also checks the SIMULATED mark, the session list, the automatic save, and (restarting its server
with `--host 0.0.0.0`) the shared-network rules. Pass `--port 8773` when 8772 is taken.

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

Served from this folder with fixed types (`.js` as `text/javascript`, `.json`, `.csv`, `.woff2`, and the usual web
types).
Other file types (`.py`, `.md`, `.tmp`, dot files) and folder listings are 404. `data\*.json` is sent with
`Cache-Control: no-store`; everything else with `no-cache` and an ETag, so an edited file shows on the next reload.
