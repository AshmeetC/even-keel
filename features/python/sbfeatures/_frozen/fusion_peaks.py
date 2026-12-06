"""Candidate-peak features: local maxima of the respiratory modulation spectra, described by their support in each modulation."""
import numpy as np
from scipy import signal
from .fusion_feats import ibi_spectrum, ppg_modulations, FB

MODS = ["ibi", "riiv", "riav", "rifv", "bw"]
BPM = FB * 60
DB = BPM[1] - BPM[0]
K = 8


def spectra(rr, ppg, use_ppg=True):
    rr = np.asarray(rr, float)
    S, info = {}, {}
    P, fbad, n = ibi_spectrum(rr) if len(rr) >= 6 else (None, 1.0, len(rr))
    S["ibi"] = P
    if use_ppg and ppg is not None:
        m, info = ppg_modulations(np.asarray(ppg, float))
        S.update(m)
    info["frac_bad"] = fbad
    info["n_beats"] = len(rr)
    info["hr"] = 60000.0 / np.median(rr) if len(rr) else np.nan
    return {k: v for k, v in S.items() if v is not None}, info


def _interp_peak(P, i):
    f = BPM[i]
    if 0 < i < len(P) - 1:
        y0, y1, y2 = np.log(P[i - 1] + 1e-12), np.log(P[i] + 1e-12), np.log(P[i + 1] + 1e-12)
        den = y0 - 2 * y1 + y2
        if den != 0:
            f += 0.5 * (y0 - y2) / den * DB
    return f


def cand_names(mods):
    n = ["f", "logf", "comb_p", "comb_rank", "comb_rel", "n_mod_peak", "harm2", "sub2"]
    for m in mods:
        n += [f"{m}_p", f"{m}_rel", f"{m}_pkdist"]
    n += ["hr", "n_beats", "frac_bad", "has_ppg", "n_mods", "comb_entropy", "f_over_hr"]
    return n


def candidates(rr, ppg, use_ppg=True):
    """Returns (freqs_bpm, feature matrix) for up to K candidate peaks."""
    mods = MODS if use_ppg else MODS[:1]
    S, info = spectra(rr, ppg, use_ppg)
    if not S:
        return np.zeros(0), np.zeros((0, len(cand_names(mods))))
    comb = np.mean([S[k] for k in S], axis=0)
    # smooth power: window +-0.6 bpm
    w = max(1, int(round(0.6 / DB)))
    ker = np.ones(2 * w + 1)
    sm = {k: np.convolve(v, ker, "same") for k, v in S.items()}
    smc = np.convolve(comb, ker, "same")
    pk_each = {k: signal.find_peaks(v)[0] for k, v in S.items()}
    cand = list(signal.find_peaks(comb)[0])
    for k, p in pk_each.items():
        cand += list(p[np.argsort(S[k][p])[::-1][:3]])
    if not cand:
        cand = [int(np.argmax(comb))]
    cand = sorted(set(cand), key=lambda i: -smc[i])
    keep = []
    for i in cand:
        if all(abs(BPM[i] - BPM[j]) > 1.0 for j in keep):
            keep.append(i)
        if len(keep) >= K:
            break
    ent = float(-(comb * np.log(comb + 1e-12)).sum())
    rows, fs = [], []
    order = np.argsort(-smc[keep])
    for r_, idx in enumerate(np.array(keep)[order]):
        f = float(np.clip(_interp_peak(comb, idx), BPM[0], BPM[-1]))
        v = [f, np.log(f), smc[idx], r_, smc[idx] / smc[keep].max()]
        npk = sum(1 for k, p in pk_each.items() if len(p) and np.min(np.abs(BPM[p] - f)) < 1.0)
        v.append(npk)
        j2 = np.argmin(np.abs(BPM - 2 * f)); jh = np.argmin(np.abs(BPM - f / 2))
        v += [smc[j2] / (smc[idx] + 1e-12) if 2 * f <= BPM[-1] else np.nan,
              smc[jh] / (smc[idx] + 1e-12) if f / 2 >= BPM[0] else np.nan]
        for m in mods:
            if m in S:
                p = pk_each[m]
                v += [sm[m][idx], sm[m][idx] / sm[m].max(),
                      float(np.min(np.abs(BPM[p] - f))) if len(p) else np.nan]
            else:
                v += [np.nan] * 3
        v += [info["hr"], info["n_beats"], info["frac_bad"], 1.0 if ppg is not None else 0.0, len(S), ent,
              f / info["hr"] if info["hr"] else np.nan]
        rows.append(v); fs.append(f)
    return np.array(fs), np.array(rows, float)
