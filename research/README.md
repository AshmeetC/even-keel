# sbr research harness

Spec: `SPEC.md`. Run from this folder:
`E:\sensorbio\research\venv\Scripts\python.exe -m sbr <command>`.
State lives in `SBR_HOME` (default `E:\sensorbio\research`). Protocols are read from
`research\protocol\<track>.json` (the env var `SBR_PROTOCOL_DIR` overrides it; only the self-test uses that).
Exit codes: 0 ok, 1 ran but the outcome was bad (crash, timeout, violation), 2 refused, 3 lock busy.

## Commands
| Command | What it does |
|---|---|
| `init` | Creates missing folders and the registry, and applies the read boundaries (see "Candidate isolation"). Safe to rerun; never deletes anything. |
| `task add FILE.json` | Validates a task contract (spec section 2) and queues it. Unknown fields are refused. |
| `task list [--status S] [--track T]`, `task show ID` | Lists tasks; shows one task with its candidates, evaluations and the track's input format. |
| `task set ID STATUS --reason R` | Manual status change, logged. `promoted` and `rejected` come only from `adjudicate`. |
| `next [--n K] [--track T]` | Queued tasks whose dependencies are promoted, frozen or evaluated, highest priority first. |
| `claim ID --owner NAME`, `release ID` | Marks a task as being worked on; release restores the previous status. |
| `seal --src DIR --out FILE.enc` | Fernet-encrypts DIR's `inputs/` and `labels/` as tar.gz. Needs `SBR_KEY_FILE`. |
| `bench register TRACK VERSION` | Writes `MANIFEST.sha256` if missing, checks every file against it, records its hash, sets files read-only. |
| `protocol freeze TRACK` | Records the protocol file's sha256. Refuses if it changed after a freeze. |
| `protocol amend TRACK --reason R` | Records a changed protocol with a reason. Every change is in the ledger. |
| `harness freeze --reason R` | Records the sha256 of all `sbr/**/*.py`. `evaluate` on val or final refuses unless the code matches the last freeze. Adding a track plug-in or changing any code needs a new freeze. |
| `submit --task ID --dir PATH` | Checks `candidate.json` (`uses` must be a list; `[]` is allowed for a candidate that reads no input). The entry must be a relative path inside the folder, with no `..`. Freezes a copy to `frozen\<task>-<hash8>`, smoke-runs it on the track's smoke set (`smoke_inputs` of the plug-in; default the first 5 dev items), then runs the track's contract checks (determinism, causality, etc.). A violation, including writing outside its out and scratch folders (`no_state`), sets `needs_correction` (or `rejected` when no corrections are left) and writes `results\<cid>\submit.json`. |
| `evaluate --candidate CID --split dev\|val\|final [--authorize-final]` | Takes the `eval` lock (exclusive per process: a second `evaluate`, even of the same candidate and split, is refused with code 3). Verifies the frozen copy, the benchmark files, the harness and the protocol (val/final), and the budgets. `final` also needs the ledger to show that `adjudicate` set the promotion. Applies the read boundaries, then runs the frozen copy with cwd set to a scratch folder and only `--inputs`/`--out`, with no `SBR_*` variables and the protocol's time limit, killing the whole process tree on timeout. Then runs it a second time on the same inputs (outputs must be identical: `determinism`), then runs the track's `contract_checks` on the split being evaluated. Any failure, or anything written outside out and scratch (`no_state`), is a contract violation and is not scored. Every run gets a fresh copy of its inputs at `tmp\sbr-<random>\<random>\inputs` (read-only, one fixed file time) and a randomly named log, so a candidate cannot tell the scored run from a check run, or submit from evaluate, by path, environment or file metadata (`logs\<cid>\runs.tsv` maps log names to runs). Labels are decrypted only after all candidate runs have ended. Writes `results\<cid>\<split>.json` (`detail.contract_checks` gives the number of check runs). An evaluation that ends in `harness_error` (the plug-in's scorer or checks raised) does not use up a val or final budget; an interrupted one does. |
| `adjudicate --track T` | Applies spec section 7a to the latest val result of every candidate: `r` = best primary among the baseline task and the protocol's `floor_tasks`; reject if worse than `r` by more than `reject_margin`; promote if better by `promote_margin` and meeting every `constraints` entry, or if non-dominated on `pareto_axes`, better than `r` by `pareto_min_gain` and meeting every constraint; else held. A candidate failing a constraint never dominates another. Baseline and floor candidates are recorded with rule `reference` and their status is never changed. Refuses when the baseline or a floor task has no ok val result. Sets candidate and task status, sets promoted frozen folders read-only, and writes `results\<track>_frontier.json` (`reference`, `frontier`, and `by_uses`: candidates, frontier and decisions per `uses` group). |
| `status [--json]` | Everything needed to resume (see below). |
| `verify` | Recomputes the harness, protocol, benchmark, frozen-candidate and ledger checks, and checks that each candidate's status in the registry matches the ledger's last status change for it. Exit 1 on any mismatch. |
| `lock acquire NAME --owner X --ttl MIN`, `lock release NAME --owner X` | Named locks. A lock is stale after its ttl, or as soon as the process holding it has died. |
| `selftest [--keep]` | Spec section 8 on a toy track, in a temporary `SBR_HOME`, with a temporary key and a copy of this package. |

Every state change appends one line to `SBR_HOME\registry\ledger.jsonl`. The ledger has a UTC timestamp on every line and is never rewritten.

## Candidate isolation (Windows)
Candidates (in `submit` and `evaluate`) run with the harness's own user token lowered to Low integrity, inside a
job object, and inherit only the log and NUL handles. Each run's lock time is extended before it starts, so
the `eval` lock outlasts however many runs a track's checks make. Windows then stops them from:
- reading the memory or environment of any normal (Medium) process. This covers the harness and whoever started it,
  so `SBR_KEY_FILE` cannot be read from a parent;
- writing any normal file: the registry, ledger, benchmarks, frozen copies and inputs;
- reading the key file. Whenever the harness uses the key, or starts a candidate while `SBR_KEY_FILE` is set, it labels
  the key file Medium "no read up".

Only the run's `scratch` and `out` folders are labelled Low (TEMP, TMP, NUMBA_CACHE_DIR and MPLCONFIGDIR point at
`scratch`). Setting a label needs WRITE_OWNER. Where inherited permissions give only Modify (as on `E:\`), the harness
first grants the current user WRITE_OWNER on that one file or folder (the owner always holds WRITE_DAC). If the key
file cannot be labelled, sealing and candidate runs are refused.

Read boundaries (SPEC 7a, `sbr\protect.py`). `init`, and every `submit` and `evaluate` before its first run, label
every folder and file in these places "Medium, no-write-up, no-read-up" (folders also pass the label on to what is
created in them later): `SBR_HOME\datasets`, `work`, `registry`, `results`, `logs`, `tmp`, `frozen`, every `tools`
and `private` folder under `SBR_HOME\benchmarks`, the same folders of the default `E:\sensorbio\research` when another
`SBR_HOME` is used, `E:\sensorbio\data`, `E:\sensorbio\raw`, `E:\sensorbio\out`, `C:\Users\DarkerCyan\sensorbio`,
`C:\Users\DarkerCyan\.sbr_director` and the folder holding `SBR_KEY_FILE`. A Low process can then neither list nor
read them; normal (Medium) programs are unaffected, and no owner or existing permission is changed (where only Modify
is inherited, the harness adds an inheritable WRITE_OWNER grant for the current user on the top folder, which a label
change needs). For a run, the candidate's own frozen folder, its staged inputs and (only when it lies in a protected
place, e.g. a private venv in a work folder) its interpreter's folder get an explicit readable label; its frozen
folder is labelled no-read-up again afterwards. Skipped: files with more than one hard link (uv-cache package files
shared with the venvs) and folders holding `pyvenv.cfg`. `SBR_PROTECT_HOME_ONLY=1` (used by the self-test) limits
labelling to a non-default `SBR_HOME`.

No state between runs. Before and after every run the harness lists the Low-writable places outside the run's own
folders (`AppData\LocalLow`, `Favorites`, the Internet Explorer `...\Low` folders, `Temp\Low`, `PlayReady`,
`Publishers`, and the registry keys `HKCU\Software\AppDataLow` and `...\Internet Explorer\LowRegistry`). Anything
created there is deleted; any difference is a `no_state` contract violation. Not covered: AppContainer folders
(`AppData\Local\Packages\*\AC`) and other Low-labelled folders that applications made for themselves (about 240
on this machine, mostly AppContainer); a candidate could still keep state there. Only code review guards this.
These places are shared by every candidate run under this Windows user, whatever its `SBR_HOME`, so every
candidate run on the machine takes one exclusive run lock (`tmp\label-leases\run.lock` in the default home, an
OS file lock the kernel drops when its holder dies) for its snapshot, the run, and the snapshot and clean-up after
it: candidate runs never overlap. Waiting for it does not count against the time limit or the measured run time;
it keeps extending the eval lock and is reported on stderr after 10 s. Lock order: eval lock, run lock, label lock.

Not covered: a same-user process that is not a candidate, such as a worker agent's own shell, still runs at Medium.
It can find and read the key file, read the registry and write it. Status changes it writes directly are caught by
`verify` and by the `final` gate (registry vs ledger), unless it also forges the ledger. A key file that was never
used by this version of the harness stays readable to candidates until the harness first touches it. That happens
on `seal`, on a val/final `evaluate`, or on any `submit`/`evaluate` run with `SBR_KEY_FILE` set.

## Resuming after an interruption (director)
1. Run `python -m sbr status` (or `status --json` for a script). It shows:
   - whether the harness code matches its freeze, and which protocols are frozen;
   - registered benchmarks;
   - tasks by status, with owner, val evaluations used/limit and corrections used;
   - ready tasks (`next`);
   - each candidate's status with its latest dev/val/final exit and primary metric, grouped by track and by
     candidate.json `uses` (`candidates_by_uses` in `--json`);
   - locks, marked `STALE` when their owner died or the ttl passed;
   - unfinished evaluations;
   - frontiers.
2. An evaluation listed as `INTERRUPTED` was killed mid-run. It still counts against the val/final
   budget, because the candidate saw those inputs (one that ended `harness_error` does not). Its temporary folder is removed by the next `evaluate`.
   No manual cleanup is needed. A stale `eval` lock is taken over automatically.
3. A task stuck in `claimed` whose worker is gone: `release ID`, then hand it out again (`next`, `claim`).
4. Run `verify` before trusting new numbers. If it reports harness drift, review the code change, then
   `harness freeze --reason ...`.
5. Continue with `adjudicate --track T` once new val results exist. Run `final` only for promoted
   candidates, with `--authorize-final`.
