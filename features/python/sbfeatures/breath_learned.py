"""Learned breathing-rate estimators (Python only; need lightgbm, and scipy for 'ppg_fusion'; both imported lazily).
'spectral_harmonic' = frozen breath-r1-spectral-harmonic-a9df5da9 (intervals only): a LightGBM selector picks one of
  the top 5 periodogram peaks. 'ppg_fusion' = frozen breath-r1-ppg-fusion-bb9fb86f (intervals plus optical signal at
  50 Hz): interval model first; if its answer is above 9/min and ppg is given, the optical-fusion model answers.
Same interface as breath.breath_rate. Logic copied from each predict.py; feature code in _frozen/ unchanged."""
import json
from pathlib import Path
import numpy as np

MODELS = Path(__file__).resolve().parent / "models"
SLOW_GATE = 9.0
_cache = {}


def _booster(name):
    if name not in _cache:
        import lightgbm as lgb
        _cache[name] = lgb.Booster(model_file=str(MODELS / name))
    return _cache[name]


def _spectral(rr_ms):
    from ._frozen.spectral_feats import burst_features
    cfg = json.loads((MODELS / "spectral_config.json").read_text())
    try:
        o = burst_features(rr_ms)
    except Exception:
        o = None
    if o is None:
        return None
    bf, cs = o
    M = np.array([[{**bf, **c}[k] for k in cfg["features"]] for c in cs], float)
    s = _booster("spectral_selector.txt").predict(M, num_threads=1) + cfg["slow_boost"] * np.array([c["is_slow"] for c in cs])
    fr = cs[int(np.argmax(s))]["f"] * 60.0
    return float(fr) if np.isfinite(fr) and 0 < fr <= 100 else None


def _fusion(rr_ms, ppg):
    from ._frozen.fusion_peaks import candidates
    try:
        v = np.nan
        f, X = candidates(rr_ms, None, False)
        if len(f):
            v = float(f[int(np.argmax(_booster("fusion_model_ibi.txt").predict(X, num_threads=1)))])
        if ppg is not None and not (np.isfinite(v) and v <= SLOW_GATE):
            f2, X2 = candidates(rr_ms, ppg, True)
            if len(f2):
                v = float(f2[int(np.argmax(_booster("fusion_model_ppg.txt").predict(X2, num_threads=1)))])
        return v if np.isfinite(v) and 0 < v <= 100 else None
    except Exception:
        return None


def breath_rate_learned(rr_ms, ppg=None, model="spectral_harmonic"):
    """Breaths per minute or None. ppg: optional list of optical samples at 50 Hz for the same 45 s ('ppg_fusion')."""
    if model == "spectral_harmonic":
        return _spectral(rr_ms)
    if model == "ppg_fusion":
        return _fusion(rr_ms, ppg)
    raise ValueError("model must be 'spectral_harmonic' or 'ppg_fusion'")
