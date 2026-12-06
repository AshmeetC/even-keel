// node webapp/proto/pocket/test.mjs  -> prints and writes test_result.json
// Runs the phone's own detector (dsp.js) on the SIMULATED fingertip (synth.js) at 30 frames a second and compares the
// beat intervals it finds with the known ones; then scores the accepted intervals with the Breathe screen's session engine
// (the same pacer_score and 30 s threshold), for a heart that follows the pacer and one that does not.
import { writeFileSync } from "node:fs";
import { createTracker } from "./dsp.js";
import { createSynthFinger, scoreAgainstKnown, SYNTH } from "./synth.js";
import { createSession, THIN_BEATS } from "../../js/screens/breathe/engine.js";
import { THRESHOLD_5PCT_DEV } from "../../js/sb/pacer.js";

const FPS = 30, WARM = 10, W = 30;

function runOne({ follow, seed, nWin, noise = 1 }) {
  const fing = createSynthFinger({ rate: 6, follow, seed });
  const savedNoise = SYNTH.pixelNoise; SYNTH.pixelNoise = savedNoise * noise;
  const tr = createTracker();
  const total = WARM + nWin * W + 2;
  for (let k = 0; k < total * FPS; k++) {
    const t = k / FPS, c = fing.frameMean(fing.trueTime(k, FPS));
    tr.push(t, c); tr.update();
  }
  SYNTH.pixelNoise = savedNoise;
  const st = tr.state;
  const acc = scoreAgainstKnown(st.beats, fing.beats, WARM, WARM + nWin * W);
  const s = createSession({ rate: 6, windowS: W, nWindows: nWin, threshold: THRESHOLD_5PCT_DEV[W], minPass: 4 });
  for (const iv of st.ivals) if (iv.ok) s.add(iv.t - WARM, iv.rr);
  s.advance(nWin * W + 0.01);
  // the same windows scored on the KNOWN intervals, for comparison
  const k = createSession({ rate: 6, windowS: W, nWindows: nWin, threshold: THRESHOLD_5PCT_DEV[W], minPass: 4 });
  for (let i = 1; i < fing.beats.length; i++) k.add(fing.beats[i] - WARM, (fing.beats[i] - fing.beats[i - 1]) * 1000);
  k.advance(nWin * W + 0.01);
  const okN = st.ivals.filter(iv => iv.t >= WARM && iv.ok).length, allN = st.ivals.filter(iv => iv.t >= WARM).length;
  return {
    follow, seed, windows: nWin, pixel_noise: SYNTH.pixelNoise * noise,
    beats: acc, intervals_kept: okN, intervals_set_aside: allN - okN,
    camera_windows: s.windows.map(w => ({ passed: w.passed, n: w.n, score: +w.score.toFixed(3) })),
    camera_pass: s.windows.filter(w => w.passed && w.n >= THIN_BEATS).length,
    known_windows_pass: k.windows.filter(w => w.passed).length,
  };
}

const runs = [];
for (const seed of [18, 19, 20, 21, 22]) {
  runs.push(runOne({ follow: true, seed, nWin: 6 }));
  runs.push(runOne({ follow: false, seed, nWin: 6 }));
}
runs.push(runOne({ follow: true, seed: 18, nWin: 2 }));
runs.push(runOne({ follow: true, seed: 23, nWin: 6, noise: 3 }));

const f = runs.filter(r => r.windows === 6 && r.pixel_noise === SYNTH.pixelNoise);
const allErr = f.map(r => r.beats);
const out = {
  what: "Detector (dsp.js) on the SIMULATED fingertip (synth.js), 30 fps, 32x24 frames; intervals compared with the known beats. Not a person, not a camera.",
  synth: SYNTH,
  summary: {
    runs: f.length,
    known_beats: allErr.reduce((a, b) => a + b.known, 0),
    missed: allErr.reduce((a, b) => a + b.missed, 0),
    extra: allErr.reduce((a, b) => a + b.extra, 0),
    worst_mean_abs_interval_error_ms: Math.max(...allErr.map(b => b.meanAbsMs)),
    worst_p95_abs_interval_error_ms: Math.max(...allErr.map(b => b.p95AbsMs)),
    worst_max_abs_interval_error_ms: Math.max(...allErr.map(b => b.maxAbsMs)),
    following_windows_passed: f.filter(r => r.follow).map(r => `${r.camera_pass}/6 (known intervals ${r.known_windows_pass}/6)`),
    not_following_windows_passed: f.filter(r => !r.follow).map(r => `${r.camera_pass}/6 (known intervals ${r.known_windows_pass}/6)`),
  },
  runs,
};
writeFileSync(new URL("./test_result.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.summary, null, 1));
for (const r of runs) console.log(`follow=${r.follow} seed=${r.seed} win=${r.windows} noise=${r.pixel_noise}: missed ${r.beats.missed}/${r.beats.known} extra ${r.beats.extra} mean ${r.beats.meanAbsMs?.toFixed(1)} p95 ${r.beats.p95AbsMs?.toFixed(1)} max ${r.beats.maxAbsMs?.toFixed(1)} ms; kept ${r.intervals_kept}, aside ${r.intervals_set_aside}; pass ${r.camera_pass}/${r.windows} (known ${r.known_windows_pass})`);
