"""Turn the learned irregular-rhythm LightGBM model (text file) into an ES module the browser can import.

Reads   features/python/sbfeatures/models/rhythm_model.txt  (a byte copy of the frozen candidate's model.txt;
        the frozen original is read only, to confirm the two files have the same SHA-256)
Writes  features/js/models/rhythm_model.js                   (generated; never edit by hand)

Before writing it walks the parsed trees in plain Python and requires the result to equal
lightgbm.Booster.predict(raw_score=True) EXACTLY (difference 0.0) on random, at-threshold and missing-value feature
vectors. It refuses any model it cannot reproduce exactly (categorical splits, linear trees, several classes, or a
missing-value rule other than the one this model uses).

Run:  E:\\sensorbio\\research\\venv\\Scripts\\python.exe tools\\dump_rhythm_model.py        (from the features folder)
"""
import argparse, hashlib, json, math, random, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
FEATURES = HERE.parent
CANDIDATE = "rhythm-r1-learned-band-negatives-6f545131"
MODEL = FEATURES / "python" / "sbfeatures" / "models" / "rhythm_model.txt"
FROZEN = Path(r"E:\sensorbio\research\frozen") / CANDIDATE / "model.txt"
OUT = FEATURES / "js" / "models" / "rhythm_model.js"
KZERO = 1.0000000180025095e-35      # LightGBM kZeroThreshold (the float 1e-35f widened to double)
N_FEATURES = 59


def parse(text):
    """LightGBM v4 text model -> header dict and a list of trees (dicts of lists)."""
    head, trees, cur = {}, [], None
    for line in text.splitlines():
        if line.startswith("end of trees"):
            break
        if line.startswith("Tree="):
            cur = {"index": int(line[5:])}
            trees.append(cur)
            continue
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        (head if cur is None else cur)[k] = v
    out = []
    for i, t in enumerate(trees):
        if t["index"] != i:
            raise SystemExit(f"tree {i}: out of order")
        nl = int(t["num_leaves"])
        if int(t.get("num_cat", 0)) != 0 or int(t.get("is_linear", 0)) != 0:
            raise SystemExit(f"tree {i}: categorical splits or linear leaves are not supported")
        leaf = [float(s) for s in t["leaf_value"].split()]
        if nl == 1:
            node = {"num_leaves": 1, "split_feature": [], "threshold": [], "decision_type": [], "left_child": [],
                    "right_child": [], "leaf_value": leaf}
        else:
            node = {"num_leaves": nl,
                    "split_feature": [int(s) for s in t["split_feature"].split()],
                    "threshold": [float(s) for s in t["threshold"].split()],
                    "decision_type": [int(s) for s in t["decision_type"].split()],
                    "left_child": [int(s) for s in t["left_child"].split()],
                    "right_child": [int(s) for s in t["right_child"].split()],
                    "leaf_value": leaf}
        n = nl - 1
        for k in ("split_feature", "threshold", "decision_type", "left_child", "right_child"):
            if len(node[k]) != n:
                raise SystemExit(f"tree {i}: {k} has {len(node[k])} entries, expected {n}")
        if len(leaf) != nl or not all(math.isfinite(v) for v in leaf + node["threshold"]):
            raise SystemExit(f"tree {i}: bad leaf values or thresholds")
        for c in node["left_child"] + node["right_child"]:
            if not (-nl <= c < n) or c == 0:
                raise SystemExit(f"tree {i}: child index {c} out of range")
        out.append(node)
    return head, out


def walk(trees, x):
    """Raw score of one feature vector exactly as LightGBM computes it for this model: values with |v| <= 1e-35 and
    missing values (NaN) count as 0, a node goes left when value <= threshold, tree outputs are added in order."""
    s = 0.0
    for t in trees:
        node = 0 if t["num_leaves"] > 1 else -1
        while node >= 0:
            v = x[t["split_feature"][node]]
            if not abs(v) > KZERO:              # also true for NaN
                v = 0.0
            node = t["left_child"][node] if v <= t["threshold"][node] else t["right_child"][node]
        s += t["leaf_value"][~node]
    return s


def check_vectors(head, trees, n_random, seed=20261206):
    """Feature vectors that stress the walker: uniform inside (and a little outside) each feature's training range,
    every value exactly ON a split threshold of its feature (or one float above/below it), and vectors sprinkled
    with NaN, infinities, zeros and values smaller than LightGBM's zero threshold."""
    rng = random.Random(seed)
    infos = []
    for s in head["feature_infos"].split():
        lo, hi = (float(v) for v in s.strip("[]").split(":")) if s != "none" else (0.0, 1.0)
        infos.append((lo, hi))
    thr = [[] for _ in range(N_FEATURES)]
    for t in trees:
        for f, v in zip(t["split_feature"], t["threshold"]):
            thr[f].append(v)
    odd = [float("nan"), float("inf"), float("-inf"), 0.0, -0.0, 5e-36, -5e-36, 2e-35, -2e-35, 1e300, -1e300]
    out = []
    for i in range(n_random):
        kind = i % 3
        x = []
        for j, (lo, hi) in enumerate(infos):
            span = (hi - lo) or 1.0
            if kind == 1 and thr[j]:
                v = rng.choice(thr[j])
                v = (v, math.nextafter(v, math.inf), math.nextafter(v, -math.inf))[rng.randrange(3)]
            elif kind == 2 and rng.random() < 0.15:
                v = rng.choice(odd)
            else:
                v = rng.uniform(lo - 0.1 * span, hi + 0.1 * span)
            x.append(v)
        out.append(x)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=str(MODEL))
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument("--checks", type=int, default=6000, help="feature vectors compared with lightgbm before writing")
    a = ap.parse_args()

    raw = Path(a.model).read_bytes()
    sha = hashlib.sha256(raw).hexdigest()
    if FROZEN.exists():
        if hashlib.sha256(FROZEN.read_bytes()).hexdigest() != sha:
            raise SystemExit("the packaged model file differs from the frozen candidate's model.txt")
        print(f"model file equals the frozen candidate's model.txt (sha256 {sha[:16]}...)")
    else:
        print("frozen original not found: comparison with it skipped")
    head, trees = parse(raw.decode("utf-8"))

    if head.get("version") != "v4" or int(head["num_class"]) != 1 or int(head["num_tree_per_iteration"]) != 1:
        raise SystemExit("unsupported model header")
    if int(head["max_feature_idx"]) != N_FEATURES - 1:
        raise SystemExit("the model does not take 59 features")
    if "average_output" in raw.decode("utf-8").split("Tree=0")[0].split():
        raise SystemExit("averaged (random forest) output is not supported")
    dts = {d for t in trees for d in t["decision_type"]}
    if dts != {2}:
        raise SystemExit(f"decision types {sorted(dts)}: only 2 (numerical split, missing values count as 0) is supported")
    tiny = sum(abs(v) <= KZERO for t in trees for v in t["threshold"])

    import numpy as np
    import lightgbm as lgb
    booster = lgb.Booster(model_str=raw.decode("utf-8"))
    xs = check_vectors(head, trees, a.checks)
    want = booster.predict(np.array(xs, float), raw_score=True, num_threads=1)
    got = np.array([walk(trees, x) for x in xs])
    worst = float(np.max(np.abs(got - want)))
    n_equal = int(np.sum(got == want))
    print(f"plain tree walk vs lightgbm {lgb.__version__}: {n_equal} of {len(xs)} vectors exactly equal, max |diff| {worst:.3g}")
    if n_equal != len(xs):
        raise SystemExit("the plain tree walk does not reproduce lightgbm exactly: nothing written")

    flat = {k: [v for t in trees for v in t[k]] for k in ("split_feature", "threshold", "left_child", "right_child", "leaf_value")}
    body = {
        "candidate": CANDIDATE,
        "source_file": "features/python/sbfeatures/models/rhythm_model.txt",
        "source_sha256": sha,
        "format": "LightGBM text model " + head["version"],
        "objective": head["objective"],
        "n_features": N_FEATURES,
        "n_trees": len(trees),
        "decision_type": 2,
        "zero_threshold": KZERO,
        "num_leaves": [t["num_leaves"] for t in trees],
        **flat,
    }
    lines = [
        "// GENERATED FILE - do not edit by hand. Written by features/tools/dump_rhythm_model.py from",
        f"// {body['source_file']} (sha256 {sha}),",
        f"// a byte copy of the frozen candidate {CANDIDATE} (model.txt).",
        f"// {len(trees)} trees, {sum(t['num_leaves'] for t in trees)} leaves, {len(flat['threshold'])} splits, {N_FEATURES} features. Every split is numerical:",
        "// go left when value <= threshold; a missing value (NaN) or |value| <= zero_threshold counts as 0.",
        "// Per tree t (num_leaves[t] leaves, num_leaves[t]-1 splits) the arrays are concatenated in tree order. A child",
        "// index >= 0 is a split of the same tree; a negative child c is leaf number ~c of the same tree.",
        "// The raw score is the sum of one leaf value per tree, added in tree order.",
        f"// Checked before writing: a plain tree walk equals lightgbm {lgb.__version__} exactly on {len(xs)} feature vectors.",
        "export const RHYTHM_MODEL = {",
    ]
    for k, v in body.items():
        lines.append(f"  {k}: {json.dumps(v, separators=(',', ':'))},")
    lines.append("};")
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {out} ({out.stat().st_size} bytes): {len(trees)} trees, {len(flat['threshold'])} splits, "
          f"{len(flat['leaf_value'])} leaves; thresholds inside the zero band: {tiny}")


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    main()
