# Even Keel architecture

The research produces frozen methods and sealed numbers. The app scores the wearer's own band data with those same
methods and shows each number beside its receipt. Everything runs on one laptop, and the phone is needed only for
live beats.

```mermaid
flowchart LR
    subgraph band_side["Band and phone"]
        band["Sensor Bio band"]
        official["Official Sensor Bio app<br/>(background sync)"]
        phone["Even Keel phone app<br/>app/ios, SensorBioSDK 7.0.0<br/>(written ahead, built on demo day)"]
    end

    subgraph cloud["Sensor Bio platform"]
        rest["REST API, HTTP/2<br/>/v1/biometrics, /v1/sleep, /v1/scores, /v1/steps"]
        dash["Dashboard raw export<br/>beat intervals, skin temperature, 50 Hz optical"]
    end

    subgraph research_side["Research (off the repository's data)"]
        public["Public ECG and wrist datasets<br/>+ band data, split by person"]
        sbr["research/sbr harness<br/>frozen candidates, sealed val, one-time final, ledger"]
        features["features/<br/>sbfeatures (Python) + js/ (plain JS)<br/>RESULTS.md, 21 signed cards"]
    end

    subgraph laptop["Laptop"]
        build["webapp/build_state.py<br/>cuts 45 s readings, scores them"]
        state[("webapp/data/state.json<br/>wearer's data, git-ignored")]
        receipts[("webapp/data/*.json<br/>evidence, cards, privacy, program")]
        server["webapp/server.py :8770<br/>static files, /api/sync, live relay"]
        browser["Browser: Now, Breathe, Rhythm, Nights,<br/>Your band, Lab, Bench"]
    end

    band -- BLE --> official --> rest
    band -- "BLE, during an app-started recording" --> phone
    dash -- "CSV ZIP, by hand" --> build
    rest -- "Sync button" --> server --> build
    public --> sbr --> features
    features -- "same Python code" --> build
    features -- "copied byte for byte to js/sb" --> browser
    features -- "results, signed cards" --> receipts
    build --> state
    state --> server
    receipts --> server
    phone -- "POST /api/live/push, once a second, token" --> server
    server -- "GET /api/live/stream (SSE)" --> browser
```

## The three paths

- **Nights and 5-minute readings.** The Sync button asks `server.py` to pull the REST API for the wearer only, then
  `build_state.py` rebuilds `state.json` in one atomic step. A sync is accepted only from the laptop itself.
- **Beat intervals.** The dashboard's raw export is cut into 45-second readings, prepared the way the research
  benchmarks prepared band readings, and scored with the frozen code in `features/`. Nothing is fitted in the app.
- **Live beats.** The band streams beat intervals only through the phone SDK, during a recording the app starts.
  The phone app relays them to `server.py` with a per-run token, and the Breathe screen receives them over
  server-sent events and runs the pacer check in the browser. When no phone is connected, the same screen runs on a
  band recording (labelled REPLAY) or on generated beats (labelled SIMULATED).

## What runs in the browser

- `webapp/js/sb/` is a byte-identical copy of `features/js/`. The no-fit features and the learned rhythm model run
  in plain JavaScript. On one PC (Node 22 and Chrome 158) the learned rhythm score matched the Python research code
  to the last bit in all 149,584 checks. That shows the same arithmetic, not accuracy.
- **Signed cards.** `cards.json` holds 21 cards signed with the team's Ed25519 key. The Lab verifies them with
  WebCrypto against the pinned key id `00435a6f8c8f74bb`, and an edited digit voids the card. WebCrypto needs
  `localhost` or https: on plain http to a LAN address the screen says it cannot verify.
- **Your band (Export Lab).** A raw export picked by the user is read and scored in a Web Worker in the browser
  and is not uploaded. On our own wearer's 2,680 readings the same JavaScript, run under Node (not in a browser), matched
  our Python pipeline within a millionth on every value, with all 2,516 breathing rates present.

## Where the numbers on screen come from

Every number is read from `webapp/data/` or computed from it. `webapp/data/SCHEMA.md` lists each file and its safe
sentences, plus what must not be claimed about it. `program.json` holds the research counts. `evidence.json` is a copy of
`features/results.json`. `state.json` is the wearer's data and the only file that a sync changes.

## Boundaries

| Stays out of the repository | Why |
|---|---|
| `.env` (API key, SDK key, user id), the card-signing key | secrets |
| `webapp/data/state.json`, raw exports, other wearers' data, live sessions | people's readings |
| research datasets, sealed splits, frozen candidates (`SBR_HOME` on the E drive) | data and sealed tests |
| `app/ios/SPEC/sdk/` | the SDK vendor's documents; `app/ios/SPEC/FETCH_SDK_DOCS.md` fetches them |
