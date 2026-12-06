"""Read boundaries for candidate processes (Windows mandatory integrity labels).

Candidates run at Low integrity. Folders they must not read get the label
'Medium, no-write-up, no-read-up' on every folder and file (folders also pass it on to
whatever is created in them later). The places a candidate may read get an explicit,
inheritance-blocked 'Medium, no-write-up' label for the length of the run; its out and scratch
folders are labelled Low (writable). Labels only affect processes below Medium integrity:
normal programs, owners and existing permissions are untouched.

Setting a label needs WRITE_OWNER. Where inherited permissions give only Modify (as on E:\\), the
harness first adds an inheritable WRITE_OWNER grant for the current user on the top folder
(it never removes or replaces a permission and never changes an owner).

Files with more than one hard link are left alone: they are package files shared with the
uv cache and the venvs (labelling them would label the venv's copy too). Folders holding a
pyvenv.cfg (virtual environments) are skipped for the same reason.

Leases (concurrent harness processes, any SBR_HOME). A harness process that makes a folder readable or writable
for a running candidate first takes a lease on it: a file in the shared lease folder (LEASE_DIR, protected like
every other place in the default home's tmp) naming the folder, the process id and its start time. A no-read-up
pass (protect_all, label_tree with PROTECT_DIR) skips every folder or file that lies in a live lease, so no
pass from any process can revoke what a running candidate needs. A lease whose process is gone is stale: the
next pass deletes it and protects the folder (a crashed run does not leave its frozen folder readable).
Passes check the leases and label under one exclusive file lock, a directory (or 256 files) at a time, and a
lease is written under the same lock, so a lease can never appear between a pass's check and its labelling.

Run lock (run_lock). The places the no_state check watches (LocalLow, AppDataLow, ...) are shared by every
candidate run under this Windows user, whatever its SBR_HOME. So every candidate run on this machine takes one
exclusive LockFileEx lock (LEASE_DIR\\run.lock) for its state snapshot, the run and the snapshot and clean-up
after it: no two candidate processes started by sbr ever overlap. The kernel drops the lock when its holder dies.
Lock order: eval lock (registry, per home) -> run lock -> label lock. The label lock is only ever held for short
steps inside this module, which never wait for the run lock; nothing waits for an eval lock while holding the run
lock.
"""
import hashlib
import json
import os
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from pathlib import Path

from .util import DEFAULT_HOME, SbrError, home

PROTECT_DIR = "S:(ML;OICI;NWNR;;;ME)"
PROTECT_FILE = "S:(ML;;NWNR;;;ME)"
READ_DIR = "S:P(ML;OICI;NW;;;ME)"
READ_FILE = "S:P(ML;;NW;;;ME)"
LOW_DIR = "S:P(ML;OICI;NW;;;LW)"

# fixed places outside SBR_HOME (SPEC 7a)
EXTERNAL = (r"E:\sensorbio\data", r"E:\sensorbio\raw", r"E:\sensorbio\out",
            r"C:\Users\DarkerCyan\sensorbio", r"C:\Users\DarkerCyan\.sbr_director")
HOME_PARTS = ("datasets", "work", "registry", "results", "logs", "tmp", "frozen")

_K = {}


def _api():
    if not _K:
        import ctypes
        from ctypes import wintypes as wt
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        adv = ctypes.WinDLL("advapi32", use_last_error=True)
        k32.CreateFileW.restype = wt.HANDLE
        k32.CreateFileW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.DWORD, ctypes.c_void_p, wt.DWORD, wt.DWORD,
                                    wt.HANDLE]
        k32.CloseHandle.argtypes = [wt.HANDLE]
        k32.LocalFree.argtypes = [ctypes.c_void_p]
        adv.ConvertStringSecurityDescriptorToSecurityDescriptorW.argtypes = [
            wt.LPCWSTR, wt.DWORD, ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p]
        adv.SetKernelObjectSecurity.argtypes = [wt.HANDLE, wt.DWORD, ctypes.c_void_p]
        adv.GetKernelObjectSecurity.argtypes = [wt.HANDLE, wt.DWORD, ctypes.c_void_p, wt.DWORD,
                                                ctypes.POINTER(wt.DWORD)]
        adv.ConvertSecurityDescriptorToStringSecurityDescriptorW.argtypes = [
            ctypes.c_void_p, wt.DWORD, wt.DWORD, ctypes.POINTER(wt.LPWSTR), ctypes.c_void_p]
        _K.update(c=ctypes, wt=wt, k32=k32, adv=adv, sd={})
    return _K


def _sd(sddl):
    a = _api()
    if sddl not in a["sd"]:
        p = a["c"].c_void_p()
        if not a["adv"].ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, 1, a["c"].byref(p), None):
            raise SbrError(f"bad label {sddl}")
        a["sd"][sddl] = p  # kept for the life of the process
    return a["sd"][sddl]


INVALID = -1


def _open(path, access):
    a = _api()
    # FILE_SHARE_READ|WRITE|DELETE, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT
    h = a["k32"].CreateFileW(str(path), access, 7, None, 3, 0x02000000 | 0x00200000, None)
    if h is None or h == a["wt"].HANDLE(INVALID).value:
        return None, a["c"].get_last_error()
    return h, 0


def set_label(path, sddl):
    """Label one object (no propagation). Returns 0 or a Windows error code."""
    a = _api()
    h, err = _open(path, 0x00080000 | 0x00020000)  # WRITE_OWNER | READ_CONTROL
    if h is None:
        return err
    try:
        if not a["adv"].SetKernelObjectSecurity(h, 0x10, _sd(sddl)):  # LABEL_SECURITY_INFORMATION
            return a["c"].get_last_error() or 1
        return 0
    finally:
        a["k32"].CloseHandle(h)


def get_label(path):
    """The label part of path's security descriptor as SDDL ('' when none)."""
    a = _api()
    c, wt = a["c"], a["wt"]
    h, err = _open(path, 0x00020000)
    if h is None:
        return f"<error {err}>"
    try:
        need = wt.DWORD()
        a["adv"].GetKernelObjectSecurity(h, 0x10, None, 0, c.byref(need))
        buf = c.create_string_buffer(need.value or 64)
        if not a["adv"].GetKernelObjectSecurity(h, 0x10, buf, len(buf), c.byref(need)):
            return f"<error {c.get_last_error()}>"
        s = wt.LPWSTR()
        if not a["adv"].ConvertSecurityDescriptorToStringSecurityDescriptorW(buf, 1, 0x10, c.byref(s), None):
            return f"<error {c.get_last_error()}>"
        v = s.value
        a["k32"].LocalFree(s)
        return v
    finally:
        a["k32"].CloseHandle(h)


_SID = []


def user_sid():
    if not _SID:
        r = subprocess.run(["whoami", "/user", "/fo", "csv", "/nh"], capture_output=True, text=True)
        _SID.append(r.stdout.strip().split(",")[-1].strip('"') if r.returncode == 0 else "")
    return _SID[0]


def _grant_write_owner(path, inherit):
    sid = user_sid()
    if sid.startswith("S-1-"):
        subprocess.run(["icacls", str(path), "/grant", f"*{sid}:{'(OI)(CI)' if inherit else ''}(WO)"],
                       capture_output=True)


# ---------------------------------------------------------------- leases (see module docstring)

FILE_CHUNK = 256


def lease_dir():
    """One lease folder for every SBR_HOME on this machine: inside the default home's tmp when it exists."""
    base = Path(DEFAULT_HOME) / "tmp" if Path(DEFAULT_HOME).is_dir() else home() / "tmp"
    return base / "label-leases"


def _key(path):
    return hashlib.sha1(os.path.normcase(os.path.abspath(str(path))).encode("utf-8")).hexdigest()


def _chain(path):
    """Keys of path and of every folder above it."""
    p = os.path.normcase(os.path.abspath(str(path)))
    keys = []
    while True:
        keys.append(hashlib.sha1(p.encode("utf-8")).hexdigest())
        parent = os.path.dirname(p)
        if parent == p:
            return keys
        p = parent


_LOCK = {"fh": None, "depth": 0, "tl": threading.RLock()}
_HELD = {}  # key -> lease file, for leases this process holds
_PROC = []


def _me():
    if not _PROC:
        import psutil
        _PROC.append((os.getpid(), psutil.Process().create_time()))
    return _PROC[0]


def _ensure_lease_dir():
    d = lease_dir()
    if not d.is_dir():
        d.mkdir(parents=True, exist_ok=True)
        set_label(d, PROTECT_DIR)  # candidates cannot list, read or lock anything in it
    return d


@contextmanager
def _locked():
    """Exclusive lock shared by every harness process (LockFileEx on LEASE_DIR\\lock; reentrant per process)."""
    if os.name != "nt":
        yield
        return
    with _LOCK["tl"]:
        if _LOCK["depth"] == 0:
            a = _api()
            c, wt = a["c"], a["wt"]
            if _LOCK["fh"] is None:
                f = open(_ensure_lease_dir() / "lock", "a+b")
                import msvcrt

                class OVL(c.Structure):
                    _fields_ = [("Internal", c.c_void_p), ("InternalHigh", c.c_void_p), ("Offset", wt.DWORD),
                                ("OffsetHigh", wt.DWORD), ("hEvent", wt.HANDLE)]
                a["k32"].LockFileEx.argtypes = [wt.HANDLE, wt.DWORD, wt.DWORD, wt.DWORD, wt.DWORD, c.c_void_p]
                a["k32"].UnlockFileEx.argtypes = [wt.HANDLE, wt.DWORD, wt.DWORD, wt.DWORD, c.c_void_p]
                _LOCK.update(fh=f, h=msvcrt.get_osfhandle(f.fileno()), ovl=OVL())
            if not a["k32"].LockFileEx(_LOCK["h"], 2, 0, 1, 0, c.byref(_LOCK["ovl"])):  # EXCLUSIVE, blocking
                raise SbrError(f"cannot take the label lock (error {c.get_last_error()})")
        _LOCK["depth"] += 1
        try:
            yield
        finally:
            _LOCK["depth"] -= 1
            if _LOCK["depth"] == 0:
                a = _api()
                a["k32"].UnlockFileEx(_LOCK["h"], 0, 1, 0, a["c"].byref(_LOCK["ovl"]))


_RUN = {"fh": None, "depth": 0, "tl": threading.RLock()}
RUN_WAIT_NOTE = (10.0, 60.0)  # say so on stderr after 10 s of waiting, then every 60 s
RUN_WAIT_BEAT = 30.0  # call on_wait (the eval lock's heartbeat) this often while waiting


@contextmanager
def run_lock(on_wait=None):
    """Machine-wide exclusive lock around one candidate run (see module docstring). Reentrant per process;
    threads of one process also exclude each other. on_wait() is called every RUN_WAIT_BEAT seconds of waiting."""
    if os.name != "nt":
        yield
        return
    t0 = time.monotonic()
    nxt = {"note": t0 + RUN_WAIT_NOTE[0], "beat": t0 + RUN_WAIT_BEAT}

    def waiting():
        now = time.monotonic()
        if now >= nxt["note"]:
            nxt["note"] = now + RUN_WAIT_NOTE[1]
            print(f"sbr: waited {now - t0:.0f} s for the machine-wide candidate-run lock ({lease_dir() / 'run.lock'}); "
                  f"another candidate run on this machine is in progress (the wait does not count against the "
                  f"time limit)", file=sys.stderr, flush=True)
        if now >= nxt["beat"]:
            nxt["beat"] = now + RUN_WAIT_BEAT
            if on_wait:
                on_wait()

    while not _RUN["tl"].acquire(timeout=0.25):
        waiting()
    try:
        if _RUN["depth"] == 0:
            a = _api()
            c, wt = a["c"], a["wt"]
            if _RUN["fh"] is None:
                import msvcrt

                class OVL(c.Structure):
                    _fields_ = [("Internal", c.c_void_p), ("InternalHigh", c.c_void_p), ("Offset", wt.DWORD),
                                ("OffsetHigh", wt.DWORD), ("hEvent", wt.HANDLE)]
                a["k32"].LockFileEx.argtypes = [wt.HANDLE, wt.DWORD, wt.DWORD, wt.DWORD, wt.DWORD, c.c_void_p]
                a["k32"].UnlockFileEx.argtypes = [wt.HANDLE, wt.DWORD, wt.DWORD, wt.DWORD, c.c_void_p]
                f = open(_ensure_lease_dir() / "run.lock", "a+b")
                _RUN.update(fh=f, h=msvcrt.get_osfhandle(f.fileno()), ovl=OVL())
            # EXCLUSIVE | FAIL_IMMEDIATELY, polled, so that waiting can heartbeat and report
            while not a["k32"].LockFileEx(_RUN["h"], 3, 0, 1, 0, c.byref(_RUN["ovl"])):
                err = c.get_last_error()
                if err != 33:  # ERROR_LOCK_VIOLATION: someone else holds it
                    raise SbrError(f"cannot take the candidate-run lock (error {err})")
                time.sleep(0.25)
                waiting()
        _RUN["depth"] += 1
        try:
            yield
        finally:
            _RUN["depth"] -= 1
            if _RUN["depth"] == 0:
                a = _api()
                a["k32"].UnlockFileEx(_RUN["h"], 0, 1, 0, a["c"].byref(_RUN["ovl"]))
    finally:
        _RUN["tl"].release()


def _alive(lease_file):
    try:
        d = json.loads(Path(lease_file).read_text(encoding="utf-8"))
        import psutil
        return abs(psutil.Process(int(d["pid"])).create_time() - float(d["ctime"])) < 0.5
    except (OSError, ValueError, KeyError, TypeError):
        return False
    except Exception:  # psutil.NoSuchProcess, AccessDenied: a lease we cannot confirm is not live
        return False


def lease(path):
    """Before making path readable or writable for a candidate: no-read-up passes leave it alone while this
    process lives (or until release)."""
    if os.name != "nt":
        return
    pid, ct = _me()
    k = _key(path)
    d = _ensure_lease_dir()
    f = d / f"{k}.{pid}.json"
    with _locked():
        tmp = d / f"{k}.{pid}.tmp"
        tmp.write_text(json.dumps({"path": str(path), "pid": pid, "ctime": ct}), encoding="utf-8")
        os.replace(tmp, f)
    if not _HELD and not _PROC[1:]:
        import atexit
        atexit.register(release)
        _PROC.append("atexit")
    _HELD[k] = f


def release(path=None):
    """Give up this process's lease on path (all of them when path is None). Call only once the candidate's
    processes are gone; the caller then labels the folder no-read-up again (or a later pass does)."""
    for k in ([_key(path)] if path is not None else list(_HELD)):
        f = _HELD.pop(k, None)
        if f is not None:
            try:
                os.remove(f)
            except OSError:
                pass


def _live_leases(seen_alive=None):
    """{key} of live leases; stale lease files are deleted. Call under _locked(). seen_alive: names already
    found live during this pass (counting a lease as live a little too long only protects a candidate more)."""
    d = lease_dir()
    seen_alive = seen_alive if seen_alive is not None else set()
    try:
        names = os.listdir(d)
    except OSError:
        return set()
    live = set()
    for n in names:
        if not n.endswith(".json"):
            continue
        k = n.split(".", 1)[0]
        if k in live:
            continue
        if n in seen_alive or _alive(d / n):
            seen_alive.add(n)
            live.add(k)
        else:
            try:
                os.remove(d / n)
            except OSError:
                pass
    return live


class _Guard:
    """While a no-read-up pass works on one folder: the lock is held and the live leases are known."""

    def __init__(self, active):
        self.active = active and os.name == "nt"
        self.live = set()
        self.seen = set()

    @contextmanager
    def step(self):
        if not self.active:
            yield self
            return
        with _locked():
            self.live = _live_leases(self.seen)
            yield self

    def leased(self, path, chain=None):
        if not self.active or not self.live:
            return False
        return any(k in self.live for k in (chain if chain is not None else _chain(path)))


def label_tree(root, dir_sddl, file_sddl, skip_venvs=True, stats=None):
    """Label root and everything below it, object by object (no reliance on propagation).
    Links and junctions are labelled themselves but not followed. Returns stats.
    A no-read-up pass (dir_sddl == PROTECT_DIR) leaves alone everything under a live lease."""
    st = stats if stats is not None else {"labelled": 0, "failed": [], "skipped_hardlinks": 0, "skipped_venvs": []}
    st.setdefault("skipped_leased", [])
    g = _Guard(dir_sddl == PROTECT_DIR)
    root = Path(root)
    if not root.exists():
        return st
    if root.is_file():
        with g.step():
            if g.leased(root):
                st["skipped_leased"].append(str(root))
            else:
                _label_one(root, file_sddl, st, True)
        return st
    granted = False
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        dp = Path(dirpath)
        if skip_venvs and (dp / "pyvenv.cfg").is_file():
            st["skipped_venvs"].append(str(dp))
            dirnames[:] = []
            continue
        chain = _chain(dp) if g.active else None
        with g.step():
            if g.leased(dp, chain):
                st["skipped_leased"].append(str(dp))
                dirnames[:] = []
                continue
            if not _label_one(dp, dir_sddl, st, True) and not granted:
                # inherited Modify without WRITE_OWNER: add an inheritable WRITE_OWNER grant once, retry
                _grant_write_owner(root, True)
                granted = True
                st["failed"].pop()
                _label_one(dp, dir_sddl, st, True)
            for d in list(dirnames):
                p = dp / d
                if p.is_symlink() or p.is_junction():
                    if not g.leased(p, [_key(p)] + (chain or [])):
                        _label_one(p, dir_sddl, st, True)
                    dirnames.remove(d)
        for i in range(0, len(filenames), FILE_CHUNK):
            with g.step():
                if g.leased(dp, chain):  # a lease taken since this folder was labelled
                    st["skipped_leased"].append(str(dp))
                    dirnames[:] = []
                    break
                for fn in filenames[i:i + FILE_CHUNK]:
                    p = dp / fn
                    if g.live and _key(p) in g.live:
                        continue
                    try:
                        if os.lstat(p).st_nlink > 1:
                            st["skipped_hardlinks"] += 1
                            continue
                    except OSError:
                        continue
                    _label_one(p, file_sddl, st, True)
    return st


def _label_one(p, sddl, st, retry):
    err = set_label(p, sddl)
    if err == 5 and retry:  # access denied: owner may add WRITE_OWNER for itself on this one object
        _grant_write_owner(p, False)
        err = set_label(p, sddl)
    if err in (2, 3):  # vanished meanwhile
        return True
    if err:
        st["failed"].append(f"{p} (error {err})")
        return False
    st["labelled"] += 1
    return True


def protected_roots(include_external=None):
    """Every place a candidate must not read (SPEC 7a), for this SBR_HOME and the default one."""
    homes = [home()]
    if Path(DEFAULT_HOME).resolve() != home().resolve():
        homes.append(Path(DEFAULT_HOME))
    if include_external is None:
        include_external = not os.environ.get("SBR_PROTECT_HOME_ONLY") or home().resolve() == Path(DEFAULT_HOME).resolve()
    roots = []
    for i, h in enumerate(homes):
        if i > 0 and not include_external:
            break
        roots += [h / p for p in HOME_PARTS]
        b = h / "benchmarks"
        if b.is_dir():
            for track in sorted(b.iterdir()):
                if track.is_dir():
                    for sub in ("tools", "private"):
                        if (track / sub).exists():
                            roots.append(track / sub)
                    for ver in sorted(track.iterdir()):
                        for sub in ("tools", "private"):
                            if ver.is_dir() and (ver / sub).exists():
                                roots.append(ver / sub)
    if include_external:
        roots += [Path(p) for p in EXTERNAL]
    kf = os.environ.get("SBR_KEY_FILE")
    if kf:
        roots.append(Path(kf).parent)
    out, seen = [], set()
    for r in roots:
        k = str(r).lower()
        if k not in seen and r.exists():
            seen.add(k)
            out.append(r)
    return out


def protect_all(include_external=None):
    """Apply no-read-up labels to every protected place. Returns a summary dict."""
    if os.name != "nt":
        return {"roots": [], "labelled": 0, "failed": [], "note": "not Windows: no labels"}
    st = {"labelled": 0, "failed": [], "skipped_hardlinks": 0, "skipped_venvs": []}
    roots = protected_roots(include_external)
    for r in roots:
        label_tree(r, PROTECT_DIR, PROTECT_FILE, stats=st)
    st["roots"] = [str(r) for r in roots]
    return st


def make_readable(path):
    """Explicit, inheritance-blocked Medium no-write-up label on path and everything below it:
    readable (not writable) by Low-integrity candidates even inside a protected folder."""
    if os.name != "nt":
        return {"labelled": 0, "failed": []}
    st = label_tree(path, READ_DIR, READ_FILE, skip_venvs=False)
    if st["failed"]:
        raise SbrError(f"cannot make {path} readable for the candidate: {st['failed'][:3]}")
    return st


def make_low(path):
    """Low label (writable by candidates) on a folder the harness just created."""
    if os.name != "nt":
        return
    err = set_label(path, LOW_DIR)
    if err == 5:
        _grant_write_owner(path, False)
        err = set_label(path, LOW_DIR)
    if err:
        raise SbrError(f"cannot set the integrity label of {path}: error {err}")
