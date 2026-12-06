"""Parity with the frozen candidates: run each frozen entry script (read-only, no bytecode written) on a sample of its
benchmark's OPEN DEV inputs (public-data subjects only), and check the packaged Python function gives the same output
to within 1e-9 (after the same output formatting the frozen script uses). The no-fit breathing estimator is also
checked unrounded against the frozen rrest.py imported in-process (which uses scipy).
Run: E:\\sensorbio\\research\\venv\\Scripts\\python.exe tests\\parity_frozen.py   (from the features folder)"""
import csv, json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "python"))
sys.path.insert(0, str(HERE))
import samples
import sbfeatures as sb
from sbfeatures.breath_learned import breath_rate_learned
from sbfeatures.rhythm_learned import rhythm_score_learned

FROZEN = Path(r"E:\sensorbio\research\frozen")
TOL = 1e-9
ENV = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
report = {}


def run_frozen(cid, entry, files, tmp, jsonl=None):
    inp, out = Path(tmp) / cid / "in", Path(tmp) / cid / "out"
    inp.mkdir(parents=True)
    if jsonl is not None:
        (inp / "trials.jsonl").write_text("\n".join(json.dumps(r) for r in jsonl) + "\n", encoding="utf-8")
    for i, d in enumerate(files):
        (inp / f"f{i:03d}.json").write_text(json.dumps(d), encoding="utf-8")
    subprocess.run([sys.executable, "-B", str(FROZEN / cid / entry), "--inputs", str(inp), "--out", str(out)],
                   check=True, env=ENV, cwd=tmp)
    name = next(p for p in out.iterdir() if p.suffix == ".csv")
    return list(csv.DictReader(open(name, encoding="utf-8")))


def check(name, pairs):
    """pairs: (frozen string, packaged value formatted the same way)."""
    n, worst, mism = 0, 0.0, 0
    for a, b in pairs:
        n += 1
        if a == "" or b == "":
            mism += (a != b)
            continue
        worst = max(worst, abs(float(a) - float(b)))
    ok = mism == 0 and worst <= TOL
    report[name] = {"n": n, "max_abs_diff": worst, "blank_mismatches": mism, "pass": ok}
    print(f"{'PASS' if ok else 'FAIL'} {name}: n={n} max|diff|={worst:.3g} blank mismatches={mism}")


def fmt2(v):
    return "" if v is None else f"{v:.2f}"


def main():
    with tempfile.TemporaryDirectory() as tmp:
        tr = samples.pacer_trials()
        got = {r["trial_id"]: r["score"] for r in run_frozen("pacecheck-r1-sinusoid-15070ff1", "score.py", [], tmp, tr)}
        check("pacer_score", [(got[r["trial_id"]], "%.12f" % sb.pacer_score(r["rr_ms"], r["pacer_bpm"])) for r in tr])

        bf = samples.breath_files()
        bursts = [(d["subject"], b) for d in bf for b in d["bursts"]]
        for cid, fn in [("breath-r1-ar-counting-7b825e28", lambda b: sb.breath_rate(b["rr_ms"])),
                        ("breath-r1-spectral-harmonic-a9df5da9", lambda b: breath_rate_learned(b["rr_ms"], None, "spectral_harmonic")),
                        ("breath-r1-ppg-fusion-bb9fb86f", lambda b: breath_rate_learned(b["rr_ms"], b.get("ppg"), "ppg_fusion"))]:
            got = {(r["subject"], r["burst_id"]): r["breaths_per_min"] for r in run_frozen(cid, "predict.py", bf, tmp)}
            check(cid.split("-r1-")[1], [(got[(s, b["burst_id"])], fmt2(fn(b))) for s, b in bursts])
        sys.path.insert(0, str(FROZEN / "breath-r1-ar-counting-7b825e28"))
        import rrest
        pairs = []
        for _, b in bursts:
            f = rrest.burst_features(b["rr_ms"])
            v = [x for x in (f.get(k, np.nan) for k in ("cnt", "zc", "ar_mag")) if x is not None and np.isfinite(x)]
            ref = float(np.clip(np.median(v), 3.0, 45.0)) if v else None
            mine = sb.breath_rate(b["rr_ms"])
            pairs.append(("" if ref is None else repr(ref), "" if mine is None else repr(mine)))
        check("ar-counting unrounded vs frozen rrest+scipy", pairs)

        af = samples.arousal_files()
        for cid, var in [("arousal-r1-temporal-4a4f2a70", "temporal"), ("arousal-r1-freeform-d6b6cfa9", "freeform")]:
            got = {(r["subject"], r["replicate"], r["burst"]): r["score"] for r in run_frozen(cid, "score.py", af, tmp)}
            pairs = []
            for d in af:
                for rep in d["replicates"]:
                    bs = sorted(rep["bursts"], key=lambda b: int(b["burst"]))
                    sc = sb.arousal_step_scores([b["t"] for b in bs], [b["rr"] for b in bs],
                                                [b.get("moving", False) for b in bs], var)
                    pairs += [(got[(d["subject"], str(rep["replicate"]), str(b["burst"]))], f"{s:.6f}") for b, s in zip(bs, sc)]
            check(f"arousal_{var}", pairs)

        rf = samples.rhythm_files()
        for cid, fn in [("rhythm-r1-learned-band-negatives-68d96958", sb.rhythm_score),
                        ("rhythm-r1-learned-band-negatives-6f545131", rhythm_score_learned)]:
            got = {(r["subject"], r["burst_id"]): r["score"] for r in run_frozen(cid, "score.py", rf, tmp)}
            check(cid[-8:] + (" rhythm_score" if fn is sb.rhythm_score else " rhythm_score_learned"),
                  [(got[(d["subject"], b["burst_id"])], f"{fn(b['rr_ms']):.6f}") for d in rf for b in d["bursts"]])

        tf = samples.twin_files()
        rows = run_frozen("twin-r1-simplest-2b9e4c3b", "forecast.py", tf, tmp)
        got = {(r["person"], r["date"]): r for r in rows}
        pairs = []
        for d in tf:
            ns = d["nights"]
            for i, n in enumerate(ns):
                if not n["forecast"]:
                    continue
                hist = [dict(m["outcome"], hours_asleep=m["decision"]["hours_asleep"]) for m in ns[:i]]
                o = sb.personal_baseline(hist, n["decision"]["hours_asleep"])
                g = got[(d["person"], n["date"])]
                for t in ("resting_hr", "resting_hrv", "sleep_score"):
                    pairs += [(g[t], repr(o[t]["value"])), (g[t + "_lo80"], repr(o[t]["lo80"])), (g[t + "_hi80"], repr(o[t]["hi80"]))]
        check("personal_baseline (synthetic nights)", pairs)

    ts, rr = samples.burst_stream()
    order = sorted(set(zip(ts, rr)))
    t = np.array([p[0] for p in order])
    cuts = np.flatnonzero(np.diff(t) > 30) + 1            # the line from engine.py person_bursts
    ref = [len(range(a, b)) for a, b in zip(np.r_[0, cuts], np.r_[cuts, len(t)])]
    mine = [len(b["rr_ms"]) for b in sb.cut_bursts(ts, rr)]
    report["cut_bursts (synthetic stream, vs engine.py rule)"] = {"n": len(ref), "pass": ref == mine}
    print(f"{'PASS' if ref == mine else 'FAIL'} cut_bursts: {len(mine)} bursts")

    (HERE / "parity_frozen_report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    ok = all(v["pass"] for v in report.values())
    print("ALL PASS" if ok else "SOME FAILED")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
