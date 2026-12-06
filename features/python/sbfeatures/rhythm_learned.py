"""Learned irregular-rhythm score (Python only; lightgbm imported lazily). Frozen rhythm-r1-learned-band-negatives-6f545131:
59 heart-rate-invariant features (_frozen/rhythm_features.py, unchanged) -> LightGBM raw score. Higher = more AF-like.
A wellness screen for candidate irregular-rhythm episodes, not a diagnosis.

NO DEFAULT THRESHOLD. The dev threshold (0.38) was set on band bursts the model was trained on; on unseen people the
same rule gave 1.276 (val) and 2.206 (final). Set it with threshold_from_unseen_wearers() on bursts from band wearers
who were NOT in the dev split, refit it as the wearer population grows, and report its spread across people."""
from pathlib import Path
import numpy as np

MODEL = Path(__file__).resolve().parent / "models" / "rhythm_model.txt"
_booster = []


def rhythm_score_learned(rr_ms):
    from ._frozen.rhythm_features import features_all
    if not _booster:
        import lightgbm as lgb
        _booster.append(lgb.Booster(model_file=str(MODEL)))
    v = float(_booster[0].predict(features_all(rr_ms)[None, :], raw_score=True, num_threads=1)[0])
    return v if np.isfinite(v) else -50.0


def threshold_from_unseen_wearers(scores_by_person, flag_rate=1 / 2000):
    """scores_by_person: {person: [scores of their bursts]} from wearers the model never saw. Returns the score above
    which a share `flag_rate` of bursts is flagged, every person weighted equally (as the benchmark's tau_band)."""
    xs, ws = [], []
    for v in scores_by_person.values():
        if len(v):
            xs += list(v)
            ws += [1.0 / len(v)] * len(v)
    x, w = np.array(xs, float), np.array(ws) / len(scores_by_person)
    o = np.argsort(-x, kind="stable")
    cum = np.cumsum(w[o])
    return float(x[o][min(int(np.searchsorted(cum, flag_rate - 1e-12)), len(x) - 1)])
