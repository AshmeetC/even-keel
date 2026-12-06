"""A SHORTER FLASH: how short could a reading be before the answer changes?

Simulation by truncation on ONE wearer's own interval export. Readings are prepared as webapp/build_state.py does
(cut_bursts, onset = first beat time minus its interval, intervals 300-2000 ms inside the window, at least 20 beats
for the full 45 s). Each reading is then re-scored from only its first L seconds and compared with the full 45 s.
Writes webapp/data/dutycycle.json and proto/dutycycle/sensorbio_duty_policy.h. Prints aggregates only.
"""
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
WEBAPP = HERE.parent.parent
ROOT = WEBAPP.parent
os.environ.setdefault("SENSORBIO_DATA_DIR", r"E:\sensorbio")
sys.path.insert(0, str(ROOT / "features" / "python"))
sys.path.insert(0, str(ROOT))
import engine  # noqa: E402
import sbfeatures as sb  # noqa: E402
from sbfeatures.rhythm_learned import rhythm_score_learned  # noqa: E402

WIN_S, MIN_N = 45.0, 20
CUTS = [10, 15, 20, 25, 30, 35, 40, 45]
HR_TOL, BR_TOL = 1.0, 1.0
HR_MIN_S, GUARD_MIN_S = 20, 30  # earliest stop: heart-rate rule, and the guarded rule (breathing has a value from 25 s)
MIN_BEATS_HR = 5  # a truncated window needs at least this many clean beats to give a heart rate


def window(t, v, start, length):
    keep = (t >= start) & (t < start + length) & (v >= 300) & (v <= 2000)
    return [float(x) for x in v[keep]]


def hr_of(rr):
    return 60000.0 / float(np.median(rr)) if len(rr) >= MIN_BEATS_HR else None


def safe(f, rr):
    try:
        x = f(rr)
        return float(x) if x is not None and np.isfinite(x) else None
    except Exception:
        return None


def main():
    t0 = time.monotonic()
    user = os.environ.get("SENSORBIO_USER_ID", "").strip()
    files = engine.raw_files_by_user().get(user)
    if not files:
        raise SystemExit("no raw interval export for the wearer")
    df = pd.concat([pd.read_csv(f, usecols=["ts(ns)", "bbiVal", "temperature_degC"]) for f in files]).drop_duplicates()
    beats, temp = df[df.bbiVal.notna()], df[df.temperature_degC.notna()].sort_values("ts(ns)")
    pairs = sorted(set(zip(beats["ts(ns)"].to_numpy() / 1e9, beats.bbiVal.to_numpy(dtype=float))))
    T, V = np.array([p[0] for p in pairs]), np.array([p[1] for p in pairs])
    tt = (temp["ts(ns)"].to_numpy() // 1_000_000).astype(np.int64)

    rows = []
    for b in sb.cut_bursts(T, V):
        a, e = np.searchsorted(T, b["t_start"], "left"), np.searchsorted(T, b["t_end"], "right")
        t, v = T[a:e], V[a:e]
        onset = t[0] - v[0] / 1000.0
        if len(window(t, v, onset, WIN_S)) < MIN_N:
            continue
        rows.append({"t_ms": int(b["t_start"] * 1000), "w": {L: window(t, v, onset, L) for L in CUTS}})
    at = np.array([r["t_ms"] for r in rows], dtype=np.int64)
    skin = engine.nearest(tt, temp.temperature_degC.to_numpy(), at, 3 * 60_000)
    worn = np.isnan(skin) | (skin >= engine.WORN_DEG_C)

    folder = engine.org_folders().get(user)
    asleep = np.zeros(len(rows), dtype=bool)
    if folder:
        sleep = engine.load_json(folder, "sleep.json", {})
        for ss in sleep.values():
            for s in ss:
                if s.get("start_timestamp") and s.get("end_timestamp"):
                    asleep |= (at >= s["start_timestamp"]) & (at <= s["end_timestamp"])

    tau = json.loads((WEBAPP / "data" / "state.json").read_text(encoding="utf-8"))["thresholds"]["rhythm_learned"]

    # score every reading at every cut
    N = len(rows)
    HR = {L: [None] * N for L in CUTS}
    BR = {L: [None] * N for L in CUTS}
    RL = {L: [None] * N for L in CUTS}
    nb = {L: [0] * N for L in CUTS}
    for i, r in enumerate(rows):
        for L in CUTS:
            rr = r["w"][L]
            nb[L][i] = len(rr)
            HR[L][i] = hr_of(rr)
            if worn[i] and len(rr) >= 4:
                BR[L][i] = safe(sb.breath_rate, rr)
                RL[L][i] = safe(rhythm_score_learned, rr)

    def flag(x):
        return None if x is None else int(x > tau)

    full = 45
    idx_hr = [i for i in range(N) if HR[full][i] is not None]
    idx_br = [i for i in range(N) if BR[full][i] is not None]
    idx_rl = [i for i in range(N) if RL[full][i] is not None]

    def agree_hr(get_L):
        ok = sum(1 for i in idx_hr if HR[get_L(i)][i] is not None and abs(HR[get_L(i)][i] - HR[full][i]) < HR_TOL)
        return ok / len(idx_hr)

    def agree_br(get_L):
        ok = sum(1 for i in idx_br if BR[get_L(i)][i] is not None and abs(BR[get_L(i)][i] - BR[full][i]) < BR_TOL)
        return ok / len(idx_br)

    def agree_rl(get_L):
        ok = sum(1 for i in idx_rl if flag(RL[get_L(i)][i]) == flag(RL[full][i]))
        return ok / len(idx_rl)

    def flags_at(get_L):
        return sum(1 for i in idx_rl if flag(RL[get_L(i)][i]) == 1)

    def err_q(D, L, idx):
        e = [abs(D[L][i] - D[full][i]) for i in idx if D[L][i] is not None]
        if not e:
            return None
        return {"median": round(float(np.median(e)), 2), "p90": round(float(np.quantile(e, 0.9)), 2),
                "computable": round(len(e) / len(idx), 4)}

    fixed = []
    for L in CUTS:
        g = (lambda i, L=L: L)
        fixed.append({"seconds": L, "hr_agree": round(agree_hr(g), 4), "breath_agree": round(agree_br(g), 4),
                      "rhythm_flag_agree": round(agree_rl(g), 4), "rhythm_flags": flags_at(g),
                      "hr_err": err_q(HR, L, idx_hr), "breath_err": err_q(BR, L, idx_br),
                      "median_beats": int(np.median(nb[L])),
                      "led_saved_share": round(1 - L / 45, 4)})

    # stop-early rule: score at 10, 15, 20 ... s; stop at L when the last two 5 s extensions each moved HR < tol
    steps = [10, 15, 20, 25, 30, 35, 40, 45]  # no stop by 40 s: run the full 45 s

    def stop_at(i, tol, min_s=HR_MIN_S):
        for k in range(2, len(steps) - 1):
            L = steps[k]
            if L < min_s:
                continue
            a, b, c = HR[steps[k - 2]][i], HR[steps[k - 1]][i], HR[L][i]
            if None not in (a, b, c) and abs(b - a) < tol and abs(c - b) < tol:
                return L
        return 45

    rules = []
    for tol in (0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0):
        stops = [stop_at(i, tol) for i in range(N)]
        g = (lambda i, stops=stops: stops[i])
        mean_on = float(np.mean(stops))
        hist = {str(L): int(sum(1 for s in stops if s == L)) for L in steps if L >= 20}
        rules.append({"tol_bpm": tol, "mean_led_s": round(mean_on, 2), "led_saved_share": round(1 - mean_on / 45, 4),
                      "hr_agree": round(agree_hr(g), 4), "breath_agree": round(agree_br(g), 4),
                      "rhythm_flag_agree": round(agree_rl(g), 4), "rhythm_flags": flags_at(g),
                      "stop_hist": hist, "chosen": tol == 1.0})
    chosen = next(r for r in rules if r["chosen"])

    # a second family, for comparison only: also wait for breathing to hold still (needs >= 30 s: breathing has no
    # value before 25 s). Stop when HR moved < 1 bpm over the last two extensions AND breathing < tol over the last one.
    def stop_at_br(i, br_tol, min_s=GUARD_MIN_S):
        for k in range(2, len(steps) - 1):
            L = steps[k]
            if L < min_s:
                continue
            a, b, c = HR[steps[k - 2]][i], HR[steps[k - 1]][i], HR[L][i]
            p, q = BR[steps[k - 1]][i], BR[L][i]
            hr_ok = None not in (a, b, c) and abs(b - a) < 1.0 and abs(c - b) < 1.0
            br_ok = None not in (p, q) and abs(q - p) < br_tol  # no breathing value yet: keep the LEDs on
            if hr_ok and br_ok:
                return L
        return 45

    rules_br = []
    for bt in (0.25, 0.5, 1.0, 2.0):
        st2 = [stop_at_br(i, bt) for i in range(N)]
        g = (lambda i, st2=st2: st2[i])
        m = float(np.mean(st2))
        rules_br.append({"br_tol": bt, "mean_led_s": round(m, 2), "led_saved_share": round(1 - m / 45, 4),
                         "hr_agree": round(agree_hr(g), 4), "breath_agree": round(agree_br(g), 4),
                         "rhythm_flag_agree": round(agree_rl(g), 4), "rhythm_flags": flags_at(g),
                         "stop_hist": {str(L): int(sum(1 for x in st2 if x == L)) for L in steps if L >= 30},
                         "chosen": bt == 1.0})
    op = next(r for r in rules_br if r["chosen"])

    # asleep / awake split for the chosen rule
    stops = [stop_at(i, 1.0) for i in range(N)]
    split = {}
    for name, m in (("asleep", asleep), ("awake", ~asleep)):
        ii = [i for i in range(N) if m[i]]
        if not ii:
            continue
        hh = [i for i in ii if HR[full][i] is not None]
        bb = [i for i in ii if BR[full][i] is not None]
        split[name] = {"readings": len(ii), "mean_led_s": round(float(np.mean([stops[i] for i in ii])), 2),
                       "hr_agree": round(sum(1 for i in hh if abs(HR[stops[i]][i] - HR[full][i]) < HR_TOL) / max(1, len(hh)), 4),
                       "breath_agree": round(sum(1 for i in bb if BR[stops[i]][i] is not None and abs(BR[stops[i]][i] - BR[full][i]) < BR_TOL) / max(1, len(bb)), 4)}

    # LED-on hours over the period (readings x seconds)
    days = (at.max() - at.min()) / 86_400_000 if N > 1 else 1
    first_day = time.strftime("%Y-%m-%d", time.localtime(at.min() / 1000))
    last_day = time.strftime("%Y-%m-%d", time.localtime(at.max() / 1000))
    out = {
        "title": "A shorter flash",
        "status": "PROTOTYPE. Simulation by truncation on one wearer's own readings; never run on a band.",
        "source": {"wearer": "one wearer, their own raw interval export (raw_bbi_temperature)",
                   "intervals": "as the firmware reported them; no re-detection from the optical signal",
                   "prep": "webapp/build_state.py: sbfeatures.cut_bursts, onset = first beat time minus its interval, "
                           "intervals 300-2000 ms, at least 20 beats in the full 45 s window",
                   "first_day": first_day, "last_day": last_day, "days": round(days, 1),
                   "readings": N, "worn": int(worn.sum()), "asleep": int(asleep.sum())},
        "method": {"cuts_s": CUTS, "full_s": 45, "hr_min_s": HR_MIN_S, "guard_min_s": GUARD_MIN_S, "hr": "60000 / median interval; needs >= 5 beats",
                   "hr_tol_bpm": HR_TOL, "breath": "sbfeatures.breath_rate on the truncated intervals (worn readings)",
                   "breath_tol_per_min": BR_TOL,
                   "rhythm": "sbfeatures.rhythm_learned.rhythm_score_learned, flagged above state.thresholds.rhythm_learned",
                   "rhythm_tau": tau, "agreement": "share of readings with a full-45 s value whose truncated value agrees "
                                                   "(no value at the shorter length counts as disagreeing)",
                   "rule": "score at 10, 15, 20 ... 40 s; stop at the first length >= 20 s where each of the last two "
                           "5 s extensions changed heart rate by less than the tolerance; otherwise run the full 45 s"},
        "denominators": {"hr": len(idx_hr), "breath": len(idx_br), "rhythm": len(idx_rl),
                         "rhythm_flags_full": flags_at(lambda i: 45)},
        "fixed": fixed, "rules": rules, "rules_breath": rules_br, "chosen": chosen, "operating_point": op, "split": split,
        "led": {"readings_per_day": round(N / days, 1),
                "full_min_per_day": round(N / days * 45 / 60, 1),
                "rule_min_per_day": round(N / days * chosen["mean_led_s"] / 60, 1),
                "op_min_per_day": round(N / days * op["mean_led_s"] / 60, 1)},
        "seconds": round(time.monotonic() - t0, 1),
    }
    (WEBAPP / "data" / "dutycycle.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    write_header(out)
    print(json.dumps({"readings": N, "fixed": [(f["seconds"], f["hr_agree"], f["breath_agree"], f["rhythm_flag_agree"]) for f in fixed],
                      "rules": [(r["tol_bpm"], r["mean_led_s"], r["hr_agree"], r["breath_agree"], r["rhythm_flag_agree"]) for r in rules],
                      "rules_br": [(r["br_tol"], r["mean_led_s"], r["hr_agree"], r["breath_agree"]) for r in rules_br], "flags_full": out["denominators"]["rhythm_flags_full"], "split": split, "led": out["led"],
                      "seconds": out["seconds"]}))


def write_header(o):
    c, op, s = o["chosen"], o["operating_point"], o["source"]
    pct = lambda x: f"{x * 100:.1f}%"
    m = o["method"]
    cuts, full = m["cuts_s"], m["full_s"]
    step, hr_min, guard_min = cuts[1] - cuts[0], m.get("hr_min_s", HR_MIN_S), m.get("guard_min_s", GUARD_MIN_S)
    hr_tol, br_tol = c["tol_bpm"], op["br_tol"]
    rows = [("SB_DUTY_STEP_S", step, f"re-score every {step} s of LED-on time"),
            ("SB_DUTY_MIN_S", hr_min, f"heart-rate rule: needs scores at {hr_min - 2 * step}, {hr_min - step} and {hr_min} s"),
            ("SB_DUTY_GUARD_MIN_S", guard_min, f"guarded rule: needs breathing at {guard_min - step} and {guard_min} s"),
            ("SB_DUTY_MAX_S", full, "today's reading length; never exceeded"),
            ("SB_DUTY_HR_TOL_X100", int(round(hr_tol * 100)), f"{hr_tol:.2f} bpm, in hundredths of a bpm"),
            ("SB_DUTY_BR_TOL_X100", int(round(br_tol * 100)), f"{br_tol:.2f} breaths a minute, in hundredths")]
    defines = "\n".join(f"#define {name:<22}{val:>4}u   /* {text:<50} */" for name, val, text in rows)
    h = f"""/*
 * sensorbio_duty_policy.h  --  Even Keel, Team 18.  GENERATED by proto/dutycycle/analyse.py.
 * PROTOTYPE. Not yet tested on people it has never seen. A wellness device; not a medical device.
 *
 * Stop-early rules for one optical reading. Light the LEDs, re-score every 5 s from the beat intervals
 * so far, and switch the LEDs off as soon as the answer has stopped moving. Never past SB_DUTY_MAX_S.
 *
 * WHERE THESE NUMBERS CAME FROM, AND NOTHING MORE:
 *   ONE wearer, their own raw interval export, {s['first_day']} to {s['last_day']}, {s['readings']} readings,
 *   intervals exactly as the band's firmware reported them, prepared as webapp/build_state.py does.
 *   A SIMULATION BY TRUNCATION: each recorded 45 s reading re-scored from its first 10, 15 ... 40 s and
 *   compared with its own full 45 s. Thresholds were chosen on the same readings they are scored on.
 *   This code has never run on a band.
 *
 *   sb_duty_decide_hr      (heart rate only, tolerance 1 bpm):
 *     LEDs on {c['mean_led_s']:.1f} s on average ({pct(c['led_saved_share'])} less light); heart rate within 1 bpm
 *     of the full reading in {pct(c['hr_agree'])}, breathing within 1 a minute in {pct(c['breath_agree'])},
 *     {c['rhythm_flags']} of {o['denominators']['rhythm_flags_full']} rhythm flags kept.  Breathing pays for it: not recommended.
 *   sb_duty_decide_guarded (heart rate 1 bpm + breathing guard 1 a minute, from 30 s):  OPERATING POINT
 *     LEDs on {op['mean_led_s']:.1f} s on average ({pct(op['led_saved_share'])} less light); heart rate within 1 bpm
 *     in {pct(op['hr_agree'])}, breathing within 1 a minute in {pct(op['breath_agree'])},
 *     {op['rhythm_flags']} of {o['denominators']['rhythm_flags_full']} rhythm flags kept.
 */
#ifndef SENSORBIO_DUTY_POLICY_H
#define SENSORBIO_DUTY_POLICY_H

#include <stdint.h>

{defines}

typedef enum {{ SB_DUTY_KEEP_ON = 0, SB_DUTY_STOP = 1 }} sb_duty_t;

static inline uint16_t sb_duty_absdiff(uint16_t a, uint16_t b) {{ return a > b ? a - b : b - a; }}

/* hr_x100: heart rate in hundredths of a bpm at the last three 5 s marks, oldest first; 0 = no value.
 * elapsed_s: LED-on seconds so far. Pure: no state, no allocation, no floating point. */
static inline sb_duty_t sb_duty_decide_hr(const uint16_t hr_x100[3], uint8_t elapsed_s)
{{
    if (elapsed_s >= SB_DUTY_MAX_S) return SB_DUTY_STOP;
    if (elapsed_s <  SB_DUTY_MIN_S) return SB_DUTY_KEEP_ON;
    if (!hr_x100[0] || !hr_x100[1] || !hr_x100[2]) return SB_DUTY_KEEP_ON;
    return (sb_duty_absdiff(hr_x100[1], hr_x100[0]) < SB_DUTY_HR_TOL_X100 &&
            sb_duty_absdiff(hr_x100[2], hr_x100[1]) < SB_DUTY_HR_TOL_X100) ? SB_DUTY_STOP : SB_DUTY_KEEP_ON;
}}

/* br_x100: breathing rate in hundredths of a breath a minute at the last two 5 s marks; 0 = no value
 * (then the LEDs stay on). The operating point. */
static inline sb_duty_t sb_duty_decide_guarded(const uint16_t hr_x100[3], const uint16_t br_x100[2], uint8_t elapsed_s)
{{
    if (elapsed_s >= SB_DUTY_MAX_S) return SB_DUTY_STOP;
    if (elapsed_s <  SB_DUTY_GUARD_MIN_S) return SB_DUTY_KEEP_ON;
    if (!br_x100[0] || !br_x100[1]) return SB_DUTY_KEEP_ON;
    if (sb_duty_absdiff(br_x100[1], br_x100[0]) >= SB_DUTY_BR_TOL_X100) return SB_DUTY_KEEP_ON;
    return sb_duty_decide_hr(hr_x100, elapsed_s);
}}

#endif /* SENSORBIO_DUTY_POLICY_H */
"""
    (HERE / "sensorbio_duty_policy.h").write_text(h, encoding="utf-8")
    (HERE / "sensorbio_duty_policy.h.txt").write_text(h, encoding="utf-8")  # the app server serves .txt, not .h


if __name__ == "__main__":
    if sys.argv[1:] == ["--header"]:
        write_header(json.loads((WEBAPP / "data" / "dutycycle.json").read_text(encoding="utf-8")))
    else:
        main()
