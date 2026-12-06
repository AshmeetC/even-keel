"""Command line: python -m sbr <command>."""
import argparse
import sys

from . import core
from .util import SbrError, TASK_STATUSES


def build_parser():
    ap = argparse.ArgumentParser(prog="sbr", description="research harness (see research/SPEC.md)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init", help="create folders and an empty registry (idempotent)")

    t = sub.add_parser("task", help="manage task contracts").add_subparsers(dest="sub", required=True)
    a = t.add_parser("add")
    a.add_argument("file")
    a = t.add_parser("list")
    a.add_argument("--status", choices=TASK_STATUSES)
    a.add_argument("--track")
    a = t.add_parser("show")
    a.add_argument("id")
    a = t.add_parser("set")
    a.add_argument("id")
    a.add_argument("status")
    a.add_argument("--reason", required=True)

    a = sub.add_parser("next", help="queued tasks whose dependencies are done")
    a.add_argument("--n", type=int, default=5)
    a.add_argument("--track")
    a = sub.add_parser("claim")
    a.add_argument("id")
    a.add_argument("--owner", required=True)
    a = sub.add_parser("release")
    a.add_argument("id")

    b = sub.add_parser("bench").add_subparsers(dest="sub", required=True)
    a = b.add_parser("register")
    a.add_argument("track")
    a.add_argument("version")

    a = sub.add_parser("seal", help="encrypt a folder holding inputs/ and labels/ (needs SBR_KEY_FILE)")
    a.add_argument("--src", required=True)
    a.add_argument("--out", required=True)

    p = sub.add_parser("protocol").add_subparsers(dest="sub", required=True)
    a = p.add_parser("freeze")
    a.add_argument("track")
    a = p.add_parser("amend")
    a.add_argument("track")
    a.add_argument("--reason", required=True)

    h = sub.add_parser("harness").add_subparsers(dest="sub", required=True)
    a = h.add_parser("freeze", help="record the sha256 of sbr/**/*.py; val/final need the code to match")
    a.add_argument("--reason", required=True)

    a = sub.add_parser("submit")
    a.add_argument("--task", required=True)
    a.add_argument("--dir", required=True)

    a = sub.add_parser("evaluate")
    a.add_argument("--candidate", required=True)
    a.add_argument("--split", required=True, choices=("dev", "val", "final"))
    a.add_argument("--authorize-final", action="store_true")
    a.add_argument("--bench-version", help="default: latest registered for the track")

    a = sub.add_parser("adjudicate")
    a.add_argument("--track", required=True)

    a = sub.add_parser("status")
    a.add_argument("--json", action="store_true")

    sub.add_parser("verify", help="recompute and compare all recorded hashes")

    lk = sub.add_parser("lock").add_subparsers(dest="sub", required=True)
    a = lk.add_parser("acquire")
    a.add_argument("name")
    a.add_argument("--owner", required=True)
    a.add_argument("--ttl", type=float, required=True, help="minutes")
    a = lk.add_parser("release")
    a.add_argument("name")
    a.add_argument("--owner", required=True)

    a = sub.add_parser("selftest", help="run SPEC section 8 in a temporary SBR_HOME")
    a.add_argument("--keep", action="store_true", help="keep the temporary folder")
    return ap


def dispatch(a):
    c = a.cmd
    if c == "init":
        return core.cmd_init()
    if c == "task":
        return {"add": lambda: core.cmd_task_add(a.file),
                "list": lambda: core.cmd_task_list(a.status, a.track),
                "show": lambda: core.cmd_task_show(a.id),
                "set": lambda: core.cmd_task_set(a.id, a.status, a.reason)}[a.sub]()
    if c == "next":
        return core.cmd_next(a.n, a.track)
    if c == "claim":
        return core.cmd_claim(a.id, a.owner)
    if c == "release":
        return core.cmd_release(a.id)
    if c == "bench":
        return core.cmd_bench_register(a.track, a.version)
    if c == "seal":
        return core.cmd_seal(a.src, a.out)
    if c == "protocol":
        return core.cmd_protocol_freeze(a.track) if a.sub == "freeze" else core.cmd_protocol_amend(a.track, a.reason)
    if c == "harness":
        return core.cmd_harness_freeze(a.reason)
    if c == "submit":
        return core.cmd_submit(a.task, a.dir)
    if c == "evaluate":
        return core.cmd_evaluate(a.candidate, a.split, a.authorize_final, a.bench_version)
    if c == "adjudicate":
        return core.cmd_adjudicate(a.track)
    if c == "status":
        return core.cmd_status(a.json)
    if c == "verify":
        return core.cmd_verify()
    if c == "lock":
        return core.cmd_lock_acquire(a.name, a.owner, a.ttl) if a.sub == "acquire" \
            else core.cmd_lock_release(a.name, a.owner)
    if c == "selftest":
        from .selftest import run_selftest
        return run_selftest(keep=a.keep)
    raise SbrError(f"unknown command {c}")


def main(argv=None):
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    a = build_parser().parse_args(argv)
    try:
        return dispatch(a)
    except SbrError as e:
        print(f"REFUSED: {e}", file=sys.stderr, flush=True)
        return e.code
