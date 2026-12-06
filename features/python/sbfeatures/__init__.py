"""sbfeatures: packaged winners of the sensorbio research tournament. Wellness features, not medical devices.
No-fit features need only numpy. Learned ones (breath_learned, rhythm_learned) import lightgbm when first called."""
from .pacer import pacer_score, pacer_window_passes, pacer_session, THRESHOLD_5PCT_DEV
from .breath import breath_rate
from .arousal import arousal_step_scores, arousal_flags, THRESHOLD_5PCT_REST_DEV
from .rhythm import rhythm_score, THRESHOLD_1IN2000_DEV_BAND
from .baseline import personal_baseline, SLEEP_SCORE_PER_HOUR, HOURS_CAP
from .bursts import cut_bursts


def breath_rate_learned(rr_ms, ppg=None, model="spectral_harmonic"):
    from .breath_learned import breath_rate_learned as f
    return f(rr_ms, ppg, model)


def rhythm_score_learned(rr_ms):
    from .rhythm_learned import rhythm_score_learned as f
    return f(rr_ms)
