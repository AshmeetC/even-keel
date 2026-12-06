"""Deterministic samples of OPEN DEV inputs, public-data subjects only (any band stream is skipped; WESAD is skipped
because of its non-commercial licence). Twin and burst cutting have no public dev data: synthetic inputs are used."""
import json, math, random
from pathlib import Path

B = Path(r"E:\sensorbio\research\benchmarks")
SEED = 20261206


def _j(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def pacer_trials(n=400):
    dev = B / "pacecheck" / "v1" / "dev"
    lab = {r["trial_id"]: r for r in map(json.loads, open(dev / "labels" / "trials.jsonl", encoding="utf-8"))}
    rows = [json.loads(l) for l in open(dev / "inputs" / "trials.jsonl", encoding="utf-8") if l.strip()]
    rows = [r for r in rows if lab[r["trial_id"]]["source"] != "wesad"]
    return random.Random(SEED).sample(rows, n)


def breath_files(n=14):
    dev = B / "breath" / "v1" / "dev"
    names = sorted(p.name for p in (dev / "labels").glob("*.json") if _j(p)["source"] != "wesad")
    pick = random.Random(SEED).sample(names, n)
    return [_j(dev / "inputs" / nm) for nm in pick]


def arousal_files(n=8):
    dev = B / "arousal" / "v2" / "dev"
    names = sorted(p.name for p in (dev / "labels").glob("*.json") if _j(p).get("dataset") != "band")
    out = []
    for nm in random.Random(SEED).sample(names, n):
        d = _j(dev / "inputs" / nm)
        if d.get("device") == "band":
            continue
        d["replicates"] = [r for r in d["replicates"] if all(b.get("device") != "band" for b in r["bursts"])]
        out.append(d)
    return out


def rhythm_files(n=10, per=40):
    dev = B / "rhythm" / "v1" / "dev"
    names = sorted(p.name for p in (dev / "labels").glob("*.json") if _j(p)["source"] != "band")
    rng = random.Random(SEED)
    out = []
    for nm in rng.sample(names, n):
        d = _j(dev / "inputs" / nm)
        d["bursts"] = rng.sample(d["bursts"], min(per, len(d["bursts"])))
        out.append(d)
    return out


def twin_files(n=4, nights=14):
    """Synthetic people (no real data): random nightly values around typical levels."""
    rng = random.Random(SEED)
    out = []
    for p in range(n):
        hr0, hrv0, ss0 = rng.uniform(45, 65), rng.uniform(35, 90), rng.uniform(65, 85)
        ns = []
        for i in range(nights):
            h = None if rng.random() < 0.1 else round(rng.uniform(4.0, 9.0), 2)
            oc = {"resting_hr": round(rng.gauss(hr0, 3), 1), "resting_hrv": round(rng.gauss(hrv0, 12), 1),
                  "sleep_score": None if h is None else round(min(100, ss0 + 15 * (min(h, 7) - 6) + rng.gauss(0, 6)))}
            if rng.random() < 0.08:
                oc["resting_hrv"] = None
            ns.append({"index": i, "date": f"2026-11-{i + 1:02d}", "forecast": i >= 1,
                       "decision": {"hours_asleep": h}, "outcome": oc})
        out.append({"person": f"synthetic{p}", "nights": ns})
    return out


def burst_stream(seed=SEED):
    """Synthetic beat stream with gaps of 10-120 s (some exactly 30 s) and a few duplicate rows."""
    rng = random.Random(seed)
    t, ts, rr = 1000.0, [], []
    for _ in range(12):
        for _ in range(rng.randint(5, 60)):
            v = rng.randint(600, 1100)
            t += v / 1000.0
            ts.append(round(t, 3)); rr.append(v)
        t += rng.choice([10.0, 29.9, 30.0, 30.1, 45.0, 120.0])
    for k in rng.sample(range(len(ts)), 5):
        ts.append(ts[k]); rr.append(rr[k])
    return ts, rr
