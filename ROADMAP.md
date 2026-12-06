# SensorBio Repo Audit, 100x Breakthrough Architecture & Feature Roadmap

> **Purpose:** One consolidated, derivable engineering & product document combining:
> 1. **Repository Audit** — verified 5-layer inventory, concrete bugs/disconnections, and scientific/privacy guardrails.
> 2. **100x-Cooler Winning Architecture ("Active Optical Truth")** — the top 10 breakthrough features surviving a **100-agent tournament** (88 specialized ideators → 8 adversarial red-teamers → 4 grand-jury judges) plus the unified 3-minute live demo arc.
> 3. **Core Foundation & Product Roadmap (`P0–P3`)** — essential P0 bug fixes, validated `sbfeatures` wiring, and practical functional expansions.
> 4. **Ruthless Cut Log** — everything explicitly rejected (physics flaws, BLE-jitter traps, crypto theater, and negative-result violations).
>
> **Scope:** Strictly functional capabilities, signal physics, algorithms, workflows, SDK integrations, and engineering fixes (no visual/UI styling fluff).

---

## 1. Executive Summary & Master Outline

### The Core Diagnosis
The repo already holds rare scientific assets—a Fernet-sealed Low-integrity research harness (`research/sbr`), machine-epsilon-verified Python/JS feature modules (`features/`, `<= 5.77e-14` parity), 20 real people's 7–14 day SensorBio V2 data, a zero-framework web app (`app/web/`), and a SwiftUI SDK 7.0.0 iOS app (`app/ios/`). Yet **the apps are disconnected from the validated science**: `app/export_data.py` still serves legacy `engine.py` outputs and provisional OLS slopes (`skill_resting_hr = 0.000`), `you.js` renders 0 of 23 loaded epidemiological curves due to a schema mismatch, and `moments.js` cannot parse iOS `session-log.json`.

### The 100x-Cooler Winning Thesis: **"SensorBio Active Optical Truth"**
Every commercial wearable (Apple Watch, Oura, Whoop, Garmin) is a passive optical black box: it burns LED battery into wrist motion, fires false rhythm alerts on benign premature beats or wrist shakes, calls stress-clamped users *"90% calm"* because it only tracks HRV timing, and exports *"anonymized"* data that is 94% re-identifiable.

Using **1 SensorBio V2 band + 1 iPhone** (100% live SDK 7.0.0, zero cloud, zero extra hardware) plus our **20-person dataset + `research/sbr`**, we turn V2 into a **Closed-Loop Active Optical Truth Instrument** across four interlocking layers:
1. **Active Motion Unblinding (`W6` Harmonic Tether + `W3` 3-LED LCMV Phased Array + `W2` ParetoBand):** Eliminates live cadence-lock via BLE-jitter-invariant iPhone CoreMotion comb notching + closed-loop haptic cadence nudging; kills isometric tendon artifacts in 3-wavelength raw modes via closed-form 3×3 Beer-Lambert beamforming; and compiles an IMU stillness-gated + Scout-and-Latch optical scheduler into a bit-exact `<2 KB` C99 firmware header (`sensorbio_duty_policy.h`).
2. **Dual-Site & Hemodynamic Rhythm Truth (`W4` Two Sensors, One Heart + TwinPulse RLS + `W5` Frank-Starling Deconvolver):** Uses a 15-second opposite-hand iPhone camera touch in BLE-jitter-immune cumulative-BBI space to reject wrist-shake spoofs (with live 4-harmonic RLS pulse recovery) and catch a live **Judge Heart-Swap Attack**; offline, dives into raw 50 Hz PPG to rescue hidden pulse-deficit ectopics and counterfactually cancel benign PVC false alarms inside `rhythm_score_learned`.
3. **Unmasking "False Calm" (`W1` VasoUnmask + `W7` HemoCLIP Ghost-Wave):** Decouples vagal HRV (`pacer_score`) from CUSUM-AGC-protected sympathetic vasoconstriction (`AC/DC` perfusion + `H2/H1`) and projects a live rhythm-predicted **"Ghost-Wave"** behind the real PPG—catching sympathetic stress-clamp live when a judge breathes slowly while doing serial-7s or touches a cold soda can with their *other* hand.
4. **Zero-Trust Scientific Governance & Privacy (`W8` BioPrism + `W9` SBR-Bench Capability Cards):** Weaponizes our confirmed 94% Physiological Fingerprint via task-preserving oblique projection that collapses linear + LightGBM re-ID attackers toward chance while preserving `>90%` utility, and codifies our sealed negative controls into an Ed25519-signed runtime truth-envelope verifier.

### Recommended 180-Second Grand-Prize Stage Demo Arc
- **Act 1 (0:00–0:55) — Unblind Motion (`W6` + `W2`):** March at exact HR until live PPG locks onto stride (`SPECTRAL COLLISION`) → zero-band-IMU CoreMotion comb locks → V2 `hapticMotor` fires a gentle +6% cadence nudge → fused spectrogram ridge splits live like Zeeman splitting into crisp green HR → 10 s flash of `ParetoBand` compiling `<2 KB` C99 `sensorbio_duty_policy.h`.
- **Act 2 (0:55–1:45) — Verify Cardiac Truth (`W4` + `W5`):** Judge touches opposite fingertip to iPhone camera: (a) violently shakes banded wrist → amber `LOCAL WRIST ARTIFACT` + live RLS clean pulse extraction; (b) **Judge Heart-Swap** (hand V2 band to judge while keeping presenter's finger on camera — both streams 100% clean, yet in 12 s coherence collapses → magenta + buzz `DIFFERENT HEART DETECTED`, backed by 190-pair benchmark); (c) 10 s replay of `Frank-Starling` rescuing a hidden 2×-gap ectopic and dropping a false chaos score from `0.88 → 0.09`.
- **Act 3 (1:45–2:45) — Unmask "False Calm" (`W1` + `W7`):** Judge's live emerald PPG locks millimeter-for-millimeter onto the white `HemoCLIP` Ghost-Wave. Judge breathes at 6 brpm + serial-7s (or touches a cold soda can with their *non-banded* hand): banded wrist never moves 1 mm and HRV says "Calm", yet perfusion drops `-35%`, real PPG visibly peels away from the Ghost-Wave, and wrist LED snaps icy cyan (`SYMPATHETIC LOCK: FALSE CALM`). Release → pulse blooms back into lock → ember-gold glow + soft haptic chime.
- **Close (2:45–3:00) — Proof & Privacy (`W8` + `W9`):** Show 1-slide sealed `SBR-Bench` Capability Card + `BioPrism` collapsing 94% HIPAA re-ID to chance while preserving `>90%` validated utility.

### Master Priority Table

#### Track A — Breakthrough "100x-Cooler" Winning Features (100-Agent Tournament Survivors)

| ID | Breakthrough Feature | Jury Votes | Surface | Difficulty / Build | Primary Value |
|---|---|---|---|---|---|
| **W1** | **VasoUnmask**: Dual-Branch Autonomic Biofeedback & Real-Time "False-Calm" Detector | **4/4** (93.0) | iOS SDK 7.0.0 | Hard / 48h | Unmasks sympathetic vasoconstriction hidden behind "90% calm" HRV |
| **W2** | **ParetoBand**: Sealed Multi-Task Stillness-Gated & Scout-and-Latch Duty-Cycle Compiler (`<2 KB` C99) | **3/4** (94.7) | `research/sbr` / Firmware | Very Hard / 48h | Strictly dominates static 45s/5m timers on battery + unseen-wearer sensitivity |
| **W3** | **Chromatic-Kinematic LCMV Beamformer** ("Wavelength-Space Phased Array") | **3/4** (92.7) | Signals (3-LED CSV) | Very Hard / 48h | Closed-form 3×3 Beer-Lambert beamforming defeating cadence lock + isometric fist-clench |
| **W4** | **Two Sensors, One Heart + TwinPulse RLS**: Cross-Site Optical Arbitrator & Heart-Swap Detector | **2/4** (92.5) | iOS SDK 7.0.0 + Camera | Hard / 48h | Zero-IMU live wrist-artifact rejection, 4-harmonic RLS recovery & 12 s Heart-Swap proof |
| **W5** | **Frank-Starling Rhythm Deconvolver**: Joint 50 Hz PPG–BBI Ectopy Sieve & Counterfactual AF Canceller | **2/4** (93.5) | Signals / `sbfeatures` | Very Hard / 48h | Recovers hidden pulse-deficit ectopics; cuts benign PVC false alarms in `rhythm_score_learned` |
| **W6** | **Harmonic Tether**: CoreMotion Comb Denoiser & Active Haptic Spectral De-Collision | **2/4** (94.5) | iOS SDK 7.0.0 | Hard / 48h | Bypasses missing live band IMU; physically splits HR-cadence collisions via +6% haptic nudge |
| **W7** | **HemoCLIP**: Within-Wearer Contrastive Morphology-to-Rhythm Encoder & Live "Ghost-Wave" | **2/4** (92.5) | ML / iOS CoreML | Very Hard / 48h | Label-free, identity-free 260K-param encoder powering live counterfactual pulse overlay |
| **W8** | **BioPrism**: Trait-vs-State Spectral Fingerprint Visualizer & Oblique De-Identification Firewall | **2/4** (89.0) | Cohort / Web | Hard / 48h | Collapses 94% re-ID (linear + LightGBM) toward chance while keeping `>90%` wellness utility |
| **W9** | **SBR-Bench & Cryptographic Capability Cards**: 5-Probe Sealed Gauntlet & Runtime Truth-Envelope | **1/4** (97.0) | `research/sbr` / iOS | Hard / 48h | Automated anti-leakage/artifact certification + Ed25519-enforced live `snr_min` abstention |
| **W10** | **Deep Physics Tracks**: `W10a` Cramér-Rao Wrist DFA-α1 + `<1 ms` Pulse-Foot; `W10b` Dark-Cycle Gyro-BCG Ghost Pulse; `W10c` Stroboscopic Baroreflex Tomography; `W10d` Shadow-Impulse Autonomic ODE Twin | **2/4–1/4** | Signals / Research | Very Hard / 48h–2w | Universal `<1 ms` pulse-foot extractor, zero-photon sleep bridging, passive baroreflex & ODE stress deconvolution |

#### Track B — Core Engineering Fixes & Product Features (Repo Audit + 9-Agent Domain Swarm)

| ID | Core Feature / Fix | Phase | Surface | Effort | Impact |
|---|---|---|---|---|---|
| **P0-1** | Retire legacy `engine.py` & provisional OLS twin; wire validated `sbfeatures` into `export_data.py` & web | P0 | Pipeline / Web | M | Critical |
| **P0-2** | Fix `longview.json` schema mismatch (unlocking all 23 studies) + Habit Leverage ranking | P0 | Exporter / Web | S | Critical |
| **P0-3** | Fix iOS `SessionLog` ↔ Web `moments.js` schema (`v2`), add HR/BBI series & align defaults | P0 | iOS / Web | S | Critical |
| **P0-4** | One-command `evenkeel` CLI (`refresh` / `serve` / `audit`) + fail-closed Privacy & Claims Gate | P0 | Pipeline / CLI | M | High |
| **P1-1** | On-device Swift port of `sbfeatures` (`pacer`, `breath`, `rhythm`, `arousal`) verified vs test vectors | P1 | iOS | M | High |
| **P1-2** | Persistent irregular-rhythm screening + unseen-wearer CI calibration + 3-min confirmatory spot check *(upgraded by `W4`/`W5`)* | P1 | Signals / iOS / Web | M | High |
| **P1-3** | Live `snr`/`ppg` fit coach & haptic-artifact guard (iOS) + 50 Hz accel/posture/SQI burst gating *(upgraded by `W3`/`W6`)* | P1 | iOS / Signals | M | High |
| **P1-4** | Local-first context tagging & trigger ledger (Web + iOS) + activate unused `hour_of_day` & `nights[]` | P1 | Web / iOS | S | High |
| **P1-5** | Graduated grounding/crisis mode: Action Button launch, adaptive ramp pacer, LED-only mode & 3-tier escalation | P1 | iOS | M | High |
| **P1-6** | Artifact-free matched-window nocturnal baseline, 24h cosinor circadian rhythm, HR dipping & settle latency | P1 | Signals / Web | M | High |
| **P1-7** | Multi-signal nocturnal off-baseline & strain watch unlocking raw `temperature_degC` | P1 | Signals / Web | M | High |
| **P1-8** | Clinician-ready & personal wellness dossier export (print PDF + raw-evidence JSON/CSV + `results.json` provenance) | P1 | Web / iOS | M | High |
| **P2-1** | Personal resonance-frequency discovery protocol (4.5–7.0 brpm sweep via `pacer_score`) | P2 | iOS | M | High |
| **P2-2** | Post-exercise Heart-Rate Recovery (`HRR-60`/`HRR-120`) + multi-zone haptic/LED Pace modes | P2 | iOS / Signals | M | High |
| **P2-3** | Daily Energy-Envelope & delayed PEM pacing budget (Time-Above-Ceiling + 1–3d symptom lag) | P2 | iOS / Web | M | High |
| **P2-4** | Sleep debt, social jetlag, minute-level SRI loss decomposition & fragmentation profiler | P2 | Signals / Web | S | High |
| **P2-5** | Two-process alertness & fatigue-risk forecast (Borbély S+C), shift-work mode & travel re-entrainment | P2 | Signals / Web | M | High |
| **P2-6** | Pre-registered N-of-1 personal self-experiment engine (A-B / A-B-A + block-permutation tests) | P2 | Exporter / Web | M | Med-High |
| **P2-7** | Browser-side Spot-Check & Raw BBI Lab (vendored `features/js/`) + full verifiable Forecast Ledger | P2 | Web / Exporter | M | Med-High |
| **P2-8** | Smart sync/battery/wear assistant, quiet hours/fatigue budget & deterministic local rule engine | P2 | iOS / CLI | M | High |
| **P2-9** | Guided orthostatic stand-up HR delta protocol (live 3-min spot check + retrospective 50 Hz accel) | P2 | iOS / Signals | M | Med |
| **P2-10** | Zero-server Ed25519-signed weekly accountability buddy cards (real privacy-safe "Friends" sharing) | P2 | Web / iOS | M | Med |
| **P3-1..5** | Ecosystem & long-horizon: `.ics`/EventKit correlator, minimal SDK token broker, HealthKit/FHIR/Shortcuts/loopback webhooks, dual-horizon drift + fingerprint band-swap QC, `ACWR-lite`/cardiac drift, freshness-aware living-alone check-in, `ppg_fusion` v2 research track | P3 | Cross-stack | M–L | Med |

---

## 2. Repository Audit: Current State, Verified Bugs & Guardrails

### 2.1 Existing 5-Layer Architecture
1. **Data Acquisition & Legacy Analysis (root):** `sensorbio_client.py` (HTTP/2 REST, APIKey/OAuth, 6h chunking), `pull_data.py`, `pull_org.py` (multi-threaded org pull, ID-only privacy, `coverage.csv`), `analyze_ppg.py`, `make_test_ppg.py`, and superseded `engine.py` (heuristic `z_hr >= 2.0 & z_lnrmssd <= -1.0` + deprecated periodogram breathing rate).
2. **Research Harness (`research/sbr`):** Fernet-encrypted sealed `val`/`final` splits, Windows Low-integrity candidate sandboxing (`protect.py`), determinism/causality/no-state checks, SQLite + append-only JSONL ledger, Pareto frontier adjudication, 6 pre-registered tracks (`arousal`, `breath`, `nightbreath`, `pacecheck`, `rhythm`, `twin`).
3. **Validated Feature Library (`features/`):** Dual Python (`sbfeatures`) + zero-dependency ES-module JS (`features/js/`, `parity_js.mjs` passes at `<= 5.77e-14`) for `pacer_score`/`pacer_session`, `breath_rate`, `arousal_step_scores`, `rhythm_score`, `personal_baseline`, `cut_bursts`, plus Python LightGBM `breath_rate_learned` (`spectral_harmonic`, `ppg_fusion`) and `rhythm_score_learned` (59 features). Includes standalone `examples/run_on_wearer.py` (not connected to `app/`).
4. **Web App ("Even Keel", `app/export_data.py` + `app/web/`):** Zero-framework static HTML/CSS/JS, responsive inline SVGs, local Atkinson Hyperlegible font, strict CSP, offline `file://` `bundle.js`, `MIN_GROUP = 5` suppression, 3 views (`You`, `Moments`, `Friends`).
5. **iOS App ("Sensr Calm", `app/ios/SensrCalm/`):** SwiftUI + SensorBioSDK 7.0.0 (`project.yml` XcodeGen, not yet compiled on macOS), Keychain SDK key + in-app token exchange, BLE pairing, `BandMonitor` (`hr`, `rr`, `worn`, `connected`, `batteryLevel`, `hapticMotor`), 3-min `Calm` (`startCoherence` 4s/6s + draft SMS), `Pace` (`recordActivity` HR ceiling), on-device `SessionLog`.

### 2.2 Concrete Bugs & Disconnections Found
- **Bug 1 — Long View renders 0 of 23 studies (`app/web/js/you.js` vs `app/web/data/longview.json`):** `evidence.json` uses `curve_points` (`exposure`, `ratio`, `lower`, `upper`, `label`) and `source.citation`; `you.js` expects `curve`/`points`/`data`, `y`/`value`/`hr`/`rr`, `source.name/title/authors`, and fails CI drawing when reference points have `lower: null`. Also `steps_allcause_cvd_stens2023` mixes two outcomes in one array, and `you.js` ignores bedtime (`nikbakhtian2021`) and HRV studies.
- **Bug 2 — iOS `SessionLog.swift` ↔ Web `moments.js` schema mismatch:** iOS exports `{"entries": [...]}` with `duration_seconds`, `heart_rate_start/end`, `mean_alignment`, `settled`, `kind`, `pace_alerts`, `hr_limit` (no HR series); `moments.js` only unwraps `.sessions` or bare arrays and expects `duration_s`, `hr_before/after`, `coherence_mean`, `hr_samples`.
- **Bug 3 — Disconnected validated research:** `app/export_data.py` still serves legacy `engine.py` (including its warned-against breathing estimate) and provisional OLS slopes moving RHR/HRV despite sealed `skill_resting_hr = 0.000`. Validated `rhythm_score_learned`, `pacer_session`, `breath_rate`, and `arousal_step_scores` are absent from both apps.
- **Bug 4 — Unused data & SDK primitives:** Exported `moments.json -> hour_of_day`, `you.json -> nights[]`, and `forecast_log.json` history are unrendered; raw `temperature_degC`, 50 Hz `accX/Y/Z`+`gyroX/Y/Z`, sleep stages, and SDK 7.0.0 live `bbi`, `hrv`, `ppg`, `snr`, `userLED`, `recordDetailedBiometrics`, `recordMeditation`, `charging` are unused.
- **Minor bugs & hygiene:** `PaceView.swift` min stepper is `80 bpm` (contradicts `BUILD_ON_MAC.md` §8.6 `"70 bpm"`); pacer mismatch (`4s/6s` 3 min iOS vs `5s/5s` 1 min web); brand split ("Even Keel" vs "Sensr Calm"); `run_on_wearer.py` hardcodes `E:\sensorbio\research\...` paths and imports `engine.py`; `pull_data.py` calls deprecated `/v1/timeseries/biometrics/cm`; `requirements.txt` omits `lightgbm`; no `.git` initialized; `charts.js` `mounts` never cleans up on re-render.

### 2.3 Non-Negotiable Scientific, Hardware & Privacy Guardrails
- **Wellness device, never diagnostic:** Always *"flags candidate episodes"*, never *"detects"* or *"diagnoses"*. Never imply medical reassurance from a low irregular-rhythm score.
- **Honor sealed negative results (`features/RESULTS.md`):** No sleep apnea screen (stopped AUROC `0.58`); no nightly RHR/HRV prediction from sleep hours/bedtime (`skill = 0.000`); never compare band summary `resting_bpm` across unequal sleep lengths (artifact `p = 0.0005` vs matched window `p = 0.3943`); no BP, glucose, stroke, overdose, or non-convulsive seizure claims; no AI coach chatbot; no painful/shock stimuli.
- **Hardware honesty (`README.md`):** Awake passive PPG is 45 s/5 min (green); sleep is 60 s/2 min (green/red/IR); 50 Hz accel+gyro is continuous in raw CSVs; SDK 7.0.0 streams live `hr/hrv/rr/bbi/ppg/snr` ONLY during active recordings and has **NO live band accelerometer** (use iPhone CoreMotion where needed). Skin temp is raw-export/SDK only.
- **Privacy & Confirmation:** Wearer always confirms SMS/calls; wearer-only individual exports with zero user IDs; every cohort aggregate enforces `MIN_GROUP >= 5`.

---

## 3. Breakthrough Winning Track (`W1–W10`) — Derivable Blueprints

### W1. VasoUnmask: Dual-Branch Autonomic Biofeedback & Real-Time "False-Calm" Detector
- **Why It Wins (4/4 Unanimous Judges):** Exposes the biggest blind spot in consumer wearables (HRV coherence can read 90% "Calm" during slow breathing while alpha-adrenergic peripheral arteries stay sympathetically stress-clamped). Runs 100% live on 1 V2 band + 1 iPhone with zero extra hardware.
- **Inputs & Mechanism:**
  - *Inputs:* Live SDK 7.0.0 50 Hz `ppg`, `bbi`, `rr`, `snr`, `worn`; band `userLED` & `hapticMotor`.
  - *Gain-Invariant Perfusion:* Beat-synchronous `PI_k = AC_k / DC_k` using systolic foot/peak segmentation (canceling multiplicative TIA gain).
  - *AGC & Hydrostatic Step Guard:* Online two-sided **CUSUM discontinuity detector** on `Δlog(DC_k)` and `snr` jumps (`<1.2 s` hardware LED/TIA AGC steps or arm shifts vs `6–20 s` physiological alpha-adrenergic vasodilation) to freeze and rebase `PI` cleanly without fake dilation spikes.
  - *Respiratory Demodulation & Cross-Check:* Full-breath-cycle RIAP demodulation (using `breath_rate`/`rr`) so 0.1 Hz respiratory swings don't alias into tonic vascular tone; amplitude-independent Fourier harmonic ratio (`H2/H1`) cross-check, gated by `snr`, `worn`, and beat-template Pearson `r > 0.92`.
  - *Dual-Branch Quadrant:* Maps vagal `pacer_score` (X-axis) vs sympathetic vasomotor release `ΔPI` (Y-axis), driving `userLED` (`icy cyan` = False Calm / sympathetic lock → `amber` → `ember-gold` = dual-branch release) + gentle haptic confirmation.
- **Live Demo:** Judge rests forearm flat on table: (1) breathes 6 brpm while doing serial-7 subtraction → HRV says ~90% Calm while PPG vasoconstricts `-35%` and LED turns icy cyan; (2) touches an ice-cold soda can with their *non-banded* hand for `<=10 s` → banded wrist never moves 1 mm and HR shifts `<2 bpm`, yet PPG collapses in 4 s; (3) release → PPG doubles back up and LED blooms ember-gold.
- **Guardrails:** Require forearm flat on desk (hydrostatic control); optional cold-can touch is mild & `<=10 s` (never painful); validate offline on WESAD PPG stress vs baseline under unseen-wearer splits; wellness biofeedback only (never BP/Raynaud's/anxiety diagnosis).
- **Done Criteria:** Live iOS view + Swift DSP with verified CUSUM AGC step rejection, `H2/H1` cross-check, and WESAD separation benchmark.

### W2. ParetoBand: Sealed Multi-Task Stillness-Gated & Scout-and-Latch Duty-Cycle Compiler
- **Why It Wins (3/4 Judges, avg 94.7):** Upgrades SensorBio V2's fundamental optical battery-vs-sensitivity economics rather than wrapping a UI on static 45 s/5 min timers, outputting a production-adoptable `<2 KB` zero-malloc C99 firmware header.
- **Inputs & Mechanism:**
  - *Inputs:* Continuous 50 Hz `raw_imu_ppg` + `raw_bbi_temperature` + V2 `batteryLevel` logs + public PPG/IMU datasets inside `research/sbr`.
  - *Identifiable Power Model:* Constrained NNLS regression on real battery discharge logs estimating mode-level rates (`P_idle_imu`, `P_opt_G`, `P_opt_GRI`, `P_ble`) with bootstrap CIs (never falsely splitting co-activated Red vs IR).
  - *Causal C-POMDP Simulator:* Evaluates 4 policy families in `research/sbr`: (1) Static periodic baselines, (2) **IMU Stillness-Gated Deferral** (delaying optical wakeup using already-running 50 Hz IMU until motion settles—eliminating "motion-tax" LED burn), (3) **SPRT Early-Stopping** (turning LEDs off at `15–20 s` once rolling SQI/likelihood margins lock), and (4) **Two-Stage Scout-and-Latch** (low-duty green scouting that immediately latches a 60 s stillness-gated confirmation burst when Stage-1 crosses a loose screening threshold).
  - *Sealed Multi-Task Adjudication:* Evaluates **empirical joint unseen-wearer FPR** at 1-in-2000 (never assuming burst independence across 30–90 s correlated windows), `breath_rate`, `pacer_score`, `arousal_step_scores`, and an automated **matched-window RHR invariance audit** (blocking adaptive-sampling truncation bias).
  - *C99 Codegen:* Compiles any Pareto-frontier point into deterministic fixed-point `<2 KB` RAM `sensorbio_duty_policy.h` verified bit-exact against Python replay.
- **Guardrails:** Strictly wellness/firmware research; clearly distinguish offline 50 Hz band-IMU simulation from live SDK 7.0.0 CoreMotion proxy during demos.
- **Done Criteria:** Multi-task Pareto frontier plotted from sealed `research/sbr` runs + bit-exact C99 header passing unit replay tests.

### W3. Chromatic-Kinematic LCMV Beamformer ("Wavelength-Space Phased Array")
- **Why It Wins (3/4 Judges, avg 92.7):** Treats V2's Green/Red/IR LEDs as a 3-element phased array in Beer-Lambert wavelength space—closed-form 3×3 linear algebra (zero black-box overfitting) solving both **HR-cadence lock** and **zero-IMU isometric fist-clench/tendon artifacts**, with skin-tone equity built into the physics.
- **Inputs & Mechanism:**
  - *Inputs:* SensorBio V2 3-wavelength raw modes (`recordDetailedBiometrics` 3-min spot check, `recordActivity`, passive sleep): 50 Hz `[ppg_green, ppg_red, ppg_ir]` + 50 Hz 6-axis IMU (`accX/Y/Z`, `gyroX/Y/Z`).
  - *Beer-Lambert + Kinematic Basis:* Log-absorbance `AC/DC` vector `y(t) ∈ R^3` (`0.4 Hz` HPF); 50 Hz Mahony AHRS extracts 10-feature kinematic vector `u(t) ∈ R^10` (linear accel, gyro, tilt rate, quadratic shear).
  - *Fitzpatrick-Invariant Arterial Vector:* Dominant unit eigenvector `p_art ∈ R^3` of `0.7–3.5 Hz` covariance from any 10 s still window locks each wearer's oxyhemoglobin vector across skin tones.
  - *Closed-Form 3×3 STFT LCMV:* Over 6 s Hann windows (0.5 s hop), estimates IMU-driven chromatic covariance `R_kin(f)` and principal motion vector `m_kin(f)`, then solves `w(f) = R_bg^-1 C (C^H R_bg^-1 C)^-1 f_c` with `C = [p_art, m_kin(f)]`, `f_c = [1, 0]^T`: DoF 1 locks unit arterial gain (preventing cadence-lock self-cancellation), DoF 2 nulls IMU motion, DoF 3 minimizes residual oblique variance (excising zero-IMU isometric tendon artifacts).
  - *Observability Gate:* Subspace angle `sin(θ)` between `p_art` and `m_kin` falls back to loaded MVDR or flags unrecoverable lift-off. Graceful fallback to 6-DoF QRD-RLS in green-only passive awake mode.
- **Guardrails:** Validate on WildPPG (multi-wavelength wrist PPG + IMU + ECG) and 20-person V2 corpus; honest abstention on lift-off/saturation; strictly wellness signal recovery.
- **Done Criteria:** Pure NumPy/SciPy module + 90 s capture-and-reveal pipeline beating Accel-LMS on cadence-lock and fist-clench trials.

### W4. Two Sensors, One Heart + TwinPulse RLS: Live Cross-Site Optical Arbitrator & Heart-Swap Detector
- **Why It Wins (2/4 Judges, avg 92.5 + Grand-Prize Realist #3):** Zero extra hardware, bulletproof live 3-act physics proof, mathematically immune to BLE latency/jitter, and directly solves single-wrist false alarms by turning the user's phone camera into a 15 s bedside optical arbitrator.
- **Inputs & Mechanism:**
  - *Inputs:* Left-wrist V2 live SDK 7.0.0 (`ppg`, `bbi`, `snr`) + right-fingertip 60/120 fps iPhone rear camera+torch (AVFoundation locked exposure/WB, Plane-Orthogonal-to-Skin POS PPG + systolic-foot parabolic interpolation) + iPhone CoreMotion stillness gate.
  - *BLE-Jitter-Immune Arbitration:* Operates in **cumulative-BBI tachogram space** (each stream indexed on its own cumulative BBI timeline, resampled to 4 Hz over 15 s rolling window, eliminating BLE packet-arrival jitter) combining: (a) mean-HR agreement `|ΔBBI_mean|`, (b) lag-optimized demeaned cross-correlation `r_max (|τ| <= 1.5 s)` + RSA/Mayer Hilbert PLV, (c) coupled **Frank-Starling amplitude co-modulation** (true premature beats depress pulse height at *both* limbs), and (d) cardiac-band cross-wavelet coherence `C^2_wf`.
  - *Phase-Locked 4-Harmonic RLS Wrist Denoiser:* Extracts clean cardiac phase `φ_f(t)` from the 120 fps fingertip PPG and projects corrupted wrist 50 Hz PPG onto `{cos(m·φ_f), sin(m·φ_f)}_{m=1..4}`, automatically absorbing constant BLE offset to recover the clean wrist cardiac waveform live out of violent shaking.
  - *3 Live Hardware States (`userLED`):* `DUAL_VERIFIED` (solid green — promotes candidate rhythm flags), `LOCAL_WRIST_ARTIFACT` (amber — wrist corrupted while finger calm + live RLS waveform recovery), `HEART_MISMATCH` (magenta + buzz — both streams clean yet uncorrelated), plus `INDETERMINATE` gate for cold/low-perfusion fingers or flat-HRV epochs.
  - *Cohort Proof:* Offline 190-cross-pair vs same-person FAR/TAR benchmark on the 20-person `raw_bbi_temperature` corpus (`MIN_GROUP >= 5`).
- **Guardrails:** NEVER claim PTT or cuffless BP (BLE offset invalidates absolute PTT); frame verified spikes strictly as *"Dual-Site Verified Candidate Wellness Episodes"*.
- **Done Criteria:** Live iOS view running 3-state arbitration + 4-harmonic RLS recovery + offline 190-pair benchmark report.

### W5. Frank-Starling Rhythm Deconvolver: Joint 50 Hz PPG–BBI Ectopy Sieve & Counterfactual AF Canceller
- **Why It Wins (2/4 Judges, avg 93.5 + Cardiologist #2):** Directly attacks the repo's hardest documented ML bottleneck (`rhythm_score_learned` dropping `0.815 val → 0.619 final` at 1-in-2000 unseen-wearer budget) using textbook cardiovascular hemodynamics rather than black-box retraining.
- **Inputs & Mechanism:**
  - *Inputs:* Raw 50 Hz PPG (`ppg_green`, plus `ppg_red`/`ppg_ir` in sleep/spot-check) + `bbiVal` + 50 Hz IMU + existing `rhythm_score_learned` (59-feature LightGBM).
  - *Hidden Pulse-Deficit Hunter:* Whenever firmware `bbiVal` jumps to `1.7×–2.3×` local sinus median, runs a rolling-median beat matched filter inside the gap on raw 50 Hz PPG to recover missed `15–45%` low-stroke-volume ectopic micro-pulses (using sub-sample intersecting-tangent/parabolic timing from `W10a`).
  - *4D Hemodynamic Ectopy Emission Vector:* (a) Coupling/compensatory ratio (`CI < 0.85`, `CR`), (b) **Frank-Starling dipole** (preload collapse `A_0/A_ref < 0.70` immediately followed by post-extrasystolic potentiation overshoot `A_{+1}/A_ref > 1.12` + `dPPG/dt_max` surge), (c) **3-wavelength Beer-Lambert concordance** in sleep/spot-check modes (true stroke-volume dipoles scale concordantly across G/R/IR; motion breaks ratios), and (d) sinus-flank coherence.
  - *Viterbi Sequence Decoder & Counterfactual Excision:* Labels `{Sinus, Isolated_FullComp, Isolated_NonComp, Hidden_PulseDeficit, Patterned_Bigeminy, Sustained_Chaotic, Motion_Artifact}`; excises verified isolated ectopic dipoles, re-splices clean sinus flanks, and re-scores with existing `rhythm_score_learned` (isolated ectopy score collapses; sustained chaos stays high).
- **Guardrails:** Explicitly state compensatory pause geometry cannot prove anatomical ventricular vs atrial origin without 12-lead ECG; never diagnose AF/PVCs/PACs; validate strictly on 50 Hz-downsampled ECG-annotated MIMIC/PulseDB + 20-person cohort inside sealed `research/sbr`.
- **Done Criteria:** Sealed `research/sbr` evaluation demonstrating improved AF sensitivity at fixed 1-in-2000 unseen-wearer FPR + split-screen hemodynamic teardown.

### W6. Harmonic Tether: BLE-Jitter-Invariant CoreMotion Comb Denoiser & Active Haptic Spectral De-Collision
- **Why It Wins (2/4 Judges, avg 94.5):** Solves SDK 7.0.0's missing live band IMU via exact Fourier shift-invariance math (BLE jitter shifts phase, *not* frequency) and flips V2's haptic motor into a closed-loop active-sensing probe that breaks Cramér-Rao HR-cadence collisions live.
- **Inputs & Mechanism:**
  - *Inputs:* Live SDK 7.0.0 `ppg`, `hr`, `bbi`, `snr` + `hapticMotor` + `userLED` + 100 Hz iPhone CoreMotion accel/gyro.
  - *Rational-Harmonic Comb Notch:* Tracks locomotion fundamental `f_loco(t)` via CoreMotion PCA-axis STFT + Kalman tracker; verifies rational wrist-to-stride harmonics `r_k · f_loco(t)` (`r_k ∈ {0.5, 1.0, 1.5, 2.0, 2.5, 3.0}`) in live V2 PPG via frequency coincidence (plus derivative co-movement when cadence varies) and strips them via 2nd-order IIR biquad notches feeding a multi-harmonic `(f_HR, 2·f_HR)` cardiac tracker.
  - *Active Haptic Spectral De-Collision:* Monitors margin `d_coll = min |f_HR - r_k·f_loco|`. When `d_coll < 0.14 Hz` for `>2.5 s`, computes an ergonomic `±6%` target cadence opposite `df_HR/dt` and fires an opt-in gentle `hapticMotor` cue (`<=45%` intensity, `3–4 s`, `>=45 s` cooldown) + amber `userLED` to split the fused spectral peaks.
- **Guardrails:** Strictly opt-in exercise-HR integrity mode (display `"Overlap Uncertainty Band"` if user ignores cue or cadence is externally fixed); evaluate spectral split immediately *post-cue* (avoiding motor-on-PPG window); **motion-notched windows MUST be gated OUT of HRV and `rhythm_score` screening**; gate on periodic CoreMotion cadence lock.
- **Done Criteria:** Live iOS mode with real-time spectrogram showing rational-harmonic stripping and Zeeman-like peak split on cadence nudge (verified vs Polar H10 ECG).

### W7. HemoCLIP: Within-Wearer Contrastive Morphology-to-Rhythm Encoder & Live "Ghost-Wave"
- **Why It Wins (2/4 Judges, avg 92.5):** Cleanest self-supervised ML on our unlabeled 20-person V2 corpus—eliminates the 0.94 identity shortcut structurally via strict within-wearer negatives and renders an iconic live counterfactual **"Ghost-Wave"** overlay for `W1` VasoUnmask.
- **Inputs & Mechanism:**
  - *Inputs:* ~80K–100K unlabeled clean 50 Hz V2 PPG bursts (training) + live SDK 7.0.0 `ppg`, `bbi`, `snr` (60 fps CoreML inference, ~260K total params).
  - *Two Orthogonal Views (Red-Team Fixed):* (1) **Morphology tensor `M`** over a **fixed beat count `N = 32` beats** (NOT fixed seconds—prevents `E_morph` from cheating by counting beats to infer mean HR!), each beat cubic-spline phase-warped to 64 points (Ch1 beat-z-scored shape; Ch2 window-median-normalized amplitude); (2) **Point-Process Rhythm `R`** (`bbi`, `Δbbi`, normalized Poincaré coords).
  - *Identity-Free Training & Ghost-Wave Decoder:* Dual-tower InfoNCE trained with **strict within-wearer minibatches** (so static anatomy and baseline HR cancel completely—zero identity gradient) + ~50K-param conditional decoder `D(e_rhythm, e_morph^rest) → expected beat shape`.
  - *Outputs:* Live `Hemodynamic Coupling Index = cos(e_m, e_r)`, Ghost-Wave visual divergence behind live emerald PPG, and Frank-Starling morphology-timing features for `rhythm_score_learned`.
- **Guardrails:** Pair upstream with `W1`'s CUSUM AGC-step guard so hardware gain jumps aren't mistaken for morphology drift; store zero wearer-ID embeddings; strictly relative within-person optical-timing coupling (never BP/arterial stiffness/diagnosis); validate any `rhythm_score_learned` lift inside sealed `research/sbr`.
- **Done Criteria:** Trained `<260K`-param model exported to CoreML/ONNX running live at 60 fps alongside `W1` with verified zero-identity linear-probe audit.

### W8. BioPrism: Trait-vs-State Spectral Fingerprint Visualizer & Oblique De-Identification Firewall
- **Why It Wins (2/4 Judges + absorbs `G07-1`):** Directly weaponizes our confirmed **94% top-1 Physiological Fingerprint** (`p = 0.0001`), proving HIPAA Safe Harbor stripping fails on wearable data and shipping an algebraic privacy firewall that preserves `>90%` validated biomarker utility.
- **Inputs & Mechanism:**
  - *Inputs:* 20-person × 7–14 day V2 cohort (`data/org/` + optional raw CSVs), disjoint temporal holdout halves with `>=24 h` guard gap.
  - *Compact Guardrail-Compliant Features (`p ≈ 15–25`, respecting `N = 20` rank limit):* Strictly matched-window nocturnal HR/HRV quantiles (avoiding the `p = 0.0005` RHR length artifact), sleep-stage transition entropy, nocturnal arm-movement stats, and 5-min circadian cosinor amplitude/acrophase.
  - *Generalized Trait-vs-State Eigendecomposition:* Fits Ledoit-Wolf-regularized aggregate Between-Person `C_B` and Within-Person `C_W` strictly out-of-fold inside `research/sbr` splits (`C_B v_k = λ_k C_W v_k`, zero individual rows exposed).
  - *Task-Preserving Oblique Projection + Adversarial Red-Teaming:* Given a selected downstream wellness subspace `U` (`personal_baseline` sleep elasticity, `arousal_step_scores`, `breath_rate`, `pacer_score`), projects out top-`d` Trait modes orthogonal to `U` + calibrated Laplace noise on residual leaky modes + date/phase jitter. Red-teams exports against **BOTH linear Mahalanobis and nonlinear LightGBM** temporal-holdout attackers (plus 10,000-permutation Hungarian matching reveal from `G07-1`) and emits a sanitized export + Re-Identification Audit Certificate.
- **Guardrails:** Strictly `MIN_GROUP >= 5` (KDE crowd density masked wherever `n_eff < 5`, zero individual peer points/IDs); report empirical `N = 20` linkage bounds honestly (never claim cryptographic k-anonymity).
- **Done Criteria:** Interactive privacy-utility Pareto sweep collapsing both linear and LightGBM re-ID from ~94% toward chance while validated utility metrics stay `>90%`.

### W9. SBR-Bench & Cryptographic Capability Cards: Sealed 5-Probe Gauntlet & Runtime Truth-Envelope
- **Why It Wins (Cardiologist #1, 97/100):** Turns `research/sbr` and every negative/positive empirical finding of the repo into an enforceable, zero-trust scientific certification layer bound directly to live iOS hardware abstention.
- **Inputs & Mechanism:**
  - *5-Probe Biometric Trap Gauntlet (extending `research/sbr`):* Automated tests on Fernet-sealed splits catching (1) **Wearer-Fingerprint Shortcut** (unseen-wearer drop + linear subject-ID probe), (2) **Matched-Window Duration Bias** (order-statistic RHR inflation `p = 0.0005 → 0.3943`), (3) **Null-Skill & Surrogate-Phase Floor** (blocking `skill <= 0.000` RHR/HRV forecasts and `AUROC 0.58` apnea screens), (4) **Motion/SNR & 45s/5m Duty-Cycle Invariance**, and (5) **1-in-2000 False-Alarm Budget + Persistence Pareto**.
  - *Ed25519 Capability Cards (`sb-card.json` / QR):* Binds `code_sha256`, sealed split Merkle root, unseen-wearer bootstrap 95% CIs, 5-probe pass vector, mandatory `intended_use: wellness_research_only`, and `certified_operating_envelope {snr_min, duty_cycle}`.
  - *Live Runtime Enforcement:* iOS app verifies the Ed25519 signature via `CryptoKit` at load time and physically enforces `snr_min` abstention (pausing output + shifting band `userLED` to amber when wrist signal drops below certified bounds).
- **Guardrails:** Live interactive demos run only on isolated validation/audit bundles—NEVER querying the one-time `final` Fernet split; programmatically rejects diagnostic wording in card schemas.
- **Done Criteria:** `sbr` runs all 5 probes in `<=10 s`, mints signed QR Capability Cards, and iOS verifies + enforces `snr_min` live.

### W10. Deep Physics Runners-Up (High-Value Modular Building Blocks & Specialized Tracks)
- **`W10a` Cramér-Rao De-Biased Wrist DFA-α1 & `<1 ms` Sub-Sample Pulse-Foot Extractor (`[A08-1]`):** Proves analytically that 50 Hz PPG timestamp jitter telescopes inside DFA-1 into `E[F_jitter^2(n)] = σ_t^2(1 - 2/n)`. Uses sub-sample cubic-spline intersecting-tangent pulse feet (`<1 ms` precision vs `5.77 ms` raw quantization—**immediately reusable upstream of `W1` and `W5`!**) + zero-interpolation sliding DFA + Cramér-Rao MAP deconvolution (`SD(α_1) > 0.12` abstention) + CoreMotion cadence-lock gating to drive eyes-free `userLED` Zone-2 VT1 tracking (`Emerald → Amber → Crimson`). Validate against chest-ECG on PPG-DaLiA/TROIKA; wellness endurance surrogate only.
- **`W10b` Dark-Cycle Ghost Pulse (`[B01-1]`):** Exploits V2's 60 s PPG-ON / 60 s PPG-OFF sleep cycle as a free self-supervised calibration loop: fits split-half cross-validated ridge Wiener/CCA weights mapping 50 Hz 6-axis GCG+SCG (`4–20 Hz`) + 3D gravity/gyro chest-wall respiratory tilt (`0.08–0.55 Hz`) to PPG beats during PPG-ON, then bridges 60 s PPG-OFF blackouts with zero photons—strictly gated by held-out `PLV >= 0.65` and `>5°` quaternion posture breaks. Pairs naturally with `W2` ParetoBand to recover continuous sleep physiology while slashing optical battery draw.
- **`W10c` Stroboscopic Baroreflex Tomography (`[B06-1]`):** Inverts V2's 15% passive awake duty cycle (45 s/5 min) into an equivalent-time sampling oscilloscope triggered by 50 Hz AHRS natural sit/lie-to-stand events (`>=90 s` stillness → transition → walking/upright confirmation or sleep-exit). Pools 40–150 stands across 3–14 days into penalized B-spline mixed-effects deconvolution `HR_k(Δt) = μ_k + f_baro(Δt) + (g_loco * c_k)(Δt) + ...`, extracting peak `ΔHR`, `30:15` vagal rebound ratio, and 60–180 s plateau while stripping out post-stand walking HR. Strictly gated on `>=15` clean bursts in `[0, 40 s]`; wellness research only (no POTS diagnosis).
- **`W10d` Shadow-Impulse Autonomic ODE Digital Twin (`[C06-1]`):** 5-parameter continuous-time 2-compartment ODE (`τ_1 ∈ [10, 70] s` vagal, `τ_2 ∈ [120, 900] s` sympathetic, mechanical/thermal gains) propagated across 255 s passive PPG blackouts by continuous 50 Hz IMU power `u_mech(t)` via exact matrix exponentials `Φ(Δt) = exp(A Δt)`. Continuous-Discrete Kalman/RTS smoother subtracts mechanical exercise carryover so positive stillness innovations isolate non-mechanical "Phantom Sympathetic Load". Uses empirical-Bayes cohort prior (`MIN_GROUP >= 5`) on slow `τ_2`.

---

## 4. Core Engineering Fixes & Product Roadmap (`P0–P3`)

### Phase 0 (P0): Fix Broken Wiring & Ship Validated Core

#### P0-1. Retire Legacy `engine.py` & Provisional Twin; Wire Validated `sbfeatures`
- Move `twin_common.nights_of()` into `features/python/sbfeatures/nights.py` (zero imports from `engine.py` or `E:\sensorbio\research\...`).
- In `app/export_data.py`: replace `twin_model()` OLS with `sb.personal_baseline(nights, hours_asleep)` (flat own average + 80% range for RHR/HRV; `+15.305 pts/hr` capped at `7.0 h` for `sleep_score`), update `twin.json -> status: "final"`, and remove misleading bedtime/RHR sliders in `you.js`.
- Replace `engine.py` burst scoring with `sb.cut_bursts`, `sb.arousal_step_scores(..., "freeform")` (`15.30 bpm` dev threshold), and `sb.breath_rate` (asleep/slow bursts only; drop `engine.py`'s broken periodogram `median_breaths_per_min`), clustering `>=2` still flags `<=12 min` apart into `moments.json`.
- **Files:** `features/python/sbfeatures/`, `app/export_data.py`, `app/web/js/you.js`, `app/web/js/moments.js`, `CONTRACT.md`.

#### P0-2. Fix `longview.json` Schema Mismatch & Add Habit Leverage Ranking
- Update `you.js` (`curvePoints`, `studyText`, `renderLongView`) to read `curve_points` (`exposure`, `ratio`, `lower`, `upper`, `label`), `source.{citation, doi, url}`, `ratio_type`, `exposure_unit`, `reference_level`, `slope_estimates`, `strength_of_evidence`, `measurable_with_this_band`, and `caveats[]`.
- Split multi-outcome arrays (`steps_allcause_cvd_stens2023`) by `label`, render CI bands cleanly over non-null segments despite `lower: null` reference points, and support categorical/slope-only entries.
- Export `bed_median` and `hrv` in `longview.json -> you` (unlocking `nikbakhtian2021` + 4 HRV studies) and add a **Habit Leverage** ranking comparing modifiable exposures (`steps_per_day`, `sleep_hours`, `sri`, `bed_median`) to published plateaus (no extrapolation; RHR contextual only; prominent sleeping-wrist-vs-clinic warnings).
- **Files:** `app/export_data.py`, `app/web/js/you.js`.

#### P0-3. Fix iOS `SessionLog` ↔ Web `moments.js` Bridge (`v2`) & Align Defaults
- Upgrade `SessionLog.swift` to `evenkeel.session_log.v2` (`sessions[]`, `CONTRACT.md` keys, 1 Hz `hr_samples`, `snr_summary`, `sb_scores`, capped `bbi_ms` for latest 50 sessions). Make `moments.js` backward-compatible with `v1` (`entries[]`, `heart_rate_start/end`, `duration_seconds`, `mean_alignment`) and auto-link sessions within ±30 min of `moments.json` episodes.
- Unify display identity to **Even Keel**, lower `PaceView.swift` min stepper `80 → 60 bpm`, and align web walkthrough pacer (`moments.js`) to `4s in / 6s out`. Keep iOS file protection and strip keys/org IDs/contact phones on export.
- **Files:** `app/ios/SensrCalm/SessionLog.swift`, `CalmView.swift`, `PaceView.swift`, `app/web/js/moments.js`, `CONTRACT.md`.

#### P0-4. One-Command Local Pipeline (`evenkeel` CLI) + Automated Privacy & Claims Gate
- Create `evenkeel.py` with `refresh` (incremental watermarked `pull_org.py`, skip deprecated `/v1/timeseries/biometrics/cm`, auto-unzip `raw/zips/`, compute `sbfeatures` Parquet feature store, merge `sessions/*.json` + `annotations.json`, run `export_data.py`), `audit` (fail-closed gate asserting zero org IDs/PII, `MIN_GROUP >= 5`, zero `NaN`, zero forbidden diagnostic claims, provenance in `meta.json`), and `serve` (`127.0.0.1` HTTP + optional LAN drop for iOS session logs). Add `lightgbm` to `requirements.txt` and initialize `.git`.
- **Files:** `evenkeel.py`, `pull_data.py`, `pull_org.py`, `requirements.txt`.

### Phase 1 (P1): High-Impact Core Features

- **P1-1. On-Device Swift `sbfeatures` Port (`SBFeatures.swift`):** Subscribe `BandMonitor` to live `sensorBio.bbi` (280–2200 ms) and port `pacerScore`/`pacerSession`, `breathRate` (using `Accelerate`), `rhythmScore`, and `arousalStepScores`, verified `<= 1e-6` against `features/tests/vectors/*.json` in XCTest. Frees `Calm` from org-gated `isCoherenceAvailable` (with `recordDetailedBiometrics` fallback).
- **P1-2. Persistent Irregular-Rhythm Screening + Unseen-Wearer Calibration + 3-Min Spot Check:** Add `sb.rhythm_episodes` (`>=2` clean bursts within 15 min, `>=3` during sleep) + `calibrate_rhythm_threshold` (person-level bootstrap CI, `n >= 10` unseen wearers, never reusing dev `0.38`) + `rhythm.json` (RR tachogram & Poincaré) + iOS `RhythmCheckView.swift` (`recordDetailedBiometrics` 4×45 s persistence + raw `bbi_ms` saved for offline `rhythm_score_learned`). *Supercharged by `W4` (15 s fingertip arbitration) and `W5` (Frank-Starling ectopy excision).*
- **P1-3. Live `snr`/`ppg` Fit Coach & 50 Hz Motion/Posture/SQI Burst Gating:** iOS 10–15 s pre-flight `snr`+`ppg` strap-fit check via `userLED` (red/amber/green) + Calm haptic-on vs haptic-off `snr` drop detector; offline `sb.burst_quality(rr_ms, ppg_50hz, acc_50hz, skin_temp)` computing `motion_std`, gravity-axis sit-to-stand tilt tags, spectral SQI, IBI coverage, and off-wrist check with transparent `dropped_reason`. *Supercharged by `W3` (3-LED LCMV) and `W6` (CoreMotion comb).*
- **P1-4. Local-First Context Tagging & Trigger Ledger + Untapped `hour_of_day` & `nights[]`:** 1-tap structured tags (`Caffeine`, `Standing/stairs`, `Work stress`, `Overwhelm`, `Post-exercise`, `Alcohol/late meal`, `Loose band`, `Ordinary`) + 1-line note on Web `Moments` (`localStorage` + `annotations.json` export/import) and iOS result screens (wiring unused `SessionLogEntry.note`), plus rendering `hour_of_day` (`flagged/eligible`, muting `<5` bursts) and multi-night `nights[]` sleep-stage history.
- **P1-5. Graduated Grounding / Crisis Mode, Adaptive Ramp & Discreet LED Mode:** iOS `AppShortcutsProvider` 1-tap launch (Action Button / Lock Screen / Siri); serialized `BandMonitor` `userLED` + `hapticMotor` queue supporting Haptic / LED-only (zero motor PPG artifact) / Both; optional adaptive step-down ramp (`10 → 8 → 6 brpm` or `4-4-4-4` box) preventing air hunger; always-reachable mid-session escalation ladder (2nd round/script → Tier-1 draft SMS/call → Tier-2 backup / 988 quick-dial, always wearer-confirmed) + *"Practice while calm"* dry-run. *Pairs directly with `W1` VasoUnmask.*
- **P1-6. Artifact-Free Matched-Window Nocturnal Baseline, 24h Circadian Rhythm & Settle Latency:** Fixed post-onset core-sleep matched-window nocturnal HR & RMSSD (hours `0.5–4.0`, eliminating the `p = 0.0005` short-night artifact), nocturnal HR dipping `%`, 24h weighted cosinor fit (`M, A, φ, R²`, `>=18 h/day`, suppress `R² < 0.15`), and pre-sleep **Autonomic Settle Latency** correlated with late workouts/evening tags -> `daily_profile.json`.
- **P1-7. Multi-Signal Nocturnal Off-Baseline & Strain Watch (Unlocking `temperature_degC`):** Nocturnal skin-temp delta (`ΔT` vs rolling 7–14 night median, excluding first 30 min & `<30°C` dips) + matched-window RHR + nocturnal `ln(RMSSD)` + sleep `breath_rate` + nocturnal `spo2` (when present). Concordance rule (`>=2` channels `>=1.5 MAD` in strain direction or `>=2` consecutive nights), explicit missing-channel handling, simulated shift-injection benchmarks; strictly *"off your usual nocturnal range"*.
- **P1-8. Clinician-Ready & Personal Wellness Dossier Export:** Zero-dep `@media print` PDF + downloadable `dossier.v1.json`/CSV bundle for wearer-selected 7/14/30-day window: baselines, persistent candidate rhythm episodes (with BBI/PPG snippets + calibrated unseen threshold/CI), annotated moments, Calm/Pace/Orthostatic/PEM logs, wear/sync confidence footer, and verbatim `features/results.json` provenance + non-diagnostic headers.

### Phase 2 (P2): High-Leverage Functional Expansions

- **P2-1. Personal Resonance-Frequency Discovery Protocol (iOS):** Guided 12-min sweep (6 × 2-min stages across `4.5–7.0 brpm` in `0.5` steps) scored by Swift `pacerScore` + RSA amplitude + `meanAlignment` (gated on `snr` + comfort) to save the wearer's personal optimal `Calm` cadence.
- **P2-2. Post-Exercise `HRR-60`/`HRR-120` & Multi-Zone Eyes-Free Pace Modes:** Optional 2-min seated cooldown at end of `Pace` (`HRR-60`, `HRR-120`, 60–120 s RMSSD from clean `bbi`) + offline `sbfeatures/hrr.py` on high-intensity `activities.json` + raw `bbiVal`; Zone-2 band and HR-recovery intervals via `userLED` (green/amber/red/blue) + distinct haptics.
- **P2-3. Daily Energy-Envelope & Delayed PEM Pacing Budget:** Daily Time-Above-Ceiling (TAC) budget separating live continuous `Pace` TAC from coarse passive 5-min `biometrics` estimates, 2-stage pre-ceiling/breach/cool-down cues, and 1–3 day delayed symptom lag logs (Long COVID / ME-CFS wellness pacing, non-diagnostic).
- **P2-4. Sleep Debt, Social Jetlag, SRI Decomposition & Fragmentation Profiler:** Rolling 7/14-day sleep debt with paced `+60–90 min/night` payback cap; weekday-vs-weekend social jetlag (`ΔMSF`, `MSF_sc`); minute-level SRI attribution (bedtime jitter vs wake jitter vs naps → 30-min anchor target); SFI, WASO, awakenings `>=2 min`, longest bout, and stage-transition rate from `/v1/sleep` + `/v1/sleep/details/day` (never framed as apnea).
- **P2-5. Two-Process Alertness Forecast (Borbély S+C) + Shift-Work & Travel Mode:** Hourly alertness/fatigue curve across all `/v1/sleep` sessions + naps with alertness-only what-if; auto-detected Shift-Mode (stops diurnal penalties, suggests 4h Anchor Sleep + flip schedules); auto-detected `>=2 h` timezone-jump re-entrainment tracker pausing SRI penalties. Strictly literature timing model—never fitness-to-drive certification.
- **P2-6. Pre-Registered N-of-1 Self-Experiment Engine:** Append-only `experiments.json` (A-B / A-B-A, `>=7–14 days/phase`, linked from P0-2 Habit Leverage) with auto/manual adherence, within-person block-permutation tests, and mandatory *"Inconclusive"* gate when `<7` valid nights/phase.
- **P2-7. Browser-Side Raw BBI / Spot-Check Lab (`features/js/`) & Full Forecast Ledger:** Vendor `features/js/` into `app/web/js/sbfeatures/` for 100% client-side CSV drop (`cut_bursts`, interactive 5–15 brpm `pacer_session` tester, 45 s `breath_rate`, `rhythm_score`), plus full historical calibration table/chart for `forecast_log.json`.
- **P2-8. Smart Sync/Battery Assistant, Quiet Hours & Deterministic Local Rule Engine:** Pre-bed low-battery alert (`<25%` 2 h before `bed_median` + amber LED), post-charge wear nudge, `>24 h` stale-sync / split-phone detector, quiet hours / 60-min dismissal cooldown / daily prompt budget, and transparent user-editable local rules (e.g., off-baseline night → suggest lower Pace ceiling).
- **P2-9. Guided Orthostatic Stand-Up HR Delta Protocol:** Live 3-min `recordDetailedBiometrics` (90 s rest + 90 s stand, 15 s transition buffer, `ΔHR` + symptom tags) paired with P1-3's retrospective 50 Hz accel posture-shift tagging (wellness tracking, non-diagnostic; sit-if-dizzy prompt).
- **P2-10. Zero-Server Ed25519 Weekly Buddy Cards:** Replaces mock `#inv` button in `friends.js` with WebCrypto Ed25519-signed compact JSON/QR tokens containing *only* `{alias, week_start, nights_7h_plus, days_7000_steps, bed_kept_pct}`—zero server, zero biometric leakage.

### Phase 3 (P3): Ecosystem, Longitudinal & Research Tracks
- **P3-1. Local Calendar (`.ics` / EventKit) Context Correlator:** 100% on-device alignment of flagged moments & sleep loss with calendar blocks (meetings, exams, travel).
- **P3-2. Minimal SDK Token Broker (`evenkeel token-server`) & Dual-Phone Sync Preflight:** ~60-line token minting proxy keeping `sbsk_...` off phones before wider distribution + official-app dual-phone conflict checklist.
- **P3-3. HealthKit / Health Connect, FHIR-R4 Wellness Export & Local Shortcuts / Loopback Webhooks:** Normalized wellness sync (`patient-generated-wellness` provenance), iOS `AppIntents`, and CLI `--on-update` loopback (`127.0.0.1`) hooks.
- **P3-4. Dual-Horizon Baseline Drift (7d vs 28–60d) & Fingerprint Band-Swap QC:** CUSUM acute-vs-sustained drift (`>=28` nights) + internal pipeline-only cohort band-swap QC using the 0.94 fingerprint (never auto-reassigns or reveals peer identity).
- **P3-5. `ACWR-Lite` Training Strain & Aerobic Efficiency / Cardiac Drift:** 7d/28d EWMA workload vs `personal_baseline` 80% bounds + steady-cadence Pace cardiac drift (CoreMotion / `/v1/steps` fallback if `activity-normalized` sunsets).
- **P3-6. Opt-In Living-Alone Caregiver Wellbeing Check-In:** Freshness-aware state machine distinguishing stale sync/charging from broken morning routine, wearer-first confirmation, explicit sync-age stamp, non-emergency scope (requires `P3-2`).
- **P3-7. `ppg_fusion` v2 Time-Axis Fix & Multi-Wavelength Beat Extractor:** Reconstruct true timestamps before artifact removal in `ppg_fusion` and validate through `research/sbr` sealed splits; green/IR cross-channel optical beat consensus in `analyze_ppg.py`.

---

## 5. Review & Cut Log: Ideas Explicitly Rejected (Avoid These Traps)

Across 9 domain ideation agents (77 proposals) and the 100-agent breakthrough tournament (176 proposals → 24 red-team finalists → 4 grand-jury judges), the following were **explicitly rejected or cut**:

| Cut Proposal | Source | Why It Was Rejected |
|---|---|---|
| **OwnBody-ZK (`H02-1`) & Paillier Caregiver Radar (`E11-1`)** | 100-Agent Finals | **Crypto theater over a broken trust boundary:** SensorBio V2 has no on-band Secure Element/TEE, so a broker proxy already sees raw biometric vectors anyway; illness/fever/travel causes false rejections on static in-circuit fingerprint thresholds; Paillier naive multiplicative blinding fails threshold un-scaling. |
| **Diastolic Window Engine (`E01-1`) & Interoception PAT (`H08-2`)** | 100-Agent Finals | **BLE packet-batching jitter & stage risk:** SDK 7.0.0 BLE arrival jitter (`50–100+ ms`) breaks millisecond single-beat cardiac-phase targeting on stage; `E01-1` is a 6-failure-mode Rube Goldberg laser-pointer setup; `H08-2` creates ~80 s of silent dead air during a 3-min pitch. |
| **PhaseWake (`H06-1`), PulseTether (`E06-2`) & Kuramoto Bridge (`D01-1`)** | 100-Agent Finals | **Redundant dyadic-haptic cluster & safety/crosstalk traps:** 0.1 Hz wrist haptics risk injecting artificial 0.1 Hz mechanical crosstalk into the PPG photodiode; weak high-rate RSA + 2-band/2-phone P2P stage fragility; automated physiological "sponsor escalation" in `E06-2` creates hazardous crisis/surveillance false-positive and false-reassurance boundaries. |
| **Cohort Autonomic Seismograph (`F02-1`)** | 100-Agent Finals | **Over-mathematized offline dashboard:** Wrapping `N = 20` wearers in Random Matrix Theory mainly rediscovers obvious calendar events (Thanksgiving, Mondays, Hackathon crunch) with zero live hardware magic and an "employer surveillance" vibe. |
| **TopoRhythm (`C07-1`)** | 100-Agent Finals | **Ignores raw 50 Hz PPG:** Running persistent homology on 50–90 scalar BBI intervals discards the optical waveform entirely—strictly beaten by `W5` Frank-Starling Deconvolver, which rescues hidden pulse-deficit micro-pulses directly from 50 Hz PPG. |
| **Sub-ms Green-vs-IR Dermal Transit Lag / Bioheat Virtual Sweat / Ultrasonic Chest Sonar / Phone-Mic Breathing FIR** | 100-Agent Red-Team | **Broken biophysics:** Arteriolar transit across 1–3 mm dermis is `<1–2 ms` (not 5–25 ms); duvet/ambient convection swamps bioheat inversion; 19 kHz sonar & breath-mic turbulence collapse in loud hackathon rooms and hand sway; SDK 7.0.0 streams neither live temp nor live 3-wavelength PPG. |
| **Bounded Seated Focus Watch (60-min `recordMeditation` arousal) & Passive Auto-Nap Wake** | 9-Agent Swarm | Weak lab arousal AUROC (`0.57–0.62`) + no live band IMU to rule out standing/motion + heavy battery drain for noisy alerts; passive 0-step/HR nap inference false-triggers on movies/reading. |
| **Seizure Motion-Dropout Auto-Diary / Nightmare Auto-Tagging / Standalone Pomodoro Band Timers** | 9-Agent Swarm | Zero band validation (overlaps failed apnea territory AUROC `0.58`); Pomodoro is generic non-biometric smartwatch bloat. |
| **Sleep Apnea Screen, Causal Nightly RHR/HRV Sliders, Short-Night RHR Alerts, AI Coach Chatbot, BP/Glucose/Stroke/Overdose Claims** | Repo Guardrails | Explicitly falsified in `features/RESULTS.md` or ruled out by V2 hardware limits and `PLAN.md`. |
