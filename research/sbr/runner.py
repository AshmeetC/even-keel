"""Running candidates (time limit, whole-tree kill, peak RSS) and sealing splits."""
import io
import json
import os
import secrets
import shutil
import subprocess
import sys
import tarfile
import time
from dataclasses import dataclass, field
from pathlib import Path

import psutil

from . import protect
from .util import SbrError, rmtree_force, set_readonly

# ---------------------------------------------------------------- Windows job object
# Every candidate process tree is put in a job that is killed when the harness
# closes the handle or dies, so no grandchild survives the harness.


def _make_job(proc):
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateJobObjectW.restype = wintypes.HANDLE
        k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p]
        k32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]

        class Basic(ctypes.Structure):
            _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64), ("PerJobUserTimeLimit", ctypes.c_int64),
                        ("LimitFlags", wintypes.DWORD), ("MinimumWorkingSetSize", ctypes.c_size_t),
                        ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", wintypes.DWORD),
                        ("Affinity", ctypes.c_size_t), ("PriorityClass", wintypes.DWORD),
                        ("SchedulingClass", wintypes.DWORD)]

        class IoCounters(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint64) for n in ("r", "w", "o", "rb", "wb", "ob")]

        class Extended(ctypes.Structure):
            _fields_ = [("BasicLimitInformation", Basic), ("IoInfo", IoCounters),
                        ("ProcessMemoryLimit", ctypes.c_size_t), ("JobMemoryLimit", ctypes.c_size_t),
                        ("PeakProcessMemoryUsed", ctypes.c_size_t), ("PeakJobMemoryUsed", ctypes.c_size_t)]

        job = k32.CreateJobObjectW(None, None)
        if not job:
            return None
        info = Extended()
        info.BasicLimitInformation.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info))
        if not k32.AssignProcessToJobObject(job, int(proc._handle)):
            k32.CloseHandle(job)
            return None
        return (k32, job)
    except Exception:
        return None


def _close_job(job):
    if job:
        k32, h = job
        k32.CloseHandle(h)


# ---------------------------------------------------------------- Windows low integrity
# Candidates run with a copy of the harness's token lowered to Low mandatory integrity.
# Windows then refuses them (whatever the code tries): reading the memory or environment of
# any normal (Medium) process, including the harness and whoever started it; writing any
# Medium file (registry, ledger, benchmarks, frozen copies); and reading the key file, which
# the harness labels "no read up". Only the run's scratch and out folders are labelled Low.

_W = {}


def _win():
    if not _W:
        import ctypes
        from ctypes import wintypes as wt

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        adv = ctypes.WinDLL("advapi32", use_last_error=True)

        class SidAttr(ctypes.Structure):
            _fields_ = [("Sid", ctypes.c_void_p), ("Attributes", wt.DWORD)]

        class StartupInfo(ctypes.Structure):
            _fields_ = [("cb", wt.DWORD), ("lpReserved", wt.LPWSTR), ("lpDesktop", wt.LPWSTR),
                        ("lpTitle", wt.LPWSTR)] + [(n, wt.DWORD) for n in (
                            "dwX", "dwY", "dwXSize", "dwYSize", "dwXCountChars", "dwYCountChars",
                            "dwFillAttribute", "dwFlags")] + [
                ("wShowWindow", wt.WORD), ("cbReserved2", wt.WORD), ("lpReserved2", ctypes.c_void_p),
                ("hStdInput", wt.HANDLE), ("hStdOutput", wt.HANDLE), ("hStdError", wt.HANDLE)]

        class StartupInfoEx(ctypes.Structure):
            _fields_ = [("StartupInfo", StartupInfo), ("lpAttributeList", ctypes.c_void_p)]

        class ProcInfo(ctypes.Structure):
            _fields_ = [("hProcess", wt.HANDLE), ("hThread", wt.HANDLE), ("dwProcessId", wt.DWORD),
                        ("dwThreadId", wt.DWORD)]

        k32.GetCurrentProcess.restype = wt.HANDLE
        k32.CloseHandle.argtypes = [wt.HANDLE]
        k32.LocalFree.argtypes = [ctypes.c_void_p]
        k32.ResumeThread.argtypes = [wt.HANDLE]
        k32.TerminateProcess.argtypes = [wt.HANDLE, wt.UINT]
        k32.WaitForSingleObject.argtypes = [wt.HANDLE, wt.DWORD]
        k32.WaitForSingleObject.restype = wt.DWORD
        k32.GetExitCodeProcess.argtypes = [wt.HANDLE, ctypes.POINTER(wt.DWORD)]
        k32.InitializeProcThreadAttributeList.argtypes = [ctypes.c_void_p, wt.DWORD, wt.DWORD,
                                                          ctypes.POINTER(ctypes.c_size_t)]
        k32.UpdateProcThreadAttribute.argtypes = [ctypes.c_void_p, wt.DWORD, ctypes.c_size_t, ctypes.c_void_p,
                                                  ctypes.c_size_t, ctypes.c_void_p, ctypes.c_void_p]
        k32.DeleteProcThreadAttributeList.argtypes = [ctypes.c_void_p]
        adv.OpenProcessToken.argtypes = [wt.HANDLE, wt.DWORD, ctypes.POINTER(wt.HANDLE)]
        adv.DuplicateTokenEx.argtypes = [wt.HANDLE, wt.DWORD, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                                         ctypes.POINTER(wt.HANDLE)]
        adv.ConvertStringSidToSidW.argtypes = [wt.LPCWSTR, ctypes.POINTER(ctypes.c_void_p)]
        adv.GetLengthSid.argtypes = [ctypes.c_void_p]
        adv.SetTokenInformation.argtypes = [wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD]
        adv.CreateProcessAsUserW.argtypes = [wt.HANDLE, wt.LPCWSTR, wt.LPWSTR, ctypes.c_void_p, ctypes.c_void_p,
                                             wt.BOOL, wt.DWORD, ctypes.c_void_p, wt.LPCWSTR, ctypes.c_void_p,
                                             ctypes.POINTER(ProcInfo)]
        adv.ConvertStringSecurityDescriptorToSecurityDescriptorW.argtypes = [
            wt.LPCWSTR, wt.DWORD, ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p]
        adv.GetSecurityDescriptorSacl.argtypes = [ctypes.c_void_p, ctypes.POINTER(wt.BOOL),
                                                  ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(wt.BOOL)]
        adv.SetNamedSecurityInfoW.argtypes = [wt.LPWSTR, ctypes.c_int, wt.DWORD, ctypes.c_void_p, ctypes.c_void_p,
                                              ctypes.c_void_p, ctypes.c_void_p]
        adv.SetNamedSecurityInfoW.restype = wt.DWORD
        _W.update(ctypes=ctypes, wt=wt, k32=k32, adv=adv, SidAttr=SidAttr, StartupInfo=StartupInfo,
                  StartupInfoEx=StartupInfoEx, ProcInfo=ProcInfo)
    return _W


def _winerr(what):
    import ctypes
    return SbrError(f"{what} failed: {ctypes.WinError(ctypes.get_last_error())}")


def set_integrity_label(path, sddl):
    """Set the mandatory-label part of path's security descriptor from an SDDL 'S:(ML;...)' string.
    Setting a label needs WRITE_OWNER; where inherited permissions lack it (Modify, as on E:\\), the owner
    (who always holds WRITE_DAC) first grants itself WRITE_OWNER on that one file or folder."""
    try:
        _set_label(path, sddl)
    except SbrError:
        sid = _user_sid()
        if not sid.startswith("S-1-"):
            raise
        subprocess.run(["icacls", str(path), "/grant", f"*{sid}:(WO)"], capture_output=True)
        _set_label(path, sddl)


_SID = []


def _user_sid():
    if not _SID:
        r = subprocess.run(["whoami", "/user", "/fo", "csv", "/nh"], capture_output=True, text=True)
        _SID.append(r.stdout.strip().split(",")[-1].strip('"') if r.returncode == 0 else "")
    return _SID[0]


def _set_label(path, sddl):
    w = _win()
    c, wt, adv, k32 = w["ctypes"], w["wt"], w["adv"], w["k32"]
    sd = c.c_void_p()
    if not adv.ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl, 1, c.byref(sd), None):
        raise _winerr("ConvertStringSecurityDescriptorToSecurityDescriptorW")
    try:
        present, defaulted, sacl = wt.BOOL(), wt.BOOL(), c.c_void_p()
        if not adv.GetSecurityDescriptorSacl(sd, c.byref(present), c.byref(sacl), c.byref(defaulted)):
            raise _winerr("GetSecurityDescriptorSacl")
        # SE_FILE_OBJECT = 1, LABEL_SECURITY_INFORMATION = 0x10
        rc = adv.SetNamedSecurityInfoW(str(path), 1, 0x10, None, None, None, sacl)
        if rc:
            raise SbrError(f"cannot set the integrity label of {path}: {c.WinError(rc)}")
    finally:
        k32.LocalFree(sd)


def label_low(path):
    """Let Low-integrity candidate processes write in this folder (and what they create in it)."""
    if os.name == "nt":
        set_integrity_label(path, "S:(ML;OICI;NW;;;LW)")


def protect_key_file(path):
    """Medium label with no-read-up: Low-integrity candidate processes cannot read the key file."""
    if os.name != "nt":
        return
    try:
        set_integrity_label(path, "S:(ML;;NWNR;;;ME)")
    except SbrError as e:
        raise SbrError(f"cannot protect the key file named by SBR_KEY_FILE from candidate processes ({e}); "
                       "it must be a file you own on an NTFS drive")


def _low_token():
    w = _win()
    c, wt, adv, k32 = w["ctypes"], w["wt"], w["adv"], w["k32"]
    tok, new = wt.HANDLE(), wt.HANDLE()
    # TOKEN_ASSIGN_PRIMARY | TOKEN_DUPLICATE | TOKEN_QUERY | TOKEN_ADJUST_DEFAULT
    if not adv.OpenProcessToken(k32.GetCurrentProcess(), 0x1 | 0x2 | 0x8 | 0x80, c.byref(tok)):
        raise _winerr("OpenProcessToken")
    try:
        # MAXIMUM_ALLOWED, SecurityImpersonation, TokenPrimary
        if not adv.DuplicateTokenEx(tok, 0x02000000, None, 2, 1, c.byref(new)):
            raise _winerr("DuplicateTokenEx")
    finally:
        k32.CloseHandle(tok)
    sid = c.c_void_p()
    if not adv.ConvertStringSidToSidW("S-1-16-4096", c.byref(sid)):  # Low mandatory level
        k32.CloseHandle(new)
        raise _winerr("ConvertStringSidToSidW")
    try:
        tml = w["SidAttr"](sid, 0x20)  # SE_GROUP_INTEGRITY
        if not adv.SetTokenInformation(new, 25, c.byref(tml), c.sizeof(tml) + adv.GetLengthSid(sid)):
            k32.CloseHandle(new)
            raise _winerr("SetTokenInformation(TokenIntegrityLevel)")
    finally:
        k32.LocalFree(sid)
    return new


class LowIntegrityProcess:
    """The part of subprocess.Popen that run_process uses, for a process started at Low integrity,
    suspended until it is in the job object. Only the given std handles are inherited."""

    def __init__(self, cmd, cwd, env, stdin_h, stdout_h):
        w = _win()
        c, wt, adv, k32 = w["ctypes"], w["wt"], w["adv"], w["k32"]
        self._k32, self._c, self._wt = k32, c, wt
        self.returncode = None
        handles = [stdin_h, stdout_h]
        for h in handles:
            os.set_handle_inheritable(h, True)
        token = _low_token()
        try:
            size = c.c_size_t()
            k32.InitializeProcThreadAttributeList(None, 1, 0, c.byref(size))
            attr = c.create_string_buffer(size.value)
            if not k32.InitializeProcThreadAttributeList(attr, 1, 0, c.byref(size)):
                raise _winerr("InitializeProcThreadAttributeList")
            harr = (wt.HANDLE * len(handles))(*handles)
            try:
                # PROC_THREAD_ATTRIBUTE_HANDLE_LIST
                if not k32.UpdateProcThreadAttribute(attr, 0, 0x20002, harr, c.sizeof(harr), None, None):
                    raise _winerr("UpdateProcThreadAttribute")
                si = w["StartupInfoEx"]()
                si.StartupInfo.cb = c.sizeof(si)
                si.StartupInfo.dwFlags = 0x100  # STARTF_USESTDHANDLES
                si.StartupInfo.hStdInput = stdin_h
                si.StartupInfo.hStdOutput = stdout_h
                si.StartupInfo.hStdError = stdout_h
                si.lpAttributeList = c.cast(attr, c.c_void_p)
                block = "".join(f"{k}={v}\0" for k, v in sorted(env.items(), key=lambda kv: kv[0].upper())) + "\0"
                envbuf = c.create_unicode_buffer(block, len(block))
                cmdline = c.create_unicode_buffer(subprocess.list2cmdline(cmd))
                pi = w["ProcInfo"]()
                # CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | EXTENDED_STARTUPINFO_PRESENT
                flags = 0x4 | 0x400 | 0x80000
                if not adv.CreateProcessAsUserW(token, None, cmdline, None, None, True, flags, envbuf, str(cwd),
                                                c.byref(si), c.byref(pi)):
                    raise _winerr(f"starting the candidate at low integrity ({cmd[0]})")
            finally:
                k32.DeleteProcThreadAttributeList(attr)
        finally:
            k32.CloseHandle(token)
            for h in handles:
                os.set_handle_inheritable(h, False)
        self.pid = pi.dwProcessId
        self._handle = pi.hProcess
        self._thread = pi.hThread

    def start(self):
        self._k32.ResumeThread(self._thread)
        self._k32.CloseHandle(self._thread)
        self._thread = None

    def poll(self):
        if self.returncode is None and self._k32.WaitForSingleObject(self._handle, 0) == 0:
            code = self._wt.DWORD()
            self._k32.GetExitCodeProcess(self._handle, self._c.byref(code))
            self.returncode = code.value
        return self.returncode

    def wait(self, timeout=None):
        ms = 0xFFFFFFFF if timeout is None else int(timeout * 1000)
        if self._k32.WaitForSingleObject(self._handle, ms) != 0:
            raise subprocess.TimeoutExpired("candidate", timeout)
        return self.poll()

    def kill(self):
        self._k32.TerminateProcess(self._handle, 1)

    def close(self):
        if self._thread:  # never started: do not leave a suspended process behind
            self._k32.TerminateProcess(self._handle, 1)
            self._k32.CloseHandle(self._thread)
            self._thread = None
        if self._handle:
            self._k32.CloseHandle(self._handle)
            self._handle = None


def kill_tree(seen):
    """Kill every process in `seen` {pid: create_time} that is still the same process."""
    procs = []
    for pid, ct in seen.items():
        try:
            p = psutil.Process(pid)
            if abs(p.create_time() - ct) < 1.0:
                procs.append(p)
        except psutil.Error:
            pass
    for p in procs:
        try:
            p.kill()
        except psutil.Error:
            pass
    psutil.wait_procs(procs, timeout=10)


def child_env(scratch=None):
    """Environment for candidate processes: no SBR_* variables, UTF-8 forced, no bytecode writes.
    Temporary and cache folders point at the scratch folder (the only writable place besides out)."""
    env = {k: v for k, v in os.environ.items()
           if not k.upper().startswith("SBR_") and k.upper() != "PYTHONPATH"}
    env.update(PYTHONUTF8="1", PYTHONIOENCODING="utf-8", PYTHONDONTWRITEBYTECODE="1",
               PYTHONNOUSERSITE="1")
    if scratch is not None:
        s = str(scratch)
        env.update(TEMP=s, TMP=s, NUMBA_CACHE_DIR=s, MPLCONFIGDIR=s)
    return env


def protect_key_from_candidates():
    """Called before any candidate starts: if this process knows the key file, label it no-read-up."""
    kf = os.environ.get("SBR_KEY_FILE")
    if kf and Path(kf).is_file():
        protect_key_file(kf)


def run_process(cmd, cwd, env, timeout, log_path):
    """Run cmd; returns (exit 'ok'|'crash'|'timeout', returncode, wall_seconds, peak_rss_mb).
    Holds protect.run_lock (reentrant; CandidateRunner already holds it); timing starts once it is held."""
    with protect.run_lock():
        return _run_process(cmd, cwd, env, timeout, log_path)


def _run_process(cmd, cwd, env, timeout, log_path):
    log_path = Path(log_path)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    seen = {}
    peak = 0
    protect_key_from_candidates()
    with open(log_path, "wb") as log, open(os.devnull, "rb") as devnull:
        t0 = time.monotonic()
        if os.name == "nt":
            import msvcrt
            p = LowIntegrityProcess(cmd, cwd, env, msvcrt.get_osfhandle(devnull.fileno()),
                                    msvcrt.get_osfhandle(log.fileno()))
            job = _make_job(p)
            p.start()
        else:
            p = subprocess.Popen(cmd, cwd=str(cwd), env=env, stdin=subprocess.DEVNULL,
                                 stdout=log, stderr=subprocess.STDOUT)
            job = None
        try:
            root = psutil.Process(p.pid)
            seen[p.pid] = root.create_time()
        except psutil.Error:
            root = None
        status = None
        try:
            while True:
                if p.poll() is not None:
                    break
                rss = 0
                if root is not None:
                    try:
                        procs = [root] + root.children(recursive=True)
                    except psutil.Error:
                        procs = []
                    for q in procs:
                        try:
                            if q.pid not in seen:
                                seen[q.pid] = q.create_time()
                            rss += q.memory_info().rss
                        except psutil.Error:
                            pass
                peak = max(peak, rss)
                if time.monotonic() - t0 > timeout:
                    status = "timeout"
                    kill_tree(seen)
                    break
                time.sleep(0.1)
            try:
                p.wait(timeout=30)
            except subprocess.TimeoutExpired:
                kill_tree(seen)
                p.wait(timeout=30)
            wall = time.monotonic() - t0
        finally:
            # leftovers (orphaned grandchildren) die with the job / explicit kill
            kill_tree({k: v for k, v in seen.items() if k != p.pid})
            _close_job(job)
            if isinstance(p, LowIntegrityProcess):
                p.close()
    if status is None:
        status = "ok" if p.returncode == 0 else "crash"
    return status, p.returncode, round(wall, 3), round(peak / 2**20, 1)


def log_tail(path, n=2000):
    try:
        b = Path(path).read_bytes()
    except OSError:
        return ""
    return b[-n:].decode("utf-8", errors="replace")


@dataclass
class RunResult:
    exit: str
    returncode: int
    wall_seconds: float
    peak_rss_mb: float
    out_dir: Path
    log_path: Path
    extra: dict = field(default_factory=dict)


# ---------------------------------------------------------------- no state between runs
# A Low-integrity process can write only where a folder or registry key is labelled Low. Outside the run's
# own out and scratch folders these are the places below (LocalLow and the Internet Explorer "Low"
# folders, the AppDataLow registry key). They are listed before and after every run; anything the run
# created there is deleted and reported, and changes to existing entries are reported.
# Not covered: AppContainer folders (AppData\Local\Packages\*\AC) and other Low-labelled folders that
# applications create for themselves; see README.

FIXED_MTIME = 1767225600  # 2026-01-01: every staged input file and folder gets this modification time


def low_state_roots():
    up, la, ra = (os.environ.get(k, "") for k in ("USERPROFILE", "LOCALAPPDATA", "APPDATA"))
    c = []
    if up:
        c += [Path(up) / "AppData" / "LocalLow", Path(up) / "Favorites"]
    if la:
        w = Path(la) / "Microsoft" / "Windows"
        c += [Path(la) / "Temp" / "Low", w / "History" / "Low", w / "INetCache" / "Low", w / "INetCookies" / "Low",
              w / "INetCookies" / "DNTException" / "Low", w / "INetCookies" / "PrivacIE" / "Low",
              w / "IECompatCache" / "Low", w / "IECompatUaCache" / "Low", Path(la) / "Microsoft" / "PlayReady",
              Path(la) / "Publishers"]
    if ra:
        c += [Path(ra) / "Microsoft" / "Internet Explorer" / "UserData" / "Low"]
    return [p for p in c if p.is_dir()]


REG_LOW = (r"Software\AppDataLow", r"Software\Microsoft\Internet Explorer\LowRegistry")


def _walk_stat(root, out):
    try:
        it = os.scandir(root)
    except OSError:
        return
    with it:
        for e in it:
            try:
                st = e.stat(follow_symlinks=False)
            except OSError:
                continue
            isdir = e.is_dir(follow_symlinks=False)
            out[e.path] = (isdir, 0 if isdir else st.st_size, 0 if isdir else st.st_mtime_ns)
            if isdir:
                _walk_stat(e.path, out)


def _reg_snapshot():
    if os.name != "nt":
        return {}
    import winreg
    snap = {}

    def walk(path):
        try:
            h = winreg.OpenKey(winreg.HKEY_CURRENT_USER, path)
        except OSError:
            return
        with h:
            vals, i = [], 0
            while True:
                try:
                    n, d, t = winreg.EnumValue(h, i)
                except OSError:
                    break
                vals.append((n, t, repr(d)))
                i += 1
            snap[path] = sorted(vals)
            i = 0
            subs = []
            while True:
                try:
                    subs.append(winreg.EnumKey(h, i))
                except OSError:
                    break
                i += 1
        for s in subs:
            walk(path + "\\" + s)

    for r in REG_LOW:
        walk(r)
    return snap


def state_snapshot():
    files = {}
    for r in low_state_roots():
        _walk_stat(r, files)
    return {"files": files, "reg": _reg_snapshot()}


def _reg_delete_tree(path):
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, path) as h:
            subs, i = [], 0
            while True:
                try:
                    subs.append(winreg.EnumKey(h, i))
                except OSError:
                    break
                i += 1
        for s in subs:
            _reg_delete_tree(path + "\\" + s)
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, path)
    except OSError:
        pass


# Operating-system caches in the monitored places. Windows itself (crypt32, certificate URL retrieval) writes
# these when a Low-integrity process starts, e.g. a candidate's child python.exe. They are cleaned up after every
# run like anything else (new or changed files deleted) but are not reported as the candidate's state. Exactly:
#   %USERPROFILE%\AppData\LocalLow\Microsoft\CryptnetUrlCache                      (the folder itself)
#   %USERPROFILE%\AppData\LocalLow\Microsoft\CryptnetUrlCache\Content              (the folder itself)
#   %USERPROFILE%\AppData\LocalLow\Microsoft\CryptnetUrlCache\MetaData             (the folder itself)
#   plain files directly inside Content or MetaData (created, changed or removed)
# Anything else, including a sub-folder of Content or MetaData or a file in it, still counts.
def os_cache_entry(path, isdir):
    up = os.environ.get("USERPROFILE", "")
    if not up:
        return False
    base = os.path.normcase(os.path.join(up, "AppData", "LocalLow", "Microsoft", "CryptnetUrlCache"))
    subs = (os.path.join(base, "content"), os.path.join(base, "metadata"))
    p = os.path.normcase(os.path.abspath(path))
    if isdir:
        return p == base or p in subs
    return os.path.dirname(p) in subs


def state_restore(before):
    """Compare with a snapshot taken before the run; delete what is new, report every difference
    (operating-system cache entries, see os_cache_entry, are cleaned up but not reported)."""
    after = state_snapshot()
    found = []
    bf, af = before["files"], after["files"]
    new = sorted(set(af) - set(bf), key=len)
    removed_dirs = []
    cache_dirs = []
    for p in new:
        if any(p.startswith(d + os.sep) for d in removed_dirs):
            continue
        cache = os_cache_entry(p, af[p][0])
        if cache and af[p][0]:
            cache_dirs.append(p)  # removed below once its contents are gone, if empty
            continue
        try:
            if af[p][0]:
                rmtree_force(p)
                removed_dirs.append(p)
            else:
                os.chmod(p, 0o600)
                os.remove(p)
            if not cache:
                found.append(f"created and deleted: {p}")
        except OSError as e:
            if not cache:
                found.append(f"created, could not delete ({type(e).__name__}): {p}")
    for p in reversed(cache_dirs):
        try:
            os.rmdir(p)
        except OSError:
            pass
    for p in sorted(set(af) & set(bf)):
        if not af[p][0] and af[p] != bf[p]:
            if os_cache_entry(p, False):
                try:
                    os.chmod(p, 0o600)
                    os.remove(p)
                except OSError:
                    pass
            else:
                found.append(f"modified existing file: {p}")
    for p in sorted(set(bf) - set(af)):
        if not os_cache_entry(p, bf[p][0]):
            found.append(f"deleted existing entry: {p}")
    br, ar = before["reg"], after["reg"]
    for k in sorted(set(ar) - set(br), key=len):
        if any(k.startswith(x + "\\") for x in set(ar) - set(br) if x != k):
            continue
        _reg_delete_tree(k)
        found.append(f"registry key created and deleted: HKCU\\{k}")
    for k in sorted(set(ar) & set(br)):
        if ar[k] != br[k]:
            found.append(f"registry values changed: HKCU\\{k}")
            if os.name == "nt":
                import winreg
                old = {n for n, _, _ in br[k]}
                try:
                    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, k, 0, winreg.KEY_SET_VALUE) as h:
                        for n, _, _ in ar[k]:
                            if n not in old:
                                winreg.DeleteValue(h, n)
                except OSError:
                    pass
    return found


def _stage_inputs(src, dest):
    """A copy of the inputs for one run, so that every run (scored, re-run, contract check) sees the same kind of
    path and the same file metadata: fresh files, read-only, one fixed modification time."""
    src = Path(src)
    shutil.copytree(src, dest, copy_function=shutil.copyfile)
    for dirpath, dirnames, filenames in os.walk(dest):
        for fn in filenames:
            p = os.path.join(dirpath, fn)
            os.utime(p, (FIXED_MTIME, FIXED_MTIME))
            os.chmod(p, 0o444)
    for dirpath, dirnames, filenames in os.walk(dest, topdown=False):
        os.utime(dirpath, (FIXED_MTIME, FIXED_MTIME))


def interpreter_root(python):
    """The folder a candidate's interpreter needs to read (its venv, or the folder holding it)."""
    p = Path(python).resolve()
    if p.parent.name.lower() in ("scripts", "bin"):
        return p.parent.parent
    return p.parent


def allow_candidate_reads(cand_dir, python):
    """Before a candidate's runs: its own frozen folder and its interpreter (when that lies in a protected
    place, e.g. a private venv in a work folder) get an explicit readable label."""
    if os.name != "nt":
        return
    # leases first: no no-read-up pass from any harness process may undo these labels while the run lasts
    # (the caller releases them with protect.release() once the candidate's processes are gone)
    protect.lease(cand_dir)
    protect.make_readable(cand_dir)
    roots = [str(r).lower() for r in protect.protected_roots()]
    for p in {interpreter_root(python)} | _venv_home(python):
        s = str(p).lower()
        if any(s == r or s.startswith(r + os.sep) for r in roots):
            protect.lease(p)
            protect.make_readable(p)


def _venv_home(python):
    cfg = interpreter_root(python) / "pyvenv.cfg"
    try:
        for line in cfg.read_text(encoding="utf-8").splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "home" and v.strip():
                return {Path(v.strip())}
    except OSError:
        pass
    return set()


class CandidateRunner:
    """Callable handed to tracks: run(inputs_dir) -> RunResult.

    Every call gets a fresh folder <work_root>/<random>/ with inputs/ (a copy of inputs_dir: read-only files
    with one fixed modification time), out/ and scratch/, and a log file with a random name. The scored run,
    the determinism re-run and every contract-check run therefore look the same to the candidate. Before each
    run `heartbeat(seconds)` (if given) extends the harness's lock. Anything a run leaves in the Low-writable
    places outside out/ and scratch/ is deleted and listed in `state_writes`."""

    def __init__(self, cand_dir, entry, python, work_root, timeout, log_dir, label="run", heartbeat=None):
        self.cand_dir = Path(cand_dir)
        self.entry = entry
        self.python = python
        self.work_root = Path(work_root)
        self.timeout = timeout
        self.log_dir = Path(log_dir)
        self.label = label
        self.heartbeat = heartbeat
        self.n = 0
        self.state_writes = []

    def __call__(self, inputs_dir):
        self.n += 1
        if self.heartbeat:
            self.heartbeat(self.timeout + 300)
        # one candidate run at a time on this machine, any SBR_HOME: snapshot, run, snapshot and clean-up
        with protect.run_lock(on_wait=(lambda: self.heartbeat(self.timeout + 300)) if self.heartbeat else None):
            if self.heartbeat:
                self.heartbeat(self.timeout + 300)  # the wait for the lock does not eat into the eval lock
            return self._run_locked(inputs_dir)

    def _run_locked(self, inputs_dir):
        base = self.work_root / secrets.token_hex(8)
        inp, scratch, out = base / "inputs", base / "scratch", base / "out"
        base.mkdir(parents=True)
        _stage_inputs(inputs_dir, inp)
        scratch.mkdir()
        out.mkdir()
        try:
            if os.name == "nt":
                protect.lease(base)  # before the labels: see protect's module docstring
                protect.make_readable(inp)
                protect.make_low(scratch)
                protect.make_low(out)
            cmd = [self.python, str(self.cand_dir / self.entry), "--inputs", str(inp), "--out", str(out)]
            self.log_dir.mkdir(parents=True, exist_ok=True)
            log = self.log_dir / f"{secrets.token_hex(8)}.log"
            with open(self.log_dir / "runs.tsv", "a", encoding="utf-8") as f:
                f.write(f"{time.strftime('%Y-%m-%dT%H:%M:%S')}\t{self.label}-{self.n}\t{log.name}\t{inputs_dir}\n")
            before = state_snapshot()
            status, rc, wall, peak = run_process(cmd, scratch, child_env(scratch), self.timeout, log)
        finally:
            protect.release(base)
        writes = state_restore(before)
        if writes:
            self.state_writes.append({"run": f"{self.label}-{self.n}", "log": str(log), "found": writes[:20]})
        for d in (inp, scratch):
            try:
                rmtree_force(d)
            except OSError:
                pass
        return RunResult(status, rc, wall, peak, out, log, {"state_writes": writes})

    def state_problems(self):
        return [{"check": "no_state", "evidence": f"run {w['run']} wrote outside its out and scratch folders "
                 f"(deleted): {w['found'][:5]}"} for w in self.state_writes]


# ---------------------------------------------------------------- sealing

def _fernet():
    from cryptography.fernet import Fernet
    path = os.environ.get("SBR_KEY_FILE")
    if not path:
        raise SbrError("SBR_KEY_FILE is not set; sealing and sealed evaluation need the key")
    if Path(path).is_file():
        protect_key_file(path)
    try:
        key = Path(path).read_bytes().strip()
        return Fernet(key)
    except (OSError, ValueError) as e:
        raise SbrError(f"cannot use key file named by SBR_KEY_FILE: {type(e).__name__}")


def seal_dir(src, out):
    src, out = Path(src), Path(out)
    if not (src / "inputs").is_dir() or not (src / "labels").is_dir():
        raise SbrError(f"{src} must contain inputs/ and labels/")
    if out.exists():
        raise SbrError(f"{out} exists; refusing to overwrite")
    f = _fernet()
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for top in ("inputs", "labels"):
            tf.add(str(src / top), arcname=top)
    token = f.encrypt(buf.getvalue())
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".partial")
    tmp.write_bytes(token)
    os.replace(tmp, out)
    return len(token)


def unseal_part(enc_path, dest, part, readonly=True):
    """Decrypt enc_path and extract only the top folder `part` (inputs or labels) under dest."""
    data = _fernet().decrypt(Path(enc_path).read_bytes())
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
        members = [m for m in tf.getmembers() if m.name == part or m.name.startswith(part + "/")]
        tf.extractall(str(dest), members=members, filter="data")
    del data
    target = dest / part
    target.mkdir(exist_ok=True)
    if readonly:
        set_readonly(target)
    return target


def default_python():
    return sys.executable
