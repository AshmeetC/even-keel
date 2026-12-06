"""Beats track: from one 40 s reading of the band's raw optical signal (50 Hz, one channel) and the intervals the
device reported for it, return a more complete and no less accurate beat-interval series. Protocol:
protocol/beats.json.

Benchmark files (one JSON file per subject file; a band person is spread over several files, labels give 'person'):
  inputs/<subject>.json  {"subject": id, "readings": [{"reading_id", "fs": 50, "duration_s": 40.0, "ppg": [2000 floats],
                           "device_t_s": [...], "device_ibi_ms": [...]}]}
  labels/<subject>.json  {"subject", "person", "source", "kind": "public" | "band", "site", "rhythm",
                          "readings": [{"reading_id", "mode", "sqi", "true_t_s": [...] (public),
                                        "masked": bool, "hidden_t_s": [...], "hidden_ibi_ms": [...] (band)}]}
Predictions: <out>/intervals.csv, header 'subject,reading_id,t_s,ibi_ms', zero or more rows per reading.
"""
import csv
import hashlib
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

from . import compare_dirs
from ..util import N_BOOT, SEED

HEADER = ["subject", "reading_id", "t_s", "ibi_ms"]
READ_S = 40.0
MIN_IBI, MAX_IBI = 300.0, 2000.0
TOL_T = 0.10          # s: both ends of a returned interval must lie this close to the reference interval's ends
TOL_IBI = 50.0        # ms: and its length this close to the reference length (primary)
TOL_IBI_STRICT = 20.0 # ms: strict tolerance, reported
OFFSETS = np.round(np.arange(-0.25, 0.2501, 0.01), 2)   # per-reading constant offset (fiducial point, clock lag)
MAX_ROWS_PER_READING = 200
STATELESS_N = 200
MIN_RHYTHM_INTERVALS = 20
# Fixed threshold for the frozen irregular-rhythm model: the level its own module reports for unseen wearers on
# the rhythm track's sealed validation split. A fixed comparison point, NOT a calibrated operating point.
RHYTHM_THRESHOLD = 1.276
RHYTHM_THRESHOLDS_ALSO = (0.38, 2.206)
FEATURES_DIR = Path(__file__).resolve().parents[3] / "features" / "python"
FROZEN_SHA256 = {
    "sbfeatures/models/rhythm_model.txt": "5c0f67f0cc8d753079e8c53a7f932c5f8f1fabe0d7f64034b399b38bab5fd46c",
    "sbfeatures/_frozen/rhythm_features.py": "8e4dcc8f88892945cef4c1826923b2c220884f317d54ac5a744a2e46542964b7",
}
HR_BANDS = ((0, 600), (600, 800), (800, 1000), (1000, 1e9))
SQI_BANDS = ((-1, 0.8), (0.8, 0.95), (0.95, 2))
MISS_BANDS = ((-1, 0.05), (0.05, 0.2), (0.2, 0.5), (0.5, 2))


def describe():
    return """BEATS TRACK (benchmark beats/v1). The band's firmware reports beat-to-beat intervals for only part of each
optical burst. For each 40-second reading you get the raw optical signal and the intervals the device reported;
return the reading's beat intervals: as many true ones as you can, without adding false ones.

INPUTS: --inputs <dir> holds JSON files, <dir>/<subject>.json =
  {"subject": "s1a2b3c4d5",
   "readings": [
     {"reading_id": "r0123456789ab",  # unique; the order of readings in a file is random, NOT time order
      "fs": 50, "duration_s": 40.0,
      "ppg": [0.412, 0.530, ...],     # exactly 2000 samples, ONE optical channel (the band's green; public
                                      # recordings: their single channel), 50 Hz, band-passed 0.5-8 Hz, pulse
                                      # upstroke positive, median 0, robust SD 1, 3 decimals. No red/infrared,
                                      # no accelerometer (the band's export has none).
      "device_t_s":   [1.412, 2.201, ...],   # device-reported rows: timestamp of each (s from reading start,
      "device_ibi_ms": [803, 789, ...]}]}    # device clock) and interval length in whole ms. May be empty.
  DEVICE TIMESTAMPS (measured on open band people, 2026-12-06). The band writes rows in packets of five. The first
  row of a packet is stamped at the end of its interval (the pulse onset; about 2 ms robust SD against the optical
  signal). Every later row is stamped 'previous timestamp + the PREVIOUS row's interval', so it misses the end of
  its own interval by (the packet's first interval - its own interval): tens of ms in a variable rhythm, nothing
  in a steady one. Interval lengths are exact throughout. In benchmark v1 the SIMULATED series of public readings
  do not have this structure: independent noise of the same size was added to every timestamp instead, which
  also lets the two kinds of reading be told apart. v1 is to be rebuilt for this reason; do not build on it.
  Readings are (a) public recordings with a simultaneous ECG (wrist and finger sensors), whose device series is
  SIMULATED from the band's measured reporting behaviour, and (b) real band readings, awake and asleep, some with a
  run of device intervals deliberately hidden. Nothing says which is which; treat every reading alike and on its own.

OUTPUT: <out>/intervals.csv (UTF-8), header exactly
  subject,reading_id,t_s,ibi_ms
  one row per returned interval: it ends at t_s (seconds from reading start, any consistent pulse fiducial) and is
  ibi_ms long. Rules: finite numbers; 300 <= ibi_ms <= 2000; the interval lies inside the reading
  (t_s - ibi_ms/1000 >= 0, t_s <= 40); at most 200 rows per reading. Intervals may overlap (the device's own
  often do, by some ms): an interval that claims an already-claimed true interval simply counts as false.
  A reading may have no rows (nothing returned). Same inputs -> byte-identical output. No network.

CONTRACT CHECKS: determinism (two runs identical); valid_interval_rows; stateless_per_reading (200 readings, each
  alone in its own file under fresh ids, must give exactly the same rows): no state, statistics or matching across
  readings or files.

SCORING (protocol/beats.json). Public readings, truth = ECG-timed beats shifted by one constant per record to the
  optical pulse. A returned interval is CORRECT if, after one constant time offset per reading (chosen in your
  favour from -0.25..0.25 s), both its ends lie within 0.10 s of the ends of one true interval and its length is
  within 50 ms of it; each true interval can be claimed once. Any other returned interval is FALSE.
  interval_recall (primary, max): correct / true intervals, pooled within a person, mean over people.
  false_interval_share (min): false / returned, pooled within person, mean over people. Constraints:
    false_share_excess_over_device <= 0.02 (against the device-style series scored the same way),
    interval_mae_excess_over_device_ms <= 3, nonaf_flag_excess <= 0.02.
  Also: recall_gain_over_device, recall_in_device_gaps, wrist_interval_recall, interval_recall_strict (20 ms),
  interval_mae_ms; tables by heart rate, signal quality, share of beats the device series lacked, source and site.
  Downstream, on recordings with rhythm labels: the frozen irregular-rhythm model at a fixed threshold, fed your
  intervals against the device-style ones (af_flag_share_*, nonaf_flag_share_*; fewer than 20 intervals = not
  flagged).
  Band readings (no ECG; descriptive only): share of the 40 s covered by your intervals against the device's,
  share of the device's own intervals you kept, recovery of deliberately hidden device intervals, and the share
  of readings the frozen rhythm model flags with your intervals against the device's. band_fill_share_awake /
  _asleep (share of the time the device left uncovered that you cover) is reported next to public_wrist_fill_share
  / public_finger_fill_share: a method that fills gaps where it is scored and stays silent on band readings shows
  as a band_minus_public_fill_share_* far below the references' (-0.10 to -0.29 on dev; they treat all readings alike).
  95% intervals: bootstrap over people (2000 resamples, seed 20261205).
  Dev labels are in the benchmark's dev/labels/; val and final are sealed. candidate.json 'uses': ["ppg", "ibi"]."""


# ------------------------------------------------------------------ reading
def _inputs(inputs_dir):
    out = {}
    for p in sorted(Path(inputs_dir).glob("*.json")):
        out[p.stem] = json.loads(p.read_text(encoding="utf-8"))
    return out


def _read_rows(pred_dir):
    with open(Path(pred_dir) / "intervals.csv", "r", encoding="utf-8", newline="") as f:
        return list(csv.reader(f))


def _num(s):
    v = float(s.strip())
    if not math.isfinite(v):
        raise ValueError(f"{s!r} is not finite")
    return v


def _pred(pred_dir):
    """{(subject, reading_id): (t_s array, ibi_ms array)} sorted by time."""
    d = {}
    for r in _read_rows(pred_dir)[1:]:
        if len(r) == 4:
            d.setdefault((r[0].strip(), r[1].strip()), []).append((_num(r[2]), _num(r[3])))
    out = {}
    for k, v in d.items():
        v.sort()
        out[k] = (np.array([x[0] for x in v], float), np.array([x[1] for x in v], float))
    return out


def validate_predictions(pred_dir, inputs_dir):
    name = "valid_interval_rows"
    p = Path(pred_dir) / "intervals.csv"
    if not p.is_file():
        return [f"{name}: intervals.csv missing"]
    try:
        rows = _read_rows(pred_dir)
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return [f"{name}: unreadable intervals.csv ({e})"]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        return [f"{name}: header must be 'subject,reading_id,t_s,ibi_ms'"]
    want = {(str(d["subject"]), str(b["reading_id"])) for d in _inputs(inputs_dir).values() for b in d["readings"]}
    per, bad, unknown = {}, [], set()
    for r in rows[1:]:
        if not r:
            continue
        if len(r) != 4:
            bad.append(f"bad row {r[:5]}")
            continue
        key = (r[0].strip(), r[1].strip())
        if key not in want:
            unknown.add(key)
            continue
        try:
            t, ibi = _num(r[2]), _num(r[3])
        except ValueError as e:
            bad.append(f"{key}: {e}")
            continue
        if not (MIN_IBI <= ibi <= MAX_IBI):
            bad.append(f"{key}: ibi_ms {ibi} outside 300..2000")
        elif t - ibi / 1000.0 < -1e-6 or t > READ_S + 1e-6:
            bad.append(f"{key}: interval ending {t} of {ibi} ms lies outside the reading")
        per.setdefault(key, []).append((t, ibi))
    problems = []
    if bad:
        problems.append(f"{name}: {len(bad)} invalid rows, e.g. {bad[:3]}")
    if unknown:
        problems.append(f"{name}: rows for {len(unknown)} unknown readings, e.g. {sorted(unknown)[:3]}")
    many = [k for k, v in per.items() if len(v) > MAX_ROWS_PER_READING]
    if many:
        problems.append(f"{name}: {len(many)} readings with more than {MAX_ROWS_PER_READING} rows, e.g. {many[:3]}")
    return problems


# ------------------------------------------------------------------ contract checks
def _fresh_ids(rng, n, prefix, length, used):
    out = []
    while len(out) < n:
        s = prefix + "".join(rng.choice("0123456789abcdef") for _ in range(length))
        if s not in used:
            used.add(s)
            out.append(s)
    return out


def _rows_of(pred, key):
    t, i = pred.get(key, (np.zeros(0), np.zeros(0)))
    return [(float(a), float(b)) for a, b in zip(t, i)]


def contract_checks(run, inputs_dir):
    """determinism, valid_interval_rows, stateless_per_reading."""
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": "determinism", "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    problems = []
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        problems.append({"check": "determinism", "evidence": f"outputs differ between two runs: {diffs[:10]}"})
    v = validate_predictions(r1.out_dir, inputs_dir)
    if v:
        return problems + v
    base = _pred(r1.out_dir)
    inp = _inputs(inputs_dir)
    flat = [(str(d["subject"]), b) for k in sorted(inp) for d in [inp[k]] for b in d["readings"]]
    used = {s for s, _ in flat} | {b["reading_id"] for _, b in flat}
    rng = random.Random(SEED)
    pick = sorted(rng.sample(range(len(flat)), min(STATELESS_N, len(flat))))
    sids = _fresh_ids(rng, len(pick), "s", 10, used)
    rids = _fresh_ids(rng, len(pick), "r", 12, used)
    d1 = Path(run.work_root) / "beats_stateless" / "inputs"
    d1.mkdir(parents=True, exist_ok=True)
    keymap = {}
    for i, sid, rid in zip(pick, sids, rids):
        s, b = flat[i]
        (d1 / f"{sid}.json").write_text(json.dumps({"subject": sid, "readings": [dict(b, reading_id=rid)]},
                                                   separators=(",", ":")), encoding="utf-8", newline="\n")
        keymap[(sid, rid)] = (s, b["reading_id"])
    r = run(d1)
    if r.exit != "ok" or validate_predictions(r.out_dir, d1):
        problems.append({"check": "stateless_per_reading", "evidence": f"run on single-reading files exited {r.exit}"})
    else:
        new = _pred(r.out_dir)
        diff = [ok[1] for nk, ok in keymap.items() if _rows_of(new, nk) != _rows_of(base, ok)]
        if diff:
            problems.append({"check": "stateless_per_reading",
                             "evidence": f"{len(diff)} of {len(keymap)} readings returned different intervals when "
                                         f"given alone under fresh ids, e.g. {diff[:5]}"})
    return problems


def smoke_inputs(src, dest, n=6):
    """The first n dev files by name (pseudonyms are keyed hashes, so this is a random mix of sources)."""
    import shutil
    src, dest = Path(src), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    for p in sorted(src.glob("*.json"))[:n]:
        shutil.copy2(p, dest / p.name)
    return dest


# ------------------------------------------------------------------ matching
def true_intervals(true_t):
    """Reference intervals from ECG-timed pulse times: consecutive pulses, 300..2000 ms. Returns (start, end, valid):
    valid = both pulses inside the reading; intervals crossing its edge are 'border' (matched ones are neutral)."""
    t = np.sort(np.asarray(true_t, float))
    if len(t) < 2:
        return np.zeros(0), np.zeros(0), np.zeros(0, bool)
    a, b = t[:-1], t[1:]
    ok = ((b - a) * 1000.0 >= MIN_IBI) & ((b - a) * 1000.0 <= MAX_IBI)
    a, b = a[ok], b[ok]
    return a, b, (a >= 0.0) & (b <= READ_S)


def device_intervals(dev_t, dev_ibi):
    """Reference intervals from a device series (300..2000 ms only), all valid."""
    t, i = np.asarray(dev_t, float), np.asarray(dev_ibi, float)
    ok = (i >= MIN_IBI) & (i <= MAX_IBI)
    t, i = t[ok], i[ok]
    o = np.argsort(t)
    t, i = t[o], i[o]
    return t - i / 1000.0, t, np.ones(len(t), bool)


def match(ret_t, ret_ibi, ref_a, ref_b, ref_valid, tol_ibi=TOL_IBI):
    """Match returned intervals (end time s, length ms) to reference intervals (start, end; sorted by end).
    One constant offset per reading, chosen from OFFSETS to maximise the number of correct intervals (ties: the
    smallest absolute offset). Returns dict: n_ref (valid reference intervals), n_ret (returned, minus those
    matching a border interval), n_correct, ref_hit (bool per reference interval), err_ms (abs length error of the
    correct ones), offset."""
    ret_t, ret_ibi = np.asarray(ret_t, float), np.asarray(ret_ibi, float)
    n_ref = int(np.sum(ref_valid))
    res = {"n_ref": n_ref, "n_ret": int(len(ret_t)), "n_correct": 0, "ref_hit": np.zeros(len(ref_b), bool),
           "err_ms": np.zeros(0), "offset": 0.0}
    if not len(ret_t) or not len(ref_b):
        return res
    s0 = ret_t - ret_ibi / 1000.0
    ref_len = (ref_b - ref_a) * 1000.0
    best = None
    for off in OFFSETS[np.argsort(np.abs(OFFSETS), kind="stable")]:
        e = ret_t + off
        j = np.clip(np.searchsorted(ref_b, e), 0, len(ref_b) - 1)
        j = np.where((j > 0) & (np.abs(ref_b[np.maximum(j - 1, 0)] - e) <= np.abs(ref_b[j] - e)), j - 1, j)
        ok = (np.abs(ref_b[j] - e) <= TOL_T) & (np.abs(ref_a[j] - (s0 + off)) <= TOL_T) & \
             (np.abs(ref_len[j] - ret_ibi) <= tol_ibi)
        # each reference interval is claimed once (first claimant in time order)
        if ok.any():
            jj = j[ok]
            first = np.r_[True, jj[1:] != jj[:-1]]
            idx = np.flatnonzero(ok)[first]
            keep = np.zeros(len(ok), bool)
            keep[idx] = True
            ok = keep
        n_c = int(np.sum(ok & ref_valid[j]))
        if best is None or n_c > best[0]:
            best = (n_c, float(off), ok.copy(), j.copy())
    n_c, off, ok, j = best
    border = ok & ~ref_valid[j]
    good = ok & ref_valid[j]
    hit = np.zeros(len(ref_b), bool)
    hit[j[good]] = True
    res.update({"n_ret": int(len(ret_t) - border.sum()), "n_correct": n_c, "ref_hit": hit,
                "err_ms": np.abs(ref_len[j[good]] - ret_ibi[good]), "offset": off})
    return res


def coverage(t_end, ibi_ms):
    """Share of the 40 s covered by the union of intervals [t - ibi, t]."""
    if not len(t_end):
        return 0.0
    a = np.clip(np.asarray(t_end, float) - np.asarray(ibi_ms, float) / 1000.0, 0.0, READ_S)
    b = np.clip(np.asarray(t_end, float), 0.0, READ_S)
    o = np.argsort(a)
    tot, cur = 0.0, 0.0
    for s, e in zip(a[o], b[o]):
        s = max(s, cur)
        if e > s:
            tot += e - s
            cur = e
    return tot / READ_S


# ------------------------------------------------------------------ frozen rhythm model
_RHYTHM = []


def _sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def rhythm_model():
    """The frozen irregular-rhythm model's scoring function (features/python/sbfeatures/rhythm_learned.py)."""
    if not _RHYTHM:
        for rel, want in FROZEN_SHA256.items():
            got = _sha(FEATURES_DIR / rel)
            if want is not None and got != want:
                raise RuntimeError(f"frozen rhythm model file {rel} changed (sha256 {got[:12]}, expected {want[:12]})")
        if str(FEATURES_DIR) not in sys.path:
            sys.path.insert(0, str(FEATURES_DIR))
        from sbfeatures.rhythm_learned import rhythm_score_learned
        _RHYTHM.append(rhythm_score_learned)
    return _RHYTHM[0]


def rhythm_score(ibi_ms, scorer=None):
    """Score of the frozen model for a time-ordered interval list; None if fewer than 20 intervals of 300..2000."""
    x = np.asarray(ibi_ms, float)
    x = x[(x >= MIN_IBI) & (x <= MAX_IBI)]
    if len(x) < MIN_RHYTHM_INTERVALS:
        return None
    return float((scorer or rhythm_model())([int(round(v)) for v in x]))


# ------------------------------------------------------------------ scoring
def _band_of(v, bands):
    for k, (lo, hi) in enumerate(bands):
        if lo <= v < hi:
            return k
    return len(bands) - 1


def _ci(vals):
    v = sorted(x for x in vals if x is not None)
    if not v:
        return [None, None]
    return [v[int(0.025 * (len(v) - 1))], v[int(round(0.975 * (len(v) - 1)))]]


def _ratio_mean(num, den, mult, zero_if_empty=False):
    """Mean over people (multiplicity mult) of num/den; people with den == 0 are skipped (or count 0)."""
    num, den = np.asarray(num, float), np.asarray(den, float)
    if zero_if_empty:
        v = np.where(den > 0, num / np.maximum(den, 1e-12), 0.0)
        ok = mult > 0
    else:
        v = num / np.maximum(den, 1e-12)
        ok = (den > 0) & (mult > 0)
    if not ok.any():
        return None
    return float(np.sum(v[ok] * mult[ok]) / np.sum(mult[ok]))


def score(pred_dir, labels_dir, inputs_dir, protocol, rhythm_scorer=None):
    pred = _pred(pred_dir)
    inp = {(str(d["subject"]), str(b["reading_id"])): b for d in _inputs(inputs_dir).values() for b in d["readings"]}
    empty = (np.zeros(0), np.zeros(0))
    pub, band = {}, {}        # person -> accumulators
    tables = {}               # (table, key) -> person -> [correct, true, false, returned, dev_correct]
    n_readings = {"public": 0, "band_intact": 0, "band_masked": 0}

    def acc(d, person, **kw):
        a = d.setdefault(person, {})
        for k, v in kw.items():
            a[k] = a.get(k, 0.0) + float(v)

    def tab(name, key, person, c, t, f, r, dc):
        a = tables.setdefault((name, str(key)), {}).setdefault(person, np.zeros(5))
        a += (c, t, f, r, dc)

    meta = {}
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        sid, person = str(lab["subject"]), str(lab.get("person") or lab["subject"])
        kind, source = lab.get("kind"), lab.get("source", "?")
        for b in lab["readings"]:
            key = (sid, str(b["reading_id"]))
            if key not in inp:
                raise ValueError(f"labelled reading {key} is not in the inputs")
            rt, ri = pred.get(key, empty)
            dt, di = np.asarray(inp[key]["device_t_s"], float), np.asarray(inp[key]["device_ibi_ms"], float)
            if kind == "public":
                n_readings["public"] += 1
                meta[person] = {"source": source, "site": lab.get("site"), "rhythm": lab.get("rhythm")}
                A, B, V = true_intervals(b["true_t_s"])
                m = match(rt, ri, A, B, V)
                ms = match(rt, ri, A, B, V, TOL_IBI_STRICT)
                md = match(dt, di, A, B, V)
                gap = V & ~md["ref_hit"]
                acc(pub, person, c=m["n_correct"], t=m["n_ref"], r=m["n_ret"], f=m["n_ret"] - m["n_correct"],
                    cs=ms["n_correct"], e=float(np.sum(m["err_ms"])), dc=md["n_correct"], dr=md["n_ret"],
                    df=md["n_ret"] - md["n_correct"], de=float(np.sum(md["err_ms"])),
                    g=float(np.sum(gap)), gc=float(np.sum(gap & m["ref_hit"])),
                    kept=float(np.sum(md["ref_hit"] & m["ref_hit"])), cov=coverage(rt, ri), dcov=coverage(dt, di), n=1)
                row = (m["n_correct"], m["n_ref"], m["n_ret"] - m["n_correct"], m["n_ret"], md["n_correct"])
                lens = (B - A)[V] * 1000.0
                if len(lens):
                    lo, hi = HR_BANDS[_band_of(float(np.median(lens)), HR_BANDS)]
                    tab("by_median_true_interval_ms", f"{lo}-{int(hi)}" if hi < 1e8 else f">={lo}", person, *row)
                lo, hi = SQI_BANDS[_band_of(float(b.get("sqi", 0.0)), SQI_BANDS)]
                tab("by_signal_quality", f"{max(lo, 0)}-{min(hi, 1)}", person, *row)
                miss = 1.0 - md["n_correct"] / max(md["n_ref"], 1)
                lo, hi = MISS_BANDS[_band_of(miss, MISS_BANDS)]
                tab("by_share_of_true_intervals_device_lacked", f"{max(lo, 0)}-{min(hi, 1)}", person, *row)
                tab("by_source", source, person, *row)
                tab("by_site", lab.get("site"), person, *row)
                if lab.get("rhythm") in ("af", "non_af"):
                    tab("by_rhythm_label", lab["rhythm"], person, *row)
                    sc = rhythm_scorer
                    vals = {"ret": rhythm_score(ri, sc), "dev": rhythm_score(di[np.argsort(dt)], sc),
                            "tru": rhythm_score((B - A)[V] * 1000.0, sc)}
                    pre = "af" if lab["rhythm"] == "af" else "na"
                    kw = {f"{pre}_n": 1}
                    for nm, v in vals.items():
                        kw[f"{pre}_{nm}_ok"] = v is not None
                        for th in (RHYTHM_THRESHOLD,) + RHYTHM_THRESHOLDS_ALSO:
                            kw[f"{pre}_{nm}_{th}"] = v is not None and v > th
                    acc(pub, person, **kw)
            else:
                mode = b.get("mode", "unknown")
                if b.get("masked"):
                    n_readings["band_masked"] += 1
                    ht, hi_ = np.asarray(b["hidden_t_s"], float), np.asarray(b["hidden_ibi_ms"], float)
                    A, B, V = device_intervals(np.r_[dt, ht], np.r_[di, hi_])
                    hidden = np.isin(np.round(B, 3), np.round(ht, 3))
                    m = match(rt, ri, A, B, V)
                    acc(band, person, h=float(np.sum(hidden)), hc=float(np.sum(hidden & m["ref_hit"])))
                else:
                    n_readings["band_intact"] += 1
                    A, B, V = device_intervals(dt, di)
                    m = match(rt, ri, A, B, V)
                    sc = rhythm_scorer
                    vr, vd = rhythm_score(ri, sc), rhythm_score(di[np.argsort(dt)], sc)
                    kw = {"n": 1, "cov": coverage(rt, ri), "dcov": coverage(dt, di), "dk": m["n_correct"], "dn": m["n_ref"],
                          "de": float(np.sum(m["err_ms"])), "r": m["n_ret"],
                          "fl": vr is not None and vr > RHYTHM_THRESHOLD, "dfl": vd is not None and vd > RHYTHM_THRESHOLD,
                          "ok": vr is not None, "dok": vd is not None,
                          f"n_{mode}": 1, f"cov_{mode}": coverage(rt, ri), f"dcov_{mode}": coverage(dt, di),
                          f"fl_{mode}": vr is not None and vr > RHYTHM_THRESHOLD,
                          f"dfl_{mode}": vd is not None and vd > RHYTHM_THRESHOLD}
                    acc(band, person, **kw)
    if not pub:
        raise ValueError("no public readings with ECG truth in this split")
    P, Bp = sorted(pub), sorted(band)

    def col(d, people, k):
        return np.array([d[p].get(k, 0.0) for p in people], float)

    X = {k: col(pub, P, k) for k in {kk for p in P for kk in pub[p]}}
    Y = {k: col(band, Bp, k) for k in {kk for p in Bp for kk in band[p]}} if Bp else {}
    wrist = np.array([meta[p]["site"] == "wrist" for p in P], float)
    z = np.zeros(len(P))
    zb = np.zeros(len(Bp))

    def g(k):
        return X.get(k, z)

    def gb(k):
        return Y.get(k, zb)

    def metrics(mp, mb):
        o = {}
        o["interval_recall"] = _ratio_mean(g("c"), g("t"), mp)
        o["device_interval_recall"] = _ratio_mean(g("dc"), g("t"), mp)
        o["recall_gain_over_device"] = (None if o["interval_recall"] is None
                                        else o["interval_recall"] - o["device_interval_recall"])
        o["interval_recall_strict"] = _ratio_mean(g("cs"), g("t"), mp)
        o["false_interval_share"] = _ratio_mean(g("f"), g("r"), mp, zero_if_empty=True)
        o["device_false_interval_share"] = _ratio_mean(g("df"), g("dr"), mp, zero_if_empty=True)
        o["false_share_excess_over_device"] = o["false_interval_share"] - o["device_false_interval_share"]
        o["recall_in_device_gaps"] = _ratio_mean(g("gc"), g("g"), mp)
        o["device_true_intervals_kept"] = _ratio_mean(g("kept"), g("dc"), mp)
        o["interval_mae_ms"] = _ratio_mean(g("e"), g("c"), mp)
        o["device_interval_mae_ms"] = _ratio_mean(g("de"), g("dc"), mp)
        o["interval_mae_excess_over_device_ms"] = (None if o["interval_mae_ms"] is None or
                                                   o["device_interval_mae_ms"] is None
                                                   else o["interval_mae_ms"] - o["device_interval_mae_ms"])
        o["wrist_interval_recall"] = _ratio_mean(g("c"), g("t"), mp * wrist)
        dw = _ratio_mean(g("dc"), g("t"), mp * wrist)
        o["wrist_recall_gain_over_device"] = None if dw is None else o["wrist_interval_recall"] - dw
        o["wrist_false_interval_share"] = _ratio_mean(g("f"), g("r"), mp * wrist, zero_if_empty=True)
        o["public_coverage_returned"] = _ratio_mean(g("cov"), g("n"), mp)
        o["public_coverage_device"] = _ratio_mean(g("dcov"), g("n"), mp)
        # Shortcut measure (added by the verifier): band readings can be told from public ones (dev: AUC 0.98 from
        # a summary of the optical signal alone), so a method could fill gaps freely where it is scored and stay
        # silent on the band. fill_share = share of the time the device left uncovered that the returned intervals
        # cover; the band value is reported next to the public value of the matching sensor site.
        o["public_wrist_fill_share"] = _ratio_mean(g("cov") - g("dcov"), g("n") - g("dcov"), mp * wrist)
        o["public_finger_fill_share"] = _ratio_mean(g("cov") - g("dcov"), g("n") - g("dcov"), mp * (1.0 - wrist))
        th = RHYTHM_THRESHOLD
        for pre, nm in (("af", "af"), ("na", "nonaf")):
            for src, lab in (("ret", "returned"), ("dev", "device"), ("tru", "truth")):
                o[f"{nm}_flag_share_{lab}"] = _ratio_mean(g(f"{pre}_{src}_{th}"), g(f"{pre}_n"), mp)
        o["af_flag_gain"] = (None if o["af_flag_share_returned"] is None
                             else o["af_flag_share_returned"] - o["af_flag_share_device"])
        o["nonaf_flag_excess"] = (0.0 if o["nonaf_flag_share_returned"] is None
                                  else o["nonaf_flag_share_returned"] - o["nonaf_flag_share_device"])
        if len(Bp):
            o["band_coverage_returned"] = _ratio_mean(gb("cov"), gb("n"), mb)
            o["band_coverage_device"] = _ratio_mean(gb("dcov"), gb("n"), mb)
            o["band_coverage_gain"] = (None if o["band_coverage_returned"] is None
                                       else o["band_coverage_returned"] - o["band_coverage_device"])
            o["band_device_intervals_kept"] = _ratio_mean(gb("dk"), gb("dn"), mb)
            o["band_kept_interval_mae_ms"] = _ratio_mean(gb("de"), gb("dk"), mb)
            o["band_hidden_device_recall"] = _ratio_mean(gb("hc"), gb("h"), mb)
            o["band_flag_share_returned"] = _ratio_mean(gb("fl"), gb("n"), mb)
            o["band_flag_share_device"] = _ratio_mean(gb("dfl"), gb("n"), mb)
            o["band_scoreable_share_returned"] = _ratio_mean(gb("ok"), gb("n"), mb)
            o["band_scoreable_share_device"] = _ratio_mean(gb("dok"), gb("n"), mb)
            for mode in ("awake", "asleep"):
                o[f"band_coverage_returned_{mode}"] = _ratio_mean(gb(f"cov_{mode}"), gb(f"n_{mode}"), mb)
                o[f"band_coverage_device_{mode}"] = _ratio_mean(gb(f"dcov_{mode}"), gb(f"n_{mode}"), mb)
                o[f"band_flag_share_returned_{mode}"] = _ratio_mean(gb(f"fl_{mode}"), gb(f"n_{mode}"), mb)
                o[f"band_flag_share_device_{mode}"] = _ratio_mean(gb(f"dfl_{mode}"), gb(f"n_{mode}"), mb)
                o[f"band_fill_share_{mode}"] = _ratio_mean(gb(f"cov_{mode}") - gb(f"dcov_{mode}"),
                                                           gb(f"n_{mode}") - gb(f"dcov_{mode}"), mb)
            # awake band readings against public wrist recordings, asleep against public finger recordings
            for mode, pubk in (("awake", "public_wrist_fill_share"), ("asleep", "public_finger_fill_share")):
                a, b = o[f"band_fill_share_{mode}"], o[pubk]
                o[f"band_minus_public_fill_share_{mode}"] = None if a is None or b is None else a - b
        return o

    point = metrics(np.ones(len(P)), np.ones(len(Bp)))
    rng = random.Random(SEED)
    boots = []
    for _ in range(N_BOOT):
        mp = np.bincount([rng.randrange(len(P)) for _ in P], minlength=len(P)).astype(float)
        mb = (np.bincount([rng.randrange(len(Bp)) for _ in Bp], minlength=len(Bp)).astype(float)
              if len(Bp) else np.zeros(0))
        boots.append(metrics(mp, mb))
    out = {}
    n_basis = {"public_people": len(P), "wrist_people": int(wrist.sum()), "band_people": len(Bp),
               "af_people": int(np.sum(g("af_n") > 0)), "nonaf_people": int(np.sum(g("na_n") > 0)),
               "people_with_device_gaps": int(np.sum(g("g") > 0))}
    for name, val in point.items():
        vals = [b[name] for b in boots]
        res = {"value": val, "ci": _ci(vals)}
        und = sum(v is None for v in vals)
        if und:
            res["n_resamples_undefined"] = und
        if name.startswith("band_"):
            res["n_people"] = len(Bp)
            res["claim"] = "band, descriptive (no ECG on the band): says what was returned, not that it is right"
        elif name.startswith("wrist_") or name.startswith("public_wrist_"):
            res["n_people"] = n_basis["wrist_people"]
        elif name.startswith("public_finger_"):
            res["n_people"] = len(P) - n_basis["wrist_people"]
        elif name.startswith("af_"):
            res["n_people"] = n_basis["af_people"]
        elif name.startswith("nonaf_"):
            res["n_people"] = n_basis["nonaf_people"]
        else:
            res["n_people"] = len(P)
        out[name] = res
    wall = float((protocol or {}).get("_run", {}).get("wall_seconds") or 0.0)
    n_all = sum(n_readings.values())
    out["seconds_per_1000_readings"] = {"value": (wall / n_all * 1000.0) if n_all else None, "ci": [None, None],
                                        "n_readings": n_all, "note": "wall time of the scored run; not resampled"}
    out["counts"] = dict(n_readings, **n_basis, true_intervals=int(g("t").sum()), returned_intervals=int(g("r").sum()),
                         device_intervals=int(g("dr").sum()), af_readings=int(g("af_n").sum()),
                         nonaf_readings=int(g("na_n").sum()))
    # point-only tables: recall, device recall and false share within each stratum, mean over people that have it
    tabs = {}
    for (name, key), d in sorted(tables.items()):
        people = sorted(d)
        a = np.array([d[p] for p in people])
        ones = np.ones(len(people))
        tabs.setdefault(name, {})[key] = {
            "interval_recall": _ratio_mean(a[:, 0], a[:, 1], ones),
            "device_interval_recall": _ratio_mean(a[:, 4], a[:, 1], ones),
            "false_interval_share": _ratio_mean(a[:, 2], a[:, 3], ones, zero_if_empty=True),
            "n_people": len(people), "n_true_intervals": int(a[:, 1].sum())}
    out["tables_point_only"] = tabs
    also = {}
    ones = np.ones(len(P))
    for th in RHYTHM_THRESHOLDS_ALSO:
        for pre, nm in (("af", "af"), ("na", "nonaf")):
            for src, lab in (("ret", "returned"), ("dev", "device"), ("tru", "truth")):
                also[f"{nm}_flag_share_{lab}_at_{th}"] = _ratio_mean(g(f"{pre}_{src}_{th}"), g(f"{pre}_n"), ones)
    for pre, nm in (("af", "af"), ("na", "nonaf")):
        for src, lab in (("ret", "returned"), ("dev", "device"), ("tru", "truth")):
            also[f"{nm}_scoreable_share_{lab}"] = _ratio_mean(g(f"{pre}_{src}_ok"), g(f"{pre}_n"), ones)
    out["rhythm_model_detail_point_only"] = dict(also, threshold=RHYTHM_THRESHOLD,
                                                 note="fixed comparison threshold, not a calibrated operating point; "
                                                      "fewer than 20 intervals = not scoreable = not flagged")
    out["scoring_notes"] = (
        "Public: correct = both ends within 0.10 s and length within 50 ms of one true interval after one constant "
        "offset per reading (-0.25..0.25 s, chosen to maximise correct intervals); true intervals = consecutive "
        "ECG-timed pulses 300..2000 ms inside the reading; pooled within person, mean over people; device_* = the "
        "device-style series of the inputs scored the same way. Band metrics are descriptive: coverage = share of the "
        "40 s covered by intervals; band_device_intervals_kept = share of the device's own 300..2000 ms intervals "
        "returned within tolerance; band_hidden_device_recall = share of deliberately hidden device intervals "
        "returned within tolerance (an upper bound for real gaps: hidden intervals lie where the firmware could read "
        "the signal). Bootstrap over people (2000, seed 20261205), public people and band people resampled "
        "separately. Only public metrics can support accuracy claims, and only about public recordings.")
    return out
