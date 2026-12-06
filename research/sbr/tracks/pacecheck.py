"""Pacecheck track: is this person breathing at the pacer rate f during this window? Protocol: protocol/pacecheck.json.

Benchmark files (pacecheck/v1):
  inputs/trials.jsonl  one trial per line, in trial-id order:
     {"trial_id", "window_s", "pacer_bpm", "rr_ms": [int...], "ref_rr_ms": [int...] | null}
  labels/trials.jsonl  {"trial_id", "subject", "window_s", "pacer_bpm", "label" 0/1,
                        "kind": positive|free|wrong_rate|slow_rhythm, "source", "rr_source", "ref_bpm", ...}
Predictions: <out>/scores.csv, header 'trial_id,score', one finite score per trial (higher = more likely paced at f).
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

HEADER = ["trial_id", "score"]
WINDOWS = (15, 20, 30, 45)
INPUT_FILE = "trials.jsonl"
STATELESS_KEEP = 0.5     # share of trials kept in the stateless check
STATELESS_SEED = 20261205
REL_TOL = 1e-9


def describe():
    return """PACECHECK TRACK (benchmark pacecheck/v1). A product paces a person's breathing at a known rate f
(4.5-6.5 breaths/min). For each trial, return a score for 'this person is breathing at f during this window'.

INPUTS: --inputs <dir> holds ONE file, <dir>/trials.jsonl, one JSON object per line:
  {"trial_id": "t0123456789abcd",   # opaque; file order is trial-id order and carries no meaning
   "window_s": 20,                 # W: 15, 20, 30 or 45; the trial is the first W seconds of a 45 s burst
   "pacer_bpm": 5.5,               # f, the pacer rate being tested (one of 4.5, 5, 5.5, 6, 6.5)
   "rr_ms": [812, 798, ...],       # beat-to-beat intervals in whole ms, time order, all inside the W seconds;
                                   # unfiltered (may contain missed or extra beats). Every source has random
                                   # beat-time noise added up to a common floor (sd about 15 ms; noisier wrist
                                   # sources unchanged) and is then put on one 1 ms grid with a small dither.
                                   # All positives come from ONE ECG study (see LEAKAGE below).
   "ref_rr_ms": [790, ...] | null} # 45 s of the same person breathing freely (not paced) in the same recording,
                                   # never overlapping the trial; null where none exists
  Nothing else is given (no subject, no source, no sensor type, no timestamps).

OUTPUT: <out>/scores.csv (UTF-8), header exactly 'trial_id,score', exactly one row per trial, score a finite
  number (no decline: give a low score instead). Example:
    trial_id,score
    t0123456789abcd,0.734
  Same inputs -> byte-identical output. No network.

CONTRACT CHECKS: determinism (two runs); one_score_per_trial_no_nans; stateless_per_trial: the harness reruns the
  candidate on a random half of the trials in a shuffled order and every remaining trial's score must equal its
  score in the full run (relative tolerance 1e-9). Each trial must be scored on its own: no per-subject, per-file
  or cross-trial normalisation, ranking or matching.

SCORING (protocol/pacecheck.json). Positives: metronome-paced windows at their true rate. Negatives: 'free' (not
  paced; dropped if the reference rate is within 1/min of f), 'wrong_rate' (paced window, f >= 1/min from the
  metronome), 'slow_rhythm' (free, breathing >= 10/min, intervals' dominant oscillation at 0.08-0.12 Hz with at
  least half the 0.04-0.5 Hz power in 0.07-0.13 Hz, judged on the 45 s burst; the label is shared by all four W).
  f for every kind of negative has the same distribution as for positives.
  For each W, tau = threshold flagging 5% of negatives of that W, every subject weighted equally, ties counted
  fractionally (a trial exactly at tau counts as the fraction of a flag that makes the negatives' total 5%).
  sensitivity_w20 (primary): share of positive 20 s trials above tau, mean within paced subject, mean over
  subjects. Also sensitivity_w15/w30/w45, sensitivity_w20_at_1pct, slow_rhythm_flag_fraction_w30,
  wrong_rate_flag_fraction_w30 (constraint <= 0.15), auroc_w20 (pooled over 20 s trials, ties half),
  seconds_per_1000_trials. 95% intervals by bootstrap over subjects (2000 resamples, seed 20261205).
  A constant score gives every sensitivity = the flag rate (0.05) by the fractional-tie rule.
  The labelled dev split is dev/labels/trials.jsonl; val and final are sealed.

LEAKAGE (known, not removable with this data): all positives are from one ECG study whose people differ from
  the negatives' (younger, slower and deeper habitual breathing, strong respiratory sinus arrhythmia), and the
  reference window and the trial window show it even with the common noise floor. A score that recognises
  'this looks like that study' rather than breathing at f will raise wrong_rate_flag_fraction_w30 (wrong_rate
  trials are the same windows) and will not survive verification. Use the oscillation at f.
candidate.json 'uses': ["ibi"]."""


# ------------------------------------------------------------------ reading
def _read_jsonl(p):
    with open(p, "r", encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def _trial_ids(inputs_dir):
    return [str(r["trial_id"]) for r in _read_jsonl(Path(inputs_dir) / INPUT_FILE)]


def _parse_score(s):
    v = float(s.strip())
    if not math.isfinite(v):
        raise ValueError(f"score {s!r} not finite")
    return v


def _read_scores(pred_dir):
    with open(Path(pred_dir) / "scores.csv", "r", encoding="utf-8", newline="") as f:
        rows = list(csv.reader(f))
    return rows


def validate_predictions(pred_dir, inputs_dir):
    p = Path(pred_dir) / "scores.csv"
    if not p.is_file():
        return ["one_score_per_trial_no_nans: scores.csv missing"]
    try:
        rows = _read_scores(pred_dir)
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return [f"one_score_per_trial_no_nans: unreadable scores.csv ({e})"]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        return ["one_score_per_trial_no_nans: header must be 'trial_id,score'"]
    want = set(_trial_ids(inputs_dir))
    seen, bad = {}, []
    for r in rows[1:]:
        if not r:
            continue
        if len(r) != 2:
            bad.append(f"bad row {r[:3]}")
            continue
        try:
            _parse_score(r[1])
        except ValueError as e:
            bad.append(f"{r[0]}: {e}")
        seen[r[0].strip()] = seen.get(r[0].strip(), 0) + 1
    problems = []
    if bad:
        problems.append(f"one_score_per_trial_no_nans: {len(bad)} invalid rows (missing, NaN or infinite score), "
                        f"e.g. {bad[:3]}")
    missing = sorted(want - set(seen))
    if missing:
        problems.append(f"one_score_per_trial_no_nans: {len(missing)} trials without a row, e.g. {missing[:3]}")
    unknown = sorted(set(seen) - want)
    if unknown:
        problems.append(f"one_score_per_trial_no_nans: {len(unknown)} rows for unknown trials, e.g. {unknown[:3]}")
    dup = sorted(k for k, n in seen.items() if n > 1)
    if dup:
        problems.append(f"one_score_per_trial_no_nans: {len(dup)} trials scored more than once, e.g. {dup[:3]}")
    return problems


def _scores(pred_dir):
    out = {}
    for r in _read_scores(pred_dir)[1:]:
        if len(r) == 2:
            try:
                out[r[0].strip()] = _parse_score(r[1])
            except ValueError:
                pass
    return out


def perturbed_inputs(inputs_dir, dest, keep=STATELESS_KEEP, seed=STATELESS_SEED):
    """A random subset of the trials (share keep) in shuffled order, same byte format per line."""
    src = Path(inputs_dir) / INPUT_FILE
    with open(src, "r", encoding="utf-8", newline="") as f:
        lines = [ln for ln in f.read().split("\n") if ln.strip()]
    rng = random.Random(seed)
    n_keep = max(1, int(round(keep * len(lines)))) if len(lines) > 1 else len(lines)
    sub = rng.sample(lines, n_keep)
    rng.shuffle(sub)
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    (dest / INPUT_FILE).write_text("".join(ln + "\n" for ln in sub), encoding="utf-8", newline="\n")
    return dest


def stateless_problems(full_scores, part_scores):
    diffs = []
    for tid, v in part_scores.items():
        if tid not in full_scores:
            continue
        a = full_scores[tid]
        if abs(a - v) > REL_TOL * max(1.0, abs(a), abs(v)):
            diffs.append((tid, a, v))
    if diffs:
        return [{"check": "stateless_per_trial",
                 "evidence": f"{len(diffs)} of {len(part_scores)} trials changed score when other trials were "
                             f"removed and the order shuffled, e.g. {diffs[:3]}"}]
    return []


def contract_checks(run, inputs_dir):
    """determinism (two full runs, byte-identical), one_score_per_trial_no_nans (first run),
    stateless_per_trial (a third run on a random half of the trials, shuffled)."""
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": "determinism", "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    problems = []
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        problems.append({"check": "determinism",
                         "evidence": f"outputs differ between two runs on the same inputs: {diffs[:10]}"})
    fmt = validate_predictions(r1.out_dir, inputs_dir)
    problems += fmt
    if fmt:
        return problems
    work = Path(run.work_root) / ("stateless_" + "%08x" % random.Random().getrandbits(32))
    pin = perturbed_inputs(inputs_dir, work / "inputs")
    r3 = run(pin)
    if r3.exit != "ok":
        problems.append({"check": "stateless_per_trial", "evidence": f"run on a subset of trials exited {r3.exit}"})
    else:
        sub = validate_predictions(r3.out_dir, pin)
        if sub:
            problems.append({"check": "stateless_per_trial", "evidence": f"subset run: {sub[:2]}"})
        else:
            problems += stateless_problems(_scores(r1.out_dir), _scores(r3.out_dir))
    shutil.rmtree(work, ignore_errors=True)
    return problems


def smoke_inputs(src, dest, n=240):
    """Every trial of a keyed-looking slice: the first n trials in trial-id order."""
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    with open(Path(src) / INPUT_FILE, "r", encoding="utf-8", newline="") as f:
        lines = [ln for ln in f.read().split("\n") if ln.strip()][:n]
    (dest / INPUT_FILE).write_text("".join(ln + "\n" for ln in lines), encoding="utf-8", newline="\n")
    return dest


# ------------------------------------------------------------------ scoring
class _Block:
    """Trials of one window length, as arrays, with subject indices 0..S-1 (S = all subjects in the split)."""

    def __init__(self, rows, subj_index):
        self.s = np.array([subj_index[r["subject"]] for r in rows], dtype=np.int64)
        self.y = np.array([r["label"] for r in rows], dtype=np.int64)
        self.kind = np.array([r["kind"] for r in rows])
        self.x = np.array([r["score"] for r in rows], dtype=float)
        neg = self.y == 0
        self.neg_s, self.neg_x = self.s[neg], self.x[neg]
        order = np.argsort(-self.neg_x, kind="stable")
        self.neg_s, self.neg_x = self.neg_s[order], self.neg_x[order]
        # groups of equal negative scores (descending)
        self.uvals, self.ustart = np.unique(-self.neg_x, return_index=True)
        self.uvals = -self.uvals


def _tau(block, counts, n_subj, alpha):
    """(tau, theta): subject-weighted share of negatives with score > tau plus theta x share == tau equals alpha.
    counts[s] = multiplicity of subject s in the (re)sample. None if no negatives."""
    nneg = np.bincount(block.neg_s, minlength=n_subj).astype(float)
    m = counts * (nneg > 0)
    tot = m.sum()
    if tot <= 0:
        return None
    with np.errstate(divide="ignore", invalid="ignore"):
        wsub = np.where(nneg > 0, m / np.maximum(nneg, 1) / tot, 0.0)
    w = wsub[block.neg_s]
    gw = np.add.reduceat(w, block.ustart)
    cum = np.cumsum(gw)
    above = cum - gw
    i = int(np.searchsorted(cum, alpha - 1e-12, side="left"))
    i = min(i, len(gw) - 1)
    if gw[i] <= 0:
        # zero-weight groups (subjects not in the resample): move to the next group with weight
        nz = np.flatnonzero((gw > 0) & (np.arange(len(gw)) >= i))
        if len(nz) == 0:
            return None
        i = int(nz[0])
    theta = float(np.clip((alpha - above[i]) / gw[i], 0.0, 1.0))
    return float(block.uvals[i]), theta


def _flag(x, tau, theta):
    return (x > tau).astype(float) + theta * (x == tau)


def _subject_mean(flags, s, sel, counts, n_subj):
    """Mean over subjects (with multiplicity counts) of the within-subject mean of flags[sel]."""
    n = np.bincount(s[sel], minlength=n_subj).astype(float)
    tot = np.bincount(s[sel], weights=flags[sel], minlength=n_subj)
    have = (n > 0) & (counts > 0)
    if not have.any():
        return None
    return float(np.sum(counts[have] * tot[have] / n[have]) / np.sum(counts[have]))


def _auroc(x, y, mult):
    """Pooled Mann-Whitney AUROC, ties half, each trial weighted by its subject's multiplicity."""
    pos, neg = y == 1, y == 0
    wp, wn = mult[pos], mult[neg]
    if wp.sum() <= 0 or wn.sum() <= 0:
        return None
    xs = np.concatenate([x[pos], x[neg]])
    ws = np.concatenate([wp, np.zeros_like(wn)])
    wneg = np.concatenate([np.zeros_like(wp), wn])
    order = np.argsort(xs, kind="stable")
    xs, ws, wneg = xs[order], ws[order], wneg[order]
    uniq, start = np.unique(xs, return_index=True)
    gp = np.add.reduceat(ws, start)
    gn = np.add.reduceat(wneg, start)
    below = np.cumsum(gn) - gn
    return float(np.sum(gp * (below + 0.5 * gn)) / (wp.sum() * wn.sum()))


def _metrics_for(blocks, counts, n_subj):
    m = {}
    taus = {}
    for W, b in blocks.items():
        taus[(W, 0.05)] = _tau(b, counts, n_subj, 0.05)
    t1 = _tau(blocks[20], counts, n_subj, 0.01)

    def sens(W, tt):
        if tt is None:
            return None
        b = blocks[W]
        return _subject_mean(_flag(b.x, *tt), b.s, b.y == 1, counts, n_subj)

    for W in WINDOWS:
        m[f"sensitivity_w{W}"] = sens(W, taus[(W, 0.05)])
    m["sensitivity_w20_at_1pct"] = sens(20, t1)
    b30, t30 = blocks[30], taus[(30, 0.05)]
    for kind in ("slow_rhythm", "wrong_rate", "free"):
        m[f"{kind}_flag_fraction_w30"] = None if t30 is None else _subject_mean(
            _flag(b30.x, *t30), b30.s, b30.kind == kind, counts, n_subj)
    b20 = blocks[20]
    m["auroc_w20"] = _auroc(b20.x, b20.y, counts[b20.s].astype(float))
    return m


BOOT_METRICS = ["sensitivity_w20", "sensitivity_w15", "sensitivity_w30", "sensitivity_w45",
                "sensitivity_w20_at_1pct", "slow_rhythm_flag_fraction_w30", "wrong_rate_flag_fraction_w30",
                "free_flag_fraction_w30", "auroc_w20"]


def score_rows(rows, wall_seconds=None, n_boot=N_BOOT, seed=SEED):
    """rows: label dicts with an added 'score'. Returns the metric dict (used by score() and by the build checks)."""
    subjects = sorted({r["subject"] for r in rows})
    idx = {s: i for i, s in enumerate(subjects)}
    n_subj = len(subjects)
    blocks = {W: _Block([r for r in rows if r["window_s"] == W], idx) for W in WINDOWS}
    point = _metrics_for(blocks, np.ones(n_subj), n_subj)
    rng = random.Random(seed)
    boots = {k: [] for k in BOOT_METRICS}
    for _ in range(n_boot):
        draw = [rng.randrange(n_subj) for _ in range(n_subj)]
        counts = np.bincount(np.array(draw, dtype=np.int64), minlength=n_subj).astype(float)
        mm = _metrics_for(blocks, counts, n_subj)
        for k in BOOT_METRICS:
            if mm.get(k) is not None:
                boots[k].append(mm[k])
    out = {}
    for k in BOOT_METRICS:
        v = sorted(boots[k])
        if v:
            ci = [v[int(0.025 * (len(v) - 1))], v[int(round(0.975 * (len(v) - 1)))]]
        else:
            ci = [None, None]
        out[k] = {"value": point.get(k), "ci": ci}
        if len(v) < n_boot:
            out[k]["n_resamples_undefined"] = n_boot - len(v)
    n_trials = len(rows)
    out["seconds_per_1000_trials"] = {
        "value": None if wall_seconds is None else round(1000.0 * wall_seconds / max(n_trials, 1), 4),
        "ci": [None, None]}
    out["n_trials"] = n_trials
    out["n_subjects"] = n_subj
    out["n_paced_subjects"] = len({r["subject"] for r in rows if r["label"] == 1})
    by_kind = {}
    for W in WINDOWS:
        for kind in ("positive", "free", "wrong_rate", "slow_rhythm"):
            sel = [r for r in rows if r["window_s"] == W and r["kind"] == kind]
            by_kind[f"{kind}_w{W}"] = {"trials": len(sel), "subjects": len({r["subject"] for r in sel})}
    out["counts"] = by_kind
    # point-only diagnostics: flag fraction per kind and window at the 5% tau
    diag = {}
    ones = np.ones(n_subj)
    for W in WINDOWS:
        b = blocks[W]
        tt = _tau(b, ones, n_subj, 0.05)
        for kind in ("free", "wrong_rate", "slow_rhythm"):
            diag[f"{kind}_flag_fraction_w{W}"] = None if tt is None else _subject_mean(
                _flag(b.x, *tt), b.s, b.kind == kind, ones, n_subj)
        diag[f"auroc_w{W}"] = _auroc(b.x, b.y, ones[b.s])
    out["diagnostics_point_only"] = diag
    return out


def score(pred_dir, labels_dir, inputs_dir, protocol):
    preds = _scores(pred_dir)
    rows = _read_jsonl(Path(labels_dir) / INPUT_FILE)
    missing = [r["trial_id"] for r in rows if r["trial_id"] not in preds]
    if missing:
        raise ValueError(f"{len(missing)} trials without a score (validate_predictions should have caught this)")
    for r in rows:
        r["score"] = preds[r["trial_id"]]
    wall = (protocol.get("_run") or {}).get("wall_seconds")
    return score_rows(rows, wall)
