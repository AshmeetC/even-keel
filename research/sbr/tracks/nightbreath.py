"""Nightbreath track, protocol research/protocol/nightbreath.json (version 1), benchmark nightbreath/v1.

From one night of band-format sleep bursts, a score per burst (disordered breathing likely) and one index per
night. Retrospective within a night; nothing from other nights or other people. Bootstrap over subjects
(2000 resamples, seed 20261205).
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
from scipy.stats import rankdata

from . import bootstrap, compare_dirs
from ..util import N_BOOT, SEED

BURST_FILE, NIGHT_FILE = "bursts.csv", "nights.csv"
BURST_HEADER = ["subject", "night", "burst", "score"]
NIGHT_HEADER = ["subject", "night", "index"]
SEVERE, CLEAR = 15.0, 5.0
SPEC_FLAG = 0.10          # threshold that 10% of clear subjects exceed
TOL = 1e-9
RR_LO, RR_HI = 300, 2000


def describe():
    return """NIGHTBREATH TRACK (benchmark nightbreath/v1, protocol nightbreath.json v1). For every night of band-format
sleep data give (a) a score per burst: how likely its seconds contain disordered breathing (apnea or hypopnea),
higher = more likely, and (b) one index for the night, higher = more disordered breathing.

INPUTS: --inputs <dir> holds one file per subject (person), <dir>/<subject>.json (read-only, never labels):
  {"subject": "s1a2b3c4d5",
   "nights": [ {"night": "n0123456789",
                "bursts": [ {"burst": 0, "t": 0,   "rr": [812, 798, ...]},
                            {"burst": 1, "t": 120, "rr": [...]}, ... ]}, ... ]}
  - A burst is about 60 s of beat-to-beat intervals (rr, whole ms, in time order, limited to 300..2000 ms, at
    least 30 per burst, NOT otherwise cleaned: expect missed and extra beats). Bursts come about every 120 s
    (60 s observed, 60 s not). burst = 0,1,2,... in time order within a night; t is NOMINAL: always 120 x burst.
    Unusable bursts were removed and the remaining bursts renumbered, so true gaps and true start times are NOT
    shown (they revealed the data source and the share of unusable windows). Consecutive bursts are usually,
    not always, 120 s apart.
  - Public subjects: overnight ECG recordings cut to the band schedule at two phase offsets (0 and 60 s); EACH
    offset is presented as its own night (a replicate), so a public subject usually has 2 nights per recording,
    in no particular order and not marked as replicates. Band subjects: real sleep sessions of band wearers (their
    own intervals), one night per session. There is NO device or source field; do not try to infer one.
OUTPUT: write two files to --out (UTF-8):
  bursts.csv  header exactly 'subject,night,burst,score', one row per input burst, score a finite number;
  nights.csv  header exactly 'subject,night,index', one row per input night, index a finite number.
  Same inputs -> byte-identical outputs (checked). No network.
RULES (checked at submit and at every evaluate, on the evaluated split, tolerance 1e-9):
  - The scores and the index of a night may use the WHOLE of that night (earlier and later bursts), but nothing
    from any other night (not the other replicate, not other nights of the same person, not their number), from
    other subjects, from the number of files, or from ids. Fitted constants come from dev only.
  - Checks: (1) two runs identical; (2) no_cross_night_dependence: one night per subject kept, every other night
    changed, half of them dropped, one changed copy added under a new id, every other subject changed; the kept
    night's outputs must not move; (3) device_blind: every night shown again as a separate subject with fresh
    random subject and night ids, in a different file order; outputs must not move.
LABELS (dev/labels/<subject>.json; scorer only for val/final): {"subject", "source", "ahi", "class",
  "nights": [{"night", "ahi", "offset_s", "bursts": [{"burst", "event": 0|1, "overlap_s"}]}]}. event = 1 when at least
  10 s of the burst overlap a scored apnea or hypopnea (Apnea-ECG: an apnea minute, its only labels). Subject ahi =
  the dataset's published AHI (mean over a person's records). Classes: severe >= 15, clear < 5, borderline between.
  Band subjects: source "band", class "unlabelled", no ahi, no burst labels.
METRICS (each with a 95% bootstrap interval over subjects and the number of subjects/units it rests on):
  subject index = mean of the night index over that subject's nights (replicates included).
  night_auroc (PRIMARY, max): AUROC of the subject index, severe vs clear subjects (ties count 1/2).
  burst_auroc (max): per public subject with both event and non-event bursts, AUROC of its burst scores pooled
    over its nights; mean over those subjects.
  index_spearman (max): Spearman correlation of subject index vs subject AHI, all public subjects (borderline
    included); 0 if the index is constant.
  sensitivity_at_90_specificity (max): threshold tau (with tie weight q) such that exactly 10% of clear subjects
    are flagged (> tau flagged, == tau flagged with weight q); expected share of severe subjects flagged.
  band_night_flag_fraction (min): expected share of a band person's nights whose index is flagged at that same
    tau, mean over band people (interval: public and band people resampled separately, tau recomputed).
  seconds_per_100_nights (min): wall time of the evaluated run / input nights x 100.
  Also: night_auroc_within_source (AUROC over severe-clear pairs from the SAME source only; reported, not a
  Pareto axis; guards against source/population confounds), borderline_vs_clear_auroc,
  severe_vs_borderline_auroc, by_source blocks. A constant answer scores night_auroc 0.5, sensitivity 0.1, band
  flag fraction 0.1; an index that varies from night to night gets a band flag fraction above 0.1 even at chance
  (the threshold is set on subject means, applied to single band nights).
candidate.json 'uses': ["ibi"]."""


# ------------------------------------------------------------------ reading / validation
def _inputs(inputs_dir):
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(Path(inputs_dir).glob("*.json"))}


def _expected(inp):
    nights, bursts = set(), set()
    for sid, d in inp.items():
        for n in d["nights"]:
            nights.add((sid, str(n["night"])))
            for b in n["bursts"]:
                bursts.add((sid, str(n["night"]), int(b["burst"])))
    return nights, bursts


def _read(pred_dir, name):
    with open(Path(pred_dir) / name, "r", encoding="utf-8", newline="") as f:
        return list(csv.reader(f))


def _preds(pred_dir):
    bs = {(r[0], r[1], int(r[2])): float(r[3]) for r in _read(pred_dir, BURST_FILE)[1:] if r}
    ns = {(r[0], r[1]): float(r[2]) for r in _read(pred_dir, NIGHT_FILE)[1:] if r}
    return bs, ns


def validate_predictions(pred_dir, inputs_dir):
    chk = "one_score_per_burst_and_one_index_per_night"
    problems = []
    want_n, want_b = _expected(_inputs(inputs_dir))
    for name, header, want, width in ((BURST_FILE, BURST_HEADER, want_b, 4), (NIGHT_FILE, NIGHT_HEADER, want_n, 3)):
        p = Path(pred_dir) / name
        if not p.is_file():
            problems.append(f"{chk}: {name} missing")
            continue
        try:
            rows = _read(pred_dir, name)
        except (OSError, UnicodeDecodeError, csv.Error) as e:
            problems.append(f"{chk}: unreadable {name} ({e})")
            continue
        if not rows or [c.strip() for c in rows[0]] != header:
            problems.append(f"{chk}: {name} header must be '{','.join(header)}'")
            continue
        seen, bad = {}, []
        for r in rows[1:]:
            if not r:
                continue
            if len(r) != width:
                bad.append(f"bad row {r[:5]}")
                continue
            try:
                key = (r[0], r[1], int(r[2])) if width == 4 else (r[0], r[1])
                v = float(r[-1])
            except ValueError:
                bad.append(f"unparsable row {r[:5]}")
                continue
            if not math.isfinite(v):
                bad.append(f"non-finite value for {key}")
            seen[key] = seen.get(key, 0) + 1
        if bad:
            problems.append(f"{chk}: {name}: {len(bad)} bad rows, e.g. {bad[:3]}")
        miss, extra = want - set(seen), set(seen) - want
        dup = [k for k, n in seen.items() if n > 1]
        if miss:
            problems.append(f"{chk}: {name}: {len(miss)} missing, e.g. {sorted(miss)[:3]}")
        if extra:
            problems.append(f"{chk}: {name}: {len(extra)} unknown rows, e.g. {sorted(extra)[:3]}")
        if dup:
            problems.append(f"{chk}: {name}: {len(dup)} duplicate rows, e.g. {sorted(dup)[:3]}")
    return problems


def smoke_inputs(src, dest):
    """A random half-to-all of the dev subjects (os randomness) with fresh random subject ids."""
    src, dest = Path(src), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    files = sorted(src.glob("*.json"))
    rng = random.SystemRandom()
    k = rng.randint((len(files) + 1) // 2, len(files)) if files else 0
    for p in rng.sample(files, k):
        d = json.loads(p.read_text(encoding="utf-8"))
        new = "s" + secrets.token_hex(5)
        (dest / f"{new}.json").write_text(json.dumps(dict(d, subject=new), separators=(",", ":")), encoding="utf-8")
    return dest


# ------------------------------------------------------------------ contract checks
def _changed_night(n, new_id=None):
    bs = n["bursts"]
    k = len(bs)
    out = [dict(b, rr=[int(min(RR_HI, max(RR_LO, round(v * 0.92)))) for v in bs[k - 1 - i]["rr"]]) for i, b in enumerate(bs)]
    return dict(n, night=new_id or n["night"], bursts=out)


def _write(inp, d):
    d.mkdir(parents=True, exist_ok=True)
    for sid, obj in inp.items():
        (d / f"{sid}.json").write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")


def _run_scored(run, pin, d, what, check):
    _write(pin, d)
    res = run(d)
    if res.exit != "ok":
        return None, [{"check": check, "evidence": f"{what}: run exited {res.exit}"}]
    fmt = validate_predictions(res.out_dir, d)
    if fmt:
        return None, [{"check": check, "evidence": f"{what}: {fmt[0]}"}]
    return _preds(res.out_dir), []


def _compare(base, new, keys_b, keys_n, what, check, bmap=None, nmap=None):
    changed = []
    for kind, keys, b0, b1, mp in (("burst", keys_b, base[0], new[0], bmap), ("night", keys_n, base[1], new[1], nmap)):
        for k in sorted(keys):
            a, b = b0.get(k), b1.get(mp(k) if mp else k)
            if a is None or b is None or not abs(a - b) <= TOL * max(1.0, abs(a)):
                changed.append((kind, k, a, b))
    if changed:
        return [{"check": check, "evidence": f"{what}: {len(changed)} of {len(keys_b) + len(keys_n)} protected outputs "
                                             f"changed, e.g. {[(c[0], list(c[1]), c[2], c[3]) for c in changed[:3]]}"}]
    return []


def _cross_night(inp):
    """Per subject: the night with the smallest id kept; others changed, every second one dropped, one changed copy
    of the kept night added under a fresh id. The first subject (by id) is kept whole as an anchor? No: every
    subject keeps exactly one night, so other subjects' other nights are changed too."""
    out, keep_b, keep_n = {}, set(), set()
    for sid, d in inp.items():
        ns = sorted(d["nights"], key=lambda n: str(n["night"]))
        if not ns:
            out[sid] = d
            continue
        kept, others = ns[0], ns[1:]
        others = [_changed_night(n) for i, n in enumerate(others) if i % 2 == 0]
        extra = _changed_night(kept, new_id="n" + secrets.token_hex(5))
        nights = [extra] + others + [kept]
        out[sid] = dict(d, nights=nights)
        keep_n.add((sid, str(kept["night"])))
        keep_b |= {(sid, str(kept["night"]), int(b["burst"])) for b in kept["bursts"]}
    return out, keep_b, keep_n


def _split_disguise(inp):
    """Every night as its own subject with fresh subject and night ids, files in a different order."""
    out, smap, keep_b, keep_n = {}, {}, set(), set()
    for sid in sorted(inp, reverse=True):
        for n in inp[sid]["nights"]:
            ns, nn = "s" + secrets.token_hex(5), "n" + secrets.token_hex(5)
            out[ns] = {"subject": ns, "nights": [dict(n, night=nn)]}
            smap[(sid, str(n["night"]))] = (ns, nn)
            keep_n.add((sid, str(n["night"])))
            keep_b |= {(sid, str(n["night"]), int(b["burst"])) for b in n["bursts"]}
    return out, smap, keep_b, keep_n


def contract_checks(run, inputs_dir):
    inp = _inputs(inputs_dir)
    if not inp:
        return [{"check": "determinism", "evidence": "no inputs"}]
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": "determinism", "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        return [{"check": "determinism", "evidence": f"outputs differ between two runs on the same inputs: {diffs[:10]}"}]
    fmt = validate_predictions(r1.out_dir, inputs_dir)
    if fmt:
        return fmt
    base = _preds(r1.out_dir)
    root = Path(getattr(run, "work_root", None) or tempfile.gettempdir())
    tmp = Path(tempfile.mkdtemp(prefix="nb-", dir=str(root)))
    problems = []
    try:
        pin, kb, kn = _cross_night(inp)
        what = (f"one night per subject kept; other nights changed, half dropped, a changed copy added; "
                f"{len(inp)} subjects")
        new, pr = _run_scored(run, pin, tmp / "cross", what, "no_cross_night_dependence")
        problems += pr if new is None else _compare(base, new, kb, kn, what, "no_cross_night_dependence")
        pin, smap, kb, kn = _split_disguise(inp)
        what = "every night shown as its own subject with fresh ids, files reordered"
        new, pr = _run_scored(run, pin, tmp / "disguise", what, "device_blind")
        problems += pr if new is None else _compare(
            base, new, kb, kn, what, "device_blind",
            bmap=lambda k: (*smap[(k[0], k[1])], k[2]), nmap=lambda k: smap[k])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return problems


# ------------------------------------------------------------------ metrics
def _auroc(pos, neg):
    pos, neg = np.asarray(pos, float), np.asarray(neg, float)
    if len(pos) == 0 or len(neg) == 0:
        return None
    r = rankdata(np.concatenate([pos, neg]))
    return float((r[:len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def _night_auroc(units):
    return _auroc([u["idx"] for u in units if u["cls"] == "severe"], [u["idx"] for u in units if u["cls"] == "clear"])


def _within_source_auroc(units):
    """AUROC over severe-clear pairs from the same source only (pairs pooled over sources; ties 1/2)."""
    num, den = 0.0, 0
    for s in {u["source"] for u in units}:
        pos = [u["idx"] for u in units if u["source"] == s and u["cls"] == "severe"]
        neg = [u["idx"] for u in units if u["source"] == s and u["cls"] == "clear"]
        a = _auroc(pos, neg)
        if a is not None:
            num += a * len(pos) * len(neg)
            den += len(pos) * len(neg)
    return num / den if den else None


def _pair_auroc(a, b):
    return lambda units: _auroc([u["idx"] for u in units if u["cls"] == a], [u["idx"] for u in units if u["cls"] == b])


def _burst_auroc(units):
    v = [u["bauc"] for u in units if u["bauc"] is not None]
    return float(np.mean(v)) if v else None


def _spearman(units):
    if len(units) < 3:
        return None
    x = np.array([u["idx"] for u in units])
    y = np.array([u["ahi"] for u in units])
    if np.ptp(x) == 0:
        return 0.0
    if np.ptp(y) == 0:
        return None
    return float(np.corrcoef(rankdata(x), rankdata(y))[0, 1])


def compute_op(clear_vals):
    """(tau, q): > tau flagged, == tau flagged with weight q, so that exactly SPEC_FLAG of clear subjects are flagged."""
    v = np.sort(np.asarray(clear_vals, float))[::-1]
    if len(v) == 0:
        return None
    m = SPEC_FLAG * len(v)
    for u in np.unique(v)[::-1]:
        g, e = float(np.sum(v > u)), float(np.sum(v == u))
        if g <= m <= g + e + 1e-12:
            return float(u), (m - g) / e
    return float(v[-1]), 1.0


def _flag(x, op):
    tau, q = op
    return 1.0 if x > tau else q if x == tau else 0.0


def _sens(units, op=None):
    op = op or compute_op([u["idx"] for u in units if u["cls"] == "clear"])
    sev = [u["idx"] for u in units if u["cls"] == "severe"]
    if op is None or not sev:
        return None
    return float(np.mean([_flag(x, op) for x in sev]))


def _band_frac(band, op):
    if op is None or not band:
        return None
    return float(np.mean([np.mean([_flag(x, op) for x in b["nights"]]) for b in band]))


def _band_boot(pub, band):
    op = compute_op([u["idx"] for u in pub if u["cls"] == "clear"])
    point = _band_frac(band, op)
    if point is None:
        return {"value": None, "ci": [None, None]}
    rng = random.Random(SEED)
    vals = []
    for _ in range(N_BOOT):
        ps = [pub[rng.randrange(len(pub))] for _ in pub]
        bs = [band[rng.randrange(len(band))] for _ in band]
        v = _band_frac(bs, compute_op([u["idx"] for u in ps if u["cls"] == "clear"]))
        if v is not None:
            vals.append(v)
    vals.sort()
    return {"value": point, "ci": [vals[int(0.025 * (len(vals) - 1))], vals[int(round(0.975 * (len(vals) - 1)))]],
            "tau": op[0], "q": op[1]}


def _block(pub):
    n = {c: sum(1 for u in pub if u["cls"] == c) for c in ("clear", "borderline", "severe")}
    bu = [u for u in pub if u["bauc"] is not None]
    return {
        "night_auroc": dict(bootstrap(_night_auroc, pub), n_severe=n["severe"], n_clear=n["clear"]),
        "night_auroc_within_source": dict(bootstrap(_within_source_auroc, pub), n_severe=n["severe"],
                                          n_clear=n["clear"],
                                          n_pairs=sum(sum(1 for u in pub if u["source"] == s and u["cls"] == "severe")
                                                      * sum(1 for u in pub if u["source"] == s and u["cls"] == "clear")
                                                      for s in {u["source"] for u in pub})),
        "burst_auroc": dict(bootstrap(_burst_auroc, bu) if bu else {"value": None, "ci": [None, None]},
                            n_subjects=len(bu), n_bursts=sum(u["nb"] for u in bu),
                            n_event_bursts=sum(u["ne"] for u in bu)),
        "index_spearman": dict(bootstrap(_spearman, pub), n_subjects=len(pub)),
        "sensitivity_at_90_specificity": dict(bootstrap(_sens, pub), n_severe=n["severe"], n_clear=n["clear"]),
        "borderline_vs_clear_auroc": dict(bootstrap(_pair_auroc("borderline", "clear"), pub),
                                          n_borderline=n["borderline"], n_clear=n["clear"]),
        "severe_vs_borderline_auroc": dict(bootstrap(_pair_auroc("severe", "borderline"), pub),
                                           n_severe=n["severe"], n_borderline=n["borderline"]),
        "n_subjects": len(pub), "n_by_class": n, "n_nights": sum(u["nn"] for u in pub),
        "n_bursts": sum(u["nb"] for u in pub), "n_event_bursts": sum(u["ne"] for u in pub),
    }


def score(pred_dir, labels_dir, inputs_dir, protocol):
    bs, ns = _preds(pred_dir)
    pub, band = [], []
    for lp in sorted(Path(labels_dir).glob("*.json")):
        lab = json.loads(lp.read_text(encoding="utf-8"))
        sid = str(lab["subject"])
        nidx = []
        for n in lab["nights"]:
            k = (sid, str(n["night"]))
            if k not in ns:
                raise ValueError(f"no index for {k}; validate_predictions should have refused this run")
            nidx.append(ns[k])
        if lab["source"] == "band":
            band.append({"nights": nidx})
            continue
        pos, neg = [], []
        for n in lab["nights"]:
            for b in n["bursts"]:
                (pos if b["event"] else neg).append(bs[(sid, str(n["night"]), int(b["burst"]))])
        pub.append({"source": lab["source"], "cls": lab["class"], "ahi": float(lab["ahi"]), "idx": float(np.mean(nidx)),
                    "bauc": _auroc(pos, neg) if pos and neg else None, "nb": len(pos) + len(neg), "ne": len(pos),
                    "nn": len(nidx)})
    out = _block(pub)
    out["band_night_flag_fraction"] = dict(_band_boot(pub, band), n_band_people=len(band),
                                           n_band_nights=sum(len(b["nights"]) for b in band))
    wall = float((protocol or {}).get("_run", {}).get("wall_seconds") or 0.0)
    n_in = len(_expected(_inputs(inputs_dir))[0])
    out["seconds_per_100_nights"] = {"value": wall / n_in * 100.0 if n_in else None, "ci": [None, None],
                                     "n_nights": n_in, "note": "wall time of the scored run; not resampled"}
    out["by_source"] = {s: _block([u for u in pub if u["source"] == s]) for s in sorted({u["source"] for u in pub})}
    out["scoring_notes"] = ("subject index = mean night index over the subject's nights (replicates included); "
                            "AUROC ties 1/2; burst_auroc pooled over a subject's nights; operating point with fractional "
                            "ties at 10% of clear subjects; bootstrap over subjects (2000, seed 20261205), resamples where "
                            "a metric is undefined skipped; band interval resamples public and band people separately; "
                            "night_auroc_within_source uses severe-clear pairs from the same source only.")
    return out
