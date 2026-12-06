"""Write the Python -> JavaScript test vectors for the learned irregular-rhythm model: tests/vectors/rhythm_score_learned.json

For every reading: the input intervals, all 59 feature values (sbfeatures._frozen.rhythm_features.features_all) and
the final score (sbfeatures.rhythm_score_learned = lightgbm raw score), exactly as Python computes them.

Readings
  * rhythm benchmark, OPEN DEV inputs, PUBLIC subjects only (label source != "band": never a band stream):
    3 readings from every public subject, drawn with a fixed seed. No subject or reading identifier is written.
  * synthetic edge cases: 20 intervals, constant, alternating, very irregular, the shortest inputs (5..9 intervals),
    lengths around numpy's summation block sizes (8, 128), doubled / halved beats, non-integer milliseconds.
  * inputs Python refuses (fewer than 5 intervals): recorded so the JavaScript can be checked to refuse them too.
Also: synthetic 59-value feature vectors with the lightgbm raw score (tests the tree walk alone, including values
exactly on split thresholds and missing values), and synthetic score sets for threshold_from_unseen_wearers.

Run:  E:\\sensorbio\\research\\venv\\Scripts\\python.exe tests\\make_rhythm_vectors.py     (from the features folder)
Optional wide check: add  --wide <file outside the project>  to also write EVERY public dev reading with its Python
score (no features, no identifiers; about 15 MB), then  node tests\\parity_rhythm_js.mjs --wide <that file>.
"""
import argparse, collections, hashlib, json, math, random, sys, warnings
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "python"))
sys.path.insert(0, str(HERE.parent / "tools"))
import numpy as np
import lightgbm as lgb
import sbfeatures as sb
from sbfeatures import rhythm_learned
from sbfeatures._frozen.rhythm_features import features_all
import dump_rhythm_model as dump

DEV = Path(r"E:\sensorbio\research\benchmarks\rhythm\v1\dev")
OUT = HERE / "vectors" / "rhythm_score_learned.json"
SEED = 20261206
PER_SUBJECT = 3
N_TREE_CASES = 300


def benchmark_readings(per_subject=PER_SUBJECT):
    """3 readings per public dev subject (per_subject=None: all of them). Returns (list of rr lists,
    {source: number of subjects})."""
    rng = random.Random(SEED)
    out, by_source = [], collections.Counter()
    for lab in sorted((DEV / "labels").glob("*.json")):
        source = json.loads(lab.read_text(encoding="utf-8"))["source"]
        if source == "band":
            continue                                    # band wearers' streams are never used here
        bursts = json.loads((DEV / "inputs" / lab.name).read_text(encoding="utf-8"))["bursts"]
        by_source[source] += 1
        for b in (bursts if per_subject is None else rng.sample(bursts, min(per_subject, len(bursts)))):
            out.append([float(v) if float(v) != int(v) else int(v) for v in b["rr_ms"]])
    return out, dict(sorted(by_source.items()))


def edge_cases():
    rng = random.Random(SEED + 1)
    g = lambda n, mu=800, sd=40: [max(300, round(rng.gauss(mu, sd))) for _ in range(n)]
    irregular = lambda n: [rng.randint(300, 2000) for _ in range(n)]
    cases = [
        ("20 intervals, steady", g(20)),
        ("20 intervals, very irregular", irregular(20)),
        ("constant 800 ms x 40", [800] * 40),
        ("constant 1000 ms x 20", [1000] * 20),
        ("constant non-integer 812.5 ms x 33", [812.5] * 33),
        ("alternating 600/1000 x 25", [600, 1000] * 25),
        ("alternating 700/900, odd count", [700, 900] * 20 + [700]),
        ("alternating 790/810 (small)", [790, 810] * 30),
        ("three-beat pattern 600/800/1100", [600, 800, 1100] * 18),
        ("very irregular, uniform 300-2000 x 60", irregular(60)),
        ("very irregular, uniform 300-2000 x 110", irregular(110)),
        ("very irregular, exponential", [min(2000, 300 + round(rng.expovariate(1 / 400))) for _ in range(70)]),
        ("steady with one doubled interval", g(25) + [1610] + g(25)),
        ("steady with several doubled intervals", [v * 2 if i % 9 == 4 else v for i, v in enumerate(g(63))]),
        ("steady with split beats (halved pairs)", sum(([v // 2, v - v // 2] if i % 11 == 5 else [v] for i, v in enumerate(g(50))), [])),
        ("slow ramp 700 -> 1000", [round(700 + 300 * i / 59) for i in range(60)]),
        ("steady, one outlier", [800] * 29 + [1300] + [800] * 30),
        ("non-integer milliseconds", [round(rng.gauss(850, 60), 3) for _ in range(55)]),
        ("non-integer, tiny jitter", [800 + rng.random() * 1e-6 for _ in range(45)]),
        ("fast heart 330 ms x 120", g(120, 330, 8)),
        ("slow heart 1900 ms x 23", g(23, 1900, 60)),
        ("two alternating plateaus", [700] * 15 + [950] * 15 + [700] * 15 + [950] * 15),
        ("ties everywhere (only 3 values)", [rng.choice([780, 800, 820]) for _ in range(64)]),
        ("same reading in seconds-scale units", [v / 1000.0 for v in g(48)]),
    ]
    for n in (5, 6, 7, 8, 9, 10, 15, 16, 17, 24, 25, 126, 127, 128, 129, 130, 136, 137, 144, 145, 200, 257, 400):
        cases.append((f"length {n}, mixed", [max(300, round(rng.gauss(800, 30) + (rng.random() < 0.3) * rng.uniform(-300, 400))) for _ in range(n)]))
    for n in (5, 6, 8):
        cases.append((f"length {n}, constant", [900] * n))
    return cases


def refused():
    return [("no intervals", []), ("1 interval", [800]), ("2 intervals", [800, 810]), ("3 intervals", [800, 810, 790]),
            ("4 intervals", [800, 810, 790, 805])]


def enc(v):
    """JSON has no NaN / Infinity: write those as strings."""
    return v if math.isfinite(v) else ("NaN" if math.isnan(v) else ("Infinity" if v > 0 else "-Infinity"))


def threshold_cases():
    """Synthetic score sets (no real readings): people with different numbers of readings, ties, and one person
    with no readings. One expected threshold per flag rate."""
    rng = random.Random(SEED + 2)
    rates = [1 / 2000, 0.01, 0.2]
    out = []
    for people, lo, hi in ((6, 100, 600), (4, 50, 200), (10, 1, 40), (5, 300, 400)):
        d = {f"synthetic{i}": [round(rng.gauss(-6, 2.5), 4) for _ in range(rng.randint(lo, hi))] for i in range(people)}
        d["synthetic_ties"] = [rng.choice([-7.0, -5.0, 1.5]) for _ in range(lo)]
        d["synthetic_no_readings"] = []
        out.append({"scores_by_person": d, "rates": rates,
                    "expected": [rhythm_learned.threshold_from_unseen_wearers(d, r) for r in rates]})
    return out


def write_wide(path, booster, model_bytes):
    readings, by_source = benchmark_readings(None)
    scores = booster.predict(np.vstack([features_all(rr) for rr in readings]), raw_score=True, num_threads=1)
    doc = {"candidate": dump.CANDIDATE, "model_sha256": hashlib.sha256(model_bytes).hexdigest(),
           "note": "Every reading of every public subject in the rhythm v1 open dev inputs (no band stream, no identifiers).",
           "public_subjects": sum(by_source.values()), "subjects_by_public_dataset": by_source,
           "readings": readings, "scores": [float(v) for v in scores]}
    Path(path).write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    print(f"wide check file: {len(readings)} readings from {doc['public_subjects']} public subjects -> {path}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wide", help="also write every public dev reading with its Python score to this file")
    a = ap.parse_args()
    warnings.simplefilter("ignore")
    model_bytes = rhythm_learned.MODEL.read_bytes()
    booster = lgb.Booster(model_str=model_bytes.decode("utf-8"))

    bench, by_source = benchmark_readings()
    named = [("benchmark", rr) for rr in bench] + edge_cases()
    cases, feats = [], []
    for name, rr in named:
        f = features_all(rr)
        if not np.all(np.isfinite(f)):
            raise SystemExit(f"non-finite feature in case '{name}'")
        cases.append({"name": name, "args": [rr], "expected": sb.rhythm_score_learned(rr), "features": [float(v) for v in f]})
        feats.append(f)
    batch = booster.predict(np.vstack(feats), raw_score=True, num_threads=1)        # as the frozen score.py scores
    if not all(float(b) == c["expected"] for b, c in zip(batch, cases)):
        raise SystemExit("one-at-a-time and batch scores differ")

    raises = []
    for name, rr in refused():
        try:
            sb.rhythm_score_learned(rr)
        except Exception as e:
            raises.append({"name": name, "args": [rr], "python_error": type(e).__name__})
        else:
            raise SystemExit(f"Python accepted '{name}': move it to the cases")

    head, trees = dump.parse(model_bytes.decode("utf-8"))
    xs = dump.check_vectors(head, trees, N_TREE_CASES, seed=SEED + 3)
    raw = booster.predict(np.array(xs, float), raw_score=True, num_threads=1)
    tree_cases = [{"x": [enc(v) for v in x], "expected": float(s)} for x, s in zip(xs, raw)]

    lens = [len(c["args"][0]) for c in cases]
    doc = {
        "function": "rhythm_score_learned",
        "candidate": dump.CANDIDATE,
        "model_sha256": hashlib.sha256(model_bytes).hexdigest(),
        "made_with": {"python": sys.version.split()[0], "numpy": np.__version__, "lightgbm": lgb.__version__},
        "note": "Benchmark readings: rhythm v1 open dev inputs, public subjects only (no band stream), 3 per subject, "
                "no identifiers. Edge cases, tree cases and threshold cases are synthetic.",
        "counts": {"benchmark_readings": len(bench), "public_subjects": sum(by_source.values()),
                   "subjects_by_public_dataset": by_source, "edge_cases": len(cases) - len(bench),
                   "refused_inputs": len(raises), "tree_cases": len(tree_cases),
                   "intervals_per_reading_min": min(lens), "intervals_per_reading_max": max(lens)},
        "cases": cases,
        "raises": raises,
        "tree_cases": tree_cases,
        "threshold_cases": threshold_cases(),
    }
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    c = doc["counts"]
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
    print(f"benchmark readings {c['benchmark_readings']} from {c['public_subjects']} public subjects {by_source}; "
          f"edge cases {c['edge_cases']}; refused inputs {c['refused_inputs']}; tree cases {c['tree_cases']}; "
          f"threshold sets {len(doc['threshold_cases'])} x 3 flag rates; intervals per reading {c['intervals_per_reading_min']}..{c['intervals_per_reading_max']}")
    if a.wide:
        write_wide(a.wide, booster, model_bytes)


if __name__ == "__main__":
    main()
