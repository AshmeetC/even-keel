"""Command implementations. Each returns a process exit code; refusals raise SbrError."""
import json
import math
import os
import shutil
import time
import traceback
from pathlib import Path

import psutil
import secrets

from . import protect
from . import registry as R
from .runner import (CandidateRunner, allow_candidate_reads, default_python, log_tail, seal_dir,
                     unseal_part)
from .tracks import compare_dirs, default_smoke_inputs, load_track, norm_problems
from .util import (SPLITS, SUBDIRS, TASK_KINDS, TASK_STATUSES, SbrError, check_id, check_track,
                   harness_sha256, home, ledger, list_tree, now_iso, protocol_dir, protocol_path,
                   read_json, rmtree_force, set_readonly, sha256_file, tree_sha256, write_json)

DONE_FOR_DEPS = ("promoted", "frozen", "evaluated")
SUBMITTABLE = ("queued", "claimed", "submitted", "evaluated", "held", "needs_correction")
PROTOCOL_KEYS = ("primary", "baseline_task", "reject_margin", "promote_margin", "pareto_axes", "floor_tasks",
                 "pareto_min_gain", "constraints")
CONSTRAINT_OPS = {"<=": lambda a, b: a <= b, ">=": lambda a, b: a >= b, "<": lambda a, b: a < b,
                  ">": lambda a, b: a > b, "==": lambda a, b: a == b}
EVAL_LOCK_SLACK = 600
TMP_PREFIX = "sbr-"  # every harness work folder (submit and evaluate alike): tmp\sbr-<random>


def apply_read_boundaries():
    """SPEC 7a: label every protected place no-read-up for Low-integrity candidates (init, and before every
    submit and evaluate, so new or moved files are covered too). Returns a short summary."""
    t0 = time.time()
    st = protect.protect_all()
    summ = {"roots": len(st.get("roots", [])), "labelled": st.get("labelled", 0),
            "failed": len(st.get("failed", [])), "failed_examples": st.get("failed", [])[:5],
            "skipped_hardlinks": st.get("skipped_hardlinks", 0), "skipped_venvs": st.get("skipped_venvs", [])[:10],
            "seconds": round(time.time() - t0, 2)}
    if summ["failed"]:
        out(f"WARNING: {summ['failed']} objects could not be labelled no-read-up, e.g. {summ['failed_examples']}")
    return summ


def out(s=""):
    print(s, flush=True)


# ---------------------------------------------------------------- init

def cmd_init():
    h = home()
    created = []
    for d in SUBDIRS:
        p = h / d
        if not p.exists():
            p.mkdir(parents=True)
            created.append(d)
    new_db = not R.db_path().exists()
    conn = R.connect(create=True)
    conn.close()
    if created or new_db:
        ledger("init", home=str(h), created_dirs=created, created_registry=new_db)
    rb = apply_read_boundaries()
    out(f"SBR_HOME={h}; created folders: {created or 'none'}; registry "
        f"{'created' if new_db else 'already present'}")
    out(f"read boundaries: {rb['labelled']} objects in {rb['roots']} protected places labelled no-read-up "
        f"({rb['failed']} failed, {rb['skipped_hardlinks']} hard-linked files skipped) in {rb['seconds']}s")
    return 0


# ---------------------------------------------------------------- tasks

def validate_task(d):
    p = []
    if not isinstance(d, dict):
        return ["task file must hold one JSON object"]
    allowed = {"id", "track", "kind", "title", "hypothesis", "objective", "inputs", "outputs", "acceptance",
               "depends_on", "limits", "priority", "status", "corrections_used", "max_corrections"}
    unknown = set(d) - allowed
    if unknown:
        p.append(f"unknown fields {sorted(unknown)}")
    for k in ("id", "track", "kind", "title", "objective"):
        if not isinstance(d.get(k), str) or not d.get(k).strip():
            p.append(f"'{k}' must be a non-empty string")
    for fn, k in ((check_id, "id"), (check_track, "track")):
        try:
            if isinstance(d.get(k), str):
                fn(d[k])
        except SbrError as e:
            p.append(str(e))
    if d.get("kind") not in TASK_KINDS:
        p.append(f"'kind' must be one of {TASK_KINDS}")
    if not isinstance(d.get("hypothesis", ""), str):
        p.append("'hypothesis' must be a string")
    for k in ("inputs", "outputs", "acceptance", "depends_on"):
        v = d.get(k, [])
        if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
            p.append(f"'{k}' must be a list of strings")
    lim = d.get("limits", {})
    if not isinstance(lim, dict) or set(lim) - {"wall_minutes", "val_evals", "gpu"}:
        p.append("'limits' must be an object with wall_minutes, val_evals, gpu")
    else:
        if lim.get("wall_minutes") is not None and not isinstance(lim["wall_minutes"], (int, float)):
            p.append("limits.wall_minutes must be a number or null")
        if lim.get("val_evals") is not None and (not isinstance(lim["val_evals"], int) or lim["val_evals"] < 0):
            p.append("limits.val_evals must be a non-negative integer or null")
        if not isinstance(lim.get("gpu", False), bool):
            p.append("limits.gpu must be true or false")
    for k, default in (("priority", 0), ("corrections_used", 0), ("max_corrections", 1)):
        v = d.get(k, default)
        if not isinstance(v, int) or isinstance(v, bool):
            p.append(f"'{k}' must be an integer")
    if d.get("status", "queued") != "queued":
        p.append("a new task must have status 'queued'")
    if d.get("corrections_used", 0) != 0:
        p.append("a new task must have corrections_used 0")
    return p


def cmd_task_add(path):
    try:
        d = read_json(path)
    except (OSError, ValueError) as e:
        raise SbrError(f"cannot read {path}: {e}")
    problems = validate_task(d)
    if problems:
        raise SbrError("task rejected:\n  - " + "\n  - ".join(problems))
    d.setdefault("hypothesis", "")
    for k in ("inputs", "outputs", "acceptance", "depends_on"):
        d.setdefault(k, [])
    lim = d.setdefault("limits", {})
    lim.setdefault("wall_minutes", None)
    lim.setdefault("val_evals", None)
    lim.setdefault("gpu", False)
    pri, maxc = d.pop("priority", 0), d.pop("max_corrections", 1)
    d.pop("status", None)
    d.pop("corrections_used", None)
    conn = R.connect()
    with R.tx(conn):
        if conn.execute("SELECT 1 FROM tasks WHERE id=?", (d["id"],)).fetchone():
            raise SbrError(f"task {d['id']} already exists")
        t = now_iso()
        conn.execute("INSERT INTO tasks (id, track, kind, status, priority, corrections_used, max_corrections, "
                     "data, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                     (d["id"], d["track"], d["kind"], "queued", pri, 0, maxc, json.dumps(d, sort_keys=True), t, t))
    missing = [x for x in d["depends_on"] if not R.get_task(conn, x)]
    ledger("task_add", task=d["id"], track=d["track"], kind=d["kind"], priority=pri)
    out(f"added task {d['id']} (queued)" + (f"; dependencies not yet registered: {missing}" if missing else ""))
    return 0


def cmd_task_list(status=None, track=None):
    conn = R.connect()
    q, args = "SELECT * FROM tasks WHERE 1=1", []
    if status:
        q += " AND status=?"
        args.append(status)
    if track:
        q += " AND track=?"
        args.append(track)
    rows = conn.execute(q + " ORDER BY track, priority DESC, id", args).fetchall()
    for r in rows:
        title = json.loads(r["data"]).get("title", "")
        out(f"{r['id']:<36} {r['track']:<10} {r['kind']:<15} {r['status']:<17} p={r['priority']:<3} "
            f"{('owner=' + r['owner']) if r['owner'] else '':<16} {title}")
    if not rows:
        out("(no tasks)")
    return 0


def cmd_task_show(task_id):
    conn = R.connect()
    t = R.require_task(conn, task_id)
    cands = [dict(r) for r in conn.execute("SELECT id, status, tree_sha256, entry, uses, created_at FROM candidates "
                                           "WHERE task_id=? ORDER BY created_at", (task_id,))]
    evals = [dict(r) for r in conn.execute("SELECT id, candidate_id, split, exit, metrics, wall_seconds, started_at "
                                           "FROM evaluations WHERE task_id=? ORDER BY id", (task_id,))]
    for e in evals:
        e["metrics"] = json.loads(e["metrics"]) if e["metrics"] else None
    doc = {"task": t, "candidates": cands, "evaluations": evals}
    try:
        doc["track_format"] = load_track(t["track"]).describe()
    except SbrError:
        pass
    out(json.dumps(doc, indent=2, sort_keys=True, default=str))
    return 0


def cmd_task_set(task_id, status, reason):
    if status not in TASK_STATUSES:
        raise SbrError(f"status must be one of {TASK_STATUSES}")
    if status in ("promoted", "rejected"):
        raise SbrError("promotion and rejection come only from 'adjudicate'")
    if not reason or not reason.strip():
        raise SbrError("--reason is required")
    conn = R.connect()
    with R.tx(conn):
        R.require_task(conn, task_id)
        R.set_task_status(conn, task_id, status, reason)
    out(f"{task_id} -> {status}")
    return 0


def ready_tasks(conn, track=None):
    status = {r["id"]: r["status"] for r in conn.execute("SELECT id, status FROM tasks")}
    res = []
    for r in conn.execute("SELECT * FROM tasks WHERE status='queued' ORDER BY priority DESC, created_at, id"):
        if track and r["track"] != track:
            continue
        deps = json.loads(r["data"]).get("depends_on", [])
        if all(status.get(x) in DONE_FOR_DEPS for x in deps):
            res.append(r)
    return res


def cmd_next(n=5, track=None):
    conn = R.connect()
    rows = ready_tasks(conn, track)[:n]
    for r in rows:
        d = json.loads(r["data"])
        out(f"{r['id']:<36} {r['track']:<10} {r['kind']:<15} p={r['priority']:<3} {d.get('title', '')}")
    if not rows:
        out("(no queued task has all its dependencies done)")
    return 0


def cmd_claim(task_id, owner):
    conn = R.connect()
    with R.tx(conn):
        t = R.require_task(conn, task_id)
        if t["status"] not in ("queued", "needs_correction"):
            raise SbrError(f"{task_id} is {t['status']}; only queued or needs_correction tasks can be claimed")
        R.set_task_status(conn, task_id, "claimed", f"claimed by {owner}", owner=owner, prev_status=t["status"])
    out(f"{task_id} claimed by {owner}")
    return 0


def cmd_release(task_id):
    conn = R.connect()
    with R.tx(conn):
        r = conn.execute("SELECT status, prev_status, owner FROM tasks WHERE id=?", (task_id,)).fetchone()
        if r is None:
            raise SbrError(f"no task {task_id}")
        if r["status"] != "claimed":
            raise SbrError(f"{task_id} is {r['status']}, not claimed")
        back = r["prev_status"] or "queued"
        R.set_task_status(conn, task_id, back, f"released by {r['owner']}", owner=None, prev_status=None)
    out(f"{task_id} released -> {back}")
    return 0


# ---------------------------------------------------------------- locks

def cmd_lock_acquire(name, owner, ttl_min):
    check_id(name, "lock name")
    conn = R.connect()
    R.acquire_lock(conn, name, owner, ttl_min * 60.0)
    out(f"lock {name} acquired by {owner} for {ttl_min} min")
    return 0


def cmd_lock_release(name, owner):
    conn = R.connect()
    ok = R.release_lock(conn, name, owner)
    out(f"lock {name} released" if ok else f"lock {name} was not held")
    return 0


# ---------------------------------------------------------------- harness and protocol

def last_harness_freeze(conn):
    return conn.execute("SELECT * FROM harness_freezes ORDER BY id DESC LIMIT 1").fetchone()


def cmd_harness_freeze(reason):
    if not reason or not reason.strip():
        raise SbrError("--reason is required")
    conn = R.connect()
    h = harness_sha256()
    last = last_harness_freeze(conn)
    if last and last["sha256"] == h:
        out(f"harness already frozen at {h[:16]} ({last['at']})")
        return 0
    with R.tx(conn):
        conn.execute("INSERT INTO harness_freezes (sha256, reason, at) VALUES (?,?,?)", (h, reason, now_iso()))
    ledger("harness_freeze", sha256=h, previous=last["sha256"] if last else None, reason=reason)
    out(f"harness frozen at {h}")
    return 0


def load_protocol(track):
    p = protocol_path(track)
    if not p.is_file():
        raise SbrError(f"no protocol file {p}")
    try:
        return read_json(p), sha256_file(p)
    except ValueError as e:
        raise SbrError(f"protocol {p} is not valid JSON: {e}")


def frozen_protocol(conn, track):
    return conn.execute("SELECT * FROM protocol_hashes WHERE track=? ORDER BY id DESC LIMIT 1", (track,)).fetchone()


def _check_protocol_fields(proto, track):
    missing = [k for k in PROTOCOL_KEYS if k not in proto]
    if missing:
        raise SbrError(f"protocol {track} lacks {missing}")
    if proto.get("track") not in (None, track):
        raise SbrError(f"protocol file says track {proto.get('track')!r}, expected {track!r}")


def cmd_protocol_freeze(track):
    check_track(track)
    proto, h = load_protocol(track)
    _check_protocol_fields(proto, track)
    conn = R.connect()
    last = frozen_protocol(conn, track)
    if last and last["sha256"] == h:
        out(f"protocol {track} already frozen at {h[:16]}")
        return 0
    if last:
        raise SbrError(f"protocol {track} changed since it was frozen; use 'protocol amend {track} --reason ...'")
    with R.tx(conn):
        conn.execute("INSERT INTO protocol_hashes (track, sha256, action, reason, at) VALUES (?,?,?,?,?)",
                     (track, h, "freeze", None, now_iso()))
    ledger("protocol_freeze", track=track, sha256=h)
    out(f"protocol {track} frozen at {h}")
    return 0


def cmd_protocol_amend(track, reason):
    check_track(track)
    if not reason or not reason.strip():
        raise SbrError("--reason is required")
    proto, h = load_protocol(track)
    _check_protocol_fields(proto, track)
    conn = R.connect()
    last = frozen_protocol(conn, track)
    if not last:
        raise SbrError(f"protocol {track} was never frozen; use 'protocol freeze {track}'")
    if last["sha256"] == h:
        raise SbrError(f"protocol {track} is unchanged since {last['at']}; nothing to amend")
    with R.tx(conn):
        conn.execute("INSERT INTO protocol_hashes (track, sha256, action, reason, at) VALUES (?,?,?,?,?)",
                     (track, h, "amend", reason, now_iso()))
    ledger("protocol_amend", track=track, old=last["sha256"], new=h, reason=reason)
    out(f"protocol {track} amended: {last['sha256'][:16]} -> {h[:16]}")
    return 0


# ---------------------------------------------------------------- benchmarks

def bench_dir(track, version):
    return home() / "benchmarks" / track / version


def _bench_files(d):
    return [(rel, p) for rel, p in list_tree(d) if rel != "MANIFEST.sha256"]


def _read_manifest(path):
    m = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if line.strip():
            h, rel = line.split("  ", 1)
            m[rel] = h
    return m


def check_benchmark_files(d):
    """Problems if any file differs from MANIFEST.sha256 (content, missing or extra)."""
    mpath = d / "MANIFEST.sha256"
    if not mpath.is_file():
        return ["MANIFEST.sha256 missing"]
    m = _read_manifest(mpath)
    actual = dict(_bench_files(d))
    problems = [f"extra file {r}" for r in sorted(set(actual) - set(m))]
    problems += [f"missing file {r}" for r in sorted(set(m) - set(actual))]
    for rel in sorted(set(m) & set(actual)):
        if sha256_file(actual[rel]) != m[rel]:
            problems.append(f"hash differs: {rel}")
    return problems


def cmd_bench_register(track, version):
    check_track(track)
    check_id(version, "version")
    d = bench_dir(track, version)
    for need in ("benchmark.json", "dev/inputs", "dev/labels", "sealed/val.enc", "sealed/final.enc"):
        if not (d / need).exists():
            raise SbrError(f"{d / need} missing")
    meta = read_json(d / "benchmark.json")
    if meta.get("track") != track or str(meta.get("version")) != version:
        raise SbrError(f"benchmark.json says track={meta.get('track')!r} version={meta.get('version')!r}")
    mpath = d / "MANIFEST.sha256"
    if not mpath.exists():
        lines = [f"{sha256_file(p)}  {rel}" for rel, p in _bench_files(d)]
        mpath.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    problems = check_benchmark_files(d)
    if problems:
        raise SbrError("benchmark does not match its manifest: " + "; ".join(problems[:10]))
    msha = sha256_file(mpath)
    conn = R.connect()
    r = conn.execute("SELECT * FROM benchmarks WHERE track=? AND version=?", (track, version)).fetchone()
    if r and r["manifest_sha256"] != msha:
        raise SbrError(f"benchmark {track}/{version} was registered with another manifest; make a new version")
    set_readonly(d)
    if not r:
        with R.tx(conn):
            conn.execute("INSERT INTO benchmarks VALUES (?,?,?,?)", (track, version, msha, now_iso()))
        ledger("bench_register", track=track, version=version, manifest_sha256=msha)
    out(f"benchmark {track}/{version} registered, manifest {msha}; files set read-only")
    return 0


def get_benchmark(conn, track, version=None):
    if version:
        r = conn.execute("SELECT * FROM benchmarks WHERE track=? AND version=?", (track, version)).fetchone()
    else:
        r = conn.execute("SELECT * FROM benchmarks WHERE track=? ORDER BY registered_at DESC, version DESC LIMIT 1",
                         (track,)).fetchone()
    if r is None:
        raise SbrError(f"no registered benchmark for track {track}" + (f" version {version}" if version else ""))
    return r


def verify_benchmark(b):
    d = bench_dir(b["track"], b["version"])
    mpath = d / "MANIFEST.sha256"
    if not mpath.is_file() or sha256_file(mpath) != b["manifest_sha256"]:
        return [f"manifest of {b['track']}/{b['version']} differs from the registered hash"]
    return [f"{b['track']}/{b['version']}: {p}" for p in check_benchmark_files(d)]


def cmd_seal(src, out_file):
    n = seal_dir(src, out_file)
    ledger("seal", out=str(out_file), bytes=n)
    out(f"sealed {src} -> {out_file} ({n} bytes)")
    return 0


# ---------------------------------------------------------------- candidates

def validate_candidate(cj, src, task):
    p = []
    if not isinstance(cj, dict):
        return ["candidate.json must hold one JSON object"]
    for k in ("name", "track", "entry", "training"):
        if not isinstance(cj.get(k), str) or not cj[k].strip():
            p.append(f"'{k}' must be a non-empty string")
    if cj.get("track") != task["track"]:
        p.append(f"track {cj.get('track')!r} does not match task track {task['track']!r}")
    for k in ("uses", "deps"):
        v = cj.get(k, [])
        if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
            p.append(f"'{k}' must be a list of strings")
    if "uses" not in cj:
        p.append("'uses' must list the inputs used, e.g. [\"ibi\"] ([] for a candidate that reads no input)")
    if not isinstance(cj.get("notes", ""), str):
        p.append("'notes' must be a string")
    entry = cj.get("entry")
    if isinstance(entry, str) and entry:
        e = entry.replace("\\", "/")
        if os.path.isabs(entry) or Path(entry).drive or e.startswith("/") or ".." in e.split("/"):
            p.append(f"entry {entry!r} must be a relative path inside the candidate folder (no absolute path, no '..')")
        else:
            full = (src / e).resolve()
            if not full.is_relative_to(src.resolve()):
                p.append(f"entry {entry!r} resolves outside the candidate folder")
            elif not full.is_file():
                p.append(f"entry {entry!r} does not exist")
    py = cj.get("python")
    if py is not None and (not isinstance(py, str) or not Path(py).is_file()):
        p.append(f"python {py!r} is not an existing interpreter path")
    return p


def handle_violation(conn, cand_id, task_id, problems, where):
    """needs_correction while corrections_used < max_corrections, else rejected."""
    t = R.require_task(conn, task_id)
    with R.tx(conn):
        if t["corrections_used"] < t["max_corrections"]:
            new = "needs_correction"
            R.set_task_status(conn, task_id, new, f"contract violation at {where}: {problems[0]['check']}",
                              corrections_used=t["corrections_used"] + 1, owner=None)
        else:
            new = "rejected"
            R.set_task_status(conn, task_id, new, f"contract violation at {where} with no corrections left: "
                              f"{problems[0]['check']}", owner=None)
        R.set_candidate_status(conn, cand_id, new, f"contract violation at {where}")
    return new


def new_tmp(label=None):
    # the same random shape for submit and evaluate: a candidate cannot tell them apart by path
    d = home() / "tmp" / f"{TMP_PREFIX}{secrets.token_hex(8)}"
    d.mkdir(parents=True)
    return d


def _heartbeat(conn, owner):
    return lambda seconds: R.extend_lock(conn, "eval", owner, seconds, pid=os.getpid())


def time_limit(proto):
    return float((proto or {}).get("budgets", {}).get("time_limit_seconds", 900))


def cmd_submit(task_id, src_dir):
    conn = R.connect()
    task = R.require_task(conn, task_id)
    if task["status"] not in SUBMITTABLE:
        raise SbrError(f"task {task_id} is {task['status']}; submissions are accepted only for {SUBMITTABLE}")
    src = Path(src_dir).resolve()
    if not (src / "candidate.json").is_file():
        raise SbrError(f"{src} has no candidate.json")
    try:
        cj = read_json(src / "candidate.json")
    except ValueError as e:
        raise SbrError(f"candidate.json is not valid JSON: {e}")
    problems = validate_candidate(cj, src, task)
    if problems:
        raise SbrError("candidate.json rejected:\n  - " + "\n  - ".join(problems))
    track = task["track"]
    tree = tree_sha256(src)
    cid = f"{task_id}-{tree[:8]}"
    if conn.execute("SELECT 1 FROM candidates WHERE id=?", (cid,)).fetchone():
        out(f"identical code is already registered as {cid}; nothing to do")
        return 0
    proto, _ = load_protocol(track)
    bench = get_benchmark(conn, track)
    bp = verify_benchmark(bench)
    if bp:
        raise SbrError("benchmark integrity check failed: " + "; ".join(bp[:5]))
    mod = load_track(track)
    entry = cj["entry"].replace("\\", "/")
    python = cj.get("python") or default_python()
    owner = f"submit:{cid}"
    R.acquire_lock(conn, "eval", owner, time_limit(proto) * 4 + EVAL_LOCK_SLACK, pid=os.getpid())
    frozen = home() / "frozen" / cid
    work = None
    registered = False
    try:
        if frozen.exists():
            rmtree_force(frozen)  # leftover of an interrupted submit; never registered
        staging = frozen.with_name(cid + ".partial")
        rmtree_force(staging)
        shutil.copytree(src, staging, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        if tree_sha256(staging) != tree:
            rmtree_force(staging)
            raise SbrError("candidate folder changed while it was being copied; submit again")
        os.replace(staging, frozen)
        _clean_stale_tmp()
        work = new_tmp()
        smoke = work / "smoke_inputs"
        dev_inputs = bench_dir(track, bench["version"]) / "dev" / "inputs"
        getattr(mod, "smoke_inputs", default_smoke_inputs)(dev_inputs, smoke)
        set_readonly(smoke)
        apply_read_boundaries()
        allow_candidate_reads(frozen, python)
        runner = CandidateRunner(frozen, entry, python, work, time_limit(proto),
                                 home() / "logs" / cid, label="submit", heartbeat=_heartbeat(conn, owner))
        first = runner(smoke)
        if first.exit != "ok":
            raise SbrError(f"smoke run on {len(list(smoke.iterdir()))} dev items ended with '{first.exit}'; "
                           f"nothing registered. Log tail:\n{log_tail(first.log_path)}")
        problems = norm_problems(mod.validate_predictions(first.out_dir, smoke), "format")
        problems += norm_problems(mod.contract_checks(runner, smoke), "contract")
        problems += runner.state_problems()
        with R.tx(conn):
            conn.execute("INSERT INTO candidates VALUES (?,?,?,?,?,?,?,?,?,?)",
                         (cid, task_id, track, tree, entry, python, json.dumps(cj.get("uses", [])), now_iso(),
                          "submitted", json.dumps(cj, sort_keys=True)))
        registered = True
        ledger("candidate_register", candidate=cid, task=task_id, tree_sha256=tree,
               smoke_wall_seconds=first.wall_seconds)
        if problems:
            new = handle_violation(conn, cid, task_id, problems, "submit")
            write_json(home() / "results" / cid / "submit.json",
                       {"candidate_id": cid, "exit": "contract_violation", "problems": problems,
                        "task_status": new, "at": now_iso()})
            out(f"{cid}: CONTRACT VIOLATION -> task {new}")
            for p in problems:
                out(f"  {p['check']}: {p['evidence']}")
            return 1
        with R.tx(conn):
            if task["status"] != "submitted":
                R.set_task_status(conn, task_id, "submitted", f"candidate {cid}", owner=task.get("_owner"))
        out(f"{cid}: submitted (smoke run {first.wall_seconds}s, contract checks passed)")
        return 0
    finally:
        protect.release()  # the candidate's processes are gone: its folders may be protected again
        if not registered and frozen.exists():
            rmtree_force(frozen)
        elif frozen.exists():
            protect.label_tree(frozen, protect.PROTECT_DIR, protect.PROTECT_FILE)
        if work:
            rmtree_force(work)
        R.release_lock(conn, "eval", owner, pid=os.getpid())


# ---------------------------------------------------------------- evaluate

def ledger_candidate_statuses():
    """{candidate_id: {"new": status, "reason": ...}} from the ledger's last status event per candidate
    (registration counts as 'submitted'). Used to detect status changes made outside the harness."""
    res = {}
    lp = home() / "registry" / "ledger.jsonl"
    if not lp.exists():
        return res
    for line in lp.read_text(encoding="utf-8").splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if e.get("event") == "candidate_register":
            res[e.get("candidate")] = {"new": "submitted", "reason": "registered"}
        elif e.get("event") == "candidate_status":
            res[e.get("candidate")] = {"new": e.get("new"), "reason": e.get("reason")}
    return res


def ledger_candidate_status(cid):
    return ledger_candidate_statuses().get(cid)


def val_evals_used(conn, task_id):
    # an evaluation that ended in harness_error does not use up budget (SPEC 7a); an interrupted one does
    return conn.execute("SELECT COUNT(*) FROM evaluations WHERE task_id=? AND split='val' AND "
                        "(exit IS NULL OR exit != 'harness_error')", (task_id,)).fetchone()[0]


def final_evals_used(conn, cid):
    return conn.execute("SELECT COUNT(*) FROM evaluations WHERE candidate_id=? AND split='final' AND "
                        "(exit IS NULL OR exit != 'harness_error')", (cid,)).fetchone()[0]


def val_limit(task, proto):
    v = task.get("limits", {}).get("val_evals")
    if v is None:
        v = (proto or {}).get("budgets", {}).get("val_evals_per_task", 2)
    return int(v)


def final_limit(proto):
    return int((proto or {}).get("budgets", {}).get("final_evals_per_candidate", 1))


def _clean_stale_tmp():
    # called while holding the eval lock: no other harness run is using its tmp folders.
    # Only the harness's own folders (eval*/submit-*) are touched.
    t = home() / "tmp"
    if t.is_dir():
        for p in t.iterdir():
            if p.is_dir() and (p.name.startswith("eval") or p.name.startswith("submit-")
                               or p.name.startswith(TMP_PREFIX)):
                rmtree_force(p)


def cmd_evaluate(cid, split, authorize_final=False, bench_version=None):
    if split not in SPLITS:
        raise SbrError(f"split must be one of {SPLITS}")
    conn = R.connect()
    cand = R.get_candidate(conn, cid)
    task = R.require_task(conn, cand["task_id"])
    track = cand["track"]
    owner = f"evaluate:{cid}:{split}"
    proto, proto_sha = load_protocol(track)
    # two runs: the scored one and the determinism re-run
    R.acquire_lock(conn, "eval", owner, time_limit(proto) * 2 + EVAL_LOCK_SLACK, pid=os.getpid())
    work = None
    try:
        # ---- refusals (inside the lock so budgets cannot race)
        frozen = home() / "frozen" / cid
        if not frozen.is_dir() or tree_sha256(frozen) != cand["tree_sha256"]:
            raise SbrError(f"frozen copy of {cid} is missing or differs from its registered hash")
        bench = get_benchmark(conn, track, bench_version)
        bp = verify_benchmark(bench)
        if bp:
            raise SbrError("benchmark integrity check failed: " + "; ".join(bp[:5]))
        hsha = harness_sha256()
        if split in ("val", "final"):
            hf = last_harness_freeze(conn)
            if hf is None:
                raise SbrError("harness was never frozen; run 'harness freeze --reason ...'")
            if hf["sha256"] != hsha:
                raise SbrError(f"harness code differs from the last freeze ({hf['at']}); "
                               "review the change, then 'harness freeze --reason ...'")
            fp = frozen_protocol(conn, track)
            if fp is None:
                raise SbrError(f"protocol {track} is not frozen")
            if fp["sha256"] != proto_sha:
                raise SbrError(f"protocol {track} differs from its frozen hash; use 'protocol amend'")
            if cand["status"] in ("needs_correction", "rejected"):
                raise SbrError(f"{cid} is {cand['status']}; no sealed evaluation")
        if split == "val":
            used, lim = val_evals_used(conn, cand["task_id"]), val_limit(task, proto)
            if used >= lim:
                raise SbrError(f"val budget exhausted for task {cand['task_id']} ({used}/{lim})")
        if split == "final":
            if not authorize_final:
                raise SbrError("final evaluation needs --authorize-final")
            if cand["status"] != "promoted":
                raise SbrError(f"{cid} is {cand['status']}; final runs only for promoted candidates")
            last = ledger_candidate_status(cid)
            if not last or last.get("new") != "promoted" or not str(last.get("reason", "")).startswith("adjudicate"):
                raise SbrError(f"{cid} is 'promoted' in the registry but the ledger's last status change for it is "
                               f"{(last or {}).get('new')!r} ({(last or {}).get('reason')!r}), not a promotion "
                               "by adjudicate; registry was changed outside the harness (see 'verify')")
            n = final_evals_used(conn, cid)
            if n >= final_limit(proto):
                raise SbrError(f"final already run for {cid} ({n})")
        mod = load_track(track)
        _clean_stale_tmp()
        # ---- record the start (an interrupted run stays visible and counts against budgets)
        started = now_iso()
        with R.tx(conn):
            cur = conn.execute("INSERT INTO evaluations (candidate_id, task_id, split, benchmark_version, "
                               "benchmark_sha256, harness_sha256, protocol_sha256, started_at, pid, pid_ctime) "
                               "VALUES (?,?,?,?,?,?,?,?,?,?)",
                               (cid, cand["task_id"], split, bench["version"], bench["manifest_sha256"], hsha,
                                proto_sha, started, os.getpid(), psutil.Process().create_time()))
            eid = cur.lastrowid
        ledger("evaluate_start", candidate=cid, split=split, evaluation=eid, benchmark=bench["version"])
        work = new_tmp()
        bdir = bench_dir(track, bench["version"])
        if split == "dev":
            inputs = bdir / "dev" / "inputs"
        else:
            inputs = unseal_part(bdir / "sealed" / f"{split}.enc", work / "data", "inputs")
        detail = {"read_boundaries": apply_read_boundaries()}
        allow_candidate_reads(frozen, cand["python"])
        runner = CandidateRunner(frozen, cand["entry"], cand["python"], work, time_limit(proto),
                                 home() / "logs" / cid, label=f"{split}-e{eid}", heartbeat=_heartbeat(conn, owner))
        res = runner(inputs)
        exit_, metrics = res.exit, None
        detail.update({"log": str(res.log_path), "returncode": res.returncode})
        problems = []
        if exit_ == "ok":
            problems = norm_problems(mod.validate_predictions(res.out_dir, inputs), "format")
            if not problems:
                # determinism on the evaluated inputs themselves: a second run must give the same files
                res2 = runner(inputs)
                detail["determinism_rerun"] = {"exit": res2.exit, "wall_seconds": res2.wall_seconds,
                                               "log": str(res2.log_path)}
                if res2.exit != "ok":
                    problems = [{"check": "determinism",
                                 "evidence": f"second run on the same {split} inputs ended '{res2.exit}'"}]
                else:
                    diffs = compare_dirs(res.out_dir, res2.out_dir)
                    if diffs:
                        problems = [{"check": "determinism", "evidence": "outputs differ between two runs on the "
                                     f"same {split} inputs: {diffs[:10]}"}]
            if not problems:
                # SPEC 7a: the track's contract checks on the split being evaluated, before labels exist on disk.
                # Their runs look like the scored run (same folder shape, staged inputs, random log names).
                n0, t0 = runner.n, time.time()
                try:
                    problems = norm_problems(mod.contract_checks(runner, inputs), "contract")
                except Exception:  # noqa: BLE001 - a plug-in failure is the harness's, not the candidate's
                    detail["contract_checks_error"] = traceback.format_exc()[-3000:]
                detail["contract_checks"] = {"runs": runner.n - n0, "seconds": round(time.time() - t0, 1),
                                             "problems": len(problems)}
            problems += runner.state_problems()
            if problems:
                exit_ = "contract_violation"
                detail["problems"] = problems
            elif "contract_checks_error" in detail:
                exit_ = "harness_error"
        else:
            if runner.state_writes:
                detail["state_writes"] = runner.state_writes
            if exit_ == "crash":
                detail["log_tail"] = log_tail(res.log_path, 1500)
        if exit_ == "ok":
            # labels reach the disk only now, after the candidate's process tree is gone
            labels = (bdir / "dev" / "labels") if split == "dev" else \
                unseal_part(bdir / "sealed" / f"{split}.enc", work / "scorer", "labels")
            p2 = dict(proto)
            p2["_run"] = {"wall_seconds": res.wall_seconds, "peak_rss_mb": res.peak_rss_mb}
            try:
                metrics = mod.score(res.out_dir, labels, inputs, p2)
            except Exception:
                exit_ = "harness_error"
                detail["scorer_error"] = traceback.format_exc()[-3000:]
        fin = now_iso()
        with R.tx(conn):
            conn.execute("UPDATE evaluations SET metrics=?, wall_seconds=?, peak_rss_mb=?, exit=?, finished_at=?, "
                         "detail=? WHERE id=?", (json.dumps(metrics, sort_keys=True) if metrics else None,
                                                  res.wall_seconds, res.peak_rss_mb, exit_, fin,
                                                  json.dumps(detail, sort_keys=True, default=str), eid))
        record = {"evaluation_id": eid, "candidate_id": cid, "task_id": cand["task_id"], "split": split,
                  "benchmark_version": bench["version"], "benchmark_sha256": bench["manifest_sha256"],
                  "harness_sha256": hsha, "protocol_sha256": proto_sha, "metrics": metrics,
                  "wall_seconds": res.wall_seconds, "peak_rss_mb": res.peak_rss_mb, "exit": exit_,
                  "started_at": started, "finished_at": fin, "detail": detail}
        write_json(home() / "results" / cid / f"{split}.json", record)
        ledger("evaluate_end", candidate=cid, split=split, evaluation=eid, exit=exit_,
               wall_seconds=res.wall_seconds)
        if exit_ == "contract_violation":
            new = handle_violation(conn, cid, cand["task_id"], problems, f"evaluate {split}")
            out(f"{cid} {split}: CONTRACT VIOLATION -> {new}")
            for p in problems:
                out(f"  {p['check']}: {p['evidence']}")
            return 1
        if exit_ == "ok" and split == "val":
            with R.tx(conn):
                if cand["status"] == "submitted":
                    R.set_candidate_status(conn, cid, "evaluated", "val evaluation ok")
                if task["status"] in ("submitted", "claimed"):
                    R.set_task_status(conn, cand["task_id"], "evaluated", f"val evaluation of {cid}",
                                      owner=task.get("_owner"))
        out(f"{cid} {split}: exit={exit_} wall={res.wall_seconds}s peak_rss={res.peak_rss_mb}MB")
        if metrics:
            out("  " + json.dumps(metrics, sort_keys=True))
        return 0 if exit_ == "ok" else 1
    finally:
        protect.release()  # the candidate's processes are gone: its folders may be protected again
        if work:
            rmtree_force(work)
            # the candidate's own frozen folder goes back behind the read boundary
            frozen = home() / "frozen" / cid
            if frozen.is_dir():
                protect.label_tree(frozen, protect.PROTECT_DIR, protect.PROTECT_FILE)
        R.release_lock(conn, "eval", owner, pid=os.getpid())


# ---------------------------------------------------------------- adjudicate

def metric_value(metrics, name):
    if not metrics or name not in metrics:
        return None
    v = metrics[name]
    v = v.get("value") if isinstance(v, dict) else v
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def _axis(v, direction):
    """Value on a 'larger is better' scale; missing is worst."""
    if v is None:
        return -math.inf
    return -v if direction == "min" else v


def dominates(a, b, axes):
    ge = all(_axis(a[x["name"]], x["direction"]) >= _axis(b[x["name"]], x["direction"]) for x in axes)
    gt = any(_axis(a[x["name"]], x["direction"]) > _axis(b[x["name"]], x["direction"]) for x in axes)
    return ge and gt


def uses_group(uses):
    """Key for grouping candidates by candidate.json 'uses' (e.g. 'ibi', 'ibi+ppg', '(none)')."""
    try:
        u = json.loads(uses) if isinstance(uses, str) else (uses or [])
    except ValueError:
        u = []
    return "+".join(sorted(set(map(str, u)))) or "(none)"


def check_constraints(metrics, constraints):
    """List of failed constraints (a missing metric fails)."""
    failed = []
    for c in constraints or []:
        v = metric_value(metrics, c.get("metric"))
        op = CONSTRAINT_OPS.get(c.get("op"))
        if op is None:
            raise SbrError(f"constraint {c} has an unknown op; use one of {sorted(CONSTRAINT_OPS)}")
        if v is None or not op(v, float(c["value"])):
            failed.append(f"{c['metric']} {c['op']} {c['value']} (got {v})")
    return failed


def cmd_adjudicate(track):
    """SPEC 7a. r = best primary among the baseline and the floor tasks (val). Reference candidates are kept on
    record and never promoted or rejected; a constraint-failing candidate is never promoted and never dominates."""
    check_track(track)
    proto, proto_sha = load_protocol(track)
    _check_protocol_fields(proto, track)
    conn = R.connect()
    fp = frozen_protocol(conn, track)
    if fp is None or fp["sha256"] != proto_sha:
        raise SbrError(f"protocol {track} is not frozen or differs from its frozen hash")
    prim, pdir = proto["primary"]["name"], proto["primary"]["direction"]
    axes = proto["pareto_axes"]
    constraints = proto.get("constraints") or []
    min_gain = float(proto["pareto_min_gain"])
    ref_tasks = [proto["baseline_task"]] + list(proto.get("floor_tasks") or [])
    eps = 1e-12
    cands = conn.execute("SELECT * FROM candidates WHERE track=? ORDER BY created_at, id", (track,)).fetchall()
    latest = {}
    for c in cands:
        e = conn.execute("SELECT * FROM evaluations WHERE candidate_id=? AND split='val' AND exit IS NOT NULL "
                         "AND exit != 'harness_error' ORDER BY id DESC LIMIT 1", (c["id"],)).fetchone()
        if e:
            latest[c["id"]] = e
    pool, cons_failed = {}, {}
    for c in cands:
        e = latest.get(c["id"])
        if e and e["exit"] == "ok":
            m = json.loads(e["metrics"]) if e["metrics"] else {}
            vals = {x["name"]: metric_value(m, x["name"]) for x in axes}
            vals[prim] = metric_value(m, prim)
            pool[c["id"]] = vals
            cons_failed[c["id"]] = check_constraints(m, constraints)
    refs = {}
    for t in ref_tasks:
        ok = [c for c in cands if c["task_id"] == t and c["id"] in pool and pool[c["id"]][prim] is not None]
        if not ok:
            raise SbrError(f"reference task {t} ({'baseline' if t == proto['baseline_task'] else 'floor'}) has no "
                           f"candidate with an ok val result and a value for {prim}")
        refs[t] = ok[-1]["id"]
    ref_ids = {c["id"] for c in cands if c["task_id"] in ref_tasks}
    best_t = (min if pdir == "min" else max)(refs, key=lambda t: pool[refs[t]][prim])
    r = pool[refs[best_t]][prim]

    def nondominated(ids):
        doms = [o for o in ids if not cons_failed.get(o)]  # a constraint-failing candidate never dominates
        return {cid for cid in ids if not any(dominates(pool[o], pool[cid], axes) for o in doms if o != cid)}

    nondom = nondominated(list(pool))
    decisions = []
    for c in cands:
        cid, e = c["id"], latest.get(c["id"])
        if e is None or e["exit"] == "contract_violation" or c["status"] in ("needs_correction",):
            continue
        cf = cons_failed.get(cid, [])
        v = pool.get(cid, {}).get(prim)
        gain = None if v is None else ((r - v) if pdir == "min" else (v - r))
        if cid in ref_ids:
            new, rule, why = None, "reference", ("baseline" if c["task_id"] == proto["baseline_task"] else "floor") \
                + " candidate: kept on record, never promoted or rejected"
        elif e["exit"] != "ok":
            new, rule, why = "held", "-", f"latest val run ended '{e['exit']}'"
        elif gain is None:
            new, rule, why = "held", "4", f"no value for {prim}"
        elif -gain > proto["reject_margin"] + eps:
            new, rule, why = "rejected", "1", f"worse than r by {-gain:.6g} > {proto['reject_margin']}"
        elif gain >= proto["promote_margin"] - eps and not cf:
            new, rule, why = "promoted", "2", f"better than r by {gain:.6g} >= {proto['promote_margin']}"
        elif cid in nondom and gain >= min_gain - eps and not cf:
            new, rule, why = "promoted", "3", f"non-dominated and better than r by {gain:.6g} >= {min_gain}"
        else:
            bits = []
            if cf:
                bits.append(f"fails constraints {cf}")
            if cid not in nondom:
                bits.append("dominated")
            if gain < min_gain - eps:
                bits.append(f"gain over r {gain:.6g} < pareto_min_gain {min_gain}")
            new, rule, why = "held", "4", "; ".join(bits) or "not promoted"
        decisions.append({"candidate": cid, "task": c["task_id"], "uses": uses_group(c["uses"]),
                          "status": new or c["status"], "rule": rule, "reason": why, "values": pool.get(cid),
                          "meets_constraints": not cf, "failed_constraints": cf})
        if new is None:
            continue
        if c["status"] != new:
            with R.tx(conn):
                R.set_candidate_status(conn, cid, new, f"adjudicate rule {rule}: {why}")
        if new == "promoted":
            set_readonly(home() / "frozen" / cid)
    # task status: promoted if any candidate promoted, else the latest decided candidate's status
    by_task = {}
    for d in decisions:
        if d["rule"] != "reference":
            by_task.setdefault(d["task"], []).append(d["status"])
    for tid, sts in by_task.items():
        new = "promoted" if "promoted" in sts else sts[-1]
        t = R.get_task(conn, tid)
        if t and t["status"] != new:
            with R.tx(conn):
                R.set_task_status(conn, tid, new, "adjudicate", owner=None)
    group = {c["id"]: uses_group(c["uses"]) for c in cands}
    frontier = [{"candidate": cid, "uses": group[cid], "values": pool[cid], "meets_constraints": not cons_failed[cid]}
                for cid in sorted(nondom)]
    by_uses = {}
    for g in sorted(set(group[cid] for cid in pool)):
        ids = [cid for cid in pool if group[cid] == g]
        by_uses[g] = {"candidates": sorted(ids), "frontier": sorted(nondominated(ids)),
                      "decisions": [d for d in decisions if d["uses"] == g]}
    doc = {"track": track, "generated_at": now_iso(), "protocol_sha256": proto_sha, "split": "val",
           "reference": {"r": r, "from_task": best_t, "candidates": {t: {"candidate": refs[t], prim: pool[refs[t]][prim]}
                                                                     for t in ref_tasks}},
           "baseline": {"candidate": refs[proto["baseline_task"]], prim: pool[refs[proto["baseline_task"]]][prim]},
           "rules": {k: proto.get(k) for k in PROTOCOL_KEYS}, "frontier": frontier, "by_uses": by_uses,
           "decisions": decisions}
    write_json(home() / "results" / f"{track}_frontier.json", doc)
    ledger("adjudicate", track=track, r=r, r_task=best_t,
           decisions={d["candidate"]: d["status"] for d in decisions if d["rule"] != "reference"})
    out(f"reference r = {r:.6g} ({prim}, from {best_t})")
    for g, b in by_uses.items():
        out(f"uses {g}:")
        for d in b["decisions"]:
            out(f"  {d['candidate']:<44} {d['status']:<9} rule {d['rule']:<10} {d['reason']}")
        out(f"  frontier: {b['frontier']}")
    out(f"frontier (all): {[f['candidate'] for f in frontier]}")
    return 0


# ---------------------------------------------------------------- status and verify

def gather_status():
    conn = R.connect()
    s = {"sbr_home": str(home()), "at": now_iso()}
    hf = last_harness_freeze(conn)
    cur = harness_sha256()
    s["harness"] = {"current": cur, "frozen": hf["sha256"] if hf else None,
                    "frozen_at": hf["at"] if hf else None, "matches_freeze": bool(hf and hf["sha256"] == cur)}
    protos = {}
    pdir = protocol_dir()
    tracks = set(r[0] for r in conn.execute("SELECT DISTINCT track FROM tasks"))
    if pdir.is_dir():
        tracks |= {p.stem for p in pdir.glob("*.json")}
    for tr in sorted(tracks):
        p = protocol_path(tr)
        fp = frozen_protocol(conn, tr)
        curh = sha256_file(p) if p.is_file() else None
        protos[tr] = {"file_sha256": curh, "frozen_sha256": fp["sha256"] if fp else None,
                      "frozen": bool(fp and fp["sha256"] == curh)}
    s["protocols"] = protos
    s["benchmarks"] = [dict(r) for r in conn.execute("SELECT * FROM benchmarks ORDER BY track, version")]
    tasks = {}
    for r in conn.execute("SELECT id, track, kind, status, priority, owner, corrections_used, max_corrections, "
                          "data FROM tasks ORDER BY priority DESC, id"):
        d = dict(r)
        data = json.loads(d.pop("data"))
        d["title"] = data.get("title")
        try:
            proto = load_protocol(r["track"])[0]
        except SbrError:
            proto = None
        d["val_evals_used"] = val_evals_used(conn, r["id"])
        d["val_evals_limit"] = val_limit(data, proto)
        tasks.setdefault(r["status"], []).append(d)
    s["tasks_by_status"] = tasks
    s["ready"] = [r["id"] for r in ready_tasks(conn)]
    cands = []
    for c in conn.execute("SELECT id, task_id, track, status, uses, created_at FROM candidates ORDER BY created_at"):
        d = dict(c)
        d["uses"] = uses_group(c["uses"])
        try:
            prim = load_protocol(c["track"])[0]["primary"]["name"]
        except (SbrError, KeyError):
            prim = None
        for sp in SPLITS:
            e = conn.execute("SELECT exit, metrics, finished_at FROM evaluations WHERE candidate_id=? AND split=? "
                             "AND exit IS NOT NULL ORDER BY id DESC LIMIT 1", (c["id"], sp)).fetchone()
            if e:
                m = json.loads(e["metrics"]) if e["metrics"] else None
                d[sp] = {"exit": e["exit"], "primary": prim, "value": metric_value(m, prim) if prim else None,
                         "at": e["finished_at"]}
        d["final_runs"] = final_evals_used(conn, c["id"])
        cands.append(d)
    s["candidates"] = cands
    grouped = {}
    for d in cands:
        grouped.setdefault(d["track"], {}).setdefault(d["uses"], []).append(d["id"])
    s["candidates_by_uses"] = grouped
    s["locks"] = [R.lock_info(r) for r in conn.execute("SELECT * FROM locks ORDER BY name")]
    interrupted = []
    for e in conn.execute("SELECT id, candidate_id, split, started_at, pid, pid_ctime FROM evaluations "
                          "WHERE exit IS NULL"):
        alive = R.pid_alive(e["pid"], e["pid_ctime"])
        interrupted.append({"evaluation": e["id"], "candidate": e["candidate_id"], "split": e["split"],
                            "started_at": e["started_at"], "still_running": bool(alive)})
    s["unfinished_evaluations"] = interrupted
    fr = {}
    for p in sorted((home() / "results").glob("*_frontier.json")):
        try:
            d = read_json(p)
            fr[d["track"]] = {"generated_at": d["generated_at"], "frontier": [f["candidate"] for f in d["frontier"]],
                              "baseline": d["baseline"], "reference": d.get("reference"),
                              "frontier_by_uses": {g: b.get("frontier") for g, b in d.get("by_uses", {}).items()}}
        except (ValueError, KeyError, OSError):
            fr[p.stem] = "unreadable"
    s["frontiers"] = fr
    return s


def cmd_status(as_json=False):
    s = gather_status()
    if as_json:
        out(json.dumps(s, indent=2, sort_keys=True, default=str))
        return 0
    h = s["harness"]
    out(f"SBR_HOME {s['sbr_home']}   {s['at']}")
    out(f"harness {h['current'][:16]}  frozen={str(h['frozen'])[:16]}  "
        f"{'OK' if h['matches_freeze'] else 'NOT FROZEN AT THIS CODE (val/final refused)'}")
    for tr, p in s["protocols"].items():
        out(f"protocol {tr:<10} {'frozen' if p['frozen'] else 'NOT frozen or changed'}")
    for b in s["benchmarks"]:
        out(f"benchmark {b['track']}/{b['version']} registered {b['registered_at']}")
    out("tasks:")
    for st in TASK_STATUSES:
        for t in s["tasks_by_status"].get(st, []):
            out(f"  {st:<17} {t['id']:<36} p={t['priority']:<3} val {t['val_evals_used']}/{t['val_evals_limit']} "
                f"corr {t['corrections_used']}/{t['max_corrections']} {('owner=' + t['owner']) if t['owner'] else ''}")
    out(f"ready (next): {s['ready'] or 'none'}")
    out("candidates (by track and 'uses'):")
    byid = {c["id"]: c for c in s["candidates"]}
    for tr, groups in sorted(s["candidates_by_uses"].items()):
        for g, ids in sorted(groups.items()):
            out(f"  {tr} uses {g}:")
            for cid in ids:
                c = byid[cid]
                parts = [f"{sp}={c[sp]['exit']}:{c[sp]['value']:.4g}" if c.get(sp) and c[sp]['value'] is not None
                         else (f"{sp}={c[sp]['exit']}" if c.get(sp) else "") for sp in SPLITS]
                out(f"    {c['id']:<44} {c['status']:<17} {' '.join(p for p in parts if p)}")
    for lk in s["locks"]:
        out(f"lock {lk['name']} owner={lk['owner']} expires={lk['expires_at']} {'STALE' if lk['stale'] else 'held'}")
    for u in s["unfinished_evaluations"]:
        out(f"unfinished evaluation {u['evaluation']} {u['candidate']} {u['split']} started {u['started_at']} "
            f"{'running' if u['still_running'] else 'INTERRUPTED (counts against budgets)'}")
    for tr, f in s["frontiers"].items():
        out(f"frontier {tr}: {f}")
    return 0


def cmd_verify():
    conn = R.connect()
    problems, checked = [], 0
    hf = last_harness_freeze(conn)
    if hf:
        checked += 1
        if hf["sha256"] != harness_sha256():
            problems.append("harness code differs from the last freeze")
    for r in conn.execute("SELECT track FROM protocol_hashes GROUP BY track"):
        checked += 1
        fp = frozen_protocol(conn, r["track"])
        p = protocol_path(r["track"])
        if not p.is_file() or sha256_file(p) != fp["sha256"]:
            problems.append(f"protocol {r['track']} differs from its frozen hash")
    for b in conn.execute("SELECT * FROM benchmarks"):
        checked += 1
        problems += verify_benchmark(b)
    led = ledger_candidate_statuses()
    for c in conn.execute("SELECT id, tree_sha256, status FROM candidates"):
        checked += 1
        d = home() / "frozen" / c["id"]
        if not d.is_dir() or tree_sha256(d) != c["tree_sha256"]:
            problems.append(f"frozen candidate {c['id']} missing or changed")
        want = led.get(c["id"], {}).get("new")
        if want != c["status"]:
            problems.append(f"candidate {c['id']} is {c['status']!r} in the registry but {want!r} in the ledger")
    lp = home() / "registry" / "ledger.jsonl"
    if lp.exists():
        for i, line in enumerate(lp.read_text(encoding="utf-8").splitlines(), 1):
            try:
                json.loads(line)
            except ValueError:
                problems.append(f"ledger line {i} is not JSON")
    for p in problems:
        out(f"MISMATCH {p}")
    out(f"verify: {checked} items checked, {len(problems)} problems")
    return 0 if not problems else 1
