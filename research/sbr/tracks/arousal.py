"""Arousal track, protocol version 2 (research/protocol/arousal.json), benchmark arousal/v2.

A candidate scores every band-format burst (higher = more aroused), causally and device-blind. Only still bursts
(moving false) are scored. Primary: within-subject AUROC of sustained_stress vs seated_rest still bursts. Operating
points: tau_rest (5% of seated_rest still bursts flagged, subjects weighted equally, ties fractional) and tau_band
(the median band person has 7 flagged episodes per 112 awake hours). Bootstrap over subjects (2000, seed 20261205).

Carried over from v1 (verifier defects D1-D5): rotated public sessions (in the build), device_blind check, exact
operating point with fractional ties, random smoke set with fresh ids, causality perturbations per replicate.
v2: move_raw is gone from the inputs; states, metrics and strata follow protocol v2.
v2 correction round (verifier defects D1-D8 of the v2 build): sessions presented reversed in alternate replicates and
public burst times jittered (in the build); AUROC intervals use sbr.tracks.bootstrap on per-subject values.
"""
import csv
import json
import math
import random
import secrets
import shutil
import tempfile
from pathlib import Path

import numpy as np

from . import bootstrap, compare_dirs
from ..util import N_BOOT, SEED

PRED_FILE = "predictions.csv"
HEADER = ["subject", "replicate", "burst", "score"]
REST_FLAG = 0.05
EPISODES_PER_WEEK_BAND = 7.0
EPISODE_GAP_S = 15 * 60
SPAN_CAP_S = 10 * 60
WEEK_H = 112.0
CAUSAL_TOL = 1e-9
LATE_SHIFT_S = 137.0      # later bursts of the protected replicate move this much later
OTHER_SHIFT_S = 41.0      # every burst of an unprotected replicate or subject moves this much later
RR_LO, RR_HI = 300, 2000
STRATA = ("sustained_stress", "anticipation", "brief_stress", "hyperventilation")
FRACTIONS = ("everyday", "exercise_recovery")


def describe():
    return """Arousal track, benchmark v2 (protocol version 2). Task: give every burst a score (higher = more aroused
while still). Causal and device-blind.

INPUTS: --inputs <dir> holds one file per subject, <dir>/<subject>.json (read-only, never contains labels):
  {"subject": "s1a2b3c4d5" | "b03", "device": "e4" | "band",
   "replicates": [ {"replicate": 0, "offset_s": 0, "bursts": [
        {"burst": 0, "t": 0.0, "rr": [812, 798, ...], "moving": false, "device": "e4"}, ...]}, ...]}
  - A burst is ~45 s of beat-to-beat intervals. rr: intervals in ms (integers, already limited to 300..2000 ms,
    at least 20 per burst, NOT otherwise cleaned: expect missed/extra beats). burst: 0,1,2,... in time order
    within a replicate. Bursts come every ~300 s while the signal is usable; gaps happen.
  - t: seconds since the FIRST burst of that replicate (every replicate starts at t = 0). Public (e4) subjects:
    each recording session (sessions are separated by gaps > 1 h; physionet people have up to 3 sessions,
    days apart) has been rotated cyclically at a hidden burst, and in 2 or 3 of the 5 replicates the session is
    also presented in REVERSE order (the rr inside a burst stay in real order; the moving flag still refers to the
    real 10 minutes before the burst). So the stream has one hidden seam per session, and neither t nor position
    tells how far into the lab protocol a burst is. Public burst times carry a few seconds of jitter. Band
    subjects: real order, t since the person's first kept burst (days to weeks).
  - moving: true if the person walked in the 10 minutes before the burst (band: any steps counted; e4: a run of
    >=10 consecutive seconds of wrist-acceleration SD > 0.1 g), on the real clock. It is the ONLY movement input.
    device: "e4" (public lab data, wrist PPG of an Empatica E4 turned into intervals by us) or "band" (real band
    users, the band's own intervals, awake and worn bursts only).
  - Public subjects have 5 replicates: the same recordings cut at phase offsets 0, 60, 120, 180, 240 s (offset_s)
    and rotated independently. Band subjects have one replicate (0, offset_s null).

OUTPUT: write <out>/predictions.csv, header exactly 'subject,replicate,burst,score', one row for every burst
(moving ones too) of every replicate of every input subject, no extra rows, score a finite number. Same output
every run (determinism is checked byte for byte). No network.

RULES (checked by perturbation at submit and again at evaluate on the evaluated split, tolerance 1e-9):
  - CAUSAL: the score of a burst may use only that burst and EARLIER bursts (smaller t) of the SAME replicate of
    the SAME subject. Not later bursts (their content, their times or their number), not other replicates, not
    other subjects, nothing pooled over the inputs folder. Fitted constants come from dev only.
  - DEVICE-BLIND: one detector for both devices. The score may not depend on the device field, the subject id,
    offset_s or the number of replicates.
  Checks: (1) two runs identical; (2) for each replicate k in turn: replicate k's bursts before its median time are
  kept, its later bursts are changed, shifted later in time, partly dropped and renumbered, and every other
  replicate is changed and shifted; the kept scores must not move; (3) one e4 and one band subject kept, every other
  subject changed; (4) each subject shown again disguised as the other device (device fields, offset_s, id style and
  replicate count swapped); replicate 0 scores must not move. At submit the checks run on a random half-to-all of
  the dev subjects with fresh random ids.

LABELS (dev/labels; scorer only): per burst a state, on the real clock, a burst belonging to a segment when >= 20 of
  its 45 s fall inside it: seated_rest (documented baseline / seated rest / meditation, not within 10 min after a
  stress task, hyperventilation or exercise), sustained_stress (stress task >= 120 s), anticipation (preparation),
  brief_stress (stress task < 120 s), hyperventilation, everyday (other labelled non-stress activity, rest not
  documented as seated, unlabelled gaps), exercise_recovery (<= 10 min after exercise), exercise (during it),
  post_stress (<= 10 min after a stress task or hyperventilation, otherwise unlabelled or rest), none (mixed or
  outside the labelled span), band. The mapping per dataset is in benchmark.json ('state_mapping').

METRICS (still bursts only; moving bursts are never flagged, never rest, never stress):
  tau_rest: tau and q such that exactly 5% of the seated_rest still-burst weight of the evaluated split's main pool
    is flagged, each subject's seated_rest bursts (all replicates) weighing 1 in total; > tau flagged, == tau
    flagged with weight q (expected values), < tau not.
  tau_band: the threshold at which the median band person of the evaluated split has 7 flagged episodes per week
    (the largest band still-burst score v at which flagging >= v gives a median >= 7, with the tie weight q at v
    solved to give exactly 7; if even flagging every still burst gives < 7, every still burst is flagged).
  Episodes: flagged still bursts <= 15 min apart are one episode (expected count); every awake burst (moving too)
    stands for the time to the next one, capped at 10 min (the last one for 0 s); 112 awake hours = 1 week.
  auroc_stress_vs_rest (PRIMARY, max): per subject and replicate, AUROC of sustained_stress vs seated_rest still
    bursts (ties 1/2); mean over the subject's replicates having both; mean over subjects having both.
  stress_sensitivity_at_5pct (max): per subject and replicate, over the sustained_stress periods with >= 1 still
    burst in that replicate, the expected fraction with >= 1 still burst flagged at tau_rest; mean over replicates,
    then over subjects. stress_sensitivity_at_one_a_day (max): the same at tau_band.
  everyday_flag_fraction (min), exercise_recovery_flag_fraction (min): expected fraction of such still bursts
    flagged at tau_rest, per replicate, mean within subject, mean over subjects having such bursts.
  band_flag_rate_per_week (min): episodes per week at tau_rest, median over band people.
  seconds_per_1000_bursts (min): wall time of the evaluated run (interpreter start included) / all input bursts.
  Also reported: anticipation, brief_stress, hyperventilation (AUROC vs seated_rest, sensitivity at tau_rest);
  every metric by source dataset (at the main pool's tau_rest and tau_band); WESAD (final only) as its own pool with
  its own tau_rest (wesad_*), plus its sensitivity at the main tau_rest and at tau_band. Each metric carries the
  number of subjects (and periods or bursts) it rests on.
  95% intervals: bootstrap over subjects; tau_rest is recomputed in every resample of the pool; tau_band is held at
  its point value; band intervals resample band people at the point tau.
Run on dev: python -m sbr evaluate --candidate <id> --split dev (after submit). Dev labels are in dev/labels.
"""


# ------------------------------------------------------------------ reading
def _inputs(inputs_dir):
    out = {}
    for p in sorted(Path(inputs_dir).glob("*.json")):
        out[p.stem] = json.loads(p.read_text(encoding="utf-8"))
    return out


def _expected_keys(inp):
    keys = set()
    for sid, d in inp.items():
        for rep in d["replicates"]:
            for b in rep["bursts"]:
                keys.add((sid, int(rep["replicate"]), int(b["burst"])))
    return keys


def _read_pred(pred_dir):
    with open(Path(pred_dir) / PRED_FILE, "r", encoding="utf-8", newline="") as f:
        rows = list(csv.reader(f))
    return rows


def _pred_dict(pred_dir):
    rows = _read_pred(pred_dir)
    return {(r[0], int(r[1]), int(r[2])): float(r[3]) for r in rows[1:]}


def validate_predictions(pred_dir, inputs_dir):
    p = Path(pred_dir) / PRED_FILE
    if not p.is_file():
        return [f"one_score_per_burst_no_nans: {PRED_FILE} missing"]
    try:
        rows = _read_pred(pred_dir)
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return [f"one_score_per_burst_no_nans: unreadable {PRED_FILE} ({e})"]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        return [f"one_score_per_burst_no_nans: header must be '{','.join(HEADER)}'"]
    problems, seen, bad = [], {}, []
    for r in rows[1:]:
        if len(r) != 4:
            bad.append(f"bad row {r[:5]}")
            continue
        try:
            key = (r[0], int(r[1]), int(r[2]))
            v = float(r[3])
        except ValueError:
            bad.append(f"unparsable row {r[:4]}")
            continue
        if not math.isfinite(v):
            bad.append(f"non-finite score for {key}")
        seen[key] = seen.get(key, 0) + 1
    if bad:
        problems.append(f"one_score_per_burst_no_nans: {len(bad)} bad rows, e.g. {bad[:3]}")
    want = _expected_keys(_inputs(inputs_dir))
    miss, extra = want - set(seen), set(seen) - want
    if miss:
        problems.append(f"one_score_per_burst_no_nans: {len(miss)} bursts without a score, e.g. {sorted(miss)[:3]}")
    if extra:
        problems.append(f"one_score_per_burst_no_nans: {len(extra)} unknown bursts, e.g. {sorted(extra)[:3]}")
    dup = [k for k, n in seen.items() if n > 1]
    if dup:
        problems.append(f"one_score_per_burst_no_nans: {len(dup)} duplicate rows, e.g. {sorted(dup)[:3]}")
    return problems


# ------------------------------------------------------------------ smoke set (submit)
def _fresh_ids(n, style, used):
    """n new subject ids in the style of a device: e4 's' + 10 hex, band 'b' + 2 digits (01..99)."""
    out = []
    if style == "band":
        pool = [f"b{i:02d}" for i in range(1, 100) if f"b{i:02d}" not in used]
        random.SystemRandom().shuffle(pool)
        if len(pool) < n:
            pool += [f"b{i:03d}" for i in range(100, 1000) if f"b{i:03d}" not in used][: n - len(pool)]
        out = pool[:n]
    else:
        while len(out) < n:
            x = "s" + secrets.token_hex(5)
            if x not in used and x not in out:
                out.append(x)
    used.update(out)
    return out


def smoke_inputs(src, dest):
    """Smoke set for submit (verifier defect D4): a random number (half to all) of the dev subjects, chosen with
    os-level randomness, at least one of each device, every subject id replaced by a fresh random id of the same
    style. A candidate therefore cannot tell the contract checks from a sealed split by file count or known ids."""
    src, dest = Path(src), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    files = sorted(src.glob("*.json"))
    objs = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in files}
    rng = random.SystemRandom()
    n = len(files)
    k = rng.randint((n + 1) // 2, n) if n else 0
    pick = rng.sample(sorted(objs), k)
    for dev in ("e4", "band"):
        have = [s for s in objs if objs[s].get("device") == dev]
        if have and not any(objs[s].get("device") == dev for s in pick):
            pick.append(rng.choice(have))
    used = set()
    for dev in ("e4", "band"):
        sids = [s for s in pick if objs[s].get("device") == dev]
        for s, new in zip(sids, _fresh_ids(len(sids), dev, used)):
            (dest / f"{new}.json").write_text(json.dumps(dict(objs[s], subject=new), separators=(",", ":")),
                                              encoding="utf-8")
    other = [s for s in pick if objs[s].get("device") not in ("e4", "band")]
    for s, new in zip(other, _fresh_ids(len(other), "e4", used)):
        (dest / f"{new}.json").write_text(json.dumps(dict(objs[s], subject=new), separators=(",", ":")),
                                          encoding="utf-8")
    return dest


# ------------------------------------------------------------------ causality and device checks
def _changed(bursts, shift):
    """Changed but realistic copies of a list of bursts: contents (rr, moving) taken in reverse order,
    intervals x0.92 (heart rate +9%), t moved later by `shift` s. Burst ids kept."""
    n = len(bursts)
    out = []
    for i, b in enumerate(bursts):
        src = bursts[n - 1 - i]
        out.append(dict(b, t=round(float(b["t"]) + shift, 3),
                        rr=[int(min(RR_HI, max(RR_LO, round(v * 0.92)))) for v in src["rr"]],
                        moving=bool(src.get("moving", False))))
    return out


def _write_inputs(inp, d):
    d.mkdir(parents=True, exist_ok=True)
    for sid, obj in inp.items():
        (d / f"{sid}.json").write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")


def _compare(base, new, keys, what, check="causality_perturbation", keymap=None):
    changed = []
    for k in sorted(keys):
        a = base.get(k)
        b = new.get(keymap(k) if keymap else k)
        if b is None or a is None or not (abs(a - b) <= CAUSAL_TOL * max(1.0, abs(a))):
            changed.append((k, a, b))
    if changed:
        return [{"check": check,
                 "evidence": f"{what}: {len(changed)} of {len(keys)} protected scores changed, e.g. "
                             f"{[(list(k), a, b) for k, a, b in changed[:3]]}"}]
    return []


def _later_perturbed(inp, k):
    """Replicate k of every subject: bursts before its median time kept; later ones changed, shifted later,
    the first and the last quarter of them dropped, renumbered after the kept ones. Every other replicate
    changed and shifted. Returns (inputs, protected keys)."""
    out, keep = {}, set()
    for sid, d in inp.items():
        reps = []
        for rep in d["replicates"]:
            bs = sorted(rep["bursts"], key=lambda b: (b["t"], b["burst"]))
            if int(rep["replicate"]) != k:
                reps.append(dict(rep, bursts=_changed(bs, OTHER_SHIFT_S)))
                continue
            if not bs:
                reps.append(rep)
                continue
            cut = bs[len(bs) // 2]["t"]
            early = [b for b in bs if b["t"] < cut]
            late = [b for b in bs if b["t"] >= cut]
            if len(late) >= 2:
                late = late[1:]
            late = _changed(late[: len(late) - len(late) // 4], LATE_SHIFT_S)
            nxt = max((int(b["burst"]) for b in early), default=-1) + 1
            late = [dict(b, burst=nxt + i) for i, b in enumerate(late)]
            keep |= {(sid, k, int(b["burst"])) for b in early}
            reps.append(dict(rep, bursts=early + late))
        out[sid] = dict(d, replicates=reps)
    return out, keep


def _others_perturbed(inp):
    """The first e4 subject and the first band subject (by id) kept; every other subject changed."""
    kept = set()
    for dev in ("e4", "band"):
        c = sorted(s for s, d in inp.items() if d.get("device") == dev)
        if c:
            kept.add(c[0])
    if not kept:
        kept.add(sorted(inp)[0])
    out, keep = {}, set()
    for sid, d in inp.items():
        if sid in kept:
            out[sid] = d
            keep |= {(sid, int(r["replicate"]), int(b["burst"])) for r in d["replicates"] for b in r["bursts"]}
        else:
            out[sid] = dict(d, replicates=[dict(r, bursts=_changed(sorted(r["bursts"], key=lambda b: b["t"]),
                                                                    OTHER_SHIFT_S)) for r in d["replicates"]])
    return out, keep


def _device_pair(inp):
    """(disguised, id map old->new, protected keys) for the device_blind check: every subject shown again as the
    other device (device fields, offset_s, id style and replicate count swapped); replicate 0 is protected."""
    used = set(inp)
    disguised, idmap, keep = {}, {}, set()
    for sid in sorted(inp):
        d = inp[sid]
        r0 = [r for r in d["replicates"] if int(r["replicate"]) == 0]
        if not r0:
            continue
        r0 = r0[0]
        other = "band" if d.get("device") == "e4" else "e4"
        new = _fresh_ids(1, other, used)[0]
        if other == "band":
            reps = [dict(r0, offset_s=None, bursts=[dict(b, device="band") for b in r0["bursts"]])]
        else:
            b0 = [dict(b, device="e4") for b in r0["bursts"]]
            reps = [dict(r0, offset_s=0, bursts=b0)] + [
                {"replicate": j, "offset_s": 60 * j, "bursts": [dict(b, t=round(float(b["t"]) + 60 * j, 3))
                                                                 for b in b0]} for j in range(1, 5)]
        disguised[new] = dict(d, subject=new, device=other, replicates=reps)
        idmap[sid] = new
        keep |= {(sid, 0, int(b["burst"])) for b in r0["bursts"]}
    return disguised, idmap, keep


def _run_scored(run, pin, d, what, check):
    _write_inputs(pin, d)
    res = run(d)
    if res.exit != "ok":
        return None, [{"check": check, "evidence": f"{what}: run exited {res.exit}"}]
    fmt = validate_predictions(res.out_dir, d)
    if fmt:
        return None, [{"check": check, "evidence": f"{what}: {fmt[0]}"}]
    return _pred_dict(res.out_dir), []


def contract_checks(run, inputs_dir):
    inp = _inputs(inputs_dir)
    if not inp:
        return [{"check": "causality_perturbation", "evidence": "no inputs"}]
    # (1) determinism; the first run is also the base of the causality checks
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": "determinism", "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        return [{"check": "determinism", "evidence": f"outputs differ between two runs on the same inputs: "
                                                     f"{diffs[:10]}"}]
    try:
        base = _pred_dict(r1.out_dir)
    except Exception as e:  # noqa: BLE001 - any unreadable output is a violation
        return [{"check": "causality_perturbation", "evidence": f"base predictions unreadable: {e}"}]
    root = Path(getattr(run, "work_root", None) or tempfile.gettempdir())
    tmp = Path(tempfile.mkdtemp(prefix="causal-", dir=str(root)))
    problems = []
    n_files = len(inp)
    try:
        reps = sorted({int(r["replicate"]) for d in inp.values() for r in d["replicates"]})
        # (2) later bursts and other replicates, each replicate protected in turn
        for k in reps:
            pin, keep = _later_perturbed(inp, k)
            what = (f"replicate {k} kept before its median time; its later bursts changed, shifted and dropped; "
                    f"other replicates changed ({n_files} subjects)")
            new, pr = _run_scored(run, pin, tmp / f"rep{k}", what, "causality_perturbation")
            problems += pr if new is None else _compare(base, new, keep, what)
        # (3) other subjects
        if len(inp) >= 2:
            pin, keep = _others_perturbed(inp)
            what = f"one e4 and one band subject kept, the other {len(inp) - 2} subjects changed"
            new, pr = _run_scored(run, pin, tmp / "subjects", what, "causality_perturbation")
            problems += pr if new is None else _compare(base, new, keep, what)
        # (4) device-blind (inputs carry no device-specific movement measure in v2, so the base run is the reference)
        disguised, idmap, keep = _device_pair(inp)
        b, pr = _run_scored(run, disguised, tmp / "dev_swap", "disguised as the other device", "device_blind")
        problems += pr
        if b is not None:
            problems += _compare(base, b, keep, "each subject disguised as the other device "
                                 "(device fields, offset_s, id style, replicate count)",
                                 check="device_blind", keymap=lambda k: (idmap[k[0]], k[1], k[2]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return problems


# ------------------------------------------------------------------ operating points
def compute_op(units):
    """tau_rest as (tau, q). seated_rest still bursts pooled, each subject's carrying total weight 1. tau is the
    score at which the weight strictly above it is <= 5% of the total and the weight at or above it is > 5%; bursts
    scoring exactly tau count as flagged with weight q in [0, 1] so that exactly 5% of the weight is flagged.
    None if there are no seated_rest still bursts."""
    sc = [u.rest for u in units if len(u.rest)]
    if not sc:
        return None
    s = np.concatenate(sc)
    w = np.concatenate([np.full(len(x), 1.0 / len(x)) for x in sc])
    order = np.argsort(-s, kind="mergesort")
    s, w = s[order], w[order]
    W = w.sum()
    target = REST_FLAG * W
    uniq_start = np.r_[0, np.flatnonzero(np.diff(s) != 0) + 1]   # first index of each distinct value (descending)
    cw = np.r_[0.0, np.cumsum(w)]
    above = cw[uniq_start]          # weight strictly above each distinct value
    i = int(np.flatnonzero(above <= target + 1e-12)[-1])
    end = uniq_start[i + 1] if i + 1 < len(uniq_start) else len(s)
    at = cw[end] - cw[uniq_start[i]]
    q = float(min(1.0, max(0.0, (target - above[i]) / at))) if at > 0 else 0.0
    return float(s[uniq_start[i]]), q


def compute_tau(units):
    op = compute_op(units)
    return None if op is None else op[0]


def flag_prob(x, op):
    tau, q = op
    x = np.asarray(x, float)
    return np.where(x > tau, 1.0, np.where(x == tau, q, 0.0))


def _any_flagged(p, groups, n_groups):
    """P(at least one flagged) per group, bursts independent."""
    one = np.bincount(groups, weights=(p >= 1.0).astype(float), minlength=n_groups) > 0
    lg = np.bincount(groups, weights=np.log1p(-np.minimum(p, 1.0 - 1e-300) * (p < 1.0)), minlength=n_groups)
    return np.where(one, 1.0, 1.0 - np.exp(lg))


def _median(v):
    v = [x for x in v if x is not None]
    return float(np.median(v)) if v else None


def _mean(v):
    v = [x for x in v if x is not None]
    return float(np.mean(v)) if v else None


# ------------------------------------------------------------------ units
class _Periods:
    """Still-burst scores inside periods of one state: flat scores, their (replicate, period) group, the replicate
    of each group."""

    def __init__(self):
        self.s, self.g, self.grep, self._gid, self.ids = [], [], [], {}, set()

    def add(self, rep, per, s):
        key = (rep, per)
        if key not in self._gid:
            self._gid[key] = len(self.grep)
            self.grep.append(rep)
        self.ids.add(per)
        self.s.append(s)
        self.g.append(self._gid[key])

    def done(self):
        self.s, self.g = np.array(self.s, float), np.array(self.g, np.int64)
        reps = sorted(set(self.grep))
        rix = {r: i for i, r in enumerate(reps)}
        self.n_groups = len(self.grep)
        self.grep = np.array([rix[r] for r in self.grep], np.int64)
        self.n_rep = len(reps)
        return self

    def __bool__(self):
        return self.n_rep > 0

    def sensitivity(self, op):
        """Mean over replicates of the (expected) fraction of observed periods with a flagged still burst."""
        pg = _any_flagged(flag_prob(self.s, op), self.g, self.n_groups)
        per_rep = np.bincount(self.grep, weights=pg, minlength=self.n_rep) / np.bincount(self.grep,
                                                                                       minlength=self.n_rep)
        return float(per_rep.mean())


def _auroc(pos, neg):
    allv = np.concatenate([pos, neg])
    order = np.argsort(allv, kind="mergesort")
    ranks = np.empty(len(allv))
    sv = allv[order]
    i = 0
    while i < len(sv):  # average ranks for ties
        j = i
        while j + 1 < len(sv) and sv[j + 1] == sv[i]:
            j += 1
        ranks[order[i:j + 1]] = (i + j) / 2.0 + 1.0
        i = j + 1
    rp = ranks[: len(pos)].sum()
    return float((rp - len(pos) * (len(pos) + 1) / 2.0) / (len(pos) * len(neg)))


class Subj:
    """Per labelled subject, everything the metrics need (all replicates, still bursts only)."""

    def __init__(self, lab, pred, moving):
        self.sid, self.dataset = lab["subject"], lab["dataset"]
        rest = []
        self.per = {x: _Periods() for x in STRATA}
        self.frac = {x: [] for x in FRACTIONS}
        aucs = {x: [] for x in STRATA}
        for rep in lab["replicates"]:
            r = int(rep["replicate"])
            by = {x: [] for x in STRATA + FRACTIONS + ("seated_rest",)}
            for b in rep["bursts"]:
                if moving[(self.sid, r, int(b["burst"]))]:
                    continue
                st = b["state"]
                if st not in by:
                    continue
                s = pred[(self.sid, r, int(b["burst"]))]
                by[st].append(s)
                if st in STRATA:
                    self.per[st].add(r, b["period"], s)
            rest += by["seated_rest"]
            for x in FRACTIONS:
                if by[x]:
                    self.frac[x].append(np.array(by[x], float))
            for x in STRATA:
                if by[x] and by["seated_rest"]:
                    aucs[x].append(_auroc(np.array(by[x], float), np.array(by["seated_rest"], float)))
        for x in STRATA:
            self.per[x].done()
        self.rest = np.array(rest, float)
        self.auc = {x: (float(np.mean(v)) if v else None) for x, v in aucs.items()}
        self.n_auc_reps = {x: len(v) for x, v in aucs.items()}

    def fraction(self, x, op):
        if not self.frac[x]:
            return None
        return float(np.mean([np.mean(flag_prob(a, op)) for a in self.frac[x]]))


class Band:
    def __init__(self, lab, pred, moving):
        self.sid = lab["subject"]
        bs = sorted(lab["replicates"][0]["bursts"], key=lambda b: b["t"])
        self.t = np.array([b["t"] for b in bs], float)
        self.s = np.array([pred[(self.sid, 0, int(b["burst"]))] for b in bs], float)
        self.still = np.array([not moving[(self.sid, 0, int(b["burst"]))] for b in bs], bool)
        span = np.minimum(np.diff(self.t), SPAN_CAP_S) if len(self.t) > 1 else np.zeros(0)
        self.hours = float(span.sum() / 3600.0)  # every awake burst counts; the last one stands for 0 s
        self.ts, self.ss = self.t[self.still], self.s[self.still]

    def episodes(self, op):
        """Expected number of episodes among still bursts: a flagged still burst starts one unless another flagged
        still burst lies in the 15 min before it (bursts flagged independently with their flag probability)."""
        p = flag_prob(self.ss, op)
        n = len(p)
        if n == 0:
            return 0.0
        lo = np.searchsorted(self.ts, self.ts - EPISODE_GAP_S, side="left")
        one = (p >= 1.0)
        c1 = np.r_[0, np.cumsum(one)]
        lg = np.where(one, 0.0, np.log1p(-np.where(one, 0.0, np.minimum(p, 1.0 - 1e-300))))
        cl = np.r_[0.0, np.cumsum(lg)]
        idx = np.arange(n)
        none_before = np.where(c1[idx] - c1[lo] > 0, 0.0, np.exp(cl[idx] - cl[lo]))
        return float(np.sum(p * none_before))

    def rate(self, op):
        return self.episodes(op) / (self.hours / WEEK_H) if self.hours > 0 else None


def _band_median(band, op):
    return _median([u.rate(op) for u in band])


def compute_tau_band(band):
    """(tau, q, achieved median rate). Scanning band still-burst scores from the highest down, the first value v
    with median rate >= 7/week when bursts scoring >= v are flagged; q in [0, 1] at v solved by bisection so that
    the median rate is exactly 7. If no v reaches 7, every still burst is flagged (lowest score, q = 1)."""
    people = [u for u in band if u.hours > 0]
    if not people:
        return None
    vals = np.unique(np.concatenate([u.ss for u in people])) if any(len(u.ss) for u in people) else np.zeros(0)
    if len(vals) == 0:
        return None
    target = EPISODES_PER_WEEK_BAND
    for v in vals[::-1]:
        hi = _band_median(people, (float(v), 1.0))
        if hi is not None and hi >= target:
            lo_q, hi_q = 0.0, 1.0
            if _band_median(people, (float(v), 0.0)) >= target:
                return float(v), 0.0, _band_median(people, (float(v), 0.0))
            for _ in range(60):
                mid = 0.5 * (lo_q + hi_q)
                if _band_median(people, (float(v), mid)) >= target:
                    hi_q = mid
                else:
                    lo_q = mid
            return float(v), hi_q, _band_median(people, (float(v), hi_q))
    v = float(vals[0])
    return v, 1.0, _band_median(people, (v, 1.0))


# ------------------------------------------------------------------ pooled statistics
def _pool_stats(units, op_rest, op_band):
    """All metrics of one pool at the given operating points (op_rest None -> recomputed from these units)."""
    if op_rest is None:
        op_rest = compute_op(units)
    m = {}
    m["auroc_stress_vs_rest"] = _mean([u.auc["sustained_stress"] for u in units])
    for x in STRATA:
        if x != "sustained_stress":
            m[f"auroc_{x}_vs_rest"] = _mean([u.auc[x] for u in units])
    if op_rest is not None:
        m["stress_sensitivity_at_5pct"] = _mean([u.per["sustained_stress"].sensitivity(op_rest) for u in units
                                                 if u.per["sustained_stress"]])
        for x in STRATA:
            if x != "sustained_stress":
                m[f"{x}_sensitivity_at_5pct"] = _mean([u.per[x].sensitivity(op_rest) for u in units if u.per[x]])
        m["everyday_flag_fraction"] = _mean([u.fraction("everyday", op_rest) for u in units])
        m["exercise_recovery_flag_fraction"] = _mean([u.fraction("exercise_recovery", op_rest) for u in units])
        rf = [float(np.mean(flag_prob(u.rest, op_rest))) for u in units if len(u.rest)]
        m["rest_flagged_fraction_check"] = _mean(rf)
    if op_band is not None:
        m["stress_sensitivity_at_one_a_day"] = _mean([u.per["sustained_stress"].sensitivity(op_band) for u in units
                                                      if u.per["sustained_stress"]])
    return m


def _multi_boot(units, op_rest, op_band, n_boot=N_BOOT, seed=SEED):
    """Point value and 95% percentile interval of every _pool_stats metric, resampling subjects with the same
    generator as sbr.tracks.bootstrap (random.Random(seed), randrange, the same percentile indices). Metrics that
    involve tau_rest resample every pool subject (tau_rest is recomputed in each resample when op_rest is None), so
    their interval is NOT the harness bootstrap of the per-subject values. The AUROC metrics (no threshold) are
    replaced afterwards by sbr.tracks.bootstrap over the per-subject AUROCs of the subjects that have them, which
    is exactly the harness bootstrap (verifier defect D5)."""
    units = list(units)
    point = _pool_stats(units, op_rest, op_band)
    rng = random.Random(seed)
    vals = {k: [] for k in point}
    for _ in range(n_boot):
        sample = [units[rng.randrange(len(units))] for _ in units]
        st = _pool_stats(sample, op_rest, op_band)
        for k in vals:
            v = st.get(k)
            if v is not None:
                vals[k].append(v)
    out = {}
    for k, v in point.items():
        vs = sorted(vals[k])
        ci = [vs[int(0.025 * (len(vs) - 1))], vs[int(round(0.975 * (len(vs) - 1)))]] if vs else [None, None]
        out[k] = {"value": v, "ci": ci if k != "rest_flagged_fraction_check" else [None, None]}
    for x in STRATA:
        k = "auroc_stress_vs_rest" if x == "sustained_stress" else f"auroc_{x}_vs_rest"
        per = [u.auc[x] for u in units if u.auc[x] is not None]
        if k in out and per:
            out[k] = bootstrap(_mean, per, n_boot=n_boot, seed=seed)
    return out


def _support(units):
    """Subjects (and periods / bursts) each metric rests on."""
    n = {}
    for x in STRATA:
        have = [u for u in units if u.auc[x] is not None]
        n[f"auroc_{x}_vs_rest" if x != "sustained_stress" else "auroc_stress_vs_rest"] = {
            "n_subjects": len(have), "n_subject_replicates": sum(u.n_auc_reps[x] for u in have),
            "n_periods": sum(len(u.per[x].ids) for u in have)}
        hp = [u for u in units if u.per[x]]
        k = "stress_sensitivity_at_5pct" if x == "sustained_stress" else f"{x}_sensitivity_at_5pct"
        n[k] = {"n_subjects": len(hp), "n_periods": sum(len(u.per[x].ids) for u in hp),
                "n_period_replicates": sum(u.per[x].n_groups for u in hp)}
    n["stress_sensitivity_at_one_a_day"] = dict(n["stress_sensitivity_at_5pct"])
    for x in FRACTIONS:
        hf = [u for u in units if u.frac[x]]
        n[f"{x}_flag_fraction"] = {"n_subjects": len(hf), "n_bursts": int(sum(sum(len(a) for a in u.frac[x])
                                                                              for u in hf))}
    hr = [u for u in units if len(u.rest)]
    n["rest_flagged_fraction_check"] = {"n_subjects": len(hr), "n_bursts": int(sum(len(u.rest) for u in hr))}
    return n


def _attach(metrics, support, prefix=""):
    out = {}
    for k, v in metrics.items():
        d = dict(v)
        d.update(support.get(k, {}))
        out[prefix + k] = d
    return out


def score(pred_dir, labels_dir, inputs_dir, protocol):
    pred = _pred_dict(pred_dir)
    moving = {}
    n_bursts = 0
    for sid, d in _inputs(inputs_dir).items():
        for rep in d["replicates"]:
            for b in rep["bursts"]:
                moving[(sid, int(rep["replicate"]), int(b["burst"]))] = bool(b.get("moving", False))
                n_bursts += 1
    main, wesad, band = [], [], []
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        if lab["kind"] == "band":
            band.append(Band(lab, pred, moving))
        elif lab["dataset"] == "wesad":
            wesad.append(Subj(lab, pred, moving))
        else:
            main.append(Subj(lab, pred, moving))
    m = {}
    op = compute_op(main) if main else None
    tb = compute_tau_band(band) if band else None
    op_band = None if tb is None else (tb[0], tb[1])
    if main:
        m.update(_attach(_multi_boot(main, None, op_band), _support(main)))
    nul = {"ci": [None, None]}
    m["tau_rest"] = dict(nul, value=None if op is None else op[0])
    m["tau_rest_tie_weight_q"] = dict(nul, value=None if op is None else op[1])
    m["tau_band"] = dict(nul, value=None if tb is None else tb[0])
    m["tau_band_tie_weight_q"] = dict(nul, value=None if tb is None else tb[1])
    m["band_median_rate_at_tau_band_check"] = dict(nul, value=None if tb is None else tb[2])
    m["n_subjects_main_pool"] = dict(nul, value=len(main))
    if band:
        hrs = [u.hours for u in band]
        if op is not None:
            rates = [u.rate(op) for u in band]
            m["band_flag_rate_per_week"] = dict(bootstrap(_median, rates), n_people=len(band),
                                                n_people_with_hours=sum(1 for r in rates if r is not None))
            m["band_flagged_still_burst_fraction"] = dict(
                nul, value=_mean([float(np.mean(flag_prob(u.ss, op))) if len(u.ss) else None for u in band]),
                n_people=len(band))
        else:
            m["band_flag_rate_per_week"] = dict(nul, value=None, n_people=len(band))
        m["n_band_people"] = dict(nul, value=len(band))
        m["band_awake_hours_median"] = dict(nul, value=_median(hrs))
        m["band_still_bursts"] = dict(nul, value=int(sum(len(u.ss) for u in band)))
    # by source dataset, at the main pool's operating points
    if main:
        for ds in sorted({u.dataset for u in main}):
            sub = [u for u in main if u.dataset == ds]
            if op is not None:
                st = _multi_boot(sub, op, op_band)
            else:
                st = {}
            m.update(_attach(st, _support(sub), prefix=f"by_dataset_{ds}_"))
            m[f"by_dataset_{ds}_n_subjects"] = dict(nul, value=len(sub))
    # WESAD: its own pool with its own tau_rest (final split only)
    if wesad:
        m.update(_attach(_multi_boot(wesad, None, op_band), _support(wesad), prefix="wesad_"))
        wop = compute_op(wesad)
        m["wesad_tau_rest"] = dict(nul, value=None if wop is None else wop[0])
        m["wesad_n_subjects"] = dict(nul, value=len(wesad))
        if op is not None:
            st = _multi_boot(wesad, op, None)
            m["wesad_stress_sensitivity_at_main_tau_rest"] = dict(
                st.get("stress_sensitivity_at_5pct", dict(nul, value=None)),
                **_support(wesad)["stress_sensitivity_at_5pct"])
            m["wesad_everyday_flag_fraction_at_main_tau_rest"] = dict(
                st.get("everyday_flag_fraction", dict(nul, value=None)), **_support(wesad)["everyday_flag_fraction"])
    wall = (protocol or {}).get("_run", {}).get("wall_seconds")
    m["seconds_per_1000_bursts"] = {"value": (wall / n_bursts * 1000.0) if (wall is not None and n_bursts) else None,
                                    "ci": [None, None]}
    m["n_bursts_scored"] = dict(nul, value=n_bursts)
    m["n_still_bursts"] = dict(nul, value=int(sum(1 for v in moving.values() if not v)))
    return m
