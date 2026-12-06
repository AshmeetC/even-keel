// The three-process model of alertness (Akerstedt and Folkard), textbook constants, run on the wearer's real sleep times.
// Nothing here was fitted to this wearer. Constants as listed in Ingre et al. 2014 (PLoS ONE 9(10): e108679).

export const K = {
  ha: 14.3,        // upper asymptote of S (fully rested)
  la: 2.4,         // lower asymptote of S (awake a very long time)
  d: -0.0353,      // rate S falls while awake, per hour
  g: -0.3813,      // rate S recovers while asleep, per hour: log((14.3 - 14.0) / (14.3 - 7.96)) / 8
  Ca: 2.5,         // body-clock amplitude
  p: 16.8,         // body-clock peak, clock hours (16:48) for the people the model was fitted on
  Wc: -5.72,       // sleep inertia at the moment of waking
  Wd: -1.51,       // sleep inertia recovery rate, per hour
  refMid: 3.0,     // ASSUMPTION of this page: the textbook clock belongs to sleep around 23:00 to 07:00 (mid-sleep 03:00)
  dip: [14, 16],          // where the afternoon dip is usually placed for those sleepers (textbook position, not computed)
  secondWind: [20, 22],   // the evening "second wind" (wake maintenance zone), same
  S0: 10,          // assumed value of S before the first night on file
};
const DT = 1 / 12;  // 5-minute steps

export const C = (clock, shift) => K.Ca * Math.cos((2 * Math.PI * (clock - (K.p + shift))) / 24);
export const W = taw => K.Wc * Math.exp(K.Wd * taw);

/** Local-time sessions from state.nightly.nights + state.nights (bedtime_h gives the wearer's clock offset). */
export function sessions(state) {
  const byDate = new Map((state.nights || []).map(n => [n.date, n]));
  const out = [];
  for (const n of state.nightly?.nights || []) {
    const night = byDate.get(n.date);
    if (!n.start_ms || !n.end_ms || !night || night.bedtime_h == null) continue;
    const [y, m, d] = n.date.split("-").map(Number);
    const prevMid = Date.UTC(y, m - 1, d) - 86400000;                 // bedtime_h counts from the previous local midnight
    const utcH = (n.start_ms - prevMid) / 3600000;
    const offsetH = Math.round((night.bedtime_h - utcH) * 4) / 4;      // the wearer's clock offset, to the quarter hour
    out.push({ date: n.date, startMs: n.start_ms, endMs: n.end_ms, offsetH, hoursAsleep: night.hours_asleep, sessionH: n.session_h, bedtimeH: night.bedtime_h, midClock: n.mid_sleep_clock });
  }
  out.sort((a, b) => a.startMs - b.startMs);
  return out;
}

/**
 * Run S across the nights. Time is "frame hours": hours after local midnight of the first night's previous day.
 * Returns {series: [{t, S, A|null, asleep}], frame0Ms, sleeps: [{a, b}], lastWake, S_atLastWake}
 */
export function runIn(sess, shift, S0 = K.S0) {
  const offsetMs = sess[sess.length - 1].offsetH * 3600000;
  const first = sess[0];
  const [y, m, d] = first.date.split("-").map(Number);
  const frame0Ms = Date.UTC(y, m - 1, d) - 86400000;                   // local midnight before the first night, as "local ms"
  const toT = ms => (ms + offsetMs - frame0Ms) / 3600000;
  const sleeps = sess.map(x => ({ a: toT(x.startMs), b: toT(x.endMs), date: x.date }));
  const tStart = sleeps[0].a, tEnd = sleeps[sleeps.length - 1].b;
  let S = S0, k = 0, taw = null;
  const series = [];
  for (let t = tStart; t <= tEnd + 1e-9; t += DT) {
    while (k < sleeps.length && t >= sleeps[k].b) { k++; taw = 0; }
    const asleep = k < sleeps.length && t >= sleeps[k].a && t < sleeps[k].b;
    const A = asleep || taw === null ? null : S + C(t % 24, shift) + W(taw);
    series.push({ t, S, A, asleep });
    if (asleep) S = K.ha - (K.ha - S) * Math.exp(K.g * DT);
    else { S = K.la + (S - K.la) * Math.exp(K.d * DT); if (taw !== null) taw += DT; }
  }
  return { series, frame0Ms, sleeps, lastWake: tEnd, S_atLastWake: S };
}

/** One waking day from a wake time with a given S, until bedtime. Returns [{clock, A, S, Cv, Wv}] where clock is hours (may pass 24). */
export function day(S, wakeClock, bedClock, shift) {
  const out = [];
  for (let c = wakeClock, taw = 0; c <= bedClock + 1e-9; c += DT, taw += DT) {
    out.push({ clock: c, A: S + C(c % 24, shift) + W(taw), S, Cv: C(c % 24, shift), Wv: W(taw) });
    S = K.la + (S - K.la) * Math.exp(K.d * DT);
  }
  return { points: out, S_end: S };
}

/** S after sleeping `hours` from S_bed. */
export const sleepFor = (S, hours) => K.ha - (K.ha - S) * Math.exp(K.g * hours);

export function summary(points) {
  let pk = points[0], lo = points[0], sum = 0;
  for (const p of points) { if (p.A > pk.A) pk = p; if (p.A < lo.A) lo = p; sum += p.A; }
  return { peak: pk, low: lo, mean: sum / points.length };
}

export const clockStr = h => { const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
