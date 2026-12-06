"""Breath track: breathing rate (breaths/min) per 45 s band-format burst. Protocol: protocol/breath.json.

Benchmark files (one JSON file per subject, the unit of independence):
  inputs/<subject>.json  {"subject": id, "bursts": [{"burst_id", "duration_s", "rr_ms", "rr_source", "ppg_fs", "ppg"}]}
  labels/<subject>.json  {"subject": id, "source": dataset, "rr_source": ..., "bursts": [{"burst_id", "ref_bpm", ...}]}
Predictions: <out>/predictions.csv, header 'subject,burst_id,breaths_per_min', one row per burst;
an empty value means the candidate declines that burst.
"""
import csv
import json
import math
from pathlib import Path

from . import bootstrap, compare_dirs

HEADER = ["subject", "burst_id", "breaths_per_min"]
DECLINE_AS = 15.0      # protocol: a declined burst is scored as if the answer were 15
SLOW_REF = 9.0         # mae_slow: bursts whose reference rate is 9 or below
SLOW_CALL = 8.0        # slow call: estimate at or below 8 vs reference at or below 8
MAX_BPM = 100.0


def describe():
    return """BREATH TRACK (benchmark breath/v1). Estimate breathing rate in breaths per minute for each 45-second burst.

INPUTS: --inputs <dir> holds one file per subject (person): <dir>/<subject>.json =
  {"subject": "s1a2b3c4d5",
   "bursts": [
     {"burst_id": "b0123456789ab",   # unique within the benchmark; order of bursts in the file is NOT time order
      "duration_s": 45.0,
      "rr_ms": [812.0, 798.0, ...],   # beat-to-beat intervals in whole ms, in time order, all beats inside the 45 s
                                      # (this is the protocol's 'ibi' input). Unfiltered: may contain missed or extra
                                      # beats, especially when rr_source is 'ppg'. Every source is put on the same
                                      # 1 ms grid with a small dither (<= 10 ms per beat), so the resolution of
                                      # rr_ms carries no information about the source.
      "rr_source": "ppg" | "ecg",     # 'ppg': beats detected by the benchmark builder on the 50 Hz optical signal below
                                      # (the band's route); 'ecg': from ECG R peaks or published intervals
      "ppg_fs": 50,
      "ppg": [0.1234, -0.5, ...] | null   # optical pulse signal for the same 45 s, 2250 samples at 50 Hz, systolic peaks
                                          # pointing up, normalised per burst (median 0, robust std 1); null when the
                                          # source has no optical signal (every 'ecg' burst)
     }, ...]}
  Bursts are independent 45 s windows; there are no timestamps. Several bursts per subject (at most 60).

OUTPUT: write <out>/predictions.csv (UTF-8), header exactly
  subject,burst_id,breaths_per_min
  and exactly one row per input burst. breaths_per_min is a finite number in (0, 100], or EMPTY to decline the burst.
  Example:
    subject,burst_id,breaths_per_min
    s1a2b3c4d5,b0123456789ab,6.1
    s1a2b3c4d5,b9f8e7d6c5b4a,
  The same inputs must always give byte-identical output (checked by running twice). No network.

SCORING (per protocol/breath.json; a declined burst counts as an answer of 15):
  mae_all (primary, lower is better): |estimate - reference| per burst, mean within each subject, then mean over subjects.
  mae_slow: the same over bursts with reference <= 9 breaths/min, over subjects that have such bursts.
  slow_call_balanced_accuracy: calling a burst slow (estimate <= 8) vs reference <= 8, balanced accuracy pooled over bursts.
  coverage: fraction of bursts answered (pooled). mae_answered: subject-mean error over answered bursts only.
  seconds_per_1000_bursts: wall time of the scored run / bursts * 1000.
  All metrics with 95% intervals by bootstrap over subjects (2000 resamples, seed 20261205), overall and
  separately by rr_source and by source dataset. Where a resample leaves a metric undefined (for example no slow
  bursts), that resample is skipped and the metric carries "n_resamples_undefined".
REFERENCE: breathing rate over the same 45 s from a reference breathing signal (respiration belt, impedance, nasal
  sensor or annotated breaths), by fractional breath-cycle counting; bursts with an ambiguous reference were removed
  (count vs spectral peak or vs a second reference must agree within 1.0 bpm, 0.667 for metronome-paced bursts:
  less than one breath per 45 s).
  The labelled dev split is in the benchmark's dev/labels/ folder; val and final are sealed.
candidate.json 'uses': ["ibi"] if you read only rr_ms (and rr_source), ["ibi", "ppg"] if you also read ppg.
The protocol reports ibi-only and ppg-using candidates separately; declare 'uses' truthfully."""


# ------------------------------------------------------------------ reading
def _input_bursts(inputs_dir):
    """{(subject, burst_id): rr_source} for every burst in the inputs."""
    out = {}
    for p in sorted(Path(inputs_dir).glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        for b in d["bursts"]:
            out[(str(d["subject"]), str(b["burst_id"]))] = b.get("rr_source")
    return out


def _read_rows(pred_dir):
    with open(Path(pred_dir) / "predictions.csv", "r", encoding="utf-8", newline="") as f:
        return list(csv.reader(f))


def _parse_value(s):
    """None for a decline (empty cell), float otherwise; raises ValueError if invalid."""
    s = s.strip()
    if s == "":
        return None
    v = float(s)
    if not math.isfinite(v) or v <= 0 or v > MAX_BPM:
        raise ValueError(f"value {s!r} not a finite number in (0, {MAX_BPM:g}]")
    return v


def validate_predictions(pred_dir, inputs_dir):
    p = Path(pred_dir) / "predictions.csv"
    if not p.is_file():
        return ["one_answer_per_burst: predictions.csv missing"]
    try:
        rows = _read_rows(pred_dir)
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return [f"one_answer_per_burst: unreadable predictions.csv ({e})"]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        return ["one_answer_per_burst: header must be 'subject,burst_id,breaths_per_min'"]
    want = _input_bursts(inputs_dir)
    problems, seen, bad = [], {}, []
    for r in rows[1:]:
        if not r:
            continue
        if len(r) != 3:
            bad.append(f"bad row {r[:4]}")
            continue
        key = (r[0].strip(), r[1].strip())
        try:
            _parse_value(r[2])
        except ValueError as e:
            bad.append(f"{key}: {e}")
        seen[key] = seen.get(key, 0) + 1
    if bad:
        problems.append(f"format: {len(bad)} invalid rows, e.g. {bad[:3]}")
    missing = sorted(set(want) - set(seen))
    if missing:
        problems.append(f"one_answer_per_burst: {len(missing)} bursts without a row, e.g. {missing[:3]}")
    unknown = sorted(set(seen) - set(want))
    if unknown:
        problems.append(f"one_answer_per_burst: {len(unknown)} rows for unknown bursts, e.g. {unknown[:3]}")
    dup = sorted(k for k, n in seen.items() if n > 1)
    if dup:
        problems.append(f"one_answer_per_burst: {len(dup)} bursts answered more than once, e.g. {dup[:3]}")
    return problems


def contract_checks(run, inputs_dir):
    """determinism (two runs, byte-identical output) and one_answer_per_burst (on the first run)."""
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": "determinism", "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    problems = []
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        problems.append({"check": "determinism",
                         "evidence": f"outputs differ between two runs on the same inputs: {diffs[:10]}"})
    for prob in validate_predictions(r1.out_dir, inputs_dir):
        problems.append(prob)
    return problems


def smoke_inputs(src, dest, n_each=3):
    """Up to 3 subjects with optical bursts and 3 with ECG-only bursts (first by file name)."""
    import shutil
    src, dest = Path(src), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    got = {"ppg": 0, "ecg": 0}
    for p in sorted(src.glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        kind = d["bursts"][0].get("rr_source") if d.get("bursts") else None
        if kind in got and got[kind] < n_each:
            shutil.copy2(p, dest / p.name)
            got[kind] += 1
        if all(v >= n_each for v in got.values()):
            break
    return dest


# ------------------------------------------------------------------ scoring
def _subject_unit(rows):
    """rows: list of (estimate or None, reference). Per-subject sufficient statistics."""
    u = {"n": 0, "err": 0.0, "n_slow": 0, "err_slow": 0.0, "n_ans": 0, "err_ans": 0.0,
         "tp": 0, "fn": 0, "tn": 0, "fp": 0}
    for est, ref in rows:
        e = abs((DECLINE_AS if est is None else est) - ref)
        u["n"] += 1
        u["err"] += e
        if ref <= SLOW_REF:
            u["n_slow"] += 1
            u["err_slow"] += e
        if est is not None:
            u["n_ans"] += 1
            u["err_ans"] += e
        call = (DECLINE_AS if est is None else est) <= SLOW_CALL
        truth = ref <= SLOW_CALL
        u["tp" if (call and truth) else "fn" if truth else "fp" if call else "tn"] += 1
    return u


def _mean_of(units, num, den):
    vals = [u[num] / u[den] for u in units if u[den] > 0]
    return sum(vals) / len(vals) if vals else None


def _mae_all(units):
    return _mean_of(units, "err", "n")


def _mae_slow(units):
    return _mean_of(units, "err_slow", "n_slow")


def _mae_answered(units):
    return _mean_of(units, "err_ans", "n_ans")


def _coverage(units):
    n = sum(u["n"] for u in units)
    return sum(u["n_ans"] for u in units) / n if n else None


def _balanced_accuracy(units):
    tp = sum(u["tp"] for u in units)
    fn = sum(u["fn"] for u in units)
    tn = sum(u["tn"] for u in units)
    fp = sum(u["fp"] for u in units)
    if tp + fn == 0 or tn + fp == 0:
        return None
    return 0.5 * (tp / (tp + fn) + tn / (tn + fp))


def _boot(stat, units):
    """bootstrap() skips resamples where stat is None; count them so the interval's basis is visible."""
    calls = []

    def counted(sample):
        v = stat(sample)
        calls.append(v is None)
        return v

    res = bootstrap(counted, units)
    undefined = sum(calls[1:])  # calls[0] is the point value on the full set
    if undefined:
        res["n_resamples_undefined"] = undefined
    return res


def _metric_block(units, wall_seconds):
    n_bursts = sum(u["n"] for u in units)
    slow_units = [u for u in units if u["n_slow"] > 0]
    block = {
        "mae_all": _boot(_mae_all, units),
        # resampled over the subjects that have slow bursts, as the protocol defines the metric over them
        "mae_slow": _boot(_mae_slow, slow_units) if slow_units else {"value": None, "ci": [None, None]},
        "slow_call_balanced_accuracy": _boot(_balanced_accuracy, units),
        "coverage": _boot(_coverage, units),
        "mae_answered": _boot(_mae_answered, units),
        "n_subjects": len(units),
        "n_bursts": n_bursts,
        "n_subjects_slow": len(slow_units),
        "n_bursts_slow": sum(u["n_slow"] for u in units),
        "n_bursts_ref_le_8": sum(u["tp"] + u["fn"] for u in units),
    }
    return block


def score(pred_dir, labels_dir, inputs_dir, protocol):
    pred = {}
    for r in _read_rows(pred_dir)[1:]:
        if len(r) == 3:
            pred[(r[0].strip(), r[1].strip())] = _parse_value(r[2])
    subjects = []  # (subject, source, rr_source, unit)
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        sid = str(lab["subject"])
        rows = []
        for b in lab["bursts"]:
            key = (sid, str(b["burst_id"]))
            if key not in pred:
                raise ValueError(f"no prediction for {key}; validate_predictions should have refused this run")
            rows.append((pred[key], float(b["ref_bpm"])))
        if rows:
            subjects.append((sid, lab["source"], lab["rr_source"], _subject_unit(rows)))
    wall = float((protocol or {}).get("_run", {}).get("wall_seconds") or 0.0)
    units = [s[3] for s in subjects]
    out = _metric_block(units, wall)
    n_bursts = out["n_bursts"]
    out["seconds_per_1000_bursts"] = {"value": (wall / n_bursts * 1000.0) if n_bursts else None, "ci": [None, None],
                                      "note": "wall time of the scored run; not resampled"}
    out["by_rr_source"] = {k: _metric_block([s[3] for s in subjects if s[2] == k], wall)
                           for k in sorted({s[2] for s in subjects})}
    out["by_source"] = {k: _metric_block([s[3] for s in subjects if s[1] == k], wall)
                        for k in sorted({s[1] for s in subjects})}
    out["scoring_notes"] = ("declined bursts scored as 15; mae_* = mean over subjects of the within-subject mean; "
                            "balanced accuracy and coverage pooled over bursts; bootstrap over subjects, 2000 "
                            "resamples, seed 20261205; resamples where a metric is undefined are skipped and counted in "
                            "n_resamples_undefined; by_rr_source/by_source blocks repeat the metrics on subsets.")
    return out
