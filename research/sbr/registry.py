"""SQLite registry: schema, transactions, tasks, locks."""
import json
import sqlite3
import time
from contextlib import contextmanager

import psutil

from .util import SbrError, home, now_iso, epoch_iso, ledger

SCHEMA = """
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, track TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0, corrections_used INTEGER NOT NULL DEFAULT 0,
  max_corrections INTEGER NOT NULL DEFAULT 1, owner TEXT, prev_status TEXT,
  data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL, track TEXT NOT NULL, tree_sha256 TEXT NOT NULL,
  entry TEXT NOT NULL, python TEXT NOT NULL, uses TEXT NOT NULL, created_at TEXT NOT NULL,
  status TEXT NOT NULL, info TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, candidate_id TEXT NOT NULL, task_id TEXT NOT NULL,
  split TEXT NOT NULL, benchmark_version TEXT, benchmark_sha256 TEXT, harness_sha256 TEXT,
  protocol_sha256 TEXT, metrics TEXT, wall_seconds REAL, peak_rss_mb REAL, exit TEXT,
  started_at TEXT NOT NULL, finished_at TEXT, detail TEXT, pid INTEGER, pid_ctime REAL);
CREATE TABLE IF NOT EXISTS benchmarks (
  track TEXT NOT NULL, version TEXT NOT NULL, manifest_sha256 TEXT NOT NULL,
  registered_at TEXT NOT NULL, PRIMARY KEY (track, version));
CREATE TABLE IF NOT EXISTS protocol_hashes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, track TEXT NOT NULL, sha256 TEXT NOT NULL,
  action TEXT NOT NULL, reason TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS harness_freezes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sha256 TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS locks (
  name TEXT PRIMARY KEY, owner TEXT NOT NULL, acquired_at REAL NOT NULL, expires_at REAL NOT NULL,
  pid INTEGER, pid_ctime REAL);
"""


def db_path():
    return home() / "registry" / "sbr.sqlite"


def connect(create=False):
    p = db_path()
    if not create and not p.exists():
        raise SbrError(f"no registry at {p}; run 'python -m sbr init' (SBR_HOME={home()})")
    p.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(p), timeout=60, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=60000")
    if create:
        conn.executescript(SCHEMA)
    return conn


@contextmanager
def tx(conn):
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield conn
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise


# ---------------------------------------------------------------- tasks

def get_task(conn, task_id):
    r = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
    if r is None:
        return None
    d = json.loads(r["data"])
    d.update(status=r["status"], corrections_used=r["corrections_used"],
             max_corrections=r["max_corrections"], priority=r["priority"])
    d["_owner"] = r["owner"]
    d["_updated_at"] = r["updated_at"]
    return d


def require_task(conn, task_id):
    t = get_task(conn, task_id)
    if t is None:
        raise SbrError(f"no task {task_id!r}")
    return t


def set_task_status(conn, task_id, status, reason, **extra_cols):
    old = conn.execute("SELECT status FROM tasks WHERE id=?", (task_id,)).fetchone()
    cols = {"status": status, "updated_at": now_iso(), **extra_cols}
    sets = ", ".join(f"{k}=?" for k in cols)
    conn.execute(f"UPDATE tasks SET {sets} WHERE id=?", (*cols.values(), task_id))
    ledger("task_status", task=task_id, old=old["status"] if old else None, new=status,
           reason=reason, **{k: v for k, v in extra_cols.items() if k != "updated_at"})


def get_candidate(conn, cid):
    r = conn.execute("SELECT * FROM candidates WHERE id=?", (cid,)).fetchone()
    if r is None:
        raise SbrError(f"no candidate {cid!r}")
    return r


def set_candidate_status(conn, cid, status, reason):
    old = conn.execute("SELECT status FROM candidates WHERE id=?", (cid,)).fetchone()
    conn.execute("UPDATE candidates SET status=? WHERE id=?", (status, cid))
    ledger("candidate_status", candidate=cid, old=old["status"] if old else None, new=status,
           reason=reason)


# ---------------------------------------------------------------- locks

def pid_alive(pid, ctime):
    """True / False, or None when the lock has no process attached."""
    if not pid:
        return None
    try:
        p = psutil.Process(pid)
        if ctime and abs(p.create_time() - ctime) > 1.0:
            return False
        return p.status() != psutil.STATUS_ZOMBIE
    except psutil.NoSuchProcess:
        return False
    except psutil.AccessDenied:
        return True


def lock_is_stale(row):
    if time.time() > row["expires_at"]:
        return True
    return pid_alive(row["pid"], row["pid_ctime"]) is False


def lock_info(row):
    return {"name": row["name"], "owner": row["owner"], "acquired_at": epoch_iso(row["acquired_at"]),
            "expires_at": epoch_iso(row["expires_at"]), "pid": row["pid"], "stale": lock_is_stale(row)}


def _same_holder(row, owner, pid):
    """Re-entrant only for the same owner AND the same process (or both without a process):
    two harness processes using the same owner string are two different holders."""
    return row["owner"] == owner and (row["pid"] or None) == (pid or None)


def acquire_lock(conn, name, owner, ttl_seconds, pid=None):
    ctime = psutil.Process(pid).create_time() if pid else None
    with tx(conn):
        r = conn.execute("SELECT * FROM locks WHERE name=?", (name,)).fetchone()
        if r is not None:
            stale = lock_is_stale(r)
            if not stale and not _same_holder(r, owner, pid):
                raise SbrError(f"lock '{name}' is held by {r['owner']} until "
                               f"{epoch_iso(r['expires_at'])}", code=3)
            if stale:
                ledger("lock_expired", name=name, owner=r["owner"], pid=r["pid"])
        t = time.time()
        conn.execute("INSERT OR REPLACE INTO locks (name, owner, acquired_at, expires_at, pid, pid_ctime) "
                     "VALUES (?,?,?,?,?,?)", (name, owner, t, t + ttl_seconds, pid, ctime))
    ledger("lock_acquire", name=name, owner=owner, ttl_seconds=ttl_seconds, pid=pid)


def extend_lock(conn, name, owner, ttl_seconds, pid=None):
    """Push a held lock's expiry to at least now + ttl (used before every candidate run, so a lock
    always outlasts the runs a track's checks need). False if the lock is no longer ours."""
    with tx(conn):
        r = conn.execute("SELECT * FROM locks WHERE name=?", (name,)).fetchone()
        if r is None or not _same_holder(r, owner, pid):
            return False
        new = max(r["expires_at"], time.time() + ttl_seconds)
        conn.execute("UPDATE locks SET expires_at=? WHERE name=?", (new, name))
    return True


def release_lock(conn, name, owner, pid=None):
    with tx(conn):
        r = conn.execute("SELECT * FROM locks WHERE name=?", (name,)).fetchone()
        if r is None:
            return False
        holder_ok = r["owner"] == owner and (pid is None or not r["pid"] or r["pid"] == pid)
        if not holder_ok and not lock_is_stale(r):
            raise SbrError(f"lock '{name}' is held by {r['owner']} (pid {r['pid']}), not {owner}")
        conn.execute("DELETE FROM locks WHERE name=?", (name,))
    ledger("lock_release", name=name, owner=owner)
    return True
