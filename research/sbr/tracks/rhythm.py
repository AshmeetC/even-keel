"""Rhythm track: score how AF-like (irregularly irregular) each 45 s burst of beat intervals is. Protocol:
protocol/rhythm.json.

Benchmark files (one JSON file per subject, the unit of independence):
  inputs/<subject>.json  {"subject": id, "bursts": [{"burst_id", "duration_s", "rr_ms"}]}
  labels/<subject>.json  {"subject", "source", "kind": "public" | "band",
                          "bursts": [{"burst_id", "label": "af" | "not_af" | "band", "tag", "form", "pair", ...}]}
      form: "clean" | "degraded" (public ECG windows, each given in both forms) or "band" (real band bursts).
      tag (not_af only): "sinus" | "ectopy" | "other_arrhythmia" | "unknown" (sources without beat types).
Predictions: <out>/predictions.csv, header 'subject,burst_id,score', one finite score per burst.
"""
import csv
import json
import math
import random
import shutil
from pathlib import Path

import numpy as np

from . import compare_dirs
from ..util import N_BOOT, SEED

HEADER = ["subject", "burst_id", "score"]
BAND_RATE = 1.0 / 2000.0
STATELESS_N = 400
# Heart-rate bins for the rate-matched sensitivity (verifier defect D1): bin edges on the burst's own median
# interval, 50 ms wide from 350 to 1600 ms, open at both ends. Fixed here, not fitted to any split.
RATE_EDGES = np.arange(350.0, 1600.0 + 1e-9, 50.0)
RATE_BANDS = ((0, 600), (600, 800), (800, 1000), (1000, 1e9))


def smoke_inputs(src, dest, n_first=4, n_largest=2):
    """Smoke set for submit (verifier defect D4): the first n_first dev files by name plus the n_largest largest
    files. Public files hold at most 400 bursts, band files thousands, so the smoke set always mixes both kinds and
    the contract checks at submit see band-sized files whatever the pseudonyms of a rebuild are."""
    src, dest = Path(src), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    files = sorted(src.glob("*.json"))
    pick = list(files[:n_first])
    for p in sorted(files, key=lambda p: (-p.stat().st_size, p.name)):
        if len([q for q in pick if q not in files[:n_first]]) >= n_largest:
            break
        if p not in pick:
            pick.append(p)
    for p in pick:
        shutil.copy2(p, dest / p.name)
    return dest


def describe():
    return """RHYTHM TRACK (benchmark rhythm/v1). For each 45-second burst of beat-to-beat intervals, output a score:
higher = more like the irregularly irregular rhythm of atrial fibrillation. The result is used to flag candidate
episodes on a wellness band; it is a screen, not a diagnosis, and must never be worded as one.

INPUTS: --inputs <dir> holds one file per subject (person): <dir>/<subject>.json =
  {"subject": "s1a2b3c4d5",
   "bursts": [
     {"burst_id": "b0123456789ab",   # unique; the order of bursts in a file is random, NOT time order
      "duration_s": 45.0,
      "rr_ms": [812, 798, ...]}, ...]}   # intervals in whole ms, in time order, all inside one 45 s window.
                                         # Only 300..2000 ms are kept (the band's own filter); at least 20 per burst.
                                         # Intervals the band did not report are simply absent: two neighbouring
                                         # values need not be contiguous in time. Missed or extra beats occur.
  Bursts come from (a) public ECG rhythm databases (older patients, mostly with paroxysmal or persistent AF),
  each window given twice under unrelated ids: once from the annotated beats and once degraded to look like the
  band (dropouts, rare missed/extra beats and timing error measured on real band data); and (b) real band bursts
  from young adults with no known arrhythmia, awake and asleep, cut to the same 45 s format. Nothing in the
  inputs says which is which, and your score must not try to find out: score each burst from its own rr_ms only.

OUTPUT: write <out>/predictions.csv (UTF-8), header exactly
  subject,burst_id,score
  and exactly one row per input burst; score a finite number (no NaN, no empty cells). Ties are allowed but count
  fractionally at the threshold. The same inputs must give byte-identical output. No network.

CONTRACT CHECKS (any failure is a contract violation): determinism (two runs identical);
  one_score_per_burst_no_nans; stateless_per_burst (400 bursts, each alone in its own file with fresh ids, must get
  exactly the same scores); device_blind (all bursts re-dealt into new files that mix band and public bursts, fresh
  subject and burst ids, must get exactly the same scores).

SCORING (protocol/rhythm.json):
  tau_band: threshold at which 1 in 2000 band bursts of the evaluated split is flagged (score > tau flagged;
    == tau flagged with a fractional weight), each band person weighted equally.
  af_sensitivity_at_band_budget (primary, max): fraction of 'af' bursts (degraded form) flagged at tau_band, mean
    within each subject, then mean over subjects with 'af' bursts.
  auroc_af_vs_not (max): af vs not_af bursts, degraded form, pooled (ties count 1/2).
  ectopy_flag_fraction / sinus_flag_fraction (min; degraded form): flagged share of 'ectopy' / 'sinus' bursts,
    mean within subject then over subjects that have them. Constraint: sinus_flag_fraction <= 0.01.
  af_sensitivity_clean (max): the primary on the clean form. seconds_per_1000_bursts (min).
  af_sensitivity_rate_matched (reported; max): the primary with af bursts reweighted so their heart rate (burst
    median interval, 50 ms bins) is distributed like the band's; same tau_band. The labelled AF patients have much
    faster rates than the band wearers, so a score can raise the primary by heart rate alone; this metric shows how
    much of a gain is rhythm. Also af_sensitivity_by_median_interval and, for the primary, the range over leaving
    out each band person in turn (leave_one_band_person_out).
  95% intervals: bootstrap over subjects (2000 resamples, seed 20261205); in each resample both the labelled
  subjects and the band people are resampled and tau_band is recomputed. Each metric carries the numbers of
  subjects and bursts it rests on. Also reported by source dataset (at the point tau).
  Labels: 'af' = >= 80% of the window annotated AFIB/AFL; 'not_af' = none of it; tags from rhythm and beat
  annotations (ectopy = >= 3 ectopic beats). The dev labels are in the benchmark's dev/labels/; val and final are
  sealed. candidate.json 'uses': ["ibi"]."""


# ------------------------------------------------------------------ reading
def _inputs(inputs_dir):
    out = {}
    for p in sorted(Path(inputs_dir).glob("*.json")):
        out[p.stem] = json.loads(p.read_text(encoding="utf-8"))
    return out


def _input_keys(inputs_dir):
    return {(str(d["subject"]), str(b["burst_id"])) for d in _inputs(inputs_dir).values() for b in d["bursts"]}


def _read_rows(pred_dir):
    with open(Path(pred_dir) / "predictions.csv", "r", encoding="utf-8", newline="") as f:
        return list(csv.reader(f))


def _parse(s):
    v = float(s.strip())
    if not math.isfinite(v):
        raise ValueError(f"score {s!r} is not finite")
    return v


def _pred(pred_dir):
    return {(r[0].strip(), r[1].strip()): _parse(r[2]) for r in _read_rows(pred_dir)[1:] if len(r) == 3}


def validate_predictions(pred_dir, inputs_dir):
    p = Path(pred_dir) / "predictions.csv"
    if not p.is_file():
        return ["one_score_per_burst_no_nans: predictions.csv missing"]
    try:
        rows = _read_rows(pred_dir)
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return [f"one_score_per_burst_no_nans: unreadable predictions.csv ({e})"]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        return ["one_score_per_burst_no_nans: header must be 'subject,burst_id,score'"]
    want = _input_keys(inputs_dir)
    seen, bad = {}, []
    for r in rows[1:]:
        if not r:
            continue
        if len(r) != 3:
            bad.append(f"bad row {r[:4]}")
            continue
        key = (r[0].strip(), r[1].strip())
        try:
            _parse(r[2])
        except ValueError as e:
            bad.append(f"{key}: {e}")
        seen[key] = seen.get(key, 0) + 1
    problems = []
    if bad:
        problems.append(f"one_score_per_burst_no_nans: {len(bad)} invalid rows, e.g. {bad[:3]}")
    missing = sorted(want - set(seen))
    if missing:
        problems.append(f"one_score_per_burst_no_nans: {len(missing)} bursts without a row, e.g. {missing[:3]}")
    unknown = sorted(set(seen) - want)
    if unknown:
        problems.append(f"one_score_per_burst_no_nans: {len(unknown)} rows for unknown bursts, e.g. {unknown[:3]}")
    dup = sorted(k for k, n in seen.items() if n > 1)
    if dup:
        problems.append(f"one_score_per_burst_no_nans: {len(dup)} bursts scored more than once, e.g. {dup[:3]}")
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


def _write(objs, d):
    d = Path(d)
    d.mkdir(parents=True, exist_ok=True)
    for o in objs:
        (d / f"{o['subject']}.json").write_text(json.dumps(o, separators=(",", ":")), encoding="utf-8", newline="\n")


def _flat(inp):
    """[(subject, burst)] in a fixed order."""
    return [(str(d["subject"]), b) for k in sorted(inp) for d in [inp[k]] for b in d["bursts"]]


def _compare(base, new, keymap, check, what):
    diffs = []
    for (ns, nb), (os_, ob) in keymap.items():
        a, b = base.get((os_, ob)), new.get((ns, nb))
        if b is None or a is None or a != b:
            diffs.append(f"{ob}: {a} -> {b}")
    if diffs:
        return [{"check": check, "evidence": f"{what}: {len(diffs)} of {len(keymap)} scores changed, e.g. {diffs[:5]}"}]
    return []


def contract_checks(run, inputs_dir):
    """determinism, one_score_per_burst_no_nans, stateless_per_burst, device_blind."""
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
    flat = _flat(inp)
    used = {s for s, _ in flat} | {b["burst_id"] for _, b in flat}
    rng = random.Random(SEED)
    root = Path(run.work_root)

    # stateless_per_burst: a sample of bursts, each alone in its own file, fresh ids
    pick = sorted(rng.sample(range(len(flat)), min(STATELESS_N, len(flat))))
    sids = _fresh_ids(rng, len(pick), "s", 10, used)
    bids = _fresh_ids(rng, len(pick), "b", 12, used)
    objs, keymap = [], {}
    for i, sid, bid in zip(pick, sids, bids):
        s, b = flat[i]
        objs.append({"subject": sid, "bursts": [dict(b, burst_id=bid)]})
        keymap[(sid, bid)] = (s, b["burst_id"])
    d1 = root / "rhythm_stateless" / "inputs"
    _write(objs, d1)
    r = run(d1)
    if r.exit != "ok" or validate_predictions(r.out_dir, d1):
        problems.append({"check": "stateless_per_burst", "evidence": f"run on single-burst files exited {r.exit}"})
    else:
        problems += _compare(base, _pred(r.out_dir), keymap, "stateless_per_burst",
                             f"{len(pick)} bursts each alone in its own file with fresh ids")

    # device_blind: every burst re-dealt into new files (mixing band and public people), fresh ids, random order
    order = list(range(len(flat)))
    rng.shuffle(order)
    sizes = [len(inp[k]["bursts"]) for k in sorted(inp)]
    rng.shuffle(sizes)
    sids = _fresh_ids(rng, len(sizes), "s", 10, used)
    bids = _fresh_ids(rng, len(flat), "b", 12, used)
    objs, keymap, pos = [], {}, 0
    for sid, n in zip(sids, sizes):
        bursts = []
        for j in order[pos:pos + n]:
            s, b = flat[j]
            nb = bids[j]
            bursts.append(dict(b, burst_id=nb))
            keymap[(sid, nb)] = (s, b["burst_id"])
        pos += n
        bursts.sort(key=lambda x: x["burst_id"])
        objs.append({"subject": sid, "bursts": bursts})
    d2 = root / "rhythm_device_blind" / "inputs"
    _write(objs, d2)
    r = run(d2)
    if r.exit != "ok" or validate_predictions(r.out_dir, d2):
        problems.append({"check": "device_blind", "evidence": f"run on re-dealt files exited {r.exit}"})
    else:
        problems += _compare(base, _pred(r.out_dir), keymap, "device_blind",
                             "all bursts re-dealt into new mixed files with fresh subject and burst ids")
    return problems


# ------------------------------------------------------------------ scoring helpers
def compute_tau(band_scores, rate=BAND_RATE):
    """band_scores: list of 1-d arrays, one per band person (each person total weight 1). Returns (tau, q):
    bursts scoring > tau are flagged, == tau flagged with weight q, so that the person-weighted flagged share is
    exactly `rate`."""
    x = np.concatenate(band_scores)
    w = np.concatenate([np.full(len(s), 1.0 / len(s)) for s in band_scores])
    target = rate * len(band_scores)
    uniq, inv = np.unique(x, return_inverse=True)
    wsum = np.bincount(inv, weights=w, minlength=len(uniq))
    at_or_above = np.cumsum(wsum[::-1])[::-1]
    k = int(np.flatnonzero(at_or_above >= target * (1 - 1e-12)).max())   # largest value with >= target at or above
    above = at_or_above[k] - wsum[k]
    q = (target - above) / wsum[k] if wsum[k] > 0 else 0.0
    return float(uniq[k]), float(min(1.0, max(0.0, q)))


def flag(x, tau, q):
    x = np.asarray(x, float)
    return np.where(x > tau, 1.0, np.where(x == tau, q, 0.0))


class _Group:
    """Scores of one kind of burst across subjects, for fast per-subject flagged fractions."""

    def __init__(self, per_subject):   # list (aligned to subjects) of arrays (possibly empty)
        self.n = np.array([len(a) for a in per_subject], float)
        self.x = np.concatenate([np.asarray(a, float) for a in per_subject]) if per_subject else np.zeros(0)
        self.idx = np.concatenate([np.full(len(a), i) for i, a in enumerate(per_subject)]) if per_subject \
            else np.zeros(0, int)
        self.m = len(per_subject)

    def frac(self, tau, q):
        f = np.bincount(self.idx, weights=flag(self.x, tau, q), minlength=self.m)
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.where(self.n > 0, f / np.maximum(self.n, 1), np.nan)


def _mean_over(fr, mult):
    """Mean over subjects with defined values, each counted mult times (bootstrap multiplicity)."""
    ok = np.isfinite(fr) & (mult > 0)
    if not ok.any():
        return None
    return float(np.sum(fr[ok] * mult[ok]) / np.sum(mult[ok]))


def _auroc(pos_x, pos_w, neg_x, neg_w):
    if pos_w.sum() <= 0 or neg_w.sum() <= 0:
        return None
    x = np.concatenate([pos_x, neg_x])
    uniq, inv = np.unique(x, return_inverse=True)
    pw = np.bincount(inv[:len(pos_x)], weights=pos_w, minlength=len(uniq))
    nw = np.bincount(inv[len(pos_x):], weights=neg_w, minlength=len(uniq))
    below = np.concatenate([[0.0], np.cumsum(nw)[:-1]])
    return float(np.sum(pw * (below + 0.5 * nw)) / (pw.sum() * nw.sum()))


def _ci(vals):
    v = sorted(x for x in vals if x is not None)
    if not v:
        return [None, None]
    return [v[int(0.025 * (len(v) - 1))], v[int(round(0.975 * (len(v) - 1)))]]


def score(pred_dir, labels_dir, inputs_dir, protocol):
    pred = _pred(pred_dir)
    # median interval of every burst, from the inputs (for the rate-matched sensitivity)
    med = {(str(d["subject"]), str(b["burst_id"])): float(np.median(b["rr_ms"])) if b["rr_ms"] else 0.0
           for d in _inputs(inputs_dir).values() for b in d["bursts"]}
    pub, band = [], []   # pub: (sid, source, {kind: array}); band: (sid, scores, states)
    pub_rate, band_rate = [], []   # rate bin per burst: pub {kind: array} for af kinds; band array
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        sid = str(lab["subject"])
        g, gm = {}, {}
        st = []
        for b in lab["bursts"]:
            key = (sid, str(b["burst_id"]))
            if key not in pred:
                raise ValueError(f"no prediction for {key}; validate_predictions should have refused this run")
            v = pred[key]
            if b["label"] == "band":
                g.setdefault("band", []).append(v)
                gm.setdefault("band", []).append(med.get(key, 0.0))
                st.append(b.get("state") or "unknown")
            else:
                g.setdefault(f"{b['label']}_{b['form']}", []).append(v)
                gm.setdefault(f"{b['label']}_{b['form']}", []).append(med.get(key, 0.0))
                if b["label"] == "not_af":
                    g.setdefault(f"{b['tag']}_{b['form']}", []).append(v)
        rbin = {k: np.digitize(np.array(v, float), RATE_EDGES) for k, v in gm.items()}
        if lab.get("kind") == "band":
            if g.get("band"):
                band.append((sid, np.array(g["band"], float), np.array(st)))
                band_rate.append(rbin["band"])
        else:
            pub.append((sid, lab.get("source", "?"), {k: np.array(v, float) for k, v in g.items()}))
            pub_rate.append(rbin)
    if not band:
        raise ValueError("no band bursts in this split: tau_band undefined")
    kinds = ["af_degraded", "af_clean", "not_af_degraded", "not_af_clean", "ectopy_degraded", "ectopy_clean",
             "sinus_degraded", "sinus_clean", "other_arrhythmia_degraded", "unknown_degraded"]
    G = {k: _Group([p[2].get(k, np.zeros(0)) for p in pub]) for k in kinds}
    nbins = len(RATE_EDGES) + 1
    RB = {k: (np.concatenate([r.get(k, np.zeros(0, int)) for r in pub_rate]).astype(int) if pub_rate
              else np.zeros(0, int)) for k in ("af_degraded", "af_clean")}
    band_rate_mass = [np.bincount(r, minlength=nbins) / len(r) for r in band_rate]
    n_pub = len(pub)
    band_scores = [b[1] for b in band]

    def rate_matched(k, mult, bidx, tau, q, lo=0, hi=None):
        """AF sensitivity with each af burst weighted (1/its subject's af count) x (band mass / af mass in its
        heart-rate bin), so that the af bursts have the band's person-weighted median-interval distribution.
        lo/hi restrict to rate bins [lo, hi) (used for the by-rate table). None if undefined."""
        grp, rb = G[k], RB[k]
        if not len(grp.x):
            return None
        ws = mult[grp.idx] / np.maximum(grp.n[grp.idx], 1.0)
        pa = np.bincount(rb, weights=ws, minlength=nbins)
        pb = np.sum([band_rate_mass[i] for i in bidx], axis=0)
        if pa.sum() <= 0 or pb.sum() <= 0:
            return None
        r = np.where(pa > 0, (pb / pb.sum()) / np.where(pa > 0, pa / pa.sum(), 1.0), 0.0)
        w = ws * r[rb]
        if hi is not None:
            w = w * ((rb >= lo) & (rb < hi))
        if w.sum() <= 0:
            return None
        return float(np.sum(w * flag(grp.x, tau, q)) / w.sum())

    def metrics(mult, bidx):
        bscores = [band_scores[i] for i in bidx]
        tau, q = compute_tau(bscores)
        out = {}
        for name, k in (("af_sensitivity_at_band_budget", "af_degraded"), ("af_sensitivity_clean", "af_clean"),
                        ("ectopy_flag_fraction", "ectopy_degraded"), ("sinus_flag_fraction", "sinus_degraded"),
                        ("ectopy_flag_fraction_clean", "ectopy_clean"), ("sinus_flag_fraction_clean", "sinus_clean"),
                        ("other_arrhythmia_flag_fraction", "other_arrhythmia_degraded"),
                        ("not_af_untyped_flag_fraction", "unknown_degraded")):
            out[name] = _mean_over(G[k].frac(tau, q), mult)
        for name, form in (("auroc_af_vs_not", "degraded"), ("auroc_af_vs_not_clean", "clean")):
            P, N = G[f"af_{form}"], G[f"not_af_{form}"]
            out[name] = _auroc(P.x, mult[P.idx] if len(P.x) else np.zeros(0), N.x,
                               mult[N.idx] if len(N.x) else np.zeros(0))
        out["af_sensitivity_rate_matched"] = rate_matched("af_degraded", mult, bidx, tau, q)
        out["af_sensitivity_rate_matched_clean"] = rate_matched("af_clean", mult, bidx, tau, q)
        out["_tau"] = (tau, q)
        return out

    ones = np.ones(n_pub)
    all_band = list(range(len(band)))
    point = metrics(ones, all_band)
    tau, q = point.pop("_tau")
    rng = random.Random(SEED)
    boots = []
    boots_fixed = []
    for _ in range(N_BOOT):
        mult = np.bincount([rng.randrange(n_pub) for _ in range(n_pub)], minlength=n_pub).astype(float)
        bidx = [rng.randrange(len(band)) for _ in range(len(band))]
        m = metrics(mult, bidx)
        m.pop("_tau")
        boots.append(m)
        boots_fixed.append(_mean_over(G["af_degraded"].frac(tau, q), mult))

    def nsub(k):
        return int(np.sum(G[k].n > 0))

    def nb(k):
        return int(G[k].n.sum())

    basis = {"af_sensitivity_at_band_budget": ("af_degraded",), "af_sensitivity_clean": ("af_clean",),
             "ectopy_flag_fraction": ("ectopy_degraded",), "sinus_flag_fraction": ("sinus_degraded",),
             "ectopy_flag_fraction_clean": ("ectopy_clean",), "sinus_flag_fraction_clean": ("sinus_clean",),
             "other_arrhythmia_flag_fraction": ("other_arrhythmia_degraded",),
             "not_af_untyped_flag_fraction": ("unknown_degraded",),
             "auroc_af_vs_not": ("af_degraded", "not_af_degraded"),
             "auroc_af_vs_not_clean": ("af_clean", "not_af_clean"),
             "af_sensitivity_rate_matched": ("af_degraded",), "af_sensitivity_rate_matched_clean": ("af_clean",)}
    out = {}
    for name, val in point.items():
        vals = [b[name] for b in boots]
        res = {"value": val, "ci": _ci(vals)}
        und = sum(v is None for v in vals)
        if und:
            res["n_resamples_undefined"] = und
        ks = basis[name]
        res["n_subjects"] = int(np.sum(np.sum([G[k].n > 0 for k in ks], axis=0) > 0))
        res["n_bursts"] = sum(nb(k) for k in ks)
        res["n_band_people"] = len(band)
        out[name] = res
    out["af_sensitivity_at_band_budget"]["ci_tau_fixed"] = _ci(boots_fixed)
    # D1 (heart-rate shortcut): sensitivity by heart rate at the point tau, and the rate-matched metric's meaning
    pa_all = np.bincount(RB["af_degraded"], minlength=nbins) if len(RB["af_degraded"]) else np.zeros(nbins)
    pb_all = np.sum(band_rate_mass, axis=0)
    out["af_sensitivity_rate_matched"]["note"] = (
        "af bursts (degraded) reweighted so that their median-interval distribution (50 ms bins, 350..1600 ms) "
        "equals the band's person-weighted one; same tau_band as the primary. A score that gains only by heart rate "
        "gains nothing here. band_mass_in_bins_without_af is the band share this metric cannot represent.")
    out["af_sensitivity_rate_matched"]["band_mass_in_bins_without_af"] = float(pb_all[pa_all == 0].sum() /
                                                                                max(pb_all.sum(), 1e-12))
    by_rate = {}
    for lo_ms, hi_ms in RATE_BANDS:
        lo, hi = int(np.digitize(lo_ms, RATE_EDGES)), int(np.digitize(hi_ms, RATE_EDGES)) if hi_ms < 1e8 else nbins
        sel = (RB["af_degraded"] >= lo) & (RB["af_degraded"] < hi)
        P = G["af_degraded"]
        per = np.bincount(P.idx[sel], weights=flag(P.x[sel], tau, q), minlength=n_pub) if sel.any() else np.zeros(n_pub)
        cnt = np.bincount(P.idx[sel], minlength=n_pub) if sel.any() else np.zeros(n_pub)
        fr = np.where(cnt > 0, per / np.maximum(cnt, 1), np.nan)
        name = f"{lo_ms}-{int(hi_ms)}ms" if hi_ms < 1e8 else f">={lo_ms}ms"
        by_rate[name] = {"af_sensitivity": _mean_over(fr, ones), "n_subjects": int(np.sum(cnt > 0)),
                         "n_af_bursts": int(sel.sum()),
                         "band_share_person_weighted": float(pb_all[lo:hi].sum() / max(pb_all.sum(), 1e-12))}
    out["af_sensitivity_by_median_interval"] = by_rate
    # D3 (few band people): the primary at tau recomputed with each band person left out in turn
    if len(band) > 1:
        lopo = []
        for j in range(len(band)):
            tj, qj = compute_tau([s for i, s in enumerate(band_scores) if i != j])
            lopo.append(_mean_over(G["af_degraded"].frac(tj, qj), ones))
        lopo = [v for v in lopo if v is not None]
        out["af_sensitivity_at_band_budget"]["leave_one_band_person_out"] = {
            "min": min(lopo) if lopo else None, "max": max(lopo) if lopo else None, "n_band_people": len(band)}
    n_scored = len(pred)
    wall = float((protocol or {}).get("_run", {}).get("wall_seconds") or 0.0)
    out["seconds_per_1000_bursts"] = {"value": (wall / n_scored * 1000.0) if n_scored else None, "ci": [None, None],
                                      "n_bursts": n_scored, "note": "wall time of the scored run; not resampled"}
    # operating point and band flag shares
    per_state = {}
    for st in ("awake", "asleep", "unknown"):
        fr = [float(np.mean(flag(s[st_ == st], tau, q))) for _, s, st_ in band if np.any(st_ == st)]
        per_state[st] = {"mean_over_people": float(np.mean(fr)) if fr else None, "n_people": len(fr),
                         "n_bursts": int(sum(int(np.sum(st_ == st)) for _, _, st_ in band))}
    out["tau_band"] = {"value": tau, "q_at_tie": q, "ci": [None, None], "n_band_people": len(band),
                       "n_band_bursts": int(sum(len(s) for s in band_scores)),
                       "band_flag_fraction_by_state": per_state,
                       "flags_per_person_per_band_burst": float(np.mean([np.mean(flag(s, tau, q))
                                                                          for s in band_scores]))}
    # by source, at the point tau (no intervals)
    by = {}
    for src in sorted({p[1] for p in pub}):
        mult = np.array([1.0 if p[1] == src else 0.0 for p in pub])
        blk = {}
        for name, k in (("af_sensitivity_at_band_budget", "af_degraded"), ("af_sensitivity_clean", "af_clean"),
                        ("ectopy_flag_fraction", "ectopy_degraded"), ("sinus_flag_fraction", "sinus_degraded"),
                        ("not_af_untyped_flag_fraction", "unknown_degraded")):
            sel = mult[:] > 0
            blk[name] = {"value": _mean_over(G[k].frac(tau, q), mult),
                         "n_subjects": int(np.sum((G[k].n > 0) & sel)), "n_bursts": int(G[k].n[sel].sum())}
        P, N = G["af_degraded"], G["not_af_degraded"]
        blk["auroc_af_vs_not"] = {"value": _auroc(P.x, mult[P.idx], N.x, mult[N.idx]),
                                  "n_af": int(P.n[mult > 0].sum()), "n_not_af": int(N.n[mult > 0].sum())}
        by[src] = blk
    out["by_source"] = by
    out["scoring_notes"] = ("tau_band: person-weighted 1/2000 of the split's band bursts flagged, ties fractional; "
                            "flag fractions: mean within subject then over subjects; AUROC pooled over bursts, ties 1/2; "
                            "bootstrap over subjects (2000, seed 20261205) resamples labelled subjects AND band people and "
                            "recomputes tau_band in each resample; ci_tau_fixed holds tau at its point value; resamples "
                            "where a metric is undefined are skipped and counted; by_source at the point tau. "
                            "af_sensitivity_rate_matched: primary with af bursts reweighted to the band's heart-rate "
                            "(median interval) distribution, same tau; af_sensitivity_by_median_interval at the point "
                            "tau; leave_one_band_person_out: primary range with tau recomputed without each band person.")
    return out
