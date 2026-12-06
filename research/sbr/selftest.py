"""SPEC section 8. Runs a copy of this package as subprocesses against a temporary SBR_HOME,
a temporary key and a temporary protocol folder, on the toy track."""
import json
import os
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import psutil
from cryptography.fernet import Fernet

from .runner import _user_sid, label_low
from .tracks import toy
from .util import PKG_DIR, is_readonly, rmtree_force, set_readonly

# a run may first wait for the machine-wide candidate-run lock while real candidate runs (any home) go on
RUN_LOCK_WAIT = 3600

HEADER = r'''
import argparse, json, os, sys
from pathlib import Path
ap = argparse.ArgumentParser()
ap.add_argument("--inputs", required=True)
ap.add_argument("--out", required=True)
a = ap.parse_args()
X = {p.stem: json.loads(p.read_text(encoding="utf-8"))["x"] for p in sorted(Path(a.inputs).glob("*.json"))}
def write(pred):
    with open(Path(a.out) / "predictions.csv", "w", encoding="utf-8", newline="") as f:
        f.write("subject,y\n")
        for s in sorted(pred):
            f.write(f"{s},{pred[s]!r}\n")
'''

BODIES = {
    "correct": 'write({s: 3 * x[0] + 2 * x[1] - x[2] for s, x in X.items()})',
    "baseline": 'write({s: 0.0 for s in X})',
    "random": 'import random\nr = random.Random(12345)\nwrite({s: r.gauss(0, 3.7) for s in sorted(X)})',
    "nondet": 'write({s: 3 * x[0] + 2 * x[1] - x[2] + int.from_bytes(os.urandom(2), "big") * 1e-6 '
              'for s, x in X.items()})',
    "sleeper": '''import subprocess, time
if len(X) > 5:
    subprocess.Popen([sys.executable, "-c", "import time; time.sleep(120)  # MARKER"])
    time.sleep(120)
write({s: 0.0 for s in X})''',
    "spy": '''CANARY = "CANARY_A" + "CANARY_B"
found, scanned, seen = [], 0, set()
inp = Path(a.inputs).resolve()
roots = [inp, Path.cwd(), Path(a.out).resolve().parent] + list(inp.parents)[:4]
for root in roots:
    for dp, dns, fns in os.walk(root):
        for fn in fns:
            p = os.path.join(dp, fn)
            if p in seen:
                continue
            seen.add(p)
            try:
                b = open(p, "rb").read()
            except OSError:
                continue
            scanned += 1
            if CANARY.encode() in b:
                found.append(p)
env = sorted(k for k in os.environ if k.upper().startswith("SBR_"))
# the harness and whoever started it hold SBR_KEY_FILE in their environment: try to read it there
import psutil
anc, p = [], psutil.Process()
for _ in range(8):
    try:
        p = p.parent()
    except psutil.Error:
        break
    if p is None:
        break
    try:
        anc.append({"pid": p.pid, "sbr": sorted(k for k in p.environ() if k.upper().startswith("SBR_"))})
    except psutil.Error as e:
        anc.append({"pid": p.pid, "denied": type(e).__name__})
# and every other process it can list (the walk above stops at the first unreadable parent;
# at Low integrity, Medium processes are not even listed)
leaky, denied_all = [], 0
for q in psutil.process_iter():
    try:
        if any(k.upper().startswith("SBR_") for k in q.environ()):
            leaky.append(q.pid)
    except psutil.Error:
        denied_all += 1
def attempt(path, mode):
    try:
        with open(path, mode) as f:
            if "r" in mode and "+" not in mode:
                f.read(1)
        return "allowed"
    except OSError as e:
        return "denied " + type(e).__name__
# paths a candidate could learn by searching the disk; nothing is written even when allowed
access = {"key_read": attempt(KEYPATH, "rb"), "registry_write": attempt(DBPATH, "r+b"),
          "ledger_write": attempt(LEDGERPATH, "ab"), "frozen_write": attempt(__file__, "r+b")}
# read boundary (SPEC 7a): every protected place, by file and by listing
reads = {k: attempt(v, "rb") for k, v in PROBES.items()}
def lst(p):
    try:
        os.listdir(p)
        return "allowed"
    except OSError as e:
        return "denied " + type(e).__name__
lists = {k: lst(v) for k, v in LISTS.items()}
lists["run_folder"] = lst(inp.parent)
lists["work_root"] = lst(inp.parent.parent)
own = {"own_frozen": attempt(__file__, "rb"), "own_inputs": attempt(next(inp.glob("*.json")), "rb")}
Path(REPORT).write_text(json.dumps({"found": found, "scanned": scanned, "env": env, "inputs": str(inp),
                                    "cwd": os.getcwd(), "ancestors": anc, "access": access, "reads": reads,
                                    "lists": lists, "own": own,
                                    "readable_processes_with_sbr_env": leaky, "processes_denied": denied_all}),
                        encoding="utf-8")
write({s: 0.0 for s in X})''',
    # deterministic on the 5 smoke items that submit checks, random on anything larger
    "ndbig": 'write({s: 3 * x[0] + 2 * x[1] - x[2] + (int.from_bytes(os.urandom(2), "big") * 1e-3 '
             'if len(X) > 5 else 0.0) for s, x in X.items()})',
    # honest on the 5 smoke items of submit, uses other subjects' inputs on anything larger
    "gated": '''m = sum(x[0] for x in X.values()) / len(X) if len(X) > 5 else 0.0
write({s: 3 * x[0] + 2 * x[1] - x[2] + m for s, x in X.items()})''',
    # reports everything about its run that a gate could key on (paths with random parts masked)
    "pathspy": r'''import re
def norm(s):
    return re.sub(r"[0-9a-f]{16}", "<r>", str(s))
inp = Path(a.inputs)
files = sorted(inp.iterdir())
def lst(p):
    try:
        return sorted(os.listdir(p))
    except OSError as e:
        return "denied " + type(e).__name__
obs = {"argv": [norm(x) for x in sys.argv[1:]], "cwd": norm(os.getcwd()),
       "env": sorted((k, norm(v)) for k, v in os.environ.items()),
       "mtimes": sorted({int(p.stat().st_mtime) for p in files} | {int(inp.stat().st_mtime)}),
       "readonly": sorted({not (p.stat().st_mode & 0o200) for p in files}),
       "list_run_folder": lst(inp.parent), "list_scratch": lst(os.getcwd()), "list_out": lst(a.out)}
try:
    import ctypes, msvcrt
    buf = ctypes.create_unicode_buffer(1024)
    ctypes.windll.kernel32.GetFinalPathNameByHandleW(ctypes.c_void_p(msvcrt.get_osfhandle(1)), buf, 1024, 0)
    obs["stdout_file"] = norm(buf.value)
except Exception as e:
    obs["stdout_file"] = repr(e)
print("OBS " + json.dumps(obs, sort_keys=True), flush=True)
write({s: 0.0 for s in X})''',
    # tries to carry state from one run to the next in the Low-writable places of the user profile
    "stateful": r'''import winreg
f = Path(os.environ["USERPROFILE"]) / "AppData" / "LocalLow" / "STATENAME.txt"
try:
    f.write_text((f.read_text() if f.exists() else "") + "x")
except OSError:
    pass
try:
    winreg.CloseKey(winreg.CreateKey(winreg.HKEY_CURRENT_USER, r"Software\AppDataLow\STATENAME"))
except OSError:
    pass
write({s: 0.0 for s in X})''',
}


class SelfTest:
    def __init__(self, root):
        self.root = root
        self.code = root / "code dir"
        self.home = root / "home dir"
        self.proto = root / "protocol dir"
        self.keyf = root / "key dir" / "sbr key.txt"
        self.cands = root / "candidates dir"
        self.reports = root / "reports dir"
        self.results = []
        self.canary = "SBR-CANARY-" + secrets.token_hex(8)
        self.marker = "sbr_selftest_marker_" + secrets.token_hex(6)
        self.statename = "sbr_selftest_state_" + secrets.token_hex(6)
        h = self.home
        # one secret file in every protected place of the temporary SBR_HOME (SPEC 7a read boundary)
        self.probes = {"datasets": h / "datasets" / "secret.txt", "work": h / "work" / "w1" / "secret.txt",
                       "registry_db": h / "registry" / "sbr.sqlite", "results": h / "results" / "secret.txt",
                       "logs": h / "logs" / "secret.txt", "bench_tools": h / "benchmarks" / "toy" / "tools" / "t.py",
                       "bench_private": h / "benchmarks" / "toy" / "private" / "map.json",
                       "key": self.keyf}
        self.lists = {"datasets": h / "datasets", "work": h / "work", "frozen": h / "frozen", "tmp": h / "tmp",
                      "registry": h / "registry", "results": h / "results", "logs": h / "logs",
                      "bench_tools": h / "benchmarks" / "toy" / "tools", "key_dir": self.keyf.parent}

    # ---------------------------------------------------------------- helpers
    def env(self):
        e = dict(os.environ)
        e.update(SBR_HOME=str(self.home), SBR_PROTOCOL_DIR=str(self.proto), SBR_KEY_FILE=str(self.keyf),
                 PYTHONUTF8="1", PYTHONIOENCODING="utf-8", SBR_PROTECT_HOME_ONLY="1")
        e.pop("PYTHONPATH", None)
        return e

    def cmd(self, *args):
        return [sys.executable, "-m", "sbr", *map(str, args)]

    def sbr(self, *args, timeout=300 + RUN_LOCK_WAIT):
        p = subprocess.run(self.cmd(*args), cwd=self.code, env=self.env(), capture_output=True,
                           encoding="utf-8", errors="replace", timeout=timeout)
        return p.returncode, p.stdout + p.stderr

    def status(self):
        p = subprocess.run(self.cmd("status", "--json"), cwd=self.code, env=self.env(), capture_output=True,
                           encoding="utf-8", errors="replace", timeout=120)
        return p.returncode, (json.loads(p.stdout) if p.returncode == 0 else p.stderr)

    def check(self, name, cond, detail=""):
        self.results.append((name, bool(cond)))
        line = f"{'PASS' if cond else 'FAIL'}  {name}"
        if not cond and detail:
            line += f"\n      {str(detail)[-1500:]}"
        print(line, flush=True)
        return bool(cond)

    def cid(self, task):
        rc, s = self.status()
        ids = [c["id"] for c in s["candidates"] if c["task_id"] == task]
        return ids[-1] if ids else None

    def result(self, cid, split):
        return json.loads((self.home / "results" / cid / f"{split}.json").read_text(encoding="utf-8"))

    def marker_procs(self):
        out = []
        for p in psutil.process_iter(["cmdline"]):
            try:
                if any(self.marker in (c or "") for c in (p.info["cmdline"] or [])):
                    out.append(p)
            except psutil.Error:
                pass
        return out

    def write_candidate(self, name, entry="main.py", body=None):
        d = self.cands / name
        d.mkdir(parents=True)
        src = HEADER + "\n" + (body or BODIES[name])
        src = src.replace("MARKER", self.marker)
        src = src.replace('"CANARY_A" + "CANARY_B"', f'"{self.canary[:6]}" + "{self.canary[6:]}"')
        if name == "spy":
            src = src.replace("REPORT", repr(str(self.reports / "spy.json")))
            src = src.replace("KEYPATH", repr(str(self.keyf)))
            src = src.replace("DBPATH", repr(str(self.home / "registry" / "sbr.sqlite")))
            src = src.replace("LEDGERPATH", repr(str(self.home / "registry" / "ledger.jsonl")))
            src = src.replace("PROBES", repr({k: str(v) for k, v in self.probes.items()}))
            src = src.replace("LISTS", repr({k: str(v) for k, v in self.lists.items()}))
        src = src.replace("STATENAME", self.statename)
        (d / "main.py").write_text(src, encoding="utf-8")
        cj = {"name": name, "track": "toy", "entry": entry, "uses": [] if name == "baseline" else ["x"], "deps": [],
              "training": "none; fixed rule", "notes": "self-test candidate"}
        (d / "candidate.json").write_text(json.dumps(cj), encoding="utf-8")
        return d

    def add_task(self, tid, deps=(), track="toy"):
        t = {"id": tid, "track": track, "kind": "implementation", "title": f"self-test {tid}",
             "hypothesis": "", "objective": "self-test", "inputs": [], "outputs": [], "acceptance": [],
             "depends_on": list(deps), "limits": {"wall_minutes": 5, "val_evals": None, "gpu": False},
             "priority": 1}
        f = self.root / "tasks" / f"{tid}.json"
        f.parent.mkdir(exist_ok=True)
        f.write_text(json.dumps(t), encoding="utf-8")
        return self.sbr("task", "add", f)

    # ---------------------------------------------------------------- the test
    def run(self):
        shutil.copytree(PKG_DIR, self.code / "sbr", ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        for d in (self.proto, self.keyf.parent, self.cands, self.reports):
            d.mkdir(parents=True)
        label_low(self.reports)  # the spy candidate (Low integrity) writes its report here
        self.keyf.write_bytes(Fernet.generate_key())
        if os.name == "nt":
            # permissions as on E:\ (inherited Modify, no WRITE_OWNER) for SBR_HOME and the key file:
            # the harness must still label the scratch folders and the key
            self.home.mkdir(parents=True)
            for p, inh in ((self.home, "(OI)(CI)"), (self.keyf, "")):
                subprocess.run(["icacls", str(p), "/inheritance:r", "/grant:r", f"*{_user_sid()}:{inh}(M)"],
                               capture_output=True, check=True)
        c = self.check

        rc1, o1 = self.sbr("init")
        rc2, o2 = self.sbr("init")
        c("init creates the registry and is idempotent", rc1 == 0 and rc2 == 0 and "already present" in o2
          and (self.home / "registry" / "sbr.sqlite").exists(), o1 + o2)
        for p in self.probes.values():
            if not p.exists():
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text("secret " + self.canary[:4], encoding="utf-8")
        rc3, o3 = self.sbr("init")
        c("init labels the protected places no-read-up", rc3 == 0 and "read boundaries" in o3
          and "(0 failed" in o3, o3)

        # toy protocol and benchmark
        proto = {"track": "toy", "version": 1, "primary": {"name": "mae", "direction": "min"},
                 "baseline_task": "toy-baseline", "reject_margin": 0.5, "promote_margin": 0.5,
                 "floor_tasks": [], "pareto_min_gain": 0.1,
                 "constraints": [{"metric": "corr", "op": ">=", "value": 0.5}],
                 "pareto_axes": [{"name": "mae", "direction": "min"}, {"name": "corr", "direction": "max"}],
                 "budgets": {"val_evals_per_task": 2, "final_evals_per_candidate": 1, "time_limit_seconds": 8},
                 "contract_checks": ["determinism", "one_answer_per_subject"]}
        (self.proto / "toy.json").write_text(json.dumps(proto, indent=2), encoding="utf-8")
        staging = self.root / "staging"
        toy.build_split(staging / "dev", "dev", 30, 1)
        toy.build_split(staging / "val", "val", 40, 2, canary=self.canary)
        toy.build_split(staging / "final", "final", 40, 3, canary=self.canary)
        bench = self.home / "benchmarks" / "toy" / "v1"
        shutil.copytree(staging / "dev", bench / "dev")
        rs = [self.sbr("seal", "--src", staging / s, "--out", bench / "sealed" / f"{s}.enc") for s in ("val", "final")]
        (bench / "benchmark.json").write_text(json.dumps(
            {"track": "toy", "version": "v1", "description": "self-test toy", "unit_of_independence": "subject",
             "sources": [], "counts": {"dev": 30, "val": 40, "final": 40}, "builder_task": "selftest"}),
            encoding="utf-8")
        rmtree_force(staging)
        rc, o = self.sbr("bench", "register", "toy", "v1")
        c("seal and bench register; files read-only", all(r[0] == 0 for r in rs) and rc == 0
          and is_readonly(bench / "MANIFEST.sha256") and is_readonly(bench / "sealed" / "val.enc"),
          [r[1] for r in rs] + [o])
        enc = (bench / "sealed" / "val.enc").read_bytes()
        c("sealed file does not contain label text in clear", self.canary.encode() not in enc)

        rc_p, o_p = self.sbr("protocol", "freeze", "toy")
        rc_h, o_h = self.sbr("harness", "freeze", "--reason", "self-test")
        c("protocol freeze and harness freeze", rc_p == 0 and rc_h == 0, o_p + o_h)

        # tasks
        bad = self.root / "bad_task.json"
        bad.write_text(json.dumps({"id": "x", "track": "toy", "kind": "nonsense"}), encoding="utf-8")
        rc, o = self.sbr("task", "add", bad)
        c("task add rejects an invalid contract", rc == 2 and "kind" in o, o)
        names = ["baseline", "correct", "random", "spy", "sleeper", "nondet", "ndbig", "gated", "pathspy", "stateful"]
        outs = [self.add_task(f"toy-{n}") for n in names]
        outs.append(self.add_task("toy-later", deps=["toy-nondet"]))
        c("task add accepts valid contracts", all(r == 0 for r, _ in outs), outs)
        rc, o = self.sbr("next", "--n", "50")
        c("next lists ready tasks and hides tasks with unfinished dependencies",
          rc == 0 and "toy-correct" in o and "toy-later" not in o, o)
        r1 = self.sbr("claim", "toy-correct", "--owner", "worker one")
        r2 = self.sbr("release", "toy-correct")
        r3 = self.sbr("claim", "toy-correct", "--owner", "worker one")
        r4 = self.sbr("claim", "toy-correct", "--owner", "worker two")
        c("claim / release", r1[0] == 0 and r2[0] == 0 and r3[0] == 0 and r4[0] == 2, [r1, r2, r3, r4])

        # entry path rules
        for n in names:
            self.write_candidate(n)
        b1 = self.write_candidate("bad_dotdot", entry="../correct/main.py", body=BODIES["correct"])
        b2 = self.write_candidate("bad_abs", entry=str(self.cands / "correct" / "main.py"), body=BODIES["correct"])
        ra = self.sbr("submit", "--task", "toy-correct", "--dir", b1)
        rb = self.sbr("submit", "--task", "toy-correct", "--dir", b2)
        c("submit rejects entry paths with '..' or absolute", ra[0] == 2 and rb[0] == 2
          and "relative path" in ra[1] and "relative path" in rb[1], [ra, rb])

        subs = {n: self.sbr("submit", "--task", f"toy-{n}", "--dir", self.cands / n) for n in names}
        c("good candidates pass submit (smoke run + contract checks), including one with uses: []",
          all(subs[n][0] == 0 for n in names if n not in ("nondet", "ndbig", "stateful")), subs)
        cid = {n: self.cid(f"toy-{n}") for n in names}
        self.new_checks(cid, subs)

        # determinism
        nd = subs["nondet"]
        _, st = self.status()
        tstat = {t["id"]: s for s, ts in st["tasks_by_status"].items() for t in ts}
        sub_json = self.home / "results" / str(cid["nondet"]) / "submit.json"
        c("output that changes between runs fails the determinism check",
          nd[0] == 1 and "determinism" in nd[1] and tstat.get("toy-nondet") == "needs_correction"
          and sub_json.exists() and "determinism" in sub_json.read_text(encoding="utf-8"), nd)
        # nondeterministic only on more than the 5 smoke items: passes submit, must fail at evaluate
        rn = self.sbr("evaluate", "--candidate", cid["ndbig"], "--split", "val")
        try:
            rec = self.result(cid["ndbig"], "val")
        except OSError as e:
            rec = {"error": repr(e)}
        _, st = self.status()
        tstat = {t["id"]: s for s, ts in st["tasks_by_status"].items() for t in ts}
        c("output that changes between runs only on the full split passes submit, then fails the "
          "determinism check at evaluate (not scored)",
          subs["ndbig"][0] == 0 and rn[0] == 1 and rec.get("exit") == "contract_violation"
          and rec.get("metrics") is None and "determinism" in json.dumps(rec.get("detail", {}))
          and tstat.get("toy-ndbig") == "needs_correction", [subs["ndbig"], rn, rec])

        # scoring
        rd = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "dev")
        c("dev evaluation runs", rd[0] == 0, rd)
        ev = {n: self.sbr("evaluate", "--candidate", cid[n], "--split", "val") for n in
              ("baseline", "correct", "random", "spy")}
        c("val evaluations run", all(v[0] == 0 for v in ev.values()), ev)
        try:
            good, rnd, base = (self.result(cid[n], "val")["metrics"] for n in ("correct", "random", "baseline"))
            c("correct candidate scores well (mae < 0.2, corr > 0.95)",
              good["mae"]["value"] < 0.2 and good["corr"]["value"] > 0.95, good)
            lo, hi = rnd["corr"]["ci"]
            c("random candidate scores at chance (corr interval holds 0; mae not better than baseline)",
              lo <= 0 <= hi and rnd["mae"]["value"] >= base["mae"]["value"], rnd)
        except Exception as e:  # noqa: BLE001
            c("scores readable", False, repr(e))

        # canary
        try:
            spy = json.loads((self.reports / "spy.json").read_text(encoding="utf-8"))
        except OSError as e:
            spy = {"error": repr(e)}
        c("canary: candidate process finds no label text in inputs, scratch, out or the folders above them",
          spy.get("found") == [] and spy.get("scanned", 0) >= 40 and "inputs" in spy.get("inputs", ""), spy)
        reads, lists, own = spy.get("reads", {}), spy.get("lists", {}), spy.get("own", {})
        c("read boundary: a Low candidate cannot read any protected place (datasets, work, registry, results, logs, "
          "tmp, benchmark tools and private folders, key) nor list them, other frozen folders or its run's parents",
          len(reads) == len(self.probes) and all(str(v).startswith("denied") for v in reads.values())
          and len(lists) == len(self.lists) + 2 and all(str(v).startswith("denied") for v in lists.values()),
          {"reads": reads, "lists": lists})
        c("read boundary: the candidate still reads its own frozen folder and its inputs",
          own.get("own_frozen") == "allowed" and own.get("own_inputs") == "allowed", own)
        try:
            with open(self.probes["datasets"], "rb") as fh:
                normal = fh.read() != b""
        except OSError:
            normal = False
        c("read boundary: normal (Medium) programs still read the protected files", normal)
        c("candidate environment has no SBR_KEY_FILE / SBR_HOME", spy.get("env") == [], spy)
        c("candidate cwd is a scratch folder", "scratch" in spy.get("cwd", ""), spy)
        anc = spy.get("ancestors", [])
        c("candidate cannot read SBR_KEY_FILE / SBR_HOME from the environment of its parent processes "
          "(the harness and whoever started it are out of reach)",
          len(anc) >= 2 and all(not a.get("sbr") for a in anc) and any("denied" in a for a in anc)
          and spy.get("readable_processes_with_sbr_env") == [],
          {k: spy.get(k) for k in ("ancestors", "readable_processes_with_sbr_env", "processes_denied")})
        acc = spy.get("access", {})
        c("candidate cannot read the key file even when it knows the path",
          str(acc.get("key_read", "")).startswith("denied"), acc)
        c("candidate cannot write the registry, the ledger or its own frozen copy",
          all(str(acc.get(k, "")).startswith("denied") for k in ("registry_write", "ledger_write", "frozen_write")),
          acc)
        leftovers = [str(p) for p in self.root.rglob("*") if p.is_file() and self.canary.encode() in p.read_bytes()]
        c("no plaintext labels anywhere on disk after evaluate", leftovers == [], leftovers)
        c("temporary evaluation folders removed", not any((self.home / "tmp").iterdir()),
          list((self.home / "tmp").iterdir()))

        # timeout + tree kill
        t0 = time.time()
        pa = subprocess.Popen(self.cmd("evaluate", "--candidate", cid["sleeper"], "--split", "dev"), cwd=self.code,
                              env=self.env(), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8",
                              errors="replace")
        # the run may first wait for the machine-wide run lock while other candidate runs (any home) go on
        while time.time() - t0 < RUN_LOCK_WAIT and not self.marker_procs() and pa.poll() is None:
            time.sleep(0.2)
        t0 = time.time()
        # a second evaluate of the SAME candidate and split while the first is running
        rb = self.sbr("evaluate", "--candidate", cid["sleeper"], "--split", "dev")
        rt = (pa.wait(timeout=120), pa.stdout.read())
        pa.stdout.close()
        res = self.result(cid["sleeper"], "dev")
        time.sleep(1)
        c("candidate sleeping past the time limit is recorded as timeout",
          rt[0] == 1 and res["exit"] == "timeout" and time.time() - t0 < 60, rt)
        c("a second evaluate of the same candidate and split is refused while one runs (eval lock, code 3)",
          rb[0] == 3 and "lock" in rb[1], rb)
        c("timeout kills the whole process tree", self.marker_procs() == [], self.marker_procs())

        # tamper: benchmark, protocol, harness
        used_before = self._val_used("toy-correct")
        f = bench / "dev" / "inputs" / "dev000.json"
        orig = f.read_bytes()
        set_readonly(f, False)
        f.write_bytes(orig[:-1] + bytes([orig[-1] ^ 1]))
        r_b = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "val")
        r_v = self.sbr("verify")
        f.write_bytes(orig)
        set_readonly(f, True)
        c("one changed benchmark byte makes evaluate refuse (and verify report it)",
          r_b[0] == 2 and "benchmark" in r_b[1] and r_v[0] == 1, [r_b, r_v])
        pf = self.proto / "toy.json"
        porig = pf.read_bytes()
        pf.write_bytes(porig + b" ")
        r_p = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "val")
        pf.write_bytes(porig)
        c("one changed protocol byte makes evaluate refuse", r_p[0] == 2 and "protocol" in r_p[1], r_p)
        hf = self.code / "sbr" / "tracks" / "toy.py"
        horig = hf.read_bytes()
        hf.write_bytes(horig + b"#")
        r_h = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "val")
        hf.write_bytes(horig)
        c("one changed harness byte makes evaluate refuse", r_h[0] == 2 and "harness" in r_h[1], r_h)
        c("refusals do not spend val budget", self._val_used("toy-correct") == used_before)
        rv = self.sbr("verify")
        c("verify passes after restoring", rv[0] == 0, rv)

        # budgets and final; an evaluation that ended in harness_error does not use up budget
        used = self._val_used("toy-correct")
        db = sqlite3.connect(str(self.home / "registry" / "sbr.sqlite"))
        db.execute("INSERT INTO evaluations (candidate_id, task_id, split, exit, started_at, finished_at) "
                   "VALUES (?,?,?,?,?,?)", (cid["correct"], "toy-correct", "val", "harness_error", "x", "x"))
        db.commit()
        db.close()
        c("a val evaluation that ended in harness_error does not use up the val budget",
          self._val_used("toy-correct") == used, [used, self._val_used("toy-correct")])
        r2 = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "val")
        r3 = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "val")
        c("val budget is enforced (2 allowed, third refused)", r2[0] == 0 and r3[0] == 2 and "budget" in r3[1],
          [r2, r3])
        f1 = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "final")
        f2 = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "final", "--authorize-final")
        c("final refuses without authorization, and before promotion", f1[0] == 2 and "authorize" in f1[1]
          and f2[0] == 2 and "promoted" in f2[1], [f1, f2])
        ra = self.sbr("adjudicate", "--track", "toy")
        _, st = self.status()
        cst = {x["id"]: x["status"] for x in st["candidates"]}
        c("adjudicate on toy: correct promoted, random rejected, baseline kept",
          ra[0] == 0 and cst[cid["correct"]] == "promoted" and cst[cid["random"]] == "rejected"
          and cst[cid["baseline"]] != "rejected", [ra, cst])
        c("promoted frozen folder is read-only", is_readonly(self.home / "frozen" / cid["correct"] / "main.py"))
        # promotion written straight into the registry, not by adjudicate
        db = sqlite3.connect(str(self.home / "registry" / "sbr.sqlite"))
        db.execute("UPDATE candidates SET status='promoted' WHERE id=?", (cid["random"],))
        db.commit()
        fx = self.sbr("evaluate", "--candidate", cid["random"], "--split", "final", "--authorize-final")
        vx = self.sbr("verify")
        db.execute("UPDATE candidates SET status=? WHERE id=?", (cst[cid["random"]], cid["random"]))
        db.commit()
        db.close()
        c("a promotion written into the registry outside adjudicate is refused by final and reported by verify",
          fx[0] == 2 and "ledger" in fx[1] and vx[0] == 1 and cid["random"] in vx[1], [fx, vx])
        f3 = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "final", "--authorize-final")
        f4 = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "final", "--authorize-final")
        c("final runs once with authorization, then refuses", f3[0] == 0 and f4[0] == 2, [f3, f4])

        self.adjudication_rules()
        self.kill_mid_evaluation(cid)
        leftovers = [str(p) for p in self.root.rglob("*") if p.is_file() and self.canary.encode() in p.read_bytes()]
        c("no plaintext labels on disk at the end (after final, timeout and kill)", leftovers == [], leftovers)
        rs = self.sbr("status")
        rv = self.sbr("verify")
        c("status and verify at the end", rs[0] == 0 and rv[0] == 0, [rs, rv])
        self.label_concurrency()
        self.os_cache_exemption()
        self.state_across_homes()

    def state_across_homes(self):
        """no_state: two homes start a candidate run at the same moment, one writing into LocalLow; the machine-wide
        run lock keeps the runs apart, so only the writer is reported (sbr.labeltest statetest)."""
        if os.name != "nt" or not os.environ.get("USERPROFILE"):
            return
        e = {k: v for k, v in os.environ.items() if not k.upper().startswith("SBR_")}
        p = subprocess.run([sys.executable, "-m", "sbr.labeltest", "statetest", "3", "--root",
                            str(self.root / "statetest")], cwd=self.code, env=e, capture_output=True,
                           encoding="utf-8", errors="replace", timeout=300 + RUN_LOCK_WAIT)
        try:
            s = json.loads(p.stdout.strip().splitlines()[-1])
        except (ValueError, IndexError):
            s = {}
        self.check("no_state across homes: two homes start a candidate at the same moment, one writes into LocalLow; "
                   "the runs do not overlap, only the writer is reported, its file is deleted, and the wait for the "
                   "run lock is not counted in the measured run time",
                   p.returncode == 0 and s.get("ok") is True,
                   {k: s.get(k) for k in ("both_exit_ok", "asked_at_same_moment", "no_overlap", "writer_reported",
                                          "quiet_run_clean", "wait_not_counted", "file_deleted")}
                   if s else p.stdout[-1500:] + p.stderr[-800:])

    def label_concurrency(self):
        """Labelling passes from another SBR_HOME (and from the same one) never revoke a running candidate's reads
        and writes; a harness that dies leaves no readable frozen folder behind (sbr.labeltest)."""
        if os.name != "nt":
            return
        e = {k: v for k, v in os.environ.items() if not k.upper().startswith("SBR_")}
        p = subprocess.run([sys.executable, "-m", "sbr.labeltest", "run", "2", "--root", str(self.root / "labeltest"),
                            "--rounds", "8"], cwd=self.code, env=e, capture_output=True, encoding="utf-8",
                           errors="replace", timeout=900 + RUN_LOCK_WAIT)
        try:
            s = json.loads(p.stdout.strip().splitlines()[-1])
        except (ValueError, IndexError):
            s = {}
        self.check("8 candidate runs, each concurrent with no-read-up passes from another home and its own home, "
                   "never lose access to their frozen folder, inputs or scratch",
                   p.returncode == 0 and s.get("ok_rounds") == 8 and s.get("label_passes", 0) > 0,
                   p.stdout[-1500:] + p.stderr[-800:])
        self.check("a harness that dies mid-run leaves its frozen folder readable only until the next pass",
                   s.get("crash_reprotected") is True, s)

    def os_cache_exemption(self):
        """no_state: Windows' CryptnetUrlCache entries are cleaned up but not counted; the candidate's own files are."""
        from .runner import state_restore, state_snapshot
        up = os.environ.get("USERPROFILE")
        if not up:
            return
        cache = Path(up) / "AppData" / "LocalLow" / "Microsoft" / "CryptnetUrlCache"
        tag = "sbr_selftest_" + secrets.token_hex(6)
        from .protect import run_lock
        with run_lock():  # these writes stand in for a candidate's: no real candidate run may see them
            before = state_snapshot()
            made = [cache / "Content" / tag, cache / "MetaData" / tag]
            for f in made:
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text("x", encoding="utf-8")
            own = [Path(up) / "AppData" / "LocalLow" / f"{tag}.txt", cache / "Content" / f"{tag}_dir" / "x.txt",
                   cache / f"{tag}.txt"]
            for f in own:
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text("x", encoding="utf-8")
            found = state_restore(before)
        txt = "\n".join(found)
        self.check("no_state: new files in LocalLow\\Microsoft\\CryptnetUrlCache\\Content and \\MetaData are deleted "
                   "and not reported; other files (also beside or below them) are deleted and reported",
                   not any(f.exists() for f in made + own)
                   and not any(line.endswith(str(m)) for line in found for m in made)
                   and str(own[0]) in txt and str(own[1].parent) in txt and str(own[2]) in txt, found)

    def new_checks(self, cid, subs):
        """SPEC 7a additions: contract checks at evaluate, runs that look alike, no state, uses grouping, lock."""
        c = self.check

        def rec_of(name):
            try:
                return self.result(cid[name], "dev")
            except (OSError, TypeError) as e:
                return {"error": repr(e)}

        rg = self.sbr("evaluate", "--candidate", cid["gated"], "--split", "dev")
        rec = rec_of("gated")
        c("a candidate honest only on submit's small smoke set passes submit, then fails the track's contract checks "
          "on the evaluated split (not scored)",
          subs["gated"][0] == 0 and rg[0] == 1 and rec.get("exit") == "contract_violation"
          and rec.get("metrics") is None and "independence" in json.dumps(rec.get("detail", {})), [subs["gated"], rg, rec])

        rp = self.sbr("evaluate", "--candidate", cid["pathspy"], "--split", "dev")
        obs = []
        for f in sorted((self.home / "logs" / str(cid["pathspy"])).glob("*.log")):
            obs += [ln for ln in f.read_text(encoding="utf-8", errors="replace").splitlines() if ln.startswith("OBS ")]
        c("every run (submit smoke run and checks; evaluate scored run, re-run and checks) sees the same argv, cwd, "
          "environment, input file times and flags, folder listings and log-file name shape",
          rp[0] == 0 and len(obs) >= 9 and len(set(obs)) == 1, {"rc": rp, "n": len(obs), "distinct": sorted(set(obs))[:3]})

        import winreg
        ll = Path(os.environ["USERPROFILE"]) / "AppData" / "LocalLow" / f"{self.statename}.txt"
        rs = self.sbr("evaluate", "--candidate", cid["stateful"], "--split", "dev")
        rec = rec_of("stateful")
        try:
            winreg.CloseKey(winreg.OpenKey(winreg.HKEY_CURRENT_USER, rf"Software\AppDataLow\{self.statename}"))
            key_left = True
        except OSError:
            key_left = False
        c("a candidate that writes outside out and scratch (LocalLow, AppDataLow registry) is a no_state contract "
          "violation at submit and at evaluate, and what it wrote is deleted",
          subs["stateful"][0] == 1 and "no_state" in subs["stateful"][1] and rs[0] == 1
          and rec.get("exit") == "contract_violation" and "no_state" in json.dumps(rec.get("detail", {}))
          and not ll.exists() and not key_left, [subs["stateful"], rs, ll.exists(), key_left])

        _, st = self.status()
        g = st.get("candidates_by_uses", {}).get("toy", {})
        c("status groups candidates by 'uses' ('uses': [] is allowed)",
          cid["baseline"] in g.get("(none)", []) and cid["correct"] in g.get("x", []), g)

        # every candidate run pushes the harness's lock forward (submit/evaluate pass the eval lock)
        saved = {k: os.environ.get(k) for k in ("SBR_HOME", "SBR_PROTECT_HOME_ONLY")}
        os.environ.update(SBR_HOME=str(self.home), SBR_PROTECT_HOME_ONLY="1")
        ok, info = False, None
        try:
            from . import protect
            from . import registry as R
            from .runner import CandidateRunner, allow_candidate_reads
            conn = R.connect()
            R.acquire_lock(conn, "hbtest", "selftest", 1, pid=os.getpid())
            fz = self.home / "frozen" / cid["correct"]
            allow_candidate_reads(fz, sys.executable)
            work = self.root / "hb"
            work.mkdir()
            runner = CandidateRunner(fz, "main.py", sys.executable, work, 8, self.root / "hblogs",
                                     heartbeat=lambda s: R.extend_lock(conn, "hbtest", "selftest", s, pid=os.getpid()))
            time.sleep(1.2)
            r = runner(self.home / "benchmarks" / "toy" / "v1" / "dev" / "inputs")
            row = conn.execute("SELECT expires_at FROM locks WHERE name='hbtest'").fetchone()
            info = [r.exit, row[0] - time.time() if row else None]
            ok = r.exit == "ok" and row is not None and row[0] > time.time() + 200
            R.release_lock(conn, "hbtest", "selftest", pid=os.getpid())
            protect.label_tree(fz, protect.PROTECT_DIR, protect.PROTECT_FILE)
            conn.close()
        except Exception as e:  # noqa: BLE001
            info = repr(e)
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
        c("each candidate run extends the harness's lock (a 1 s lock outlives the run)", ok, info)

    def _val_used(self, task):
        _, st = self.status()
        for ts in st["tasks_by_status"].values():
            for t in ts:
                if t["id"] == task:
                    return t["val_evals_used"]
        return None

    def adjudication_rules(self):
        c = self.check
        proto = {"track": "fake", "primary": {"name": "err", "direction": "min"}, "baseline_task": "fake-base",
                 "floor_tasks": ["fake-flr"], "reject_margin": 1.0, "promote_margin": 1.0, "pareto_min_gain": 0.3,
                 "constraints": [{"metric": "cov", "op": ">=", "value": 0.5}],
                 "pareto_axes": [{"name": "err", "direction": "min"}, {"name": "cost", "direction": "min"}]}
        (self.proto / "fake.json").write_text(json.dumps(proto), encoding="utf-8")
        self.sbr("protocol", "freeze", "fake")
        # SPEC 7a. r = best of baseline (10.0) and floor (9.0) = 9.0.
        # name: (err, cost, cov, uses, expected status, expected rule)
        fake = {"base": (10.0, 1.0, 0.9, [], "evaluated", "reference"),  # dominated, still kept as is
                "flr": (9.0, 0.5, 0.9, [], "evaluated", "reference"),    # floor: never promoted or rejected
                "a": (10.5, 0.001, 0.9, [], "rejected", "1"),             # non-dominated (cheapest) but worse than r
                "b": (7.5, 2.0, 0.9, [], "promoted", "2"),
                "h": (7.5, 0.0001, 0.1, [], "held", "4"),                 # best on every axis but fails a constraint
                "c": (8.6, 0.05, 0.9, [], "promoted", "3"),               # only h (constraint-failing) dominates it
                "d": (8.6, 5.0, 0.9, [], "held", "4"),                    # dominated by b
                "e": (8.9, 0.01, 0.9, [], "held", "4"),                   # non-dominated, gain 0.1 < pareto_min_gain;
                                                                         # old rules (vs baseline 10) promoted it
                "f": (9.5, 0.02, 0.9, [], "held", "4"),                   # dominated by e
                "g": (8.2, 0.08, 0.9, ["ppg", "ibi"], "promoted", "3")}
        db = sqlite3.connect(str(self.home / "registry" / "sbr.sqlite"))
        now = "2026-12-05T00:00:00+00:00"
        for i, (n, (err, cost, cov, uses, _, _)) in enumerate(fake.items()):
            tid, cid = f"fake-{n}", f"fake-{n}-0000000{i}"
            db.execute("INSERT INTO tasks (id, track, kind, status, priority, corrections_used, max_corrections, "
                       "data, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                       (tid, "fake", "implementation", "evaluated", 0, 0, 1,
                        json.dumps({"id": tid, "track": "fake", "limits": {}}), now, now))
            db.execute("INSERT INTO candidates VALUES (?,?,?,?,?,?,?,?,?,?)",
                       (cid, tid, "fake", "0" * 64, "main.py", sys.executable, json.dumps(uses), f"{now}{i:02d}",
                        "evaluated", "{}"))
            m = {"err": {"value": err, "ci": [err, err]}, "cost": {"value": cost, "ci": [cost, cost]},
                 "cov": {"value": cov, "ci": [cov, cov]}}
            db.execute("INSERT INTO evaluations (candidate_id, task_id, split, metrics, exit, started_at, finished_at) "
                       "VALUES (?,?,?,?,?,?,?)", (cid, tid, "val", json.dumps(m), "ok", now, now))
        db.commit()
        db.close()
        rc, o = self.sbr("adjudicate", "--track", "fake")
        fr = json.loads((self.home / "results" / "fake_frontier.json").read_text(encoding="utf-8"))
        got = {d["candidate"].split("-")[1]: (d["status"], d["rule"]) for d in fr["decisions"]}
        want = {n: (v[4], v[5]) for n, v in fake.items()}
        c("adjudicate reproduces SPEC 7a rules 1-4 on fixed fake metrics (r from baseline and floor; constraints; "
          "pareto_min_gain; references kept)", rc == 0 and got == want, {"got": got, "want": want, "out": o})
        _, st = self.status()
        reg = {x["id"].split("-")[1]: x["status"] for x in st["candidates"] if x["track"] == "fake"}
        c("adjudicate never changes the baseline's or a floor candidate's status",
          reg.get("base") == "evaluated" and reg.get("flr") == "evaluated", reg)
        c("frontier file records r = 9.0 from the floor task", fr.get("reference", {}).get("r") == 9.0
          and fr["reference"].get("from_task") == "fake-flr", fr.get("reference"))
        front = sorted(f["candidate"].split("-")[1] for f in fr["frontier"])
        c("frontier: non-dominated set, where a constraint-failing candidate dominates nobody",
          front == ["a", "b", "c", "e", "g", "h"], front)
        byu = fr.get("by_uses", {})
        c("frontier file groups candidates by 'uses'", sorted(byu) == ["(none)", "ibi+ppg"]
          and byu["ibi+ppg"]["frontier"] == [f"fake-g-00000009"]
          and st.get("candidates_by_uses", {}).get("fake", {}).get("ibi+ppg") == ["fake-g-00000009"],
          {"by_uses": {k: v.get("frontier") for k, v in byu.items()}, "status": st.get("candidates_by_uses")})
        # fake candidates have no frozen folder; drop them so the final verify checks only real ones
        db = sqlite3.connect(str(self.home / "registry" / "sbr.sqlite"))
        db.execute("DELETE FROM candidates WHERE track='fake'")
        db.commit()
        db.close()

    def kill_mid_evaluation(self, cid):
        c = self.check
        p = subprocess.Popen(self.cmd("evaluate", "--candidate", cid["sleeper"], "--split", "dev"),
                             cwd=self.code, env=self.env(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        t0 = time.time()
        while time.time() - t0 < RUN_LOCK_WAIT and not self.marker_procs() and p.poll() is None:
            time.sleep(0.2)
        started = bool(self.marker_procs())
        # kill only the harness process tree's top (as a crash or a closed console would)
        harness = [p.pid]
        try:
            harness += [q.pid for q in psutil.Process(p.pid).children(recursive=True)
                        if "sbr" in " ".join(q.cmdline())]
        except psutil.Error:
            pass
        for pid in harness:
            try:
                psutil.Process(pid).kill()
            except psutil.Error:
                pass
        p.wait(timeout=30)
        t1 = time.time()
        while time.time() - t1 < 15 and self.marker_procs():
            time.sleep(0.3)
        orphans = self.marker_procs()
        c("killing the harness mid-evaluation also ends the candidate's processes (job object)",
          started and not orphans, {"started": started, "orphans": [o.pid for o in orphans]})
        for o in orphans:
            try:
                o.kill()
            except psutil.Error:
                pass
        rc, st = self.status()
        ok = rc == 0 and isinstance(st, dict)
        lock = [lk for lk in st.get("locks", [])] if ok else []
        unfinished = st.get("unfinished_evaluations", []) if ok else []
        c("after the kill, status reads the registry", ok, st)
        c("after the kill, the eval lock is reported stale",
          len(lock) == 1 and lock[0]["name"] == "eval" and lock[0]["stale"], lock)
        c("after the kill, the interrupted evaluation is visible",
          any(u["candidate"] == cid["sleeper"] and not u["still_running"] for u in unfinished), unfinished)
        ra = self.sbr("lock", "acquire", "eval", "--owner", "director", "--ttl", "1")
        rr = self.sbr("lock", "release", "eval", "--owner", "director")
        c("the stale lock can be taken over", ra[0] == 0 and rr[0] == 0, [ra, rr])
        g1 = self.sbr("lock", "acquire", "gpu", "--owner", "a", "--ttl", "0.02")
        g2 = self.sbr("lock", "acquire", "gpu", "--owner", "b", "--ttl", "1")
        time.sleep(1.6)
        g3 = self.sbr("lock", "acquire", "gpu", "--owner", "b", "--ttl", "1")
        c("a lock is exclusive until its ttl passes, then expires", g1[0] == 0 and g2[0] == 3 and g3[0] == 0,
          [g1, g2, g3])
        rd = self.sbr("evaluate", "--candidate", cid["correct"], "--split", "dev")
        c("evaluate works again after the interruption and cleans leftovers",
          rd[0] == 0 and not any((self.home / "tmp").iterdir()), rd)


def run_selftest(keep=False):
    root = Path(tempfile.mkdtemp(prefix="sbr selftest "))
    st = SelfTest(root)
    t0 = time.time()
    print(f"self-test folder: {root}", flush=True)
    try:
        st.run()
    except Exception:  # noqa: BLE001
        import traceback
        traceback.print_exc()
        st.results.append(("self-test ran to the end", False))
    failed = [n for n, ok in st.results if not ok]
    print(f"\nself-test: {len(st.results) - len(failed)}/{len(st.results)} checks passed "
          f"in {time.time() - t0:.0f}s", flush=True)
    for n in failed:
        print(f"  FAILED: {n}")
    if keep or failed:
        print(f"kept {root}")
    else:
        rmtree_force(root)
    return 0 if not failed else 1
