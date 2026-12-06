# Feature Code Fuzz, Invariant & Timing Report (`webapp/js/sb/*.js`)

**Target:** `webapp/js/sb/{index,pacer,breath,arousal,rhythm,baseline,bursts,_num,_sig}.js` (untouched; read-only audit)  
**Runtime:** Node `v22.14.0` on Windows  
**Test files (zero dependencies, seeded):**
- `gemini/tests/run_all.mjs` — master runner (`node gemini/tests/run_all.mjs`)
- `gemini/tests/fuzz_properties.mjs` — 11,723 seeded property & hostile-input checks (worker-isolated with 1,500 ms hang timeout)
- `gemini/tests/invariants.mjs` — 180 behavioral, accuracy, determinism & non-mutation checks
- `gemini/tests/timing.mjs` — typical & 5,000-element timing benchmarks
- `gemini/tests/shrink_repro.mjs` — standalone verification of every minimal reproducer below
- `gemini/tests/_helpers.mjs`, `gemini/tests/_hang_worker.mjs` — PRNG, synthetic signal generators, worker harness

---

## Executive Summary

- **Realistic inputs (8,000+ checks): 0 crashes, 0 hangs, 0 non-finite outputs.**
  - **Determinism & non-mutation:** 22/22 checks passed across all 9 exported functions.
  - **`breath_rate` clean synthetic accuracy (6–20 breaths/min):** **100% passed** within ±1 breath/min across HRs from 40 to 90 bpm, 4 phases, and amplitudes 10–100 ms (76/76 checks).
  - **`pacer_score` selectivity:** **100% passed** — peak within ±0.5 bpm of true modulation rate across 5–18 bpm (30 s and 45 s windows), and low (`< THRESHOLD_5PCT_DEV` and `< 0.35 × truth`) at ±3 bpm away (including 15 s and 20 s windows at 6 bpm).
  - **`rhythm_score`:** AF-like irregular intervals beat steady sinus in **100/100** trials; exact HR scale invariance for normal scales; shuffled beat ordered RSA in **100/100** trials for amplitude ≥ 50 ms.
  - **`cut_bursts`:** **500/500** random unsorted unique streams preserved every beat without loss or duplication, with exact `> 30 s` burst separation.
  - **`personal_baseline`:** `lo80 < value < hi80` held on **200/200** realistic histories.
- **Hostile inputs & edge invariants: 16 distinct failure modes found** (13 real defects — including a **main-thread hang**, two **uncaught crashes**, a **`pacer_score > 1.0` false-positive blowup**, and **hallucinated `breath_rate` on constant arrays** — plus 3 documented/design limits).

---

## Failures, Minimal Reproducers & Suggested One-Line Fixes

### 1. `breath_rate` — Uncaught `TypeError` on `NaN`, non-numeric string, or leading `Infinity`
- **Where:** `webapp/js/sb/breath.js:19` (`if (span < 20) return null;`) -> `webapp/js/sb/_num.js:42`
- **Smallest repro:**
  ```js
  breath_rate([NaN, 800, 800, 800, 800, 800, 800, 800, 800])
  // also: breath_rate(["bad", 800, 800, 800, 800, 800, 800, 800, 800])
  // also: breath_rate([Infinity, 800, 800, 800, 800, 800, 800, 800, 800])
  ```
- **Observed:** Throws `TypeError: Cannot read properties of undefined (reading 'length')`.
- **Why:** `t = cumsum(rr) / 1000` runs before filtering `good`, so a single `NaN` poisons every subsequent timestamp (and `Infinity - Infinity` gives `NaN`). Then `span` is `NaN`; `NaN < 20` is `false`; `arange(NaN, NaN, 0.25)` returns a length-0 array; `lstsq(A, x)` crashes on `X[0].length`.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`breath.js:19`):**
  ```js
  if (!(span >= 20 && span <= 7200)) return null;
  ```

### 2. `breath_rate` — Main-thread HANG or `RangeError` OOM on a single `Infinity` or huge beat between clean beats
- **Where:** `webapp/js/sb/breath.js:9,19` -> `webapp/js/sb/_num.js:22`
- **Smallest repro (crash):**
  ```js
  breath_rate([800, Infinity, 800, 800, 800, 800, 800, 800, 800]) // RangeError: Invalid typed array length: Infinity
  breath_rate([800, 1e16, 800, 800, 800, 800, 800, 800, 800])     // RangeError: Array buffer allocation failed
  ```
- **Smallest repro (hang):**
  ```js
  breath_rate([800, 1e10, 800, 800, 800, 800, 800, 800, 800])     // HANG (>1500 ms; allocates 4e7-sample grid)
  ```
- **Observed:** Crashes with `RangeError` or hangs the JS event loop trying to allocate and detrend a multi-million-sample 4 Hz grid. (Relatedly, a large negative beat such as `-10000` between clean beats makes `tg` non-monotonic, violating `interp`'s increasing-`xp` precondition and skewing the rate.)
- **Why:** `cumsum(rr)` includes uncleaned out-of-range beats (`>= 2200` ms or `<= 280` ms) in the cumulative time axis before `good` drops them, so one corrupt interval inflates `span` arbitrarily.
- **Classification:** **Real defect** (DoS / browser tab freeze on a single corrupt interval).
- **Suggested one-line fix (`breath.js:19`):**
  ```js
  if (!(span >= 20 && span <= 7200)) return null;
  ```
  *(Same line as #1; also resolves #1 and #2 simultaneously without changing output on valid streams.)*

### 3. `breath_rate` — Hallucinated breathing rate on perfectly constant (zero-variance) intervals
- **Where:** `webapp/js/sb/breath.js:24`
- **Smallest repro:**
  ```js
  breath_rate(new Array(11).fill(2100)) // returns 4.8 (expected null)
  breath_rate(new Array(60).fill(900))  // returns 30  (expected null)
  ```
- **Observed:** Returns a finite breathing rate (`4.8`, `6.67`, `30.0`, etc.) on flat zero-modulation inputs.
- **Why:** Quadratic detrending via `lstsq` leaves `~1e-13` IEEE-754 rounding noise on a constant array; `countFeats` band-passes and counts zero-crossings and peaks of that `1e-13` floating-point noise.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`breath.js:24`):**
  ```js
  const d = x.map((v, i) => v - (A[i][0] * b[0] + A[i][1] * b[1] + A[i][2] * b[2])); return std(d) < 1e-6 ? null : d;
  ```

### 4. `pacer_score` / `_num.js:lstsq` — Rank-deficient design matrix blows up `R²`, producing `> 1.0` false positives and `< -1.0` scores
- **Where:** `webapp/js/sb/_num.js:62` (and `webapp/js/sb/pacer.js:14`)
- **Smallest repros:**
  ```js
  pacer_score([1e20, 1124, 947, 646, 768, 923, 866], 6) // returns  1.271925 (> 1.0; false-positive pass!)
  pacer_score([1e20, 1108, 809, 847, 950, 741, 1002], 6) // returns -3.639433 (< LOW = -1.0)
  pacer_score([800, 810, 820, 830, 840, 850], 0)         // returns -0.503425 (< theoretical floor -0.5)
  ```
- **Observed:** Returns values outside the mathematically possible range `[-0.5, 1.0]` (and below `LOW = -1.0`), including `> 1.0` which causes `pacer_window_passes` to return `true` on random noise.
- **Why:** Unlike `np.linalg.lstsq(..., rcond=None)`, `_num.js:lstsq` only checks exact `A[k][k] === 0`. When `X` is rank-deficient (e.g. a huge leading interval collapses all `t[i]` to the same float64, or `pacer_bpm = 0` makes `cos(0) === 1`), dividing by `~1e-16` roundoff noise explodes `beta`, yielding large negative `R² = 1 - rs / ss`.
- **Classification:** **Real defect** (JS-only divergence from NumPy `lstsq`).
- **Suggested one-line fix (`_num.js:62`):**
  ```js
  beta[k] = Math.abs(A[k][k]) < 1e-12 ? 0 : s / A[k][k];
  ```

### 5. `pacer_score` — Numeric string elements trigger string concatenation in `cumsum` and `mean`
- **Where:** `webapp/js/sb/pacer.js:18` (calls `_num.js:cumsum` L19 and `_num.js:mean` L9)
- **Smallest repro:**
  ```js
  pacer_score(["800", "850", "800", "750", "800", "850"], 6) // returns 0.5 (numeric array returns 0.134149)
  // On a 30s 6 bpm RSA burst of numeric strings: returns -1.0 (numeric array returns +0.766436)
  ```
- **Observed:** Silently produces completely wrong scores (`0.5` or `-1.0`).
- **Why:** `pacer_score` does not coerce `rr_ms` to numbers, so `s += a[i]` in `cumsum` and `mean` concatenates strings (`"0800850800750..."`), overflowing `t0` to `Infinity`.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`pacer.js:18`):**
  ```js
  rr_ms = Float64Array.from(rr_ms, Number);
  ```

### 6. `pacer_window_passes` / `pacer_session` — Unsupported `window_s` silently compares against `undefined`
- **Where:** `webapp/js/sb/pacer.js:31,37`
- **Smallest repro:**
  ```js
  pacer_window_passes(rsa30s, 6, 25) // returns false even when pacer_score is 0.7664
  ```
- **Observed:** Silently returns `false` (and `following: false` in `pacer_session`) for any `window_s` outside `{15, 20, 30, 45}`, whereas Python raises `KeyError`.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`pacer.js:31`):**
  ```js
  if (!(window_s in THRESHOLD_5PCT_DEV)) throw new RangeError("window_s must be 15, 20, 30 or 45");
  ```

### 7. `arousal_step_scores` (`"temporal"`) — Returns `NaN`, `Infinity`, or `-Infinity` on empty, zero-median, or `NaN` bursts
- **Where:** `webapp/js/sb/arousal.js:23`
- **Smallest repros:**
  ```js
  arousal_step_scores([0, 60], [[], [800]], null, "temporal")    // [0, NaN]
  arousal_step_scores([0, 60], [[NaN], [800]], null, "temporal") // [0, NaN]
  arousal_step_scores([0, 60], [[0], [800]], null, "temporal")   // [0, -Infinity]
  arousal_step_scores([0, 60], [[800], [0]], null, "temporal")   // [0, Infinity]
  ```
- **Observed:** Non-finite numbers leak out of `"temporal"` (while `"freeform"` sanitizes them to `0`).
- **Why:** Line 39 (`freeform`) has `Number.isFinite(s) ? s : 0`, but line 23 (`temporal`) omits the finiteness guard.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`arousal.js:23`):**
  ```js
  const s = pt !== null && t - pt >= 0 && t - pt <= MAX_GAP_S ? hr - ph : 0; out[i] = Number.isFinite(s) ? s : 0;
  ```

### 8. `arousal_step_scores` (`"freeform"`) — Chains across `NaN` timestamps and emits spurious step scores
- **Where:** `webapp/js/sb/arousal.js:35`
- **Smallest repro:**
  ```js
  arousal_step_scores([0, NaN], [[1000], [600]], null, "freeform") // returns [0, 40] (expected [0, 0])
  ```
- **Observed:** Chains the `NaN`-timestamped burst onto the earlier still burst (`100 - 60 = +40`) and appends it to `still`, also corrupting later valid bursts (`[0, NaN, 60]` -> `[0, 40, 40]` instead of `[0, 0, 60]`).
- **Why:** `tc - t[j] > CHAIN_S` evaluates `NaN > 720` (`false`), failing to break out of the chaining loop.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`arousal.js:35`):**
  ```js
  if (!(tc - t[j] >= 0 && tc - t[j] <= CHAIN_S) || chain.length >= REF_N) break;
  ```

### 9. `arousal_step_scores` / `arousal_flags` — Throws `TypeError` when `times_s.length > bursts_rr_ms.length`
- **Where:** `webapp/js/sb/arousal.js:16,22,29`
- **Smallest repro:**
  ```js
  arousal_step_scores([0, 60], [[800]], null, "temporal") // throws TypeError: undefined is not iterable
  ```
- **Observed:** Uncaught `TypeError` inside `median(undefined)`.
- **Classification:** **Real defect** (missing argument length validation).
- **Suggested one-line fix (`arousal.js:16`):**
  ```js
  if (times_s.length !== bursts_rr_ms.length) throw new RangeError("times_s and bursts_rr_ms must have equal length");
  ```

### 10. `personal_baseline` — `isNum` accepts `NaN`, `±Infinity`, and strings, returning `NaN`/`±Infinity` or silently treating `""` as `0`
- **Where:** `webapp/js/sb/baseline.js:11`
- **Smallest repros:**
  ```js
  personal_baseline([{ resting_hr: NaN }])                              // resting_hr: { value: NaN, lo80: NaN, hi80: NaN }
  personal_baseline([{ resting_hr: Infinity }])                         // resting_hr: { value: Infinity, lo80: Infinity, hi80: Infinity }
  personal_baseline([{ resting_hr: "bad" }])                            // resting_hr: { value: NaN, lo80: NaN, hi80: NaN }
  personal_baseline([{ resting_hr: "" }])                               // resting_hr.value = 0 (coerces "" to 0!)
  personal_baseline([{ sleep_score: 80, hours_asleep: 7 }], NaN)        // sleep_score: { value: NaN, lo80: NaN, hi80: NaN }
  personal_baseline([{ sleep_score: 80, hours_asleep: 7 }], -Infinity)  // sleep_score: { value: -Infinity, lo80: -Infinity, hi80: -Infinity }
  ```
- **Why:** `const isNum = v => v !== null && v !== undefined;` treats `NaN`, `±Infinity`, and strings as valid numbers; `"" - 0` evaluates to `0`, and `Math.min(NaN, 7)` returns `NaN`.
- **Classification:** **Real defect.**
- **Suggested one-line fix (`baseline.js:11`):**
  ```js
  const isNum = v => typeof v === "number" && Number.isFinite(v);
  ```

### 11. `personal_baseline` — Huge finite values (`>= 1e17` / `>= 1e200`) collapse `lo80 === value === hi80` or overflow variance to `±Infinity`
- **Where:** `webapp/js/sb/baseline.js:26,29`
- **Smallest repros:**
  ```js
  personal_baseline([{ resting_hr: 1e17 }])                             // lo80 === value === hi80 === 1e17
  personal_baseline([{ resting_hr: 1e200 }, { resting_hr: 2e200 }])     // lo80: -Infinity, hi80: Infinity
  ```
- **Why:** At `1e17`, float64 ULP (`16`) exceeds `p.q * s` (`4.06`), so `pt ± p.q * s === pt`. At `1e200`, `(y - mean) ** 2` overflows to `Infinity`.
- **Classification:** **Documented / IEEE-754 float64 limit** (inputs are 15+ orders of magnitude above physiological ranges; variance overflow can still be guarded).
- **Suggested one-line fix (`baseline.js:29`):**
  ```js
  return Number.isFinite(pt) && Number.isFinite(s) ? { value: pt, lo80: pt - p.q * s, hi80: pt + p.q * s } : { value: p.group_mean, lo80: p.group_mean - p.q * p.pooled, hi80: p.group_mean + p.q * p.pooled };
  ```

### 12. `personal_baseline` — Ranges do NOT universally widen with fewer nights
- **Where:** `webapp/js/sb/baseline.js:25–28`
- **Smallest repros:**
  ```js
  // (a) k=0 vs k=1 have identical widths (km = max(k-1, 0) = 0 for both):
  personal_baseline([], 7)                                              // resting_hr width = 8.119063
  personal_baseline([{ resting_hr: 50 }], 7)                            // resting_hr width = 8.119063
  // (b) When own SD > pooled SD (3.135), MORE nights produce a WIDER range:
  personal_baseline([{ resting_hr: 40 }, { resting_hr: 60 }], 7)        // resting_hr width = 19.615517 (> 8.119063!)
  // (c) sleep_score has k0 = 1e9, so width is constant (~14.902279) for k = 0, 1, 5, 20.
  ```
- **Observed:** For low-variance people (`own SD < pooled SD`), width narrows monotonically from `k=1` to `k=20` for `resting_hr` and `resting_hrv` (but stays tied at `k=0` vs `k=1`). For high-variance people (`own SD > pooled SD`), width **grows** with more nights. For `sleep_score`, `k0 = 1e9` pins width to the pooled SD regardless of `k`.
- **Classification:** **Documented design property of frozen model `twin-r1-simplest-2b9e4c3b`** (exact parity with `features/python/sbfeatures/baseline.py:31–32`: empirical-Bayes shrinkage of predictive SD toward pooled SD, without a `sqrt(1 + 1/k)` mean-uncertainty factor). UI copy should not claim ranges always narrow as nights accumulate.
- **Suggested one-line fix (only if narrowing-with-more-nights were desired; note: breaks frozen-model parity):**
  ```js
  const s = Math.sqrt(((p.k0 * p.pooled ** 2 + km * v) / (p.k0 + km)) * (1 + 1 / Math.max(k, 1)));
  ```

### 13. `cut_bursts` — Non-finite timestamps (`NaN`, `±Infinity`) or `NaN` `gap_s` break burst splitting and leak non-finite bounds
- **Where:** `webapp/js/sb/bursts.js:8–11,15`
- **Smallest repros:**
  ```js
  cut_bursts([0, NaN, 1000], [800, 810, 820])     // [{ t_start: 0, t_end: 1000, rr_ms: [800, 810, 820] }] (merges 1000s gap!)
  cut_bursts([0, Infinity], [800, 810])           // burst[1]: { t_start: Infinity, t_end: Infinity, rr_ms: [810] }
  cut_bursts([0], [NaN])                          // [{ t_start: 0, t_end: 0, rr_ms: [NaN] }]
  cut_bursts([0, 1000], [800, 810], NaN)          // [{ t_start: 0, t_end: 1000, rr_ms: [800, 810] }]
  ```
- **Why:** `NaN` breaks comparator transitivity in `pairs.sort(...)` and makes `pairs[i][0] - pairs[i - 1][0] > gap_s` evaluate to `false`, merging bursts across arbitrary gaps. Non-finite `rr_ms` values also pass straight through (note: finite out-of-range intervals like `<300` or `>2000` ms are intentionally unfiltered per `features/RESULTS.md`, but non-finite `NaN`/`Infinity` values corrupt downstream consumers).
- **Classification:** **Real defect** (for non-finite timestamps/intervals/`gap_s`); finite interval pass-through is a **documented limit** (`features/RESULTS.md`).
- **Suggested one-line fix (`bursts.js:8`):**
  ```js
  const tn = Number(t), rn = Number(rr_ms[i]); if (!Number.isFinite(tn) || !Number.isFinite(rn)) return;
  ```

### 14. `cut_bursts` — Mismatched `times_s` / `rr_ms` lengths invent `NaN` beats or silently drop beats
- **Where:** `webapp/js/sb/bursts.js:7`
- **Smallest repros:**
  ```js
  cut_bursts([0, 1], [800])      // [{ t_start: 0, t_end: 1, rr_ms: [800, NaN] }]  (invents NaN beat; diverges from Python zip)
  cut_bursts([0], [800, 810])    // [{ t_start: 0, t_end: 0, rr_ms: [800] }]        (silently drops 810)
  ```
- **Classification:** **Real defect.**
- **Suggested one-line fix (`bursts.js:6`):**
  ```js
  if (times_s.length !== rr_ms.length) throw new RangeError("times_s and rr_ms must have equal length");
  ```

### 15. `rhythm_score` / `_num.js:median` — Midpoint sum overflows to `Infinity` at `1e308`, breaking HR scale invariance
- **Where:** `webapp/js/sb/_num.js:6` (`(s[h - 1] + s[h]) / 2`)
- **Smallest repro:**
  ```js
  rhythm_score([1e308, 1e308, 5e307, 1e308]) // returns 0 (scaled [10, 10, 5, 10] returns 1.098612)
  ```
- **Why:** `(1e308 + 1e308)` overflows to `Infinity`, collapsing all `v / med` to `0`.
- **Classification:** **Real defect** (classic midpoint overflow).
- **Suggested one-line fix (`_num.js:6`):**
  ```js
  return n % 2 ? s[h] : s[h - 1] / 2 + s[h] / 2;
  ```

### 16. `rhythm_score` — Coarse 10% bin width lets shuffled small-amplitude RSA score ≤ steady; `NaN` skews histogram denominator
- **Where:** `webapp/js/sb/rhythm.js:8–20`
- **Smallest repro (shuffled ≤ steady):**
  ```js
  rhythm_score([800, 810, 800, 810, 800]) // steady:   0.693147 (ln 2)
  rhythm_score([800, 800, 800, 810, 810]) // shuffled: 0.000000
  ```
  Across 50 synthetic 45 s RSA trials at `mean = 800 ms`: shuffled scored lower than steady in 18/50 trials at `amp = 15 ms` and 12/50 trials at `amp = 30 ms` (0/50 at `amp >= 50 ms`).
- **Smallest repro (`NaN` histogram bug):**
  ```js
  rhythm_score([800, 1000, NaN, 800]) // sets cnt["NaN"] = NaN, divides 1 valid bin by n = 3 -> 0.3662 (instead of 0)
  ```
  *(Note also: `rhythm_score([])` and `rhythm_score([800])` return `0` in JS vs `NaN` in Python `rhythm.py`.)*
- **Why:** Each of the 12 bins spans `0.10` (10% of median = `80 ms` at 75 bpm). When all beat-to-beat differences lie within `±80 ms`, both ordered and shuffled differences land inside just the two middle bins `[-0.1, 0)` and `[0, 0.1)`, so entropy measures positive/negative balance rather than irregularity. Separately, `NaN` differences write `cnt[NaN] += 1` (ignored by `for..of`), leaving `sum(cnt) < n`.
- **Classification:** Coarse-bin saturation at small amplitude is a **documented limit** of the no-fit fallback (`features/RESULTS.md`: fallback / sanity check, threshold sits on ties); `NaN` corrupting `n` is a **real defect**.
- **Suggested one-line fix (`rhythm.js:12`, for the `NaN` histogram bug):**
  ```js
  if (!Number.isFinite(x[i]) || !Number.isFinite(x[i + 1])) continue;
  ```
  *(paired with summing `cnt` for `n`: `const n = cnt.reduce((a, b) => a + b, 0);`)*

---

## Timing Benchmarks

Measured with `performance.now()` on Node `v22.14.0` after warmup (`node gemini/tests/timing.mjs`):

| Function | Input | mean (ms) | p50 (ms) | p95 (ms) | max (ms) |
|---|---|---:|---:|---:|---:|
| `pacer_score` | 30 s burst (38 beats) | 0.039 | 0.032 | 0.062 | 0.241 |
| `pacer_window_passes` | 30 s burst (38 beats) | 0.033 | 0.031 | 0.035 | 0.142 |
| `pacer_session` | 6 × 30 s windows | 0.208 | 0.199 | 0.283 | 0.362 |
| `breath_rate` | 45 s burst (52 beats) | 0.803 | 0.770 | 0.917 | 1.172 |
| `arousal_step_scores` (temporal) | 24 bursts (~4 h) | 0.055 | 0.052 | 0.074 | 0.204 |
| `arousal_step_scores` (freeform) | 24 bursts (~4 h) | 0.126 | 0.123 | 0.138 | 0.315 |
| `arousal_flags` (freeform) | 24 bursts (~4 h) | 0.127 | 0.124 | 0.135 | 0.247 |
| `rhythm_score` | 45 s burst (52 beats) | 0.005 | 0.003 | 0.010 | 0.116 |
| `personal_baseline` | 30 nights history | 0.003 | 0.003 | 0.003 | 0.106 |
| `cut_bursts` | 1,000 beats (~16 bursts) | 0.380 | 0.360 | 0.482 | 1.582 |
| `pacer_score` [stress] | 5,000 beats | 4.197 | 4.074 | 5.258 | 5.482 |
| `breath_rate` [stress] | 5,000 beats | 17.054 | 16.917 | 17.790 | 17.790 |
| `rhythm_score` [stress] | 5,000 beats | 0.463 | 0.461 | 0.481 | 0.663 |
| `cut_bursts` [stress] | 5,000 beats | 2.315 | 2.208 | 3.012 | 3.021 |

All typical-input calls complete in **< 1 ms** (`breath_rate` is the heaviest at ~0.80 ms/burst because of Burg AR orders 4–20 + `hqr` root finding). Even 5,000-beat stress inputs finish in ≤ 17 ms — except for the `breath_rate` `cumsum`-span defect (#2), where a single `1e10` ms glitch hangs > 1,500 ms.
