// TRIALS engine: a randomised trial on one person. Pure functions, no DOM, no storage; runs in the browser and in Node
// (features/tests/test_trials_engine.mjs calibrates it on simulated trials and writes webapp/data/trials_calibration.json).
//
// The design, fixed before any night is measured:
//   - 14 evenings. A coin decides each one: ON (do the habit) or OFF (do not). The order is drawn in blocks of 4
//     (two ON, two OFF in a random order; the last block of 2 is one of each), so a slow drift over the fortnight
//     lands on both arms. The order is fixed at START and hashed (SHA-256); the hash is printed on the receipt.
//   - ONE measure and ONE direction are chosen before the start.
//   - A night counts when the band has a usable reading for that measure and the wearer did not mark it
//     "I did not follow it". Every dropped night is listed with its reason.
//   - Effect = median of ON nights minus median of OFF nights.
//   - Interval: 90% from 2000 resamples of the nights within each arm.
//   - Permutation test: every ON/OFF order the coin could have drawn within the same blocks (432 for 14 nights);
//     p = share of those orders whose effect is at least as large, in the named direction, as the one observed.
//
// THE RULES (shown on screen before a trial starts; RULES below is the text):
//   MOVED IT FOR YOU   at least MIN_PER_ARM usable nights in each arm, the 90% interval excludes zero on the side named
//                      at the start, AND the permutation p is at most ALPHA (one-sided).
//   NOT ENOUGH NIGHTS  fewer than MIN_PER_ARM usable nights in either arm.
//   NO CLEAR CHANGE    everything else. This includes a change in the other direction: that is reported in words,
//                      never stamped as a finding, because it was not the question asked.
// Calibrated on simulated trials with no real effect: see trials_calibration.json for how often it wrongly says MOVED IT.

export const ENGINE_VERSION = "trials-engine-1";
export const NIGHTS = 14;
export const BLOCK = 4;
export const MIN_PER_ARM = 5;
export const ALPHA = 0.05;
export const RESAMPLES = 2000;
export const LEVEL = 0.90;          // a 90% interval: clear of zero on the named side is a one-sided 5% call, the same as the coin-flip check

export const VERDICTS = {
  moved: { label: "Moved it for you", short: "MOVED IT" },
  none: { label: "No clear change", short: "NO CLEAR CHANGE" },
  short: { label: "Not enough nights", short: "NOT ENOUGH NIGHTS" },
};

export const RULES = [
  `MOVED IT FOR YOU: at least ${MIN_PER_ARM} usable nights on each side, the 90% interval stays clear of zero on the side you named, and the coin-flip check agrees (p at most ${ALPHA}).`,
  `NO CLEAR CHANGE: anything else with enough nights. A change the other way is reported in words, never stamped.`,
  `NOT ENOUGH NIGHTS: fewer than ${MIN_PER_ARM} usable nights on either side.`,
  `A night is dropped when the band has no usable reading for your measure, or when you mark that you did not follow the coin. Every dropped night is listed.`,
  `The coin order is fixed and hashed when you press START. The difference stays hidden until the last night.`,
];

/* ---------- habits and measures ---------- */
export const HABITS = {
  breathe: { label: "Five minutes of paced breathing before bed", short: "Paced breathing before bed",
    on: "Breathe for five minutes with the pacer before bed.", off: "No paced breathing tonight.", verify: "breathe", revealHour: 17 },
  earlier: { label: "In bed 45 minutes earlier", short: "In bed 45 min earlier",
    on: "Be in bed 45 minutes earlier than usual.", off: "Go to bed at your usual time.", verify: "bedtime", revealHour: 17 },
  caffeine: { label: "No caffeine after 2 PM", short: "No caffeine after 2 PM",
    on: "No coffee, tea, cola or energy drinks after 2 PM.", off: "Have caffeine as you usually would.", verify: null, revealHour: 11 },
  screens: { label: "No screens in the last hour", short: "No screens last hour",
    on: "No phone, laptop or TV in the hour before bed.", off: "Use screens as you usually would.", verify: null, revealHour: 17 },
  own: { label: "Your own habit", short: "Your own habit", on: "Do your habit tonight.", off: "Skip your habit tonight.", verify: null, revealHour: 17 },
};

const num = v => (v === null || v === undefined || Number.isNaN(v) ? null : Number(v));
/** read(row) takes a Nights model row (js/screens/nights/model.js buildNights) and gives {value, reason}. */
export const MEASURES = {
  fixed_hr: { label: "Sleeping heart rate, fixed window", short: "Sleeping heart rate", unit: "bpm", unitWords: "beats a minute", d: 1, better: "lower",
    src: "median heart rate 0.5 to 4 h after the band says you fell asleep; nights of 4 h or more only",
    read: r => { const n = r.n && r.n.nightly; const v = num(n && n.matched_hr_bpm); return { value: v, reason: v === null ? (n && n.matched_reason) || "no fixed-window heart rate that night" : null }; } },
  fixed_rmssd: { label: "Beat-to-beat variation, fixed window", short: "Beat-to-beat variation", unit: "ms", unitWords: "milliseconds", d: 0, better: "higher",
    src: "median RMSSD over the same fixed window; not the band's HRV figure and not comparable with it",
    read: r => { const n = r.n && r.n.nightly; const v = num(n && n.matched_rmssd_ms); return { value: v, reason: v === null ? (n && (n.matched_rmssd_reason || n.matched_reason)) || "no fixed-window variation that night" : null }; } },
  hours: { label: "Hours asleep", short: "Hours asleep", unit: "h", unitWords: "hours", d: 2, better: "higher",
    src: "the band's hours asleep (light + deep + REM)",
    read: r => { const v = num(r.hours); return { value: v, reason: v === null ? "the band gave no sleep stages that night" : null }; } },
  sleep_score: { label: "Sleep score", short: "Sleep score", unit: "points", unitWords: "points", d: 0, better: "higher",
    src: "the band's own sleep score",
    read: r => { const v = num(r.n && r.n.sleep_score); return { value: v, reason: v === null ? "the band gave no sleep score that night" : null }; } },
};

/* ---------- small maths ---------- */
export function median(xs) {
  const a = xs.filter(x => x !== null && Number.isFinite(x)).sort((p, q) => p - q), n = a.length;
  if (!n) return null;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
}
export function sd(xs) {
  const a = xs.filter(x => x !== null && Number.isFinite(x)), n = a.length;
  if (n < 2) return null;
  const m = a.reduce((s, x) => s + x, 0) / n;
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
}
/** mulberry32: a small seeded generator, so an order can be re-drawn from its seed */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** block sizes for n nights: 4, 4, 4, 2 for 14 */
export function blocks(n = NIGHTS, size = BLOCK) { const out = []; for (let left = n; left > 0; left -= size) out.push(Math.min(size, left)); return out; }

/** schedule(seed, nights): ["ON","OFF",...], balanced within each block. Same seed, same order. */
export function schedule(seed, nights = NIGHTS) {
  const r = rng(seed), out = [];
  for (const b of blocks(nights)) {
    const half = Math.floor(b / 2), blk = [...Array(half).fill("ON"), ...Array(b - half).fill("OFF")];
    out.push(...shuffle(blk, r));
  }
  return out;
}

/* ---------- SHA-256 (synchronous, so it also works where crypto.subtle is missing: plain http to a LAN address) ---------- */
const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
export function sha256(str) {
  const bytes = new TextEncoder().encode(str), len = bytes.length, total = ((len + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(total); m.set(bytes); m[len] = 0x80;
  const bits = len * 8; const dv = new DataView(m.buffer);
  dv.setUint32(total - 4, bits >>> 0); dv.setUint32(total - 8, Math.floor(bits / 4294967296));
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]), W = new Uint32Array(64);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const s0 = rot(W[i-15],7) ^ rot(W[i-15],18) ^ (W[i-15] >>> 3), s1 = rot(W[i-2],17) ^ rot(W[i-2],19) ^ (W[i-2] >>> 10); W[i] = (W[i-16] + s0 + W[i-7] + s1) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e,6) ^ rot(e,11) ^ rot(e,25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rot(a,2) ^ rot(a,13) ^ rot(a,22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += hh;
  }
  return Array.from(H, x => x.toString(16).padStart(8, "0")).join("");
}
/** the text that is hashed: everything fixed at START */
export function commitText(t) {
  return [t.engine || ENGINE_VERSION, t.id, t.habit, t.habit_text || "", t.measure, t.direction, t.start_date, t.nights, t.seed, t.order.join(",")].join("|");
}
export const orderHash = t => sha256(commitText(t));
/** true when the stored order is the one its seed draws and its hash still matches */
export function orderIntact(t) { return t.order.join(",") === schedule(t.seed, t.nights).join(",") && orderHash(t) === t.hash; }

/* ---------- dates: evening k of the trial is start_date + k; the band files that night under the next date ---------- */
const DAY = 86400000;
export const addDays = (ymd, k) => { const [y, m, d] = ymd.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d) + k * DAY).toISOString().slice(0, 10); };
export const eveningOf = (t, k) => addDays(t.start_date, k);
export const bandDateOf = (t, k) => addDays(t.start_date, k + 1);

/** createTrial({habit, habit_text, measure, direction, start_date, seed, id}) -> the frozen trial record */
export function createTrial({ habit, habit_text = "", measure, direction, start_date, seed, id, nights = NIGHTS, created_ms = 0 }) {
  const t = { v: 1, engine: ENGINE_VERSION, id, habit, habit_text, measure, direction, start_date, nights, seed: seed >>> 0, created_ms,
    rules: { min_per_arm: MIN_PER_ARM, alpha: ALPHA, block: BLOCK, resamples: RESAMPLES }, order: schedule(seed, nights), skipped: [] };
  t.hash = orderHash(t);
  return t;
}

/* ---------- the analysis ---------- */
/** All within-block arrangements (as arrays of booleans, true = ON) when there are at most `cap`, else null. */
function arrangements(sizes, cap = 5000) {
  const perBlock = sizes.map(b => { const half = Math.floor(b / 2), out = []; for (let mask = 0; mask < 1 << b; mask++) { let c = 0; for (let i = 0; i < b; i++) c += (mask >> i) & 1; if (c === half) out.push(mask); } return out; });
  const count = perBlock.reduce((p, a) => p * a.length, 1);
  if (count > cap) return null;
  const out = [];
  (function walk(i, acc) {
    if (i === sizes.length) { out.push(acc.slice()); return; }
    for (const mask of perBlock[i]) { const bits = []; for (let j = 0; j < sizes[i]; j++) bits.push(!!((mask >> j) & 1)); walk(i + 1, acc.concat(bits)); }
  })(0, []);
  return out;
}
const ARR_CACHE = new Map();
function allOrders(n) { if (!ARR_CACHE.has(n)) ARR_CACHE.set(n, arrangements(blocks(n))); return ARR_CACHE.get(n); }

function diffMed(vals, on) {
  const a = [], b = [];
  for (let i = 0; i < vals.length; i++) if (vals[i] !== null) (on[i] ? a : b).push(vals[i]);
  return a.length && b.length ? median(a) - median(b) : null;
}

/**
 * analyse(trial, rows, {today, measureRead, resamples, seed})
 *   rows: band nights, any order, each {date, ...} readable by MEASURES[trial.measure].read (or by opts.read)
 *   today: "YYYY-MM-DD" local; nights whose band date is after today are "to come"
 * -> {nights[], on[], off[], dropped[], pending, complete, effect, lo, hi, p, verdict, signed}
 */
export function analyse(trial, rows, opts = {}) {
  const M = MEASURES[trial.measure], read = opts.read || M.read, today = opts.today || "9999-12-31";
  const byDate = new Map(rows.map(r => [r.date, r]));
  const skipped = new Set(trial.skipped || []);
  const nights = [];
  for (let k = 0; k < trial.nights; k++) {
    const date = bandDateOf(trial, k), evening = eveningOf(trial, k), arm = trial.order[k];
    const row = byDate.get(date);
    let value = null, status, reason = null;
    if (skipped.has(k)) { status = "dropped"; reason = "you marked that you did not follow the coin"; if (row) value = read(row).value; }
    else if (!row && date >= addDays(today, -1)) status = "pending";   // tonight, or last night not synced yet: still waiting
    else if (!row) { status = "missing"; reason = "no night recorded by the band"; }
    else { const r = read(row); value = r.value; if (value === null) { status = "missing"; reason = r.reason; } else status = "used"; }
    nights.push({ k, evening, date, arm, status, value, reason });
  }
  const used = nights.filter(n => n.status === "used");
  const on = used.filter(n => n.arm === "ON").map(n => n.value), off = used.filter(n => n.arm === "OFF").map(n => n.value);
  const pending = nights.filter(n => n.status === "pending").length;
  const complete = pending === 0;
  const sign = trial.direction === "lower" ? -1 : 1;
  const out = { nights, on, off, dropped: nights.filter(n => n.status === "dropped" || n.status === "missing"), pending, complete,
    effect: null, lo: null, hi: null, p: null, verdict: null, n_orders: null };
  if (!complete && !opts.peek) {   // no peeking: before the last night nothing is computed and no value leaves this function
    out.n_on = on.length; out.n_off = off.length; out.on = []; out.off = [];
    for (const n of nights) n.value = null;
    return out;
  }
  if (on.length && off.length) out.effect = median(on) - median(off);

  if (on.length < MIN_PER_ARM || off.length < MIN_PER_ARM) { out.verdict = "short"; if (!opts.peek || !on.length || !off.length) return out; }

  // interval: resample nights within each arm
  const r = rng(opts.seed ?? (trial.seed ^ 0x9e3779b9)), B = opts.resamples || RESAMPLES, ds = new Float64Array(B);
  const pick = a => { const s = new Array(a.length); for (let i = 0; i < a.length; i++) s[i] = a[Math.floor(r() * a.length)]; return s; };
  for (let b = 0; b < B; b++) ds[b] = median(pick(on)) - median(pick(off));
  ds.sort();
  out.lo = ds[Math.floor((1 - LEVEL) / 2 * (B - 1))]; out.hi = ds[Math.ceil((1 + LEVEL) / 2 * (B - 1))];

  // permutation test over every order the coin could have drawn within the same blocks
  const vals = nights.map(n => (n.status === "used" ? n.value : null)), orders = allOrders(trial.nights);
  const obs = sign * out.effect;
  let ge = 0, le = 0, tot = 0;
  if (orders) for (const o of orders) { const d = diffMed(vals, o); if (d === null) continue; tot++; if (sign * d >= obs - 1e-9) ge++; if (sign * d <= obs + 1e-9) le++; }
  out.p = tot ? ge / tot : null; out.n_orders = tot;

  if (out.verdict === "short") return out;
  const clear = sign > 0 ? out.lo > 0 : out.hi < 0;
  out.verdict = clear && out.p !== null && out.p <= ALPHA ? "moved" : "none";
  // the other way is only said when both checks agree on it, as for MOVED IT
  out.otherWay = (sign > 0 ? out.hi < 0 : out.lo > 0) && tot > 0 && le / tot <= ALPHA;
  return out;
}

/* ---------- the smallest change a trial can see ---------- */
/** spread(rows, measure): the wearer's own night-to-night standard deviation, or {need} when there are too few nights */
export function spread(rows, measure, need = 5) {
  const vals = rows.map(r => MEASURES[measure].read(r).value).filter(v => v !== null);
  if (vals.length < need) return { sd: null, n: vals.length, need };
  return { sd: sd(vals), n: vals.length, need };
}
/** smallest change with an 80% chance of MOVED IT, from the calibration's catch rates (in units of the wearer's spread) */
export function smallestVisible(sdValue, calibration) {
  if (!sdValue) return null;
  const k = calibration && calibration.detectable_80_in_sd ? calibration.detectable_80_in_sd : 2.5;   // 2.5: the calibrated 2.47, rounded up, for when the file has not loaded
  return { value: k * sdValue, k };
}
