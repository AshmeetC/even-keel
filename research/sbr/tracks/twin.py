"""Track 'twin' (protocol research/protocol/twin.json, benchmark v1): a personal response model.

For every person and every usable night from the 4th on, forecast that night's resting heart rate,
resting HRV and sleep score, each with an 80% interval, using only earlier nights, the night's decision
inputs (bedtime, hours asleep) and before-the-night context. The input file holds every night INCLUDING
its outcomes, so causality is enforced by a perturbation check (contract_checks), not by hiding data.
"""
import csv
import json
import math
import os
import secrets
import shutil
import tempfile
import time
from pathlib import Path

from . import bootstrap, compare_dirs
from ..util import rmtree_force, set_readonly

TARGETS = ("resting_hr", "resting_hrv", "sleep_score")
HEADER = ["person", "date"] + [f"{t}{s}" for t in TARGETS for s in ("", "_lo80", "_hi80")]
PRED_FILE = "forecasts.csv"
Z80 = 1.2815515655446004  # standard normal 0.9 quantile: an 80% central interval is mean +- Z80 * sd
MIN_NIGHTS = 4
SECONDS_FLOOR = 20.0  # seconds_per_1000_nights below this (about 1.5 s per dev or val run) is reported as this

CHECK_FMT = "three_forecasts_with_intervals_per_night"
CHECK_CAUSAL = "causality_perturbation"
CHECK_DET = "determinism"


def describe():
    return f"""\
TWIN track (benchmark v1). Real band nights, one person per file. Read-only inputs folder:
  inputs/<person>.json = {{"person": "b07", "nights": [night, ...]}}  nights sorted by date, oldest first.
  night = {{
    "index": 0,                      position among this person's usable nights (0-based)
    "date": "2026-11-20",            the night's date = the date of the morning the main sleep ended
    "evening_weekday": 3,            weekday (0=Mon..6=Sun) of the evening the night began (date - 1 day)
    "forecast": true,                true -> you must forecast this night (index >= 3; in the final split also
                                     only nights after the final cutoff date)
    "decision": {{                    known when forecasting this night (the 'what if' inputs)
       "bedtime_h": 25.4,            local clock time of the main sleep's start, hours after the midnight that
                                     began the evening date (23.5 = 23:30, 25.0 = 01:00 next morning)
       "hours_asleep": 6.9}},         light+deep+REM minutes / 60 of that main sleep
    "before": {{                      the waking window before this night's bedtime (known before the night):
                                     from the end of the latest earlier sleep session within 24 h, else 24 h
       "window_hours", "steps" (null = no step or activity data in the window), "worn_minutes" (minutes with
       activity samples), "activity_mean" (mean activity-normalized value, vendor units), "workouts",
       "workout_minutes" (logged activities other than spot checks), "bpm_mean", "hrv_mean" (daytime
       biometrics rows in the window; null if none)}},
    "outcome": {{                     recorded DURING the night: usable only for LATER nights
       "resting_hr", "resting_hrv", "sleep_score"   <- the three targets (null = not recorded)
       "avg_hr", "light_min", "deep_min", "rem_min", "awake_min", "latency_min", "arousal_count",
       "spo2", "brpm", "efficiency", "wake_h" (wake clock time on the bedtime_h scale)}}
  }}
Rules: the forecast for night k may use nights 0..k-1 completely, plus night k's "decision", "before",
"date", "evening_weekday", "index" and "forecast" fields, plus anything fitted on dev beforehand. It must
not use night k's "outcome" or ANY field of nights after k (including their decision inputs and context).

Output: <out>/{PRED_FILE}, UTF-8 CSV, header exactly
  {",".join(HEADER)}
one row per night with forecast=true, for every person (no other rows), e.g.
  b07,2026-11-23,52.1,48.0,56.3,61.0,45.2,78.9,84.0,70.0,95.0
All nine numbers finite; lo80 <= hi80 for each target (the point forecast need not lie inside).

Contract checks at submit (on all dev people): (1) two runs give byte-identical output; (2) every
forecast=true night has exactly one row with nine finite numbers; (3) causality: EVERY forecast night k
of every person is tested. In each perturbation run every person gets one cut night k (chosen with a
secret random seed); the evaluator replaces the "outcome" group of nights k..end and the "decision" and
"before" groups of nights k+1..end with values taken from other nights or drawn at random (null may
become a number), may drop some nights after k (later nights are renumbered), keeps night k's decision
and before inputs, writes the files in the same format and folder layout as the originals, reruns, and
requires the forecasts for nights 0..k to be exactly unchanged. Runs continue until every forecast night
has been a cut night once (about 11 runs on dev).

Scoring (per protocol): over forecast nights, per person and target, skill = 1 - MAE(candidate) /
MAE(mean of ALL that person's earlier usable nights, including non-forecast ones and, in the final split,
pre-cutoff history). Primary skill_vs_own_average = mean of the 3 targets within a person, then mean over
people; 95% CI by bootstrap over people (2000 resamples, seed 20261205). Also interval coverage, interval
width / width of mean +- {Z80:.4f} * sd(earlier nights, ddof=1) (both over nights with >= 2 earlier
values), MAE per target, per-target skill, and seconds per 1000 nights, reported rounded UP to the
1-2-5 grid with a floor of {SECONDS_FLOOR:g} (raw value in "raw") so start-up noise cannot decide a
Pareto comparison. Every metric reports how many people and nights it rests on.
Fit any parameters on dev only. No network. Same output every run."""


# ---------------------------------------------------------------- reading

def _people(inputs_dir):
    out = {}
    for p in sorted(Path(inputs_dir).glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        out[d["person"]] = d
    return out


def _wanted(inputs):
    return {(pid, n["date"]) for pid, d in inputs.items() for n in d["nights"] if n.get("forecast")}


def _read_forecasts(pred_dir):
    """({(person, date): [9 floats]}, problems)."""
    p = Path(pred_dir) / PRED_FILE
    if not p.is_file():
        return {}, [f"{CHECK_FMT}: {PRED_FILE} missing"]
    try:
        with open(p, "r", encoding="utf-8", newline="") as f:
            rows = list(csv.reader(f))
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return {}, [f"{CHECK_FMT}: unreadable {PRED_FILE} ({type(e).__name__})"]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        return {}, [f"{CHECK_FMT}: header must be exactly {','.join(HEADER)}"]
    out, problems, dup = {}, [], []
    for r in rows[1:]:
        if not r:
            continue
        if len(r) != len(HEADER):
            problems.append(f"{CHECK_FMT}: row with {len(r)} fields (need {len(HEADER)}): {r[:2]}")
            continue
        key = (r[0].strip(), r[1].strip())
        try:
            vals = [float(x) for x in r[2:]]
        except ValueError:
            problems.append(f"{CHECK_FMT}: non-numeric value for {key}")
            continue
        if not all(math.isfinite(v) for v in vals):
            problems.append(f"{CHECK_FMT}: non-finite value for {key}")
            continue
        for j in range(3):
            if vals[3 * j + 1] > vals[3 * j + 2]:
                problems.append(f"{CHECK_FMT}: {TARGETS[j]} lo80 > hi80 for {key}")
        if key in out:
            dup.append(key)
        out[key] = vals
    if dup:
        problems.append(f"{CHECK_FMT}: duplicate rows {dup[:5]}")
    return out, problems


def validate_predictions(pred_dir, inputs_dir):
    fc, problems = _read_forecasts(pred_dir)
    if problems and not fc:
        return problems
    want = _wanted(_people(inputs_dir))
    missing = sorted(want - set(fc))
    extra = sorted(set(fc) - want)
    if missing:
        problems.append(f"{CHECK_FMT}: {len(missing)} forecast nights missing, e.g. {missing[:5]}")
    if extra:
        problems.append(f"{CHECK_FMT}: {len(extra)} rows for nights that are not forecast nights, e.g. {extra[:5]}")
    return problems


# ---------------------------------------------------------------- contract checks

def smoke_inputs(dev_inputs_dir, dest_dir):
    """All dev people (the split is small): the causality check then covers every open person."""
    src, dest = Path(dev_inputs_dir), Path(dest_dir)
    dest.mkdir(parents=True, exist_ok=True)
    for p in sorted(src.glob("*.json")):
        shutil.copy2(p, dest / p.name)
    return dest


# plausible ranges used to draw replacement values (lo, hi, integer?)
_RANGES = {
    "resting_hr": (38, 80, False), "resting_hrv": (15, 160, False), "sleep_score": (5, 100, True),
    "avg_hr": (40, 95, True), "light_min": (60, 400, True), "deep_min": (5, 150, True), "rem_min": (5, 150, True),
    "awake_min": (0, 120, True), "latency_min": (0, 60, True), "arousal_count": (0, 40, True),
    "spo2": (88, 100, False), "brpm": (10, 22, False), "efficiency": (50, 100, True), "wake_h": (29, 37, False),
    "bedtime_h": (21, 30, False), "hours_asleep": (3, 10, False), "window_hours": (4, 24, False),
    "steps": (0, 20000, True), "worn_minutes": (0, 1300, True), "activity_mean": (0, 3e6, False),
    "workouts": (0, 3, True), "workout_minutes": (0, 120, False), "bpm_mean": (55, 100, False),
    "hrv_mean": (20, 110, False),
}


def _draw(rng, field, old):
    """A random plausible value for field, different from old, of the same type as old where known."""
    lo, hi, is_int = _RANGES.get(field, (0, 100, False))
    if isinstance(old, bool):
        old = None
    if isinstance(old, int):
        is_int = True
    elif isinstance(old, float):
        is_int = False
    for _ in range(100):
        v = lo + rng.random() * (hi - lo)
        v = int(round(v)) if is_int else round(v, 4)
        if v != old:
            return v
    return (old + 1) if is_int else round(old + 1.2345, 4)


def _perturb_person(d, k, rng):
    """Copy of person d for a causality run cut at night index k (nights sorted by index):
    - nights < k: unchanged;
    - night k: 'outcome' replaced (the three targets always get a different, non-null value);
    - nights > k: each dropped with probability 0.3 (survivors renumbered k+1, k+2, ...), and their
      'outcome', 'decision' and 'before' groups replaced.
    A replaced group is copied whole from another night of the same person, so it stays internally
    plausible; target fields equal to the old value (or null) are then redrawn at random."""
    d = json.loads(json.dumps(d))
    nights = sorted(d["nights"], key=lambda n: n["index"])
    donors = [json.loads(json.dumps(n)) for n in nights]
    kept = []
    for n in nights:
        i = n["index"]
        if i > k and rng.random() < 0.3:
            continue
        if i >= k:
            for g in (["outcome"] if i == k else ["outcome", "decision", "before"]):
                others = [m for m in donors if m["index"] != i and isinstance(m.get(g), dict)]
                old = n.get(g) or {}
                new = json.loads(json.dumps(rng.choice(others)[g])) if others else {}
                for field in old:
                    if field not in new:
                        new[field] = _draw(rng, field, old[field])
                for field in list(new):
                    if field not in old:
                        del new[field]
                if g == "outcome":
                    for t in TARGETS:
                        if t in old and (new.get(t) is None or new[t] == old[t]):
                            new[t] = _draw(rng, t, old[t])
                n[g] = new
        kept.append(n)
    nxt = k + 1
    for n in kept:
        if n["index"] > k:
            n["index"] = nxt
            nxt += 1
    d["nights"] = kept
    return d


def _dump(obj):
    """Byte format of the benchmark's input files (tools/twin_common.dump)."""
    return (json.dumps(obj, sort_keys=True, indent=1, ensure_ascii=True) + "\n").encode("ascii")


def _lookalike_dir(inputs_dir, root):
    """A new folder for perturbed inputs at the same depth and with the same naming as inputs_dir:
    if inputs_dir lies under the run's work root '<base>/<prefix>-<number>/<rel>', the copy goes to
    '<base>/<prefix>-<fresh number>/<rel>' (e.g. tmp/submit-<pid>-<ms>/smoke_inputs). Returns (top, dir)."""
    inputs_dir = Path(inputs_dir).resolve()
    rel, base, prefix = Path(inputs_dir.name), Path(tempfile.gettempdir()), "run"
    if root:
        root = Path(root).resolve()
        base = root.parent
        prefix = root.name.rsplit("-", 1)[0] if "-" in root.name else root.name
        try:
            rel = inputs_dir.relative_to(root)
        except ValueError:
            pass
    stamp = int(time.time() * 1000)
    for j in range(1000):
        top = base / f"{prefix}-{stamp + 1 + j}"
        try:
            top.mkdir(parents=True)
        except FileExistsError:
            continue
        target = top / rel
        target.mkdir(parents=True, exist_ok=True)
        return top, target
    raise RuntimeError("could not create a folder for the causality check")


def _write_like(src_dir, dest_dir, person_files):
    """Write {filename: obj} like the originals: same byte format, same modification times, read-only."""
    for fn, obj in person_files.items():
        p = Path(dest_dir) / fn
        p.write_bytes(_dump(obj))
        src = Path(src_dir) / fn
        if src.is_file():
            st = src.stat()
            os.utime(p, ns=(st.st_atime_ns, st.st_mtime_ns))
    set_readonly(dest_dir)


def contract_checks(run, inputs_dir):
    problems = []
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": CHECK_DET, "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        problems.append({"check": CHECK_DET, "evidence": f"outputs differ between two runs on the same inputs: {diffs[:10]}"})
    fmt = validate_predictions(r1.out_dir, inputs_dir)
    if fmt:
        return problems + fmt
    ref, _ = _read_forecasts(r1.out_dir)
    files = {p.name: json.loads(p.read_text(encoding="utf-8")) for p in sorted(Path(inputs_dir).glob("*.json"))}
    # secret per-check randomness: cut assignment, donors, dropped nights and drawn values are unpredictable
    rng = secrets.SystemRandom()
    order = {}
    for fn, d in files.items():
        idx = [n["index"] for n in d["nights"] if n.get("forecast")]
        rng.shuffle(idx)
        order[fn] = idx
    n_runs = max((len(v) for v in order.values()), default=0)
    # every forecast night of every person is a cut night in exactly one run (people are cut in parallel)
    for j in range(n_runs):
        cuts, out = {}, {}
        for fn, d in files.items():
            if order[fn] and j < len(order[fn]):
                k = order[fn][j]
                cuts[fn] = k
                out[fn] = _perturb_person(d, k, rng)
            else:
                out[fn] = d
        top, pdir = _lookalike_dir(inputs_dir, getattr(run, "work_root", None))
        try:
            _write_like(inputs_dir, pdir, out)
            r = run(pdir)
        finally:
            rmtree_force(top)
        if r.exit != "ok":
            problems.append({"check": CHECK_CAUSAL,
                             "evidence": f"run on perturbed inputs (perturbation run {j + 1}/{n_runs}) ended '{r.exit}'"})
            continue
        got, fp = _read_forecasts(r.out_dir)
        if fp:
            problems.append({"check": CHECK_CAUSAL, "evidence": f"perturbation run {j + 1}/{n_runs}: {fp[0]}"})
            continue
        changed = []
        for fn, k in sorted(cuts.items()):
            d = files[fn]
            for n in d["nights"]:
                if n.get("forecast") and n["index"] <= k:
                    key = (d["person"], n["date"])
                    if got.get(key) != ref.get(key):
                        changed.append(f"{d['person']} {n['date']} (night {n['index']}, cut at night {k})")
        if changed:
            problems.append({"check": CHECK_CAUSAL,
                             "evidence": f"perturbation run {j + 1}/{n_runs}: {len(changed)} forecasts changed when "
                                         f"only that night's outcomes and later nights were altered, "
                                         f"e.g. {changed[:4]}"})
    return problems


# ---------------------------------------------------------------- scoring

def _mean(xs):
    return sum(xs) / len(xs)


def _sd(xs):
    m = _mean(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))


def subject_stats(labels_person, forecasts):
    """Per-person, per-target numbers used by every metric. Truth comes from the labels file;
    the own-average reference uses all earlier nights of the person (forecast or not)."""
    nights = sorted(labels_person["nights"], key=lambda n: n["index"])
    pid = labels_person["person"]
    res = {"person": pid, "nights_scored": 0, "t": {}}
    scored_nights = set()
    for j, t in enumerate(TARGETS):
        ae_c, ae_r, cover, w_c, w_r = [], [], [], [], []
        earlier = []
        for n in nights:
            y = n.get(t)
            if n.get("forecast") and y is not None and earlier:
                f = forecasts[(pid, n["date"])]
                pt, lo, hi = f[3 * j], f[3 * j + 1], f[3 * j + 2]
                ae_c.append(abs(pt - y))
                ae_r.append(abs(_mean(earlier) - y))
                cover.append(1.0 if lo <= y <= hi else 0.0)
                if len(earlier) >= 2:  # width ratio: candidate and reference widths over the same nights
                    w_c.append(hi - lo)
                    w_r.append(2 * Z80 * _sd(earlier))
                scored_nights.add(n["date"])
            if y is not None:
                earlier.append(y)
        if not ae_c:
            res["t"][t] = None
            continue
        mae_c, mae_r = _mean(ae_c), _mean(ae_r)
        mw_r = _mean(w_r) if w_r else 0.0
        res["t"][t] = {
            "n": len(ae_c), "mae": mae_c, "mae_own_average": mae_r,
            "skill": (1 - mae_c / mae_r) if mae_r > 0 else None,
            "coverage": _mean(cover),
            "width_ratio": (_mean(w_c) / mw_r) if (w_c and mw_r > 0) else None,
        }
    res["nights_scored"] = len(scored_nights)
    return res


def _subject_value(s, field, targets=TARGETS):
    vals = [s["t"][t][field] for t in targets if s["t"].get(t) and s["t"][t][field] is not None]
    return _mean(vals) if vals else None


def _metric(units, field, targets=TARGETS):
    """Mean over subjects of the subject value (mean over the given targets), bootstrap over subjects."""
    def stat(us):
        vals = [_subject_value(s, field, targets) for s in us]
        vals = [v for v in vals if v is not None]
        return _mean(vals) if vals else None
    if not units:
        return {"value": None, "ci": [None, None], "n_subjects": 0, "n_nights": 0}
    m = bootstrap(stat, units)
    contrib = [s for s in units if _subject_value(s, field, targets) is not None]
    m["n_subjects"] = len(contrib)
    m["n_nights"] = sum(max((s["t"][t]["n"] for t in targets if s["t"].get(t) and s["t"][t][field] is not None),
                            default=0) for s in contrib)
    m["n_target_nights"] = sum(s["t"][t]["n"] for s in contrib for t in targets
                               if s["t"].get(t) and s["t"][t][field] is not None)
    return m


def _grid_up(x, floor=SECONDS_FLOOR):
    """Round x up to the next value of the grid {1, 2, 5} x 10^n, never below floor (None stays None)."""
    if x is None:
        return None
    if x <= floor:
        return floor
    e = 10.0 ** math.floor(math.log10(x))
    for m in (1, 2, 5, 10):
        if x <= m * e * (1 + 1e-12):
            return m * e
    return 10 * e


def score(pred_dir, labels_dir, inputs_dir, protocol):
    forecasts, _ = _read_forecasts(pred_dir)
    units = []
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        s = subject_stats(lab, forecasts)
        if any(s["t"].get(t) for t in TARGETS):
            units.append(s)
    units.sort(key=lambda s: s["person"])
    if not units:
        # e.g. the empty placeholder final of v1: refuse to produce an 'ok' result with no data behind it
        raise ValueError("no person in this split has a scored forecast night (empty split?); nothing to score. "
                         "The prospective final is a separate benchmark version: pass --bench-version.")
    metrics = {
        "skill_vs_own_average": _metric(units, "skill"),
        "interval_coverage_80": _metric(units, "coverage"),
        "interval_width_ratio": _metric(units, "width_ratio"),
        "mae_resting_hr": _metric(units, "mae", ("resting_hr",)),
        "mae_resting_hrv": _metric(units, "mae", ("resting_hrv",)),
        "mae_sleep_score": _metric(units, "mae", ("sleep_score",)),
    }
    for t in TARGETS:
        metrics[f"skill_{t}"] = _metric(units, "skill", (t,))
        metrics[f"coverage_{t}"] = _metric(units, "coverage", (t,))
    n_fc = sum(s["nights_scored"] for s in units)
    wall = (protocol or {}).get("_run", {}).get("wall_seconds")
    raw = (wall / n_fc * 1000) if (wall is not None and n_fc) else None
    metrics["seconds_per_1000_nights"] = {
        "value": _grid_up(raw), "raw": raw,
        "ci": [None, None], "n_subjects": len(units), "n_nights": n_fc,
        "note": f"one timed run; no bootstrap interval. value = raw rounded up to the 1-2-5 grid, floor "
                f"{SECONDS_FLOOR:g}, so interpreter start-up and timer noise cannot decide a Pareto comparison"}
    metrics["n_subjects"] = len(units)
    metrics["n_nights"] = n_fc
    return metrics
