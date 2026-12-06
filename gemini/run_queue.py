"""Run the task files in gemini/tasks through the agy command line, one after another, until gemini/STOP exists.

    python gemini\\run_queue.py <worker name>

Several workers can run at once; each claims a task by creating out/claims/<task>.claim. A task file's first
line may be "MODEL: <agy model id>"; the default is gemini-4-neon-xhigh. When a run's output shows a quota or
rate limit, the task is released, the limit is noted in out/QUOTA.txt and the worker waits before trying again;
after three such waits it switches that task to the fallback model (the account's separate Claude quota).
"""
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
TASKS, OUT = HERE / "tasks", HERE / "out"
AGY = str(Path.home() / "AppData" / "Local" / "agy" / "bin" / "agy.exe")
DEFAULT, FALLBACK = "gemini-4-neon-xhigh", "claude-opus-5-5-high"
LIMIT_WORDS = ("quota", "rate limit", "limit reached", "resource_exhausted", "429", "usage limit")
worker = sys.argv[1] if len(sys.argv) > 1 else "w"
for d in ("logs", "claims", "done"):
    (OUT / d).mkdir(parents=True, exist_ok=True)


def note(msg):
    with open(OUT / "queue.log", "a", encoding="utf-8") as f:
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


note("start")
waits = {}
while not (HERE / "STOP").exists():
    task, c = claim()
    if task is None:
        time.sleep(45)
        continue
    first = task.read_text(encoding="utf-8").splitlines()[0].strip()
    model = first.split(":", 1)[1].strip() if first.upper().startswith("MODEL:") else DEFAULT
    if waits.get(task.stem, 0) >= 3:
        model = FALLBACK
    prompt = (f"Read gemini/RULES.md and then gemini/tasks/{task.name} in this repository, and carry out that task "
              f"completely, following every rule. Work autonomously; do not ask questions. Finish with the summary the rules ask for.")
    log = OUT / "logs" / (task.stem + ".log")
    note(f"run {task.stem} model={model}")
    t0 = time.time()
    try:
        p = subprocess.run([AGY, "-p", prompt, "--model", model, "--print-timeout", "55m"], cwd=str(ROOT),
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=3600)
        text, rc = (p.stdout or "") + ("\n--- stderr ---\n" + p.stderr if p.stderr else ""), p.returncode
    except subprocess.TimeoutExpired as e:
        text, rc = "TIMEOUT\n" + str(e.stdout or ""), 124
    log.write_text(f"model={model} rc={rc} seconds={time.time() - t0:.0f}\n\n{text}", encoding="utf-8")
    low = text.lower()
    limited = rc != 0 and any(w in low for w in LIMIT_WORDS) or (len(text.strip()) < 200 and any(w in low for w in LIMIT_WORDS))
    if limited:
        waits[task.stem] = waits.get(task.stem, 0) + 1
        (OUT / "QUOTA.txt").write_text(f"{time.strftime('%Y-%m-%d %H:%M:%S')} model={model} task={task.stem}\n{text[-600:]}", encoding="utf-8")
        note(f"limit on {task.stem} (wait {waits[task.stem]})")
        c.unlink(missing_ok=True)
        time.sleep(900)
        continue
    (OUT / "done" / (task.stem + ".done")).write_text(f"rc={rc} seconds={time.time() - t0:.0f} model={model}\n", encoding="utf-8")
    note(f"done {task.stem} rc={rc} {time.time() - t0:.0f}s")
note("stop")
