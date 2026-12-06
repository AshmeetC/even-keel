"""Concurrency test for the read-boundary labels (SPEC 7a).

A labelling pass (protect_all: init, submit, evaluate) from any process, in any SBR_HOME, must never revoke the
reads and writes a running candidate needs (its frozen folder, its staged inputs, its scratch and out folders),
and a run that dies without cleaning up must not leave its frozen folder readable for ever.

Layout under <root>: homeB (the "other" home) and homeB\\work\\homeA, a home nested inside a protected place of
homeB, exactly as the worker homes under E:\\sensorbio\\research\\work sit inside the default home's work folder.
Each round runs, at the same time: a victim (a Low-integrity candidate in homeA that reads its inputs and its
frozen folder and writes its scratch folder in a tight loop), a labelling loop in homeB and a labelling loop in
homeA (like an 'init' in the same home). Labellers run with SBR_PROTECT_HOME_ONLY=1 so the test never labels the
real default home.

    python -m sbr.labeltest run --root DIR [--rounds N] [--seconds S]
"""
import argparse
import json
import os
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path

READER = r'''import os, sys, json, time
inp, scratch, out, secs, frozen = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), sys.argv[5]
t_end = time.time() + secs
n = errs = 0
first = None
i = 0
while time.time() < t_end:
    for path in [os.path.join(inp, f) for f in sorted(os.listdir(inp))] + [os.path.join(frozen, "data.txt"),
                                                                           os.path.abspath(__file__)]:
        try:
            with open(path, "rb") as f:
                f.read()
            n += 1
        except OSError as e:
            errs += 1
            first = first or repr(e)
    i += 1
    try:
        d = os.path.join(scratch, "d%d" % i)
        os.mkdir(d)
        p = os.path.join(d, "x.txt")
        with open(p, "w") as f:
            f.write("x" * 100)
        with open(p) as f:
            f.read()
        n += 1
    except OSError as e:
        errs += 1
        first = first or repr(e)
with open(os.path.join(out, "result.json"), "w") as f:
    json.dump({"reads": n, "errors": errs, "first": first}, f)
'''


def _env(home, home_only=True):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("SBR_")}
    env["SBR_HOME"] = str(home)
    if home_only:
        env["SBR_PROTECT_HOME_ONLY"] = "1"
    env["PYTHONPATH"] = str(Path(__file__).resolve().parent.parent)
    return env


def setup(root):
    root = Path(root)
    hb = root / "homeB"
    ha = hb / "work" / "homeA"
    for h in (hb, ha):
        for d in ("datasets", "work", "registry", "results", "logs", "tmp", "frozen"):
            (h / d).mkdir(parents=True, exist_ok=True)
    src = ha / "datasets" / "src"
    if not src.is_dir():
        src.mkdir()
        for i in range(60):
            (src / f"s{i:03d}.json").write_text(json.dumps({"i": i, "x": list(range(50))}), encoding="utf-8")
    fz = ha / "frozen" / "cand-x"
    fz.mkdir(exist_ok=True)
    (fz / "reader.py").write_text(READER, encoding="utf-8")
    (fz / "data.txt").write_text("frozen data\n", encoding="utf-8")
    return ha, hb


def victim(seconds, crash=False):
    """One candidate run in SBR_HOME (homeA), set up the way CandidateRunner and allow_candidate_reads do it.
    Like every candidate run it holds the machine-wide run lock; it prints LOCKED once it has it."""
    from . import protect
    run_lock = getattr(protect, "run_lock", None)
    if crash or run_lock is None:
        print("LOCKED", flush=True)
        return _victim(seconds, crash)
    with run_lock():
        print("LOCKED", flush=True)
        return _victim(seconds, crash)


def _victim(seconds, crash):
    from . import protect, runner
    from .util import home
    h = home()
    frozen = h / "frozen" / "cand-x"
    base = h / "tmp" / f"sbr-{secrets.token_hex(8)}" / secrets.token_hex(8)
    inp, scratch, out = base / "inputs", base / "scratch", base / "out"
    base.mkdir(parents=True)
    runner._stage_inputs(h / "datasets" / "src", inp)
    scratch.mkdir()
    out.mkdir()
    lease = getattr(protect, "lease", None)
    if lease:
        lease(frozen)
        lease(base)
    protect.make_readable(frozen)
    protect.make_readable(inp)
    protect.make_low(scratch)
    protect.make_low(out)
    if crash:
        # a harness process that dies while its candidate's folders are readable: nothing is cleaned up
        os._exit(0)
    log = base / "run.log"
    status, rc, wall, _ = runner.run_process([runner.default_python(), str(frozen / "reader.py"), str(inp),
                                              str(scratch), str(out), str(seconds), str(frozen)],
                                             scratch, runner.child_env(scratch), seconds + 60, log)
    try:
        res = json.loads((out / "result.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        res = {"reads": 0, "errors": -1, "first": f"no result ({type(e).__name__}); log: "
                                                   f"{runner.log_tail(log, 400)}"}
    res.update(status=status, rc=rc, wall=wall)
    release = getattr(protect, "release", None)
    if release:
        release()
    protect.label_tree(frozen, protect.PROTECT_DIR, protect.PROTECT_FILE)
    try:
        shutil.rmtree(base.parent, onexc=lambda f, p, e: (os.chmod(p, 0o600), f(p)))
    except OSError:
        pass
    print(json.dumps(res), flush=True)


def labeller(seconds):
    from . import protect
    t_end = time.time() + seconds
    n = 0
    while time.time() < t_end:
        protect.protect_all()
        n += 1
    print(json.dumps({"passes": n}), flush=True)


def run(root, rounds, seconds):
    from . import protect
    ha, hb = setup(root)
    py = sys.executable
    results = []
    for r in range(rounds):
        v = subprocess.Popen([py, "-m", "sbr.labeltest", "victim", str(seconds)], env=_env(ha),
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        head = []
        for line in v.stdout:  # wait until the victim holds the run lock (other candidate runs may be going on)
            head.append(line)
            if line.strip() == "LOCKED":
                break
        time.sleep(0.05 * (r % 5))  # vary the phase between the run's own labelling and the passes
        ls = [subprocess.Popen([py, "-m", "sbr.labeltest", "labeller", str(seconds + 1)], env=_env(h),
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for h in (hb, ha)]
        vo = "".join(head) + v.communicate(timeout=seconds + 300)[0]
        lo = [p.communicate(timeout=seconds + 300)[0] for p in ls]
        try:
            vr = json.loads(vo.strip().splitlines()[-1])
        except (ValueError, IndexError):
            vr = {"errors": -1, "first": vo[-800:]}
        try:
            passes = [json.loads(o.strip().splitlines()[-1])["passes"] for o in lo]
        except (ValueError, IndexError, KeyError):
            passes = [o[-400:] for o in lo]
        ok = vr.get("errors") == 0 and vr.get("status") == "ok" and vr.get("reads", 0) > 0
        results.append({"round": r, "ok": ok, "victim": vr, "label_passes": passes})
        print(json.dumps(results[-1]), flush=True)
    # a harness that dies with its candidate's frozen folder readable: the next pass from another home re-protects it
    fz = ha / "frozen" / "cand-x"
    subprocess.run([py, "-m", "sbr.labeltest", "victim", "1", "--crash"], env=_env(ha), capture_output=True)
    crashed_label = protect.get_label(fz / "data.txt")
    subprocess.run([py, "-m", "sbr.labeltest", "labeller", "0.01"], env=_env(hb), capture_output=True)
    after_label = protect.get_label(fz / "data.txt")
    crash_ok = "NR" not in crashed_label and "NR" in after_label
    summary = {"rounds": rounds, "ok_rounds": sum(x["ok"] for x in results),
               "label_passes": sum(sum(p for p in x["label_passes"] if isinstance(p, int)) for x in results),
               "crash_reprotected": crash_ok, "crash_labels": [crashed_label, after_label]}
    print(json.dumps(summary), flush=True)
    return summary


# ---------------------------------------------------------------- no_state across homes (run lock)
# Two homes each start a candidate run (CandidateRunner) at the same moment; one candidate writes a file into
# LocalLow, the other writes nothing. The runs must not overlap, and only the writer may be reported.

STATE_CAND = r'''import json, os, sys, time
a = dict(zip(sys.argv[1::2], sys.argv[2::2]))
t0 = time.time()
time.sleep(1.0)
if WRITE:
    with open(PATH, "w") as f:
        f.write("x")
time.sleep(max(SECS - 1.0, 0.0))
with open(os.path.join(a["--out"], "t.json"), "w") as f:
    json.dump({"start": t0, "end": time.time()}, f)
'''


def staterun(seconds, start_at, write_path=None):
    """One candidate run through CandidateRunner in SBR_HOME, started at wall-clock time start_at."""
    from . import protect
    from .runner import CandidateRunner, allow_candidate_reads
    from .util import home
    h = home()
    fz = h / "frozen" / "cand-s"
    fz.mkdir(parents=True, exist_ok=True)
    (fz / "main.py").write_text(STATE_CAND.replace("WRITE", repr(bool(write_path))).replace(
        "PATH", repr(str(write_path))).replace("SECS", repr(float(seconds))), encoding="utf-8")
    src = h / "datasets" / "src-s"
    src.mkdir(parents=True, exist_ok=True)
    (src / "a.json").write_text("{}", encoding="utf-8")
    allow_candidate_reads(fz, sys.executable)
    r = CandidateRunner(fz, "main.py", sys.executable, h / "tmp" / f"sbr-{secrets.token_hex(8)}", seconds + 60,
                        h / "logs" / "cand-s")
    time.sleep(max(start_at - time.time(), 0.0))
    called = time.time()
    res = r(src)
    returned = time.time()
    protect.release()
    protect.label_tree(fz, protect.PROTECT_DIR, protect.PROTECT_FILE)
    try:
        t = json.loads((res.out_dir / "t.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        t = None
    print(json.dumps({"exit": res.exit, "wall": res.wall_seconds, "called": called, "returned": returned,
                      "cand": t, "state_writes": r.state_writes}), flush=True)


def statetest(root, seconds):
    root = Path(root)
    homes = [root / "homeA", root / "homeB"]
    for h in homes:
        for d in ("datasets", "work", "registry", "results", "logs", "tmp", "frozen"):
            (h / d).mkdir(parents=True, exist_ok=True)
    path = Path(os.environ["USERPROFILE"]) / "AppData" / "LocalLow" / f"sbr_selftest_{secrets.token_hex(6)}.txt"
    start_at = time.time() + 4.0  # both processes are up by then and ask for their run at this moment
    py = sys.executable
    ps = [subprocess.Popen([py, "-m", "sbr.labeltest", "staterun", str(seconds), "--start-at", str(start_at)]
                           + (["--write", str(path)] if i == 0 else []), env=_env(h),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for i, h in enumerate(homes)]
    outs = [p.communicate(timeout=3600) for p in ps]
    res = []
    for o, e in outs:
        try:
            res.append(json.loads(o.strip().splitlines()[-1]))
        except (ValueError, IndexError):
            res.append({"error": (o + e)[-800:]})
    w, q = res
    ok_exit = w.get("exit") == "ok" and q.get("exit") == "ok"
    same_moment = all(abs(x.get("called", 0) - start_at) < 1.0 for x in res)
    iv = sorted((x["cand"]["start"], x["cand"]["end"]) for x in res if x.get("cand"))
    no_overlap = len(iv) == 2 and iv[0][1] <= iv[1][0]
    writer_reported = any(path.name in json.dumps(s) for s in w.get("state_writes", []))
    quiet_clean = q.get("state_writes") == []
    # the later run waited for the earlier one, but its measured run time does not include the wait
    waited = max(res, key=lambda x: x.get("returned", 0))
    wait_not_counted = (waited.get("wall") or 99) < seconds + 3 and waited.get("returned", 0) - waited.get(
        "called", 0) > seconds + 0.5
    summary = {"ok": ok_exit and same_moment and no_overlap and writer_reported and quiet_clean and wait_not_counted
               and not path.exists(),
               "both_exit_ok": ok_exit, "asked_at_same_moment": same_moment, "no_overlap": no_overlap,
               "writer_reported": writer_reported, "quiet_run_clean": quiet_clean,
               "wait_not_counted": wait_not_counted, "file_deleted": not path.exists(),
               "writer": w, "quiet": q, "stderr": [e[-400:] for _, e in outs]}
    print(json.dumps(summary), flush=True)
    return summary


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m sbr.labeltest")
    ap.add_argument("mode", choices=("run", "victim", "labeller", "statetest", "staterun"))
    ap.add_argument("seconds", nargs="?", type=float, default=3.0)
    ap.add_argument("--root")
    ap.add_argument("--rounds", type=int, default=20)
    ap.add_argument("--crash", action="store_true")
    ap.add_argument("--start-at", type=float, default=0.0)
    ap.add_argument("--write")
    a = ap.parse_args(argv)
    if a.mode == "victim":
        victim(a.seconds, a.crash)
    elif a.mode == "labeller":
        labeller(a.seconds)
    elif a.mode == "staterun":
        staterun(a.seconds, a.start_at, a.write)
    elif a.mode == "statetest":
        return 0 if statetest(a.root, a.seconds)["ok"] else 1
    else:
        s = run(a.root, a.rounds, a.seconds)
        return 0 if s["ok_rounds"] == s["rounds"] and s["crash_reprotected"] else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
