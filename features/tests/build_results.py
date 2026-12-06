"""Build results.json and RESULTS.md from the sealed results files (numbers are read, never typed in).
Wording comes from the verifiers' reports (logs/verify_*.json, round2_result.json). Missing final -> 'final pending'.
Run: E:\\sensorbio\\research\\venv\\Scripts\\python.exe tests\\build_results.py"""
import json
from pathlib import Path

R = Path(r"E:\sensorbio\research\results")
EV = Path(r"E:\sensorbio\research\work\evidence-confirm")
OUT = Path(__file__).resolve().parent.parent
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(OUT / "python"))
from sbfeatures import THRESHOLD_5PCT_DEV, THRESHOLD_1IN2000_DEV_BAND
TH = ", ".join(f"{w} s {v:.3f}" for w, v in THRESHOLD_5PCT_DEV.items())


def met(cid, split, key, sub=None):
    p = R / cid / f"{split}.json"
    if not p.exists():
        return None
    m = json.loads(p.read_text(encoding="utf-8"))["metrics"]
    if sub is None and key not in m:
        return "not in this split"
    v = m[key] if sub is None else m["by_rr_source"][sub][key]
    n = {k: x for k, x in v.items() if k.startswith("n_")}
    return {"value": v["value"], "ci95": v["ci"], **n, "n_people_split": m.get("n_subjects")}


def M(cid, key, people, sub=None, label=None):
    return {"metric": label or key, "candidate": cid, "people": people,
            "val": met(cid, "val", key, sub), "final": met(cid, "final", key, sub) or "final pending"}


FEATURES = [
 {"name": "Pacer check", "py": "pacer_score / pacer_session", "candidate": "pacecheck-r1-sinusoid-15070ff1",
  "does": "Says whether a window of beat intervals rises and falls at the pacer's breathing rate. Session: six 30 s windows, 'following' if at least 3 pass (4 for a stricter call). Window passes if score > threshold set at 5% false positives on the open dev negatives: " + TH + ".",
  "numbers": [M("pacecheck-r1-sinusoid-15070ff1", "sensitivity_w30", "paced people: 9 val, 8 final"),
              M("pacecheck-r1-sinusoid-15070ff1", "sensitivity_w20", "paced people: 9 val, 8 final"),
              M("pacecheck-r1-sinusoid-15070ff1", "wrong_rate_flag_fraction_w30", "paced people: 9 val, 8 final"),
              M("pacecheck-r1-sinusoid-15070ff1", "slow_rhythm_flag_fraction_w30", "people with a natural 0.1 Hz rhythm")],
  "caveat": "It also accepts about a quarter of people whose heart rhythm naturally oscillates near 6 per minute, and nobody has yet recorded paced breathing on the band itself (all positives: one public ECG study).",
  "slide": "On held-out data from one public study, a 30-second window recognised breathing at the pacer rate in about 9 of 10 cases while flagging about 5% of people who were breathing freely or 1/min off the pacer.",
  "do_not_claim": "That it works on your wrist or the band; that 20 s windows tell 5 from 6 breaths/min; that it scores half-hearted following; that it separates pacing from a natural 0.1 Hz rhythm."},
 {"name": "Breathing rate, no fitted parameters", "py": "breath_rate", "candidate": "breath-r1-ar-counting-7b825e28",
  "does": "Breaths per minute from one 45 s burst of intervals: median of breath counting, zero crossings and an AR model. Numpy / plain JS.",
  "numbers": [M("breath-r1-ar-counting-7b825e28", "mae_slow", "23 slow breathers of 67 val / 64 final", label="mae_slow (breaths/min, reference <= 9)"),
              M("breath-r1-ar-counting-7b825e28", "mae_all", "67 val / 64 final", label="mae_all (breaths/min)"),
              M("breath-r1-ar-counting-7b825e28", "mae_slow", "optical-interval subjects only", sub="ppg", label="mae_slow, optical route")],
  "caveat": "Accurate at slow rates but about 3/min off overall; every estimator fails above 20/min. Public recordings, not the band.",
  "slide": "Breathing rate from 45 seconds of heartbeat timing, within about 1 breath per minute at slow rates on held-out public recordings.",
  "do_not_claim": "Accuracy at normal or fast breathing; accuracy on the band (never checked against a reference on the band)."},
 {"name": "Breathing rate, learned (Python only)", "py": "breath_rate_learned", "candidate": "breath-r1-spectral-harmonic-a9df5da9 / breath-r1-ppg-fusion-bb9fb86f",
  "does": "Same interface; a LightGBM model picks the breathing peak. ppg_fusion also uses the 50 Hz optical signal.",
  "numbers": [M("breath-r1-spectral-harmonic-a9df5da9", "mae_all", "67 val / 64 final", label="spectral_harmonic mae_all"),
              M("breath-r1-spectral-harmonic-a9df5da9", "mae_slow", "23 slow breathers", label="spectral_harmonic mae_slow"),
              M("breath-r1-ppg-fusion-bb9fb86f", "mae_all", "67 val / 64 final", label="ppg_fusion mae_all"),
              M("breath-r1-ppg-fusion-bb9fb86f", "mae_slow", "23 slow breathers", label="ppg_fusion mae_slow")],
  "caveat": "They learned what metronome-paced slow breathing looks like in one ECG dataset; on other slow breathing they read about 2/min high, a few people 10+. ppg_fusion keeps its author's clean_rr time-axis bug (inflates rates when beats are missed).",
  "slide": "Better overall accuracy than the no-fit estimator on held-out public recordings; use the no-fit one for slow breathing.",
  "do_not_claim": "Slow-breathing accuracy on optical or unpaced data; anything on the band."},
 {"name": "Arousal step score", "py": "arousal_step_scores", "candidate": "arousal-r1-temporal-4a4f2a70 / arousal-r1-freeform-d6b6cfa9",
  "does": "Heart-rate rise (bpm) since the previous still reading; flag when above the threshold that flagged 5% of quiet rest on dev (temporal 15.21, freeform 15.30 bpm).",
  "numbers": [M("arousal-r1-temporal-4a4f2a70", "auroc_stress_vs_rest", "23 val / 18 final subjects", label="temporal AUROC stress vs rest"),
              M("arousal-r1-temporal-4a4f2a70", "stress_sensitivity_at_5pct", "25 val / 20 final", label="temporal stress flagged at 5% rest"),
              M("arousal-r1-temporal-4a4f2a70", "wesad_auroc_stress_vs_rest", "12 unseen WESAD subjects", label="temporal AUROC, unseen dataset"),
              M("arousal-r1-freeform-d6b6cfa9", "auroc_stress_vs_rest", "23 val / 18 final subjects", label="freeform AUROC stress vs rest"),
              M("arousal-r1-freeform-d6b6cfa9", "wesad_auroc_stress_vs_rest", "12 unseen WESAD subjects", label="freeform AUROC, unseen dataset")],
  "caveat": "Weak, stressor-dependent signal from a different wrist device: it mostly catches the start of a stressful stretch, also fires on standing up and on noisy readings, and the first reading after a gap always scores 0.",
  "slide": "It can flag candidate moments when your heart rate stepped up while you were still.",
  "do_not_claim": "That it detects or measures stress, anxiety or panic; a continuous arousal level; a calibrated 'one alert a day' rate; use of HRV; band accuracy at the lab-device level."},
 {"name": "Irregular rhythm score", "py": "rhythm_score / rhythm_score_learned", "candidate": "rhythm-r1-learned-band-negatives-68d96958 (no fit) / -6f545131 (learned)",
  "does": "AF-likeness of one 45 s burst. No-fit: entropy of successive differences (fallback / sanity check). Learned: 59 features + LightGBM, no default threshold. No-fit dev threshold (1 in 2000 open dev band bursts): " + f"{THRESHOLD_1IN2000_DEV_BAND}" + " (brittle: sits on ties).",
  "numbers": [M("rhythm-r1-learned-band-negatives-6f545131", "af_sensitivity_rate_matched", "57 val / 62 final public subjects; 6 / 4 band people set the threshold", label="learned: AF bursts flagged at 1-in-2000 band budget"),
              M("rhythm-r1-learned-band-negatives-6f545131", "sinus_flag_fraction", "38 sinus subjects", label="learned: normal-rhythm bursts flagged"),
              M("rhythm-r1-learned-band-negatives-68d96958", "af_sensitivity_rate_matched", "57 val / 62 final; 6 / 4 band people", label="no-fit: AF bursts flagged")],
  "caveat": "Never shown on a real band AF case. Learned threshold must be set on band wearers the model never saw: score their bursts, take the person-weighted 1-in-2000 level (threshold_from_unseen_wearers), refit as wearers grow, report its spread; never reuse dev 0.38.",
  "slide": "On public ECG recordings degraded to mimic the band, this wellness screen flagged about 4 in 5 bursts of AF-like rhythm on validation (about 3 in 5 on the final test); it points to candidate irregular-rhythm episodes worth checking, it is not a diagnosis.",
  "do_not_claim": "That it detects or diagnoses AF; any sensitivity on the band; reassurance from a low score; alerts from a single burst (require persistence)."},
 {"name": "Personal baseline", "py": "personal_baseline", "candidate": "twin-r1-simplest-2b9e4c3b",
  "does": "Own running average with an 80% range for nightly resting HR, HRV and sleep score; sleep score adjusted by 15.3 points per hour asleep up to 7 h.",
  "numbers": [M("twin-r1-simplest-2b9e4c3b", "skill_vs_own_average", "val 8 people, 68 nights; final 6 people, 1 new night each", label="skill vs own average (all three)"),
              M("twin-r1-simplest-2b9e4c3b", "skill_sleep_score", "val 8 people, 68 nights; final 6 people, 1 new night each"),
              M("twin-r1-simplest-2b9e4c3b", "skill_resting_hr", "val 8 people, 68 nights; final 6 people, 1 new night each"),
              M("twin-r1-simplest-2b9e4c3b", "interval_coverage_80", "val 8 people, 68 nights; final 6 people, 1 new night each", label="share inside the 80% range")],
  "caveat": "All the skill is sleep score, which is mostly the band's own formula applied to hours asleep; resting HR and HRV are no better than the plain own average. Association, not cause. The prospective final is 6 people with one new night each (pulled 6 Dec after the 5 Dec freeze): its intervals are a bootstrap over 6 people and likely too narrow.",
  "slide": "Your usual range for resting heart rate, HRV and sleep score, from your own recent nights.",
  "do_not_claim": "That it predicts tomorrow's heart measures; that sleeping longer causes a better score or a healthier heart."},
 {"name": "Burst cutter", "py": "cut_bursts", "candidate": "engine.py rule (no tournament)",
  "does": "Splits a (time, interval) stream into bursts wherever beats are more than 30 s apart, as the band data arrives.",
  "numbers": [], "caveat": "Does not filter intervals; engine.py drops <300 ms and >2000 ms afterwards.",
  "slide": "-", "do_not_claim": "-"},
]


def negatives():
    nb = json.loads((R / "nightbreath-baseline-simple-a1b809f4" / "dev.json").read_text())["metrics"]["night_auroc"]
    fp = json.loads((EV / "fingerprint_sealed" / "result.json").read_text())["tests"]["physiology|halves"]
    le = json.loads((EV / "life_events_sealed.json").read_text())
    p = le["confirmation"]["p_values"]
    tw = met("twin-r1-simplest-2b9e4c3b", "val", "skill_resting_hrv")
    return [
     {"name": "Nightly what-if for heart measures", "result": f"No skill beyond a person's own average: resting HR and HRV skill {tw['value']:.3f} on sealed val ({tw['n_subjects']} people, {tw['n_nights']} nights) for every promoted model; ceiling audit: stop at this sample size."},
     {"name": "Night breathing-events screen", "result": f"Stopped by its pre-registered go/no-go rule (open-split night AUROC must reach 0.65): reference method {nb['value']:.2f} [{nb['ci'][0]:.2f}, {nb['ci'][1]:.2f}] ({nb['n_severe']} severe vs {nb['n_clear']} clear); no tournament."},
     {"name": "Life events", "result": f"On short nights the band's own resting HR rises (sealed half, {le['people_used']} people, p {p['H1_short_rhr_up']}) but not over a matched window (p {p['S_short_hr3h_up']}): an artefact of how the band computes it, not a change in the body."},
     {"name": "Fingerprint", "result": f"Confirmed on the reserved half: physiology identifies a person from other nights, top-1 {fp['top1']:.2f} [{fp['top1_ci_boot'][0]:.2f}, {fp['top1_ci_boot'][1]:.2f}], chance {fp['chance']:.3f}, {fp['n_people']} people, p {fp['p_top1']:.4f}."},
    ]


def f(x):
    if not isinstance(x, dict):
        return "pending" if x == "final pending" else str(x)
    return f"{x['value']:.3f} [{x['ci95'][0]:.3f}, {x['ci95'][1]:.3f}]"


def main():
    neg = negatives()
    doc = {"note": "Numbers read from E:/sensorbio/research/results/<candidate>/{val,final}.json (sealed splits). ci95 = bootstrap over people. The band is a wellness device: features flag candidate episodes; they do not detect or diagnose.",
           "features": FEATURES, "completed_negative_results": neg}
    (OUT / "results.json").write_text(json.dumps(doc, indent=1), encoding="utf-8")
    L = ["# Results (sealed numbers; generated by tests/build_results.py from results/*.json)", "",
         "Validation (val) and one-time final test, value [95% interval over people]. The band is a wellness device:",
         "these flag candidate episodes, they never detect or diagnose. Full precision and counts: results.json.", ""]
    for ft in FEATURES:
        L.append(f"## {ft['name']} - `{ft['py']}` ({ft['candidate']})")
        L.append(ft["does"])
        for m in ft["numbers"]:
            L.append(f"- {m['metric']}: val {f(m['val'])}; final {f(m['final'])} ({m['people']})")
        L.append(f"- Caveat: {ft['caveat']}")
        if ft["slide"] != "-":
            L.append(f"- Safe on a slide: \"{ft['slide']}\"")
            L.append(f"- Do not claim: {ft['do_not_claim']}")
        L.append("")
    L.append("## Completed negative results")
    L += [f"- {n['name']}: {n['result']}" for n in neg]
    (OUT / "RESULTS.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    print(f"RESULTS.md: {len(L)} lines")


if __name__ == "__main__":
    main()
