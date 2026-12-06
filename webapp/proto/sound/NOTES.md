# Even Keel Sound Lab: Pacer Audio Synthesis Notes

Files in `webapp/proto/sound/` (Web Audio API only, zero audio files, zero downloads):
- `pacer-sound.js`: ES module exporting `createPacerSound(audioContext, options?)`, returning `{ setRate(bpm), start(), stop(), setVolume(0..1), mark(kind) }` (plus `setPreset`, `getPreset`, `getPresets`, `getState`, `getAnalyser`, `dispose`).
- `pacer-sound.html`: Self-contained audition page served at `http://127.0.0.1:8770/proto/sound/pacer-sound.html`.

---

## 1. Acoustic Design for Laptop Speakers in a Noisy Room

Small Windows laptop speakers impose two physical constraints:
1. **Steep bass roll-off below ~220 Hz.** Low breathing tones (100 to 160 Hz) vanish or rattle the chassis.
2. **Harshness above ~3.5 kHz.** High sines and unfiltered noise hiss sound piercing and startling at close range.

Every voice and cue in `pacer-sound.js` therefore feeds one shared **speaker-safe master bus**:

```
breath voice -> breathBus (1.0; ducks to 0.67 / -3.5 dB during verdict marks)
                                                                            \
mark voice   -> markBus (1.0) -----------------------------------------------+-> masterGain (v^1.8 * 0.55, 35 ms tau)
                                                                             -> speakerHPF (highpass, 170 Hz, Q = 0.7)
                                                                             -> speakerLPF (lowpass, 3600 Hz, Q = 0.7)
                                                                             -> softLimiter (-12 dB, knee 18 dB, 6:1, 6/140 ms)
                                                                             -> analyser (1024-pt FFT/scope tap)
                                                                             -> ctx.destination
```

**Why it never startles and stops cleanly:**
- **Strict user-gesture activation:** Constructing `createPacerSound(ctx)` never calls `ctx.resume()` or starts any oscillator. Audio runs only after `start()` or `mark()` is called from a user gesture. On `pacer-sound.html`, the `AudioContext` itself is not created until the first click.
- **Click-free envelopes and interruptions:** `start()` fades the voice rig from `0.0001` to `1.0` over **380 ms**. `stop()` anchors the exact current gain at `ctx.currentTime` (`cancelScheduledValues` + `setValueAtTime`), ramps smoothly to `0.0001` over **280 ms** and `0` at `+290 ms`, stops every oscillator and buffer source 20 ms later, and disconnects all nodes so nothing leaks. A monotonic `runToken` prevents stale `ctx.resume()` promises from spawning duplicate voices if `start()` and `stop()` are tapped quickly.
- **Perceptual low-volume taper:** Master gain uses `v^1.8 * 0.55` rather than linear gain, so the `15%` to `50%` range stays genuinely quiet and easy to trim in a noisy room.
- **Zero-drift phase clock:** Breath phase `ph` in `[0, 1)` comes directly from `AudioContext.currentTime`: `ph = frac(anchorPhase + (t - anchorTime) * bpm / 60)`. A 35 ms lookahead scheduler queues 40 ms `linearRampToValueAtTime` segments 140 ms ahead. Calling `setRate(bpm)` mid-breath snapshots `anchorPhase`, explicitly anchors every active `AudioParam` to its exact analytical value at `now`, and continues smoothly with zero phase jump or click.
- **C1-smooth inhale/exhale contour:** Every breath parameter uses both lung volume `s = 0.5 * (1 - cos(2*pi*ph))` (matching `breathe.js` exactly: `0` at start of inhale, `1` at turnaround, `0` at end of exhale) and airflow velocity `vel = sin(2*pi*ph)` (`+1` mid-inhale, `0` at turnarounds, `-1` mid-exhale). Inhale opens slightly brighter than exhale with zero discontinuity at the turnaround.
- **Seamless stereo pink noise:** Generated once into a 4-second stereo-decorrelated `AudioBuffer` (Paul Kellet 7-stage filter, 512-sample warmup, DC offset removed, normalized to `0.85`). An extra 80 ms continuation beyond the 4-second end is equal-power crossfaded into the first 80 ms, eliminating any loop seam click.

---

## 2. The Three Timbre Presets, and Which One to Ship

### Preset 1: **Warm Tide** (`"warm-tide"`) [SHIP THIS]
- **What it sounds like:** A calm vocal-like hum rising gently up a perfect fourth as you breathe in and settling back down as you breathe out, wrapped in a faint whisper of filtered air.
- **Exact synthesis:**
  - **Tone layer:** Three phase-locked sine oscillators at `f0` (gain `0.76`), `2*f0` (`0.16`, `-14 dB`), and `3*f0` (`0.014` resting, rising to `0.070` mid-inhale so inhale opens brighter than exhale).
  - **Pitch glide:** `f0` glides smoothly from **D4 (293.66 Hz)** at the bottom of exhale up a perfect fourth to **G4 (392.00 Hz)** at the peak of inhale (`f0 = 293.66 + 98.34 * s`).
  - **Warmth filter:** Lowpass (`Q = 0.65`) sweeping `700` to `1380 Hz`, shifted by `+160 * vel`.
  - **Breath air layer:** Seamless 4-second stereo pink noise through a bandpass filter (`Q = 1.6`, center `410 + 480 * s + 75 * vel` Hz), mixed ~16 dB below the tone.
  - **Amplitude contour:** `0.06 + 0.56 * s^0.85 + 0.05 * max(0, vel)`. Never drops to jarring dead silence between breaths, and peaks softly without sudden swells.
- **Why ship Warm Tide:**
  - **Reads cleanly through room noise at low laptop volume:** The fundamental (`294` to `392 Hz`) and 2nd harmonic (`587` to `784 Hz`) sit dead center in a laptop speaker's cleanest band and stay legible over HVAC rumble and conversation chatter.
  - **Unmistakable direction with eyes closed:** Pitch rises and timbre opens on inhale; pitch falls and timbre warms on exhale.
  - **Harmonic unity with verdicts:** Warm Tide rests on **D4**, so the **Following** chord (Dadd9) and **Not following** neutral tone (D4) resolve directly out of the breath's own home pitch.

### Preset 2: **Surf Hush** (`"surf-hush"`)
- **What it sounds like:** Gentle surf or wind through grass, completely pitchless.
- **Exact synthesis:**
  - Seamless 4-second pink noise split into two parallel bandpass formants:
    - **Body band:** `Q = 1.85`, sweeping `330` to `770 Hz` (`+55 * vel`), gain `0.08` to `0.87`.
    - **Air shimmer band:** `Q = 2.5`, sweeping `860` to `1820 Hz` (`+130 * vel`), gain `0.01` to `0.28`.
  - Summed through a warm peaking boost (`440 Hz`, `+3 dB`, `Q = 2.2`) and a `+12.5 dB` (`4.2x`) bandpass makeup gain so perceived loudness matches Warm Tide when switching presets live.
- **Why not default:** On headphones in a quiet room it is the most organic option, **but on laptop speakers in a noisy room at low volume, broadband filtered noise blends into ambient HVAC and crowd babble** and becomes hard to track. Keep it as an optional preset for headphone wearers who dislike tonal cues.

### Preset 3: **Wood & Glass** (`"wood-flute"`)
- **What it sounds like:** A mellow wooden recorder or glass harmonica breathing in and out, with a quiet open fifth blooming near the top of the inhale.
- **Exact synthesis:**
  - Primary **triangle** oscillator gliding a major third from **D4 (293.66 Hz)** to **F#4 (369.99 Hz)** (unified in D major and safely above laptop bass roll-off), modulated by a `3.6 Hz` sine LFO (`+/-0.45 Hz`, ~`+/-2.6 cents`) through a lowpass filter (`Q = 0.9`, `540` to `1420 Hz`, `+110 * vel`).
  - Companion sine oscillator a perfect fifth above (`1.4983 * f0`: **A4 440.00 Hz** to **C#5 554.37 Hz**), blooming gently (`0.008` to `0.146`) only near peak inhale.
- **Why not default:** Cuts through loud rooms slightly harder than Warm Tide, but the moving fifth feels more composed than neutral. Over six 30-second windows (3 minutes), Warm Tide's simpler fourth plus soft air bed is less fatiguing.

---

## 3. Event Cues (`mark(kind)`)

Every mark can fire either layered over the active breath loop (which dips by `-3.5 dB` during verdict marks so chords stay unmuddied) or solo when the pacer is stopped.

| `mark(kind)` | When it fires in `Breathe` | Exact synthesis | How it reads |
|---|---|---|---|
| `"window"` *(aliases: `"tick"`, `"30s"`, `"window_pass"`, `"step"`)* | Each time one of the six **30-second windows** closes | Two micro-layers: (1) Damped sine sweeping **880 Hz (A5) to 659.25 Hz (E5)** in 16 ms, 3 ms attack, 95 ms exponential decay (peak `0.30`). (2) Bandpass pink-noise wood-click (`1850 Hz`, `Q = 3.2`, 18 ms decay, peak `0.13`). | Quiet wooden marimba tap or mechanical watch escapement. Tactile, crisp, never breaks the breath. |
| `"following"` *(aliases: `"pass"`, `"yes"`, `"locked"`, `"verdict_following"`)* | When the session verdict **"Following"** lands (4+ of 6 windows in app thresholds; 3+ in standard spec) | Four-note rolled **Dadd9** chord: **D4 (293.66 Hz)**, **A4 (440.00 Hz)**, **E5 (659.25 Hz)**, **F#5 (739.99 Hz)** staggered at `0, 48, 98, 148 ms`. Each note is sine + 2nd harmonic (`-16 dB`), 40 ms soft attack, **1.85 s** exponential decay, through a shared lowpass sweeping `2100` to `900 Hz`. | Warm, open resolution directly from Warm Tide's D4 root. Rewarding without sounding like a game fanfare. |
| `"not_following"` *(aliases: `"not-following"`, `"fail"`, `"failure"`, `"miss"`, `"no"`, `"neutral"`)* | When the session ends **"Not following"** | Single steady tone on **D4 (293.66 Hz)** + faint octave (`587.33 Hz` at `-20 dB`) through a `920 Hz` lowpass filter; 45 ms attack, **680 ms** smooth decay, peak `0.19` (~8.5 dB quieter than Following in active RMS). | Completely non-punitive. No buzzer, no descending sad interval, no dissonance. Simply notes that the 3-minute session ended. |

---

## 4. Measured OfflineAudioContext Verification (Volume = 0.45, Rate = 6 bpm)

All presets and marks were rendered in headless Chromium via `OfflineAudioContext` (`24 kHz`, stereo) to verify levels, pitch tracking, loop continuity, and clean silence after stop:

| Signal | Active / Peak RMS (dBFS) | Peak Amp | Measured Pitch / ZCR | Clean Silence After Stop / Tail |
|---|---|---|---|---|
| **Warm Tide** (ship) | `-23.8 dBFS` peak inhale, `-41.4 dBFS` trough (`-27.8 dBFS` overall) | `0.112` | `295 Hz` trough to `391 Hz` peak (`343 Hz` mid) | `0.00000` (`-120 dBFS`) |
| **Surf Hush** | `-28.3 dBFS` peak inhale, `-47.0 dBFS` trough (`-32.4 dBFS` overall) | `0.155` | `488 Hz` trough to `1089 Hz` peak (`888 Hz` in / `663 Hz` out) | `0.00000` (`-120 dBFS`) |
| **Wood & Glass** | `-24.0 dBFS` peak inhale, `-40.6 dBFS` trough (`-28.0 dBFS` overall) | `0.111` | `295 Hz` trough to `370 Hz` peak (`332 Hz` mid) | `0.00000` (`-120 dBFS`) |
| **Window tick** | `-51.3 dBFS` (1.1 s window) | `0.049` | 95 ms woody impulse | `0.00000` |
| **Following (Dadd9)** | `-35.7 dBFS` (1.1 s window) | `0.086` | `570 Hz` chord centroid | `< -400 dBFS` |
| **Not following (D4)** | `-44.2 dBFS` (1.1 s window, `-8.5 dB` vs Following) | `0.042` | Steady D4 (`294 Hz`) | `0.00000` |

Loop-wrap continuity across `3.95` to `4.05 s` (where the 4-second pink-noise buffer wraps) showed zero spike (`maxJump` identical to surrounding smooth sine/filtered segments).

---

## 5. Recommendation for Tonight's Pitch: Mute by Default

**Ship Even Keel with pacer sound OFF (muted) by default, both on tonight's pitch laptop and in everyday wear.**

1. **Zero autoplay friction:** Browsers suspend `AudioContext` until a user gesture. Starting muted with a clear `Sound: Off` toggle next to the pacer guarantees the first tap that enables sound is a valid gesture.
2. **Protects the 3-minute pitch flow:** On a projector in a noisy judging room, unprompted audio fighting the presenter's voice breaks the cadence and forces fumbling for laptop volume keys.
3. **Deliberate "show, then hear" moment:** During Breathe, show the water pacer and heartbeat trace while speaking, then tap **Sound: On** for 8 to 10 seconds at ~45% volume (or trigger **Window tick** and **Following**) so judges hear **Warm Tide** intentionally, then tap **Off** for a clean 280 ms fade-out.
4. **Honest wellness posture:** Wearers often pace their breathing in an office, on transit, or beside someone sleeping. Opt-in sound respects the room.

---

## 6. Integration Notes for `webapp/js/screens/breathe.js`

When the director wires `pacer-sound.js` into Breathe:
- Create the `AudioContext` lazily only when the user enables the `Sound` toggle (never on screen render).
- Call `sound.setRate(S.rate)` whenever the rate radio (`5`, `6`, `10` bpm) changes.
- Call `sound.start()` only when `S.speed === 1` (stay silent during `10x` fast replay so it never chirps rapidly).
- Call `sound.mark("window")` when `sealed.length > 0` in `frame()`, and `sound.mark(sm.following ? "following" : "not_following")` inside `finish()`.
- Call `sound.stop()` inside `stop()` and `sound.dispose()` inside the screen cleanup callback.
