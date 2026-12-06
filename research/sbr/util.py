"""Shared helpers: places, hashing, ledger, file handling."""
import hashlib
import json
import os
import re
import shutil
import stat
import time
from datetime import datetime, timezone
from pathlib import Path

PKG_DIR = Path(__file__).resolve().parent
RESEARCH_DIR = PKG_DIR.parent
DEFAULT_HOME = r"E:\sensorbio\research"
SEED = 20261205
N_BOOT = 2000
SUBDIRS = ("registry", "datasets", "benchmarks", "work", "frozen", "results", "logs", "tmp")
TASK_STATUSES = ("queued", "claimed", "submitted", "evaluated", "promoted", "held",
                 "rejected", "needs_correction", "frozen", "failed")
TASK_KINDS = ("infrastructure", "benchmark", "implementation", "verification", "research")
SPLITS = ("dev", "val", "final")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$")
TRACK_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")


class SbrError(Exception):
    """A refusal or a usage error. code: 2 refused/invalid, 3 lock busy."""

    def __init__(self, msg, code=2):
        super().__init__(msg)
        self.code = code


def home():
    return Path(os.environ.get("SBR_HOME") or DEFAULT_HOME)


def protocol_dir():
    return Path(os.environ.get("SBR_PROTOCOL_DIR") or (RESEARCH_DIR / "protocol"))


def protocol_path(track):
    return protocol_dir() / f"{track}.json"


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def epoch_iso(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat(timespec="seconds")


def check_id(s, what="id"):
    if not isinstance(s, str) or not ID_RE.match(s):
        raise SbrError(f"invalid {what}: {s!r} (letters, digits, _ . - only)")
    return s


def check_track(s):
    if not isinstance(s, str) or not TRACK_RE.match(s):
        raise SbrError(f"invalid track name: {s!r}")
    return s


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def list_tree(root, suffix=None):
    """Sorted (relative posix path, Path) for every file under root.
    Skips __pycache__ and .pyc; refuses links (they could point outside)."""
    root = Path(root)
    out = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d != "__pycache__")
        for d in dirnames:
            p = Path(dirpath) / d
            if p.is_symlink() or p.is_junction():
                raise SbrError(f"links are not allowed: {p}")
        for fn in filenames:
            if fn.endswith(".pyc"):
                continue
            p = Path(dirpath) / fn
            if p.is_symlink():
                raise SbrError(f"links are not allowed: {p}")
            if suffix and not fn.endswith(suffix):
                continue
            out.append((p.relative_to(root).as_posix(), p))
    out.sort()
    return out


def tree_sha256(root, suffix=None):
    h = hashlib.sha256()
    for rel, p in list_tree(root, suffix):
        h.update(f"{rel}\0{sha256_file(p)}\n".encode("utf-8"))
    return h.hexdigest()


def harness_sha256():
    """sha256 over every sbr/**/*.py of the code that is running."""
    return tree_sha256(PKG_DIR, ".py")


def _make_writable_and_retry(func, path, exc):
    try:
        os.chmod(path, stat.S_IREAD | stat.S_IWRITE)
        func(path)
    except FileNotFoundError:
        pass


def rmtree_force(path, attempts=6):
    """Delete a folder even when files are read-only; retry briefly for Windows file locks."""
    path = Path(path)
    for i in range(attempts):
        if not path.exists():
            return
        try:
            shutil.rmtree(path, onexc=_make_writable_and_retry)
            return
        except OSError:
            if i == attempts - 1:
                raise
            time.sleep(0.5)


def set_readonly(root, readonly=True):
    root = Path(root)
    mode = stat.S_IREAD if readonly else (stat.S_IREAD | stat.S_IWRITE)
    if root.is_file():
        os.chmod(root, mode)
        return
    for dirpath, _dirs, files in os.walk(root):
        for fn in files:
            os.chmod(Path(dirpath) / fn, mode)


def is_readonly(path):
    return not (os.stat(path).st_mode & stat.S_IWRITE)


def read_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path, obj):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + f".{os.getpid()}.tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, indent=2, sort_keys=True, default=str)
        f.write("\n")
    os.replace(tmp, path)


def ledger(event, **details):
    """Append one line to the append-only ledger."""
    path = home() / "registry" / "ledger.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    line = json.dumps({"ts": now_iso(), "event": event, **details}, sort_keys=True, default=str)
    with open(path, "a", encoding="utf-8", newline="\n") as f:
        f.write(line + "\n")
        f.flush()
        os.fsync(f.fileno())
