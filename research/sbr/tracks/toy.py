"""Toy track, used only by the self-test: predict a number per subject from three inputs."""
import csv
import json
import math
import random
from pathlib import Path

from . import bootstrap, determinism


def describe():
    return ("inputs/<subject>.json = {\"subject\": id, \"x\": [x0, x1, x2]}. "
            "Write <out>/predictions.csv with header 'subject,y' and one row per input subject.")


def _subjects(inputs_dir):
    return sorted(p.stem for p in Path(inputs_dir).glob("*.json"))


def _read_predictions(pred_dir):
    with open(Path(pred_dir) / "predictions.csv", "r", encoding="utf-8", newline="") as f:
        rows = list(csv.reader(f))
    return rows


def validate_predictions(pred_dir, inputs_dir):
    p = Path(pred_dir) / "predictions.csv"
    if not p.is_file():
        return ["one_answer_per_subject: predictions.csv missing"]
    try:
        rows = _read_predictions(pred_dir)
    except (OSError, UnicodeDecodeError, csv.Error) as e:
        return [f"one_answer_per_subject: unreadable predictions.csv ({e})"]
    if not rows or rows[0] != ["subject", "y"]:
        return ["one_answer_per_subject: header must be 'subject,y'"]
    problems, seen = [], {}
    for r in rows[1:]:
        if len(r) != 2:
            problems.append(f"one_answer_per_subject: bad row {r[:3]}")
            continue
        try:
            v = float(r[1])
        except ValueError:
            v = float("nan")
        if not math.isfinite(v):
            problems.append(f"one_answer_per_subject: non-finite value for {r[0]}")
        seen[r[0]] = seen.get(r[0], 0) + 1
    want = set(_subjects(inputs_dir))
    if want - set(seen):
        problems.append(f"one_answer_per_subject: missing {sorted(want - set(seen))[:5]}")
    if set(seen) - want:
        problems.append(f"one_answer_per_subject: unknown subjects {sorted(set(seen) - want)[:5]}")
    dup = [s for s, n in seen.items() if n > 1]
    if dup:
        problems.append(f"one_answer_per_subject: duplicates {dup[:5]}")
    return problems


def contract_checks(run, inputs_dir):
    """Determinism, then independence: change the inputs of every second subject; the answers for the
    others must not change (a subject's answer may depend only on that subject's inputs)."""
    p = determinism(run, inputs_dir)
    if p:
        return p
    import shutil
    import tempfile
    base = run(inputs_dir)
    if base.exit != "ok" or validate_predictions(base.out_dir, inputs_dir):
        return [{"check": "independence", "evidence": f"base run ended {base.exit}"}]
    subs = _subjects(inputs_dir)
    keep = set(subs[::2])
    root = Path(getattr(run, "work_root", None) or tempfile.gettempdir())
    d = Path(tempfile.mkdtemp(prefix="indep-", dir=str(root)))
    try:
        for s in subs:
            obj = json.loads((Path(inputs_dir) / f"{s}.json").read_text(encoding="utf-8"))
            if s not in keep:
                obj["x"] = [round(-1.7 * v + 3.0, 6) for v in obj["x"]]
            (d / f"{s}.json").write_text(json.dumps(obj), encoding="utf-8")
        r = run(d)
        if r.exit != "ok" or validate_predictions(r.out_dir, d):
            return [{"check": "independence", "evidence": f"perturbed run ended {r.exit}"}]
        a = {row[0]: row[1] for row in _read_predictions(base.out_dir)[1:]}
        b = {row[0]: row[1] for row in _read_predictions(r.out_dir)[1:]}
        changed = sorted(s for s in keep if a.get(s) != b.get(s))
        if changed:
            return [{"check": "independence", "evidence": f"{len(changed)} of {len(keep)} unchanged subjects got a "
                                                          f"different answer when other subjects changed, e.g. "
                                                          f"{changed[:3]}"}]
        return []
    finally:
        shutil.rmtree(d, ignore_errors=True)


def _pearson(pairs):
    n = len(pairs)
    mx = sum(p for p, _ in pairs) / n
    my = sum(y for _, y in pairs) / n
    sxx = sum((p - mx) ** 2 for p, _ in pairs)
    syy = sum((y - my) ** 2 for _, y in pairs)
    if sxx == 0 or syy == 0:
        return 0.0  # defined as 0 when either side is constant
    return sum((p - mx) * (y - my) for p, y in pairs) / math.sqrt(sxx * syy)


def score(pred_dir, labels_dir, inputs_dir, protocol):
    pred = {r[0]: float(r[1]) for r in _read_predictions(pred_dir)[1:]}
    units = []
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        units.append((pred[lab["subject"]], float(lab["y"])))
    mae = bootstrap(lambda u: sum(abs(p - y) for p, y in u) / len(u), units)
    corr = bootstrap(_pearson, units)
    return {"mae": mae, "corr": corr, "n_subjects": len(units)}


# ---------------------------------------------------------------- self-test data

def true_y(x):
    return 3 * x[0] + 2 * x[1] - x[2]


def build_split(dest, split, n, seed, canary=None):
    rng = random.Random(seed)
    (Path(dest) / "inputs").mkdir(parents=True)
    (Path(dest) / "labels").mkdir(parents=True)
    for i in range(n):
        sid = f"{split}{i:03d}"
        x = [round(rng.gauss(0, 1), 6) for _ in range(3)]
        y = true_y(x) + rng.gauss(0, 0.1)
        (Path(dest) / "inputs" / f"{sid}.json").write_text(json.dumps({"subject": sid, "x": x}), encoding="utf-8")
        lab = {"subject": sid, "y": y}
        if canary:
            lab["note"] = canary
        (Path(dest) / "labels" / f"{sid}.json").write_text(json.dumps(lab), encoding="utf-8")
