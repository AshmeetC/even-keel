"""Write Python->JavaScript test vectors (inputs + expected outputs from the packaged Python) to tests/vectors/.
Inputs are small subsets of the same OPEN DEV public-data samples used by parity_frozen.py (no band data, no WESAD);
twin and burst-cutting inputs are synthetic. Run: E:\\sensorbio\\research\\venv\\Scripts\\python.exe tests\\make_vectors.py"""
import json, random, sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "python"))
sys.path.insert(0, str(HERE))
import samples
import sbfeatures as sb

OUT = HERE / "vectors"


def write(name, cases):
    OUT.mkdir(exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps({"function": name, "cases": cases}, separators=(",", ":")), encoding="utf-8")
    print(f"{name}: {len(cases)} cases")


def main():
    rng = random.Random(samples.SEED)
    tr = samples.pacer_trials()[:120]
    write("pacer_score", [{"args": [r["rr_ms"], r["pacer_bpm"]], "expected": sb.pacer_score(r["rr_ms"], r["pacer_bpm"])} for r in tr])
    w30 = [r for r in tr if r["window_s"] == 30]
    ses = []
    for i in range(0, len(w30) - 5, 6):
        wins, f = [r["rr_ms"] for r in w30[i:i + 6]], w30[i]["pacer_bpm"]
        ses.append({"args": [wins, f, 30, 3], "expected": sb.pacer_session(wins, f, 30, 3)})
    write("pacer_session", ses)

    bursts = [b for d in samples.breath_files() for b in d["bursts"]]
    write("breath_rate", [{"args": [b["rr_ms"]], "expected": sb.breath_rate(b["rr_ms"])} for b in rng.sample(bursts, 80)])

    cases = []
    for d in samples.arousal_files()[:3]:
        bs = sorted(d["replicates"][0]["bursts"], key=lambda b: int(b["burst"]))[:60]
        args = [[b["t"] for b in bs], [b["rr"] for b in bs], [bool(b.get("moving", False)) for b in bs]]
        for var in ("temporal", "freeform"):
            cases.append({"args": args + [var], "expected": sb.arousal_step_scores(*args, var)})
    write("arousal_step_scores", cases)

    rb = [b["rr_ms"] for d in samples.rhythm_files() for b in d["bursts"]]
    write("rhythm_score", [{"args": [r], "expected": sb.rhythm_score(r)} for r in rng.sample(rb, 80)])

    cases = []
    for d in samples.twin_files():
        ns = d["nights"]
        for i in range(len(ns)):
            hist = [dict(m["outcome"], hours_asleep=m["decision"]["hours_asleep"]) for m in ns[:i]]
            h = ns[i]["decision"]["hours_asleep"]
            cases.append({"args": [hist, h], "expected": sb.personal_baseline(hist, h)})
    write("personal_baseline", cases)

    ts, rr = samples.burst_stream()
    write("cut_bursts", [{"args": [ts, rr, 30.0], "expected": sb.cut_bursts(ts, rr, 30.0)}])


if __name__ == "__main__":
    main()
