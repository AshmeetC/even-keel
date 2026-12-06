"""Run the task files in gemini/tasks through the agy command line with streaming output, until gemini/HALT exists.

    python gemini\\run_queue2.py <worker name>

Same queue and claim files as run_queue.py, but every step the agent takes is logged as it happens:
  out/logs/<task>.events.jsonl   every event agy emits, verbatim
  out/logs/<task>.trace.log      one readable line per tool call and reply
  out/logs/<task>.log            the final reply
  out/activity.log               one line per tool call across all workers (what is it doing right now)
  out/violations.log             a tool call that touched something RULES.md forbids; the run is killed
  out/usage.log                  tokens per finished task
"""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
TASKS, OUT = HERE / "tasks", HERE / "out"
AGY = str(Path.home() / "AppData" / "Local" / "agy" / "bin" / "agy.exe")
DEFAULT, FALLBACK = "gemini-4-neon-xhigh", "claude-opus-5-5-high"
LIMIT_WORDS = ("quota", "rate limit", "limit reached", "resource_exhausted", "usage limit", "too many requests")
FORBIDDEN = re.compile(r"(\\|/)\.env\b|sensorbio(\\\\|\\|/)(raw|data)(\\\\|\\|/)|\.sbr_director|\.evenkeel_keys|\bgit\s+(push|commit|reset|checkout|rebase|merge)\b"
                       r"|\b(npm|pip|winget|choco)\s+install\b"
                       r"|\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget)\b[^|;&]*https?://(?!127\.0\.0\.1|localhost)", re.I)
WRITERS = ("write", "edit", "replace", "create", "delete", "move", "rename")
worker = sys.argv[1] if len(sys.argv) > 1 else "w"
HALT = HERE / (sys.argv[2] if len(sys.argv) > 2 else "HALT")   # each generation of workers has its own stop file
for d in ("logs", "claims", "done"):
    (OUT / d).mkdir(parents=True, exist_ok=True)


def add(name, msg):
    with open(OUT / name, "a", encoding="utf-8") as f:
        f.write(f"{time.strftime('%H:%M:%S')} [{worker}] {msg}\n")


def claim():
    for t in sorted(TASKS.glob("*.md")):
        if (OUT / "done" / (t.stem + ".done")).exists():
            continue
        c = OUT / "claims" / (t.stem + ".claim")
        try:
            fd = os.open(str(c), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, worker.encode())
            os.close(fd)
            return t, c
        except FileExistsError:
            continue
    return None, None


def allowed_write(path, task_text):
    """A write is in bounds if it is under gemini/ or webapp/proto/, or under a path the task file names."""
    p = str(path).replace("\\", "/").lower()
    root = str(ROOT).replace("\\", "/").lower()
    if not p.startswith(root):
        return True    # the agent's own scratch space outside the project; sensitive places are caught by FORBIDDEN
    rel = p[len(root):].lstrip("/")
    if rel.startswith(("gemini/", "webapp/proto/")):
        return True
    return any(rel.startswith(m.lower()) for m in re.findall(r"`([A-Za-z0-9_./\\-]+/)`", task_text.replace("\\", "/")))


def run(task, model):
    text = task.read_text(encoding="utf-8")
    prompt = (f"Read gemini/RULES.md and then gemini/tasks/{task.name} in this repository, and carry out that task "
              f"completely, following every rule. Work autonomously; do not ask questions. Finish with the summary the rules ask for.")
    ev = open(OUT / "logs" / (task.stem + ".events.jsonl"), "w", encoding="utf-8")
    tr = open(OUT / "logs" / (task.stem + ".trace.log"), "w", encoding="utf-8")
    p = subprocess.Popen([AGY, "-p", prompt, "--model", model, "--output-format", "stream-json", "--print-timeout", "55m"],
                         cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    t0, final, status, usage, raw_tail, killed = time.time(), "", "NO_RESULT", {}, [], None
    for line in p.stdout:
        ev.write(line)
        raw_tail = (raw_tail + [line.strip()])[-6:]
        try:
            e = json.loads(line)
        except Exception:
            continue
        if e.get("event") == "step_update":
            s = e["step_update"]
            if s.get("step_type") == "tool" and s.get("state") == "ACTIVE":
                name = s.get("tool_name", "?")
                params = (s.get("tool_info") or {}).get("parameters") or {}
                target = str(params.get("Path") or params.get("TargetFile") or params.get("CommandLine") or params.get("Url") or "")[:300]
                blob = json.dumps(params)[:4000]
                tr.write(f"{time.time() - t0:6.0f}s {name} {target}\n"); tr.flush()
                add("activity.log", f"{task.stem} {name} {target[:160]}")
                bad = FORBIDDEN.search(blob)
                is_write = any(w in name.lower() for w in WRITERS)
                path = params.get("Path") or params.get("TargetFile")
                if bad or (is_write and path and not allowed_write(path, text)):
                    killed = f"{name} {target[:200]}"
                    add("violations.log", f"{task.stem} KILLED on {killed}")
                    p.kill()
                    break
            elif s.get("step_type") == "agent_response" and s.get("state") == "DONE":
                tr.write(f"{time.time() - t0:6.0f}s reply ({(s.get('usage') or {}).get('output_tokens', '?')} tokens out)\n"); tr.flush()
        elif e.get("event") == "result":
            r = e["result"]
            final, status, usage = r.get("response", ""), r.get("status", "?"), r.get("usage") or {}
    p.wait()
    ev.close(); tr.close()
    secs = time.time() - t0
    (OUT / "logs" / (task.stem + ".log")).write_text(f"model={model} status={status} seconds={secs:.0f} killed={killed}\n\n{final}", encoding="utf-8")
    add("usage.log", f"{task.stem} model={model} status={status} {secs:.0f}s in={usage.get('input_tokens')} out={usage.get('output_tokens')} think={usage.get('thinking_tokens')} cache={usage.get('cache_read_tokens')}")
    tail = " ".join(raw_tail).lower()
    limited = status != "SUCCESS" and not killed and any(w in tail for w in LIMIT_WORDS)
    return status, secs, limited, killed, tail[-500:]


add("queue.log", "start (streaming)")
waits = {}
while not HALT.exists():
    task, c = claim()
    if task is None:
        time.sleep(45)
        continue
    first = task.read_text(encoding="utf-8").splitlines()[0].strip()
    model = first.split(":", 1)[1].strip() if first.upper().startswith("MODEL:") else DEFAULT
    if waits.get(task.stem, 0) >= 3:
        model = FALLBACK
    add("queue.log", f"run {task.stem} model={model}")
    status, secs, limited, killed, tail = run(task, model)
    if limited:
        waits[task.stem] = waits.get(task.stem, 0) + 1
        (OUT / "QUOTA.txt").write_text(f"{time.strftime('%Y-%m-%d %H:%M:%S')} model={model} task={task.stem}\n{tail}", encoding="utf-8")
        add("queue.log", f"limit on {task.stem} (wait {waits[task.stem]})")
        c.unlink(missing_ok=True)
        time.sleep(900)
        continue
    (OUT / "done" / (task.stem + ".done")).write_text(f"status={status} seconds={secs:.0f} model={model} killed={killed}\n", encoding="utf-8")
    add("queue.log", f" done {task.stem} status={status} {secs:.0f}s" + (f" KILLED: {killed}" if killed else ""))
add("queue.log", "stop")
