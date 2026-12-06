"""Track plug-ins. A track module sbr/tracks/<track>.py defines:

  describe() -> str
  validate_predictions(pred_dir, inputs_dir) -> list of problems
  contract_checks(run, inputs_dir) -> list of problems
      Called by submit (on the smoke set) AND by evaluate on the split being evaluated (dev, val or
      final), after the harness's own determinism re-run and before any label is on disk. inputs_dir
      is then the evaluated split's inputs (for val/final, a decrypted copy in a temporary folder).
      run(inputs_dir) runs the frozen candidate and returns a RunResult (fields: exit, returncode,
      out_dir, wall_seconds, peak_rss_mb, log_path, extra). Each call copies inputs_dir to a fresh
      <work_root>/<random>/inputs (read-only files, one fixed modification time) with fresh out/ and
      scratch/ beside it and a randomly named log, so the scored run, the re-run and every check run
      look the same to the candidate. A check therefore only has to make its perturbed inputs look
      like the originals in content and byte format; paths and file times are the harness's job.
      run.work_root (a Path) is the harness's temporary folder for this submit/evaluate: write
      perturbed inputs below it (they are deleted with it). Low-integrity candidates cannot read it.
      Each call also extends the harness's eval lock, so a check may make as many runs as it needs;
      each run is still limited by the protocol's time limit.
  score(pred_dir, labels_dir, inputs_dir, protocol) -> dict of metrics
      each metric {"value": x, "ci": [lo, hi]} (bootstrap over subjects, use bootstrap() below).
      protocol["_run"] holds {"wall_seconds", "peak_rss_mb"} of the evaluated run.
      An exception here (or in contract_checks) ends the evaluation as harness_error, which does
      not use up a val or final budget.
  optional: smoke_inputs(dev_inputs_dir, dest_dir) to choose the part of dev used by submit.

A problem is a string "check: evidence" or a dict {"check": ..., "evidence": ...}.
"""
import importlib
import random
import shutil
from pathlib import Path

from ..util import SEED, N_BOOT, SbrError, check_track

REQUIRED = ("describe", "validate_predictions", "contract_checks", "score")


def load_track(track):
    check_track(track)
    try:
        mod = importlib.import_module(f"sbr.tracks.{track}")
    except ModuleNotFoundError as e:
        raise SbrError(f"no track plug-in sbr/tracks/{track}.py ({e})")
    missing = [f for f in REQUIRED if not callable(getattr(mod, f, None))]
    if missing:
        raise SbrError(f"track {track} lacks {missing}")
    return mod


def norm_problems(problems, default_check):
    out = []
    for p in problems or []:
        if isinstance(p, dict):
            out.append({"check": str(p.get("check", default_check)), "evidence": str(p.get("evidence", ""))})
        else:
            s = str(p)
            check, sep, ev = s.partition(":")
            if sep and check and " " not in check.strip():
                out.append({"check": check.strip(), "evidence": ev.strip()})
            else:
                out.append({"check": default_check, "evidence": s})
    return out


def compare_dirs(a, b):
    """Relative paths that differ (content or presence) between two folders."""
    a, b = Path(a), Path(b)
    fa = {p.relative_to(a).as_posix(): p for p in a.rglob("*") if p.is_file()}
    fb = {p.relative_to(b).as_posix(): p for p in b.rglob("*") if p.is_file()}
    diffs = sorted(set(fa) ^ set(fb))
    for rel in sorted(set(fa) & set(fb)):
        if fa[rel].read_bytes() != fb[rel].read_bytes():
            diffs.append(rel)
    return diffs


def determinism(run, inputs_dir):
    """Two runs on the same inputs must give byte-identical outputs."""
    r1, r2 = run(inputs_dir), run(inputs_dir)
    if r1.exit != "ok" or r2.exit != "ok":
        return [{"check": "determinism", "evidence": f"runs exited {r1.exit} and {r2.exit}"}]
    diffs = compare_dirs(r1.out_dir, r2.out_dir)
    if diffs:
        return [{"check": "determinism",
                 "evidence": f"outputs differ between two runs on the same inputs: {diffs[:10]}"}]
    return []


def default_smoke_inputs(src, dest, n=5):
    """First n top-level entries (one per subject by convention) of the dev inputs."""
    src, dest = Path(src), Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    for p in sorted(src.iterdir())[:n]:
        if p.is_dir():
            shutil.copytree(p, dest / p.name)
        else:
            shutil.copy2(p, dest / p.name)
    return dest


def bootstrap(stat, units, n_boot=N_BOOT, seed=SEED):
    """Point value and 95% percentile interval of stat(list_of_units), resampling units."""
    units = list(units)
    point = stat(units)
    rng = random.Random(seed)
    vals = []
    for _ in range(n_boot):
        sample = [units[rng.randrange(len(units))] for _ in units]
        v = stat(sample)
        if v is not None:
            vals.append(v)
    vals.sort()
    if not vals:
        return {"value": point, "ci": [None, None]}
    lo = vals[int(0.025 * (len(vals) - 1))]
    hi = vals[int(round(0.975 * (len(vals) - 1)))]
    return {"value": point, "ci": [lo, hi]}
