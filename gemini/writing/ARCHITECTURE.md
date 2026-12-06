# Even Keel Architecture and Trust Boundaries

Even Keel separates hardware capture, cloud sync, private local research storage, and browser presentation across four explicit boundaries so raw band waveforms, peer records, and keys stay on the wearer's laptop.

```mermaid
flowchart TB
    subgraph body["Wearer and iPhone (BLE + Keychain)"]
        band["Sensor Bio V2 Band (50 Hz PPG, 6-axis IMU, BBI, temp, LED, haptic)"]
        offapp["Official Sensor Bio App (background cloud sync)"]
        phone["Even Keel iOS App (app/ios/, SensorBioSDK 7.0.0, EvenKeelKit, Keychain)"]
    end

    subgraph cloud["Sensor Bio Cloud (External Platform Only)"]
        api["REST API and SDK Auth (api.sensorbio.com, HTTP/2, /v1/* and /sdk/v1/token)"]
        export["Web Dashboard Raw Export (1-7 day CSV ZIP: raw_imu_ppg, raw_bbi_temperature)"]
    end

    subgraph priv["Laptop: Private Local Storage and Research (Git-Ignored, Never Sent Out)"]
        secrets["Local Secrets (.env API key and wearer id, SBR_KEY_FILE Fernet, Ed25519 key)"]
        datastore["Local Data Store (SENSORBIO_DATA_DIR: raw/, data/org/, data/live/, out/live/)"]
        harness["Research Harness (research/sbr: sealed val.enc and final.enc, Low-integrity sandbox, ledger)"]
    end

    subgraph runtime["Laptop: Feature Code, Relay and Web App (127.0.0.1 default)"]
        feat["Packaged Feature Code (features/: sbfeatures Python, JS ES modules, 21 Ed25519 cards)"]
        builder["Snapshot Builder (webapp/build_state.py writes git-ignored webapp/data/state.json)"]
        relay["Local Server and Live Relay (webapp/server.py: static, /api/sync, /api/live/* SSE)"]
        web["Web App in Browser (Now, Breathe, Rhythm, Lab, WebCrypto verify, localStorage)"]
    end

    band -- "BLE background sync" --> offapp
    offapp -- "HTTPS upload" --> api
    band -- "BLE active recording (hr, hrv, rr, bbi, ppg, snr)" --> phone
    phone -- "POST /sdk/v1/token (SDKKey)" --> api
    phone -. "Optional recording upload" .-> api
    phone -- "1 Hz POST /api/live/push (X-EK-Token)" --> relay

    api -- "HTTP/2 pull (APIKey) via pull_data.py, pull_org.py, /api/sync" --> datastore
    export -- "Manual ZIP download unzipped to raw/" --> datastore

    secrets -. "Auth headers (never logged)" .-> relay
    secrets -. "Fernet decrypt after candidate exit" .-> harness
    secrets -. "Sign evidence cards" .-> feat

    datastore -- "De-identified benchmark inputs" --> harness
    harness -- "Frozen winners and sealed metrics" --> feat
    datastore -- "Wearer raw BBI/PPG and merged REST pull" --> builder
    feat -- "Frozen Python scoring" --> builder
    builder -- "Atomic state.json replace" --> relay

    relay -- "HTTP static, state.json, SSE /api/live/stream" --> web
    feat -- "js/sb/* modules and cards.json with pinned key_id" --> web
    relay -- "POST /api/live/save (session JSON)" --> datastore
```

## Data flows

- **Computed REST sync:** `webapp/server.py` (`POST /api/sync`) reads `.env`, pulls recent computed metrics over HTTP/2 from `api.sensorbio.com` into `data/live/`, merges them with read-only `data/org/` history, and calls `build_state.py` to atomically replace `webapp/data/state.json`.
- **Raw waveform export:** Dashboard CSV ZIPs (`raw_imu_ppg/` at 50 Hz and `raw_bbi_temperature/`) are unzipped into `SENSORBIO_DATA_DIR/raw/`. `build_state.py` cuts bursts (`> 30 s` gap) and scores only the wearer's own readings using `features/python/sbfeatures`.
- **Live beat relay:** Because V2 streams live `bbi` and `ppg` only during an active mobile SDK recording, the iPhone app (`app/ios/`) runs `EvenKeelKit` locally and posts 1-second JSON batches to `POST /api/live/push`. `server.py` deduplicates beats in a 15-minute in-memory buffer and streams them over SSE (`GET /api/live/stream`) to the web app's Breathe screen, where `js/sb/pacer.js` scores the session in the browser.
- **Research-to-receipt chain:** `research/sbr` freezes candidates, evaluates them on sealed splits, logs every state transition in `ledger.jsonl`, and packages winners into `features/`. `features/tools/mint_cards.py` cross-checks registry, ledger, frozen tree hashes, and `results.json` before signing 21 Ed25519 cards into `appdata/cards.json`, verified in the browser against pinned `key_id` `00435a6f8c8f74bb`.

## Trust boundaries (what stays on the laptop)

| Boundary | What stays inside | Enforced controls |
|---|---|---|
| **Secrets & keys** | `.env` (`SENSORBIO_API_KEY`, `SENSORBIO_USER_ID`, `SENSORBIO_SDK_KEY`), `SBR_KEY_FILE`, `~/.evenkeel_keys/cards_ed25519.pem`, iOS Keychain items. | Git-ignored; never placed in front-end code, API responses, console logs, or session exports. `server.py` scrubs secrets from error strings. |
| **Raw & peer band data** | `SENSORBIO_DATA_DIR` (`raw/`, `data/org/`, `data/live/`, `out/live/`) and generated `webapp/data/state.json`. | Git-ignored; never sent to third-party services. `data/org/` is read-only to `server.py`. `build_state.py` reads only the single wearer's data. Cohort summaries require `MIN_GROUP >= 5`. |
| **Research sandbox** | `SBR_HOME` (`datasets/`, `work/`, `registry/`, `results/`, `frozen/`, sealed `val.enc` / `final.enc`). | Candidates execute under a Windows Low-integrity token in a job object; `sbr/protect.py` applies `no-read-up` / `no-write-up` labels to keys, datasets, registry, repo, and band folders. Labels decrypt only after candidate runs exit; `no_state` fails writes outside `out`/`scratch`. |
| **Local server & live relay** | `webapp/server.py` on `127.0.0.1:8770` by default; 15-minute live ring held in RAM unless saved. | Whitelisted static MIME types (`.py`, `.md`, dotfiles return `404`); cross-origin POSTs return `403`. Binding `--host 0.0.0.0` for the iPhone relay exposes read endpoints (`state.json`, `/api/live/stream`) to that network because `EventSource` cannot send auth headers; always set `--live-token` (`X-EK-Token` on `/api/live/push`), use a trusted hotspot/LAN, and stop the server afterwards. |
| **Browser runtime** | `webapp/` rendered client-side; namespaced `localStorage` (`evenkeel:*`, `256 KB` cap). | Zero CDN links or external requests; local fonts only. Signed cards prove team-key integrity (not third-party audit) and report `unsupported` if WebCrypto Ed25519 is absent. Simulated or replayed views carry `SIMULATED` or `Replayed` labels. |
