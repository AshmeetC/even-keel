# sbr: research harness specification (director's spec, v1, 2026-12-05)

`sbr` is the smallest harness that lets many independent workers compete on the
same problems without being the judges of their own work. Everything here is a
requirement unless marked optional. Do not add features beyond it.

## 1. Places

| What | Where |
|---|---|
| Harness code (this folder) | `C:\Users\DarkerCyan\sensorbio\research\` |
| State and data (`SBR_HOME`) | `E:\sensorbio\research\` |
| Registry | `SBR_HOME\registry\sbr.sqlite`, plus append-only `ledger.jsonl` |
| Public datasets as downloaded | `SBR_HOME\datasets\<name>\` with `PROVENANCE.json` |
| Benchmarks | `SBR_HOME\benchmarks\<track>\<version>\` |
| Worker workspaces | `SBR_HOME\work\<task_id>\` |
| Frozen candidates | `SBR_HOME\frozen\<candidate_id>\` |
| Results | `SBR_HOME\results\<candidate_id>\<split>.json` |
| Python for everything | `SBR_HOME\venv\Scripts\python.exe` |
| Pre-registered protocols | `research\protocol\<track>.json` |

`SBR_HOME` can be overridden by the environment variable of that name (the
self-test uses a temporary one). Run the tool as
`E:\sensorbio\research\venv\Scripts\python.exe -m sbr <command>` from the
`research` folder.

## 2. Things the registry holds

- **Task**: a contract, stored as JSON and validated on `task add`:
  `id, track, kind (infrastructure | benchmark | implementation | verification | research),
  title, hypothesis, objective, inputs[], outputs[], acceptance[], depends_on[],
  limits {wall_minutes, val_evals, gpu}, priority, status, corrections_used, max_corrections`.
  Status values: `queued, claimed, submitted, evaluated, promoted, held, rejected,
  needs_correction, frozen, failed`.
- **Candidate**: `id (= <task_id>-<first 8 hex of tree hash>), task_id, track,
  tree_sha256, entry, python, uses[], created_at`. A candidate is a frozen copy;
  resubmitting changed code makes a new candidate.
- **Evaluation**: `candidate_id, split, benchmark_version, benchmark_sha256,
  harness_sha256, protocol_sha256, metrics (JSON), wall_seconds, peak_rss_mb,
  exit (ok | crash | timeout | contract_violation), started_at, finished_at`.
- **Ledger**: one JSON line for every state change, with a UTC timestamp.

## 3. Benchmark package

```
benchmarks/<track>/<version>/
  benchmark.json     track, version, description, unit_of_independence, source datasets with
                     hashes, counts per split, builder task id
  dev/inputs/...     open to workers
  dev/labels/...     open to workers
  sealed/val.enc     encrypted tar.gz holding inputs/ and labels/
  sealed/final.enc   same
  MANIFEST.sha256    sha256 of every file above
```

- Splits are by subject (person). No subject appears in two splits.
- Sealed files are Fernet-encrypted (`cryptography`). The key is read from the
  file named by the environment variable `SBR_KEY_FILE`. Implementation workers
  are never given that variable. `sbr seal` encrypts; `sbr evaluate` decrypts
  into a temporary folder and deletes it afterwards.
- After a benchmark is built its files are set read-only and its manifest hash is
  recorded in the registry (`sbr bench register`). `sbr evaluate` refuses to run
  if any hash differs.

## 4. Track plug-in

`sbr/tracks/<track>.py` defines, for one track:

- `describe()`: the input and prediction formats, in words (shown to workers).
- `validate_predictions(pred_dir, inputs_dir) -> list of problems`.
- `contract_checks(run, inputs_dir) -> list of problems`: extra executable checks
  such as determinism (two runs give identical output) and, where the protocol
  says scores must be causal, a perturbation test: change later data and confirm
  earlier outputs do not change.
- `score(pred_dir, labels_dir, inputs_dir, protocol) -> dict`: deterministic
  metrics, each with a point value and a 95% interval from a bootstrap over
  subjects (2000 resamples, seed 20261205). No randomness other than that seed.

Metric code is written by benchmark workers and checked by a separate
verification worker using known-answer cases. Implementation workers may read
it; they may not change it.

## 5. Candidate contract

A candidate is a folder containing:

- `candidate.json`: `{name, track, entry, uses: ["ibi" | "ppg" | ...], python (optional
  path to another interpreter), deps: [...], training: "what data and procedure
  produced any fitted parameters", notes}`.
- the entry script, run as `python <entry> --inputs <dir> --out <dir>`. It reads
  the inputs folder (read-only), writes predictions in the track's format, uses
  no network, and gives the same output every time.
- any fitted parameters or model files it needs. Training happens before
  submission, on `dev` only.

## 6. Commands

| Command | Does |
|---|---|
| `init` | create folders and an empty registry |
| `task add FILE.json`, `task list`, `task show ID`, `task set ID STATUS --reason` | manage contracts |
| `next [--n K] [--track T]` | list queued tasks whose dependencies are all promoted, frozen or evaluated, highest priority first |
| `claim ID --owner NAME`, `release ID` | mark a task as being worked on |
| `bench register TRACK VERSION` | record manifest hash, set files read-only |
| `seal --src DIR --out FILE.enc` | encrypt a folder (needs `SBR_KEY_FILE`) |
| `protocol freeze TRACK`, `protocol amend TRACK --reason TEXT` | record the protocol's hash; amendments are logged, never silent |
| `submit --task ID --dir PATH` | check `candidate.json`, smoke-run on a small part of `dev`, run the track's contract checks, copy to `frozen\`, register |
| `evaluate --candidate CID --split dev\|val\|final [--authorize-final]` | take the compute lock, verify harness, protocol and benchmark hashes, enforce budgets, run with a time limit, score, store |
| `adjudicate --track T` | apply the protocol's rules to every evaluated candidate; set promoted / held / rejected / needs_correction; write `results\<track>_frontier.json` (the non-dominated set) |
| `status [--json]` | everything a director needs to resume: tasks by status, candidates, latest metrics, budgets used, frontier |
| `verify` | recompute and compare all recorded hashes |
| `lock acquire NAME --owner X --ttl MIN`, `lock release NAME --owner X` | named locks (`eval`, `gpu`); stale locks expire |
| `selftest` | run section 8 in a temporary `SBR_HOME` |

Rules the code enforces, not the prompt:

- One evaluation at a time (the `eval` lock), so timings are comparable.
- `val` evaluations per task are capped by `limits.val_evals` (default from the
  protocol). `final` runs once per candidate, only for status `promoted`, only
  with `--authorize-final`.
- No `val` or `final` evaluation unless the track's protocol is frozen and
  unchanged.
- A contract violation sets `needs_correction` while `corrections_used <
  max_corrections` (default 1), otherwise `rejected`. The stored result names the
  failing check and the evidence.
- `evaluate` always runs the frozen copy, never the workspace.
- Promotion and rejection come only from `adjudicate`, using numbers in the
  protocol file. A promoted candidate's frozen folder is set read-only.

## 7. Adjudication rules (generic)

The protocol file gives, for a track: `primary {name, direction}`, `baseline_task`,
`reject_margin`, `promote_margin`, `pareto_axes [{name, direction}]`,
`pareto_tolerance`. With `b` the baseline's primary value on the same split:

1. worse than `b` by more than `reject_margin`: rejected;
2. better than `b` by at least `promote_margin`: promoted;
3. otherwise promoted if non-dominated on the Pareto axes among evaluated
   candidates and not worse than `b` by more than `pareto_tolerance`;
4. otherwise held.

The baseline itself is always kept. Adjudication uses `val` results only.

### 7a. Amended rules (2026-12-05, before any protocol was frozen)

The benchmark round showed that rules 1 to 4 would promote trivial candidates
when the baseline is weak. The rules in force are:

The protocol also gives `floor_tasks` (trivial comparators such as a chance or
constant candidate), `pareto_min_gain` and `constraints` (a list of
`{metric, op, value}` that a promoted candidate must satisfy on the same split).
Let `r` be the best primary value among the baseline and the floor tasks.

1. worse than `r` by more than `reject_margin`: rejected;
2. better than `r` by at least `promote_margin` and meeting every constraint: promoted;
3. otherwise promoted only if non-dominated on the Pareto axes among evaluated
   candidates, better than `r` by at least `pareto_min_gain`, and meeting every
   constraint;
4. otherwise held.

`pareto_tolerance` is no longer used. A candidate that fails a constraint is
never promoted and never counts as dominating another candidate. Baseline and
floor candidates are kept on record and are not themselves promoted or rejected.

Further requirements added after the benchmark round:

- `evaluate` runs the track's `contract_checks` on the split being evaluated,
  after the determinism rerun and before labels are decrypted. A failure is a
  contract violation.
- Candidate processes (Low integrity) must be unable to read: `SBR_HOME\datasets`,
  `SBR_HOME\work`, `SBR_HOME\registry`, `SBR_HOME\results`, every `tools` and
  `private` folder under `SBR_HOME\benchmarks`, other candidates' frozen folders,
  `E:\sensorbio\data`, `E:\sensorbio\raw`, `E:\sensorbio\out`, the project folder
  `C:\Users\DarkerCyan\sensorbio` and the director's folder. They may read only
  their own frozen folder and the inputs they are given, and write only their
  output and scratch folders.
- A candidate may not keep state between runs. Files it creates outside its
  output and scratch folders are deleted and reported as a contract violation.
- `status` and the frontier file group candidates by their `uses` list.
- An evaluation that ends in `harness_error` does not use up a `val` or `final` budget.

## 8. Self-test (must pass before the harness is used)

In a temporary `SBR_HOME` with a temporary key, on a toy track (predict a number
per subject from a few inputs), check that:

- a correct candidate scores well and a random one scores at chance;
- sealed labels cannot be found anywhere a candidate's process can read during
  `evaluate` except inside the scorer (plant a canary string in the labels and
  search the candidate's inputs folder);
- a candidate that sleeps past the time limit is recorded as `timeout`;
- a candidate whose output changes between runs fails the determinism check;
- changing one byte of a benchmark file, the protocol, or the harness makes
  `evaluate` refuse;
- the `val` budget is enforced and `final` refuses without authorization;
- `adjudicate` reproduces rules 1 to 4 on fixed fake metrics;
- killing the process mid-evaluation leaves a registry that `status` can read
  and a stale lock that expires.

## 9. Scientific constraints every task inherits

1. Selection uses `dev` (open) and `val` (sealed) only. `final` is looked at once.
2. Split and resample by person, never by night, burst or window.
3. Rules and thresholds are fixed before comparative results are seen; changes go
   through `protocol amend` with a reason.
4. Real band data has no labels. A flag on it is a "flagged episode", and its rate
   is a "flag rate", not a false-alarm rate.
5. Lab stress is not a panic attack. Say "flags candidate episodes"; never
   "detects" or "diagnoses". The band is a wellness device.
6. Other people's data stays on this machine, identified by user id only. Never
   print names or emails, never send data to any outside service.
7. Report failures and null results as plainly as successes.
