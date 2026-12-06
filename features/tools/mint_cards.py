"""Mint signed evidence cards for the app (appdata/cards.json + appdata/cards_public_key.json).

One card per packaged feature result (candidate x sealed split) and per registry-backed negative result.
Every number is read from the research registry, never typed in; nothing under the research folders is
written (files are opened read-only, no research code is imported or run).

Reads   E:/sensorbio/research/results/<candidate>/{dev,val,final}.json   the registry's results
        E:/sensorbio/research/frozen/<candidate>/                        the frozen candidate files
        E:/sensorbio/research/registry/ledger.jsonl                      the append-only ledger
        <project>/research/protocol/<track>.json                         the pre-registered protocols
        <project>/features/results.json                                  which results are packaged, wording
Writes  <project>/appdata/cards.json, <project>/appdata/cards_public_key.json
Key     ~/.evenkeel_keys/cards_ed25519.pem (created once, outside the project, never printed)

Run     E:\\sensorbio\\research\\venv\\Scripts\\python.exe features\\tools\\mint_cards.py           mint
        E:\\sensorbio\\research\\venv\\Scripts\\python.exe features\\tools\\mint_cards.py --check   re-derive, compare

Signed bytes = canonical JSON of the card without its "signature" field: keys sorted, no spaces, UTF-8,
numbers printed the way JavaScript prints them (RFC 8785), so features/js/cards.js rebuilds the same bytes.
A card is refused (nothing is signed) when its provenance does not check out against the ledger.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.dont_write_bytecode = True

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

PROJECT = Path(__file__).resolve().parents[2]
RESEARCH = Path(os.environ.get("EVENKEEL_RESEARCH_HOME", r"E:\sensorbio\research"))
RESULTS, FROZEN, LEDGER = RESEARCH / "results", RESEARCH / "frozen", RESEARCH / "registry" / "ledger.jsonl"
PROTOCOLS = PROJECT / "research" / "protocol"
FEATURES_JSON = PROJECT / "features" / "results.json"
APPDATA = PROJECT / "appdata"
KEY_PATH = Path.home() / ".evenkeel_keys" / "cards_ed25519.pem"

INTENDED_USE = "wellness, not diagnosis"
SPLIT_NAME = {"val": "validation", "final": "final", "dev": "development"}
SEALED = {"val": True, "final": True, "dev": False}
MIN_GROUP = 5
CODE_RECIPE = ("sha256 over one line per file, files sorted by relative path (forward slashes), __pycache__ and "
               "*.pyc skipped; each line is: path, a zero byte, the sha256 hex of the file's bytes, a newline. "
               "Same recipe as the research harness, so it equals the tree_sha256 the ledger recorded at registration.")

# results.json labels that are not the registry key itself -> path inside the result file's "metrics".
# Mirrors features/tests/build_results.py; every mapping is checked by value before anything is signed.
LABEL_TO_PATH = {
    "mae_slow (breaths/min, reference <= 9)": "mae_slow",
    "mae_all (breaths/min)": "mae_all",
    "mae_slow, optical route": "by_rr_source.ppg.mae_slow",
    "spectral_harmonic mae_all": "mae_all",
    "spectral_harmonic mae_slow": "mae_slow",
    "ppg_fusion mae_all": "mae_all",
    "ppg_fusion mae_slow": "mae_slow",
    "temporal AUROC stress vs rest": "auroc_stress_vs_rest",
    "temporal stress flagged at 5% rest": "stress_sensitivity_at_5pct",
    "temporal AUROC, unseen dataset": "wesad_auroc_stress_vs_rest",
    "freeform AUROC stress vs rest": "auroc_stress_vs_rest",
    "freeform AUROC, unseen dataset": "wesad_auroc_stress_vs_rest",
    "learned: AF bursts flagged at 1-in-2000 band budget": "af_sensitivity_rate_matched",
    "learned: normal-rhythm bursts flagged": "sinus_flag_fraction",
    "no-fit: AF bursts flagged": "af_sensitivity_rate_matched",
    "skill vs own average (all three)": "skill_vs_own_average",
    "share inside the 80% range": "interval_coverage_80",
}

# Completed negative results that the registry itself holds. results.json gives only their wording, so the
# registry source of each is declared here. Negative results kept outside the registry are listed as not carded.
NEGATIVES = {
    "Nightly what-if for heart measures": {
        "track": "twin", "split": "val", "candidates": "promoted",
        "metrics": ["skill_resting_hr", "skill_resting_hrv"]},
    "Night breathing-events screen": {
        "track": "nightbreath", "split": "dev", "candidates": ["nightbreath-baseline-simple-a1b809f4"],
        "metrics": ["night_auroc"]},
}
NOT_IN_REGISTRY = ("its evidence is a one-off analysis kept outside the research registry (no frozen candidate, "
                   "no ledger evaluation), so there is no registry record to sign")


class MintError(Exception):
    pass


# ---------------------------------------------------------------- canonical JSON (must match js/cards.js)
def es_number(x):
    """A number as JavaScript's JSON.stringify prints it (RFC 8785 section 3.2.2.3)."""
    if isinstance(x, bool):
        raise MintError("bool is not a number")
    if isinstance(x, int):
        if abs(x) > 2 ** 53:
            raise MintError(f"integer too large to sign safely: {x}")
        return str(x)
    if x != x or x in (float("inf"), float("-inf")):
        raise MintError("NaN and Infinity cannot be signed")
    if x == 0:
        return "0"
    sign, r = ("-" if x < 0 else ""), repr(abs(x))
    mant, _, exp = r.partition("e")
    ip, _, fp = mant.partition(".")
    stripped = (ip + fp).lstrip("0")
    digits = stripped.rstrip("0")
    n = len(stripped) + (int(exp) if exp else 0) - len(fp)      # value = 0.digits x 10^n
    k = len(digits)
    if k <= n <= 21:
        return sign + digits + "0" * (n - k)
    if 0 < n <= 21:
        return sign + digits[:n] + "." + digits[n:]
    if -6 < n <= 0:
        return sign + "0." + "0" * (-n) + digits
    e = n - 1
    tail = "e" + ("+" if e >= 0 else "-") + str(abs(e))
    return sign + digits[0] + ("." + digits[1:] if k > 1 else "") + tail


def canonical(obj):
    """Canonical JSON text: sorted keys, no spaces, numbers as JavaScript prints them."""
    if obj is None:
        return "null"
    if obj is True:
        return "true"
    if obj is False:
        return "false"
    if isinstance(obj, (int, float)):
        return es_number(obj)
    if isinstance(obj, str):
        return json.dumps(obj, ensure_ascii=False)
    if isinstance(obj, (list, tuple)):
        return "[" + ",".join(canonical(v) for v in obj) + "]"
    if isinstance(obj, dict):
        for key in obj:
            if not isinstance(key, str) or not key.isascii():
                raise MintError(f"card keys must be ASCII strings: {key!r}")
        return "{" + ",".join(json.dumps(k) + ":" + canonical(obj[k]) for k in sorted(obj)) + "}"
    raise MintError(f"cannot sign a {type(obj).__name__}")


def signed_bytes(card):
    return canonical({k: v for k, v in card.items() if k != "signature"}).encode("utf-8")


_ES_VECTORS = [(1.0, "1"), (0.0, "0"), (-0.0, "0"), (0.5, "0.5"), (1e-7, "1e-7"), (1e-6, "0.000001"),
               (1e21, "1e+21"), (1e20, "100000000000000000000"), (0.1 + 0.2, "0.30000000000000004"),
               (5e-324, "5e-324"), (1.5e300, "1.5e+300"), (100.0, "100"), (-2.5, "-2.5"), (123456.789, "123456.789"),
               (1.2345678901234568e20, "123456789012345680000"), (4.5e-5, "0.000045"), (8, "8"), (0.085, "0.085")]


def self_check_numbers():
    for value, want in _ES_VECTORS:
        got = es_number(value)
        if got != want:
            raise MintError(f"number formatting self-check failed: {value!r} -> {got!r}, expected {want!r}")


# ---------------------------------------------------------------- read-only helpers
def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def read_json(path):
    raw = Path(path).read_bytes()
    return json.loads(raw.decode("utf-8")), sha256_bytes(raw)


def tree_files(root):
    out = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d != "__pycache__")
        for fn in filenames:
            if fn.endswith(".pyc"):
                continue
            p = Path(dirpath) / fn
            if p.is_symlink():
                raise MintError(f"links are not allowed in a frozen candidate: {p.name}")
            raw = p.read_bytes()
            out.append({"path": p.relative_to(root).as_posix(), "sha256": sha256_bytes(raw), "bytes": len(raw)})
    out.sort(key=lambda f: f["path"])
    return out


def tree_sha256(files):
    h = hashlib.sha256()
    for f in files:
        h.update(f"{f['path']}\0{f['sha256']}\n".encode("utf-8"))
    return h.hexdigest()


class Ledger:
    def __init__(self, path):
        self.evals, self.starts, self.registered, self.status = {}, {}, {}, {}
        self.protocol = {}                       # track -> [event, ...] in ledger order
        self.lines = 0
        for no, raw in enumerate(Path(path).read_bytes().split(b"\n"), 1):
            if not raw.strip():
                continue
            self.lines += 1
            e = json.loads(raw.decode("utf-8"))
            ev = e.get("event")
            if ev == "evaluate_end":
                self.evals[(e["candidate"], e["split"], e["evaluation"])] = dict(
                    e, line=no, line_sha256=sha256_bytes(raw.rstrip(b"\r")))
            elif ev == "evaluate_start":
                self.starts[(e["candidate"], e["split"], e["evaluation"])] = e
            elif ev == "candidate_register":
                self.registered[e["candidate"]] = e
            elif ev == "candidate_status":
                self.status[e["candidate"]] = e["new"]
            elif ev in ("protocol_freeze", "protocol_amend"):
                self.protocol.setdefault(e["track"], []).append(e)


def get_path(metrics, path):
    node = metrics
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node


def people_for(track, path, metrics):
    """(number of people behind a metric, where that count is stored, the stored counts) - nothing is estimated."""
    m = get_path(metrics, path)
    base_path, _, key = path.rpartition(".")
    base = get_path(metrics, base_path) if base_path else metrics
    pre = base_path + "." if base_path else ""
    stored = {k: v for k, v in m.items() if k.startswith("n_") and isinstance(v, int) and not isinstance(v, bool)}
    if "n_subjects" in m:
        return m["n_subjects"], path + ".n_subjects", stored
    if track == "pacecheck":
        hit = re.fullmatch(r"(sensitivity|wrong_rate_flag_fraction|slow_rhythm_flag_fraction|free_flag_fraction)"
                           r"_w(\d+)(_at_1pct)?", key)
        if hit:
            kind = {"sensitivity": "positive", "wrong_rate_flag_fraction": "wrong_rate",
                    "slow_rhythm_flag_fraction": "slow_rhythm", "free_flag_fraction": "free"}[hit.group(1)]
            c = base["counts"][f"{kind}_w{hit.group(2)}"]
            return c["subjects"], f"{pre}counts.{kind}_w{hit.group(2)}.subjects", dict(c)
    if track == "breath":
        nk, bk = ("n_subjects_slow", "n_bursts_slow") if key == "mae_slow" else ("n_subjects", "n_bursts")
        if nk in base:
            return base[nk], pre + nk, {k: base[k] for k in (nk, bk) if k in base}
    if "n_severe" in m and "n_clear" in m:
        return m["n_severe"] + m["n_clear"], f"{path}.n_severe + {path}.n_clear", stored
    if isinstance(base.get("n_subjects"), int):
        return base["n_subjects"], pre + "n_subjects", stored
    return None, None, stored


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


# ---------------------------------------------------------------- building cards
class Minter:
    def __init__(self):
        self.ledger = Ledger(LEDGER)
        self.features, _ = read_json(FEATURES_JSON)
        self.protocols, self.trees, self.checks = {}, {}, {}
        self.cards, self.not_carded, self.pending = [], [], []

    def ok(self, name, n=1):
        self.checks[name] = self.checks.get(name, 0) + n

    def protocol(self, track):
        if track not in self.protocols:
            doc, sha = read_json(PROTOCOLS / f"{track}.json")
            defs = {}
            for d in [doc.get("primary", {})] + list(doc.get("secondary", [])):
                if isinstance(d, dict) and "name" in d:
                    defs[d["name"]] = d
            self.protocols[track] = {"sha256": sha, "primary": doc.get("primary", {}).get("name"), "defs": defs}
        return self.protocols[track]

    def candidate(self, cid):
        if cid not in self.trees:
            root = FROZEN / cid
            if not root.is_dir():
                raise MintError(f"{cid}: no frozen folder")
            files = tree_files(root)
            reg = self.ledger.registered.get(cid)
            if reg is None:
                raise MintError(f"{cid}: no candidate_register event in the ledger")
            sha = tree_sha256(files)
            if sha != reg["tree_sha256"]:
                raise MintError(f"{cid}: frozen files no longer hash to what the ledger recorded at registration")
            self.ok("frozen_files_hash_equals_ledger_registration")
            meta, _ = read_json(root / "candidate.json")
            self.trees[cid] = {"sha256": sha, "files": files, "registered_at": reg["ts"], "track": meta["track"]}
        return self.trees[cid]

    def protocol_record(self, track, at_eval):
        proto = self.protocol(track)
        events = self.ledger.protocol.get(track, [])
        in_ledger = [e for e in events if at_eval in (e.get("sha256"), e.get("new"))]
        rec = {"file": f"research/protocol/{track}.json", "sha256_at_evaluation": at_eval,
               "file_sha256_now": proto["sha256"], "matches_file_now": at_eval == proto["sha256"],
               "in_ledger": bool(in_ledger), "ledger_recorded_at": in_ledger[0]["ts"] if in_ledger else None}
        if rec["matches_file_now"]:
            rec["note"] = ("The protocol file on disk hashes to the value recorded for this evaluation."
                           + ("" if in_ledger else " The ledger has no freeze event for this track."))
            self.ok("protocol_hash_equals_file_now")
        else:
            later = [e for e in events if e["event"] == "protocol_amend" and e["old"] == at_eval]
            if not (in_ledger and later and later[-1]["new"] == proto["sha256"]):
                raise MintError(f"{track}: protocol hash at evaluation is neither the file on disk nor an earlier "
                                "version the ledger explains")
            rec["note"] = ("This evaluation ran under the earlier frozen protocol; the protocol was amended "
                           f"afterwards (ledger {later[-1]['ts']}): {later[-1]['reason']}")
            rec["amended_at"] = later[-1]["ts"]
            self.ok("protocol_hash_is_earlier_version_explained_by_ledger")
        return rec

    def metric(self, track, metrics, path, label):
        m = get_path(metrics, path)
        if not isinstance(m, dict) or "value" not in m or "ci" not in m:
            raise MintError(f"{track}: no stored metric at {path}")
        proto = self.protocol(track)
        d = proto["defs"].get(path, {})
        n, n_key, counts = people_for(track, path, metrics)
        out = {"label": label, "key": path, "primary": path == proto["primary"],
               "direction": d.get("direction"), "definition": d.get("definition"),
               "value": m["value"], "ci95": list(m["ci"]), "n_people": n, "n_people_key": n_key, "counts": counts}
        if n is not None and n < MIN_GROUP:
            out.update(value=None, ci95=None, suppressed=f"fewer than {MIN_GROUP} people")
            self.ok("metrics_suppressed_small_group")
        return out

    def card(self, kind, name, cid, split, wanted, extra):
        """wanted: [(path, label)]. Returns None when the registry has no result for this split."""
        path = RESULTS / cid / f"{split}.json"
        if not path.exists():
            return None
        res, res_sha = read_json(path)
        cand = self.candidate(cid)
        track = cand["track"]
        if res.get("candidate_id") != cid or res.get("split") != split or res.get("exit") != "ok":
            raise MintError(f"{cid}/{split}: result file does not describe a clean run of this candidate and split")
        key = (cid, split, res["evaluation_id"])
        end, start = self.ledger.evals.get(key), self.ledger.starts.get(key)
        if end is None or end.get("exit") != "ok":
            raise MintError(f"{cid}/{split}: the ledger has no clean evaluate_end for evaluation {key[2]}")
        self.ok("evaluation_found_in_ledger")
        proto = self.protocol(track)
        paths = [p for p, _ in wanted]
        if proto["primary"] and proto["primary"] not in paths and get_path(res["metrics"], proto["primary"]):
            wanted = [(proto["primary"], proto["primary"])] + list(wanted)
        fid = slug(name)
        card = {
            "card_version": 1,
            "card_id": f"{fid}__{cid}__{split}",
            "kind": kind,
            "feature_id": fid,
            "feature": name,
            "candidate_id": cid,
            "track": track,
            "split": SPLIT_NAME[split],
            "registry_split": split,
            "sealed_split": SEALED[split],
            "intended_use": INTENDED_USE,
            "code_sha256": cand["sha256"],
            "protocol_sha256": res["protocol_sha256"],
            "evaluated_at": end["ts"],
            "metrics": [self.metric(track, res["metrics"], p, label) for p, label in wanted
                        if get_path(res["metrics"], p) is not None],
            "metrics_not_in_this_split": [{"label": label, "key": p} for p, label in wanted
                                          if get_path(res["metrics"], p) is None],
            "provenance": {
                "code": {"recipe": CODE_RECIPE, "files": cand["files"], "registered_at": cand["registered_at"],
                         "equals_ledger_tree_sha256": True},
                "protocol": self.protocol_record(track, res["protocol_sha256"]),
                "benchmark": {"version": res.get("benchmark_version"), "sha256": res.get("benchmark_sha256")},
                "harness_sha256": res.get("harness_sha256"),
                "result_file": {"path": f"results/{cid}/{split}.json", "sha256": res_sha},
                "evaluation": {"id": res["evaluation_id"], "started_at": start["ts"] if start else None,
                               "ended_at": end["ts"], "exit": end["exit"], "ledger_line": end["line"],
                               "ledger_line_sha256": end["line_sha256"],
                               "result_file_finished_at": res.get("finished_at")},
                "registry_status": self.ledger.status.get(cid),
            },
        }
        card.update(extra)
        return card

    def add(self, card):
        self.cards.append(card)
        self.ok(f"cards_{card['kind']}")

    def resolve(self, cid, number):
        """results.json label -> registry path, proven by value on every split results.json quotes."""
        label = number["metric"]
        path = LABEL_TO_PATH.get(label, label)
        compared = 0
        for split in ("val", "final"):
            quoted = number.get(split)
            if not isinstance(quoted, dict):
                if quoted == "not in this split" and get_path(
                        read_json(RESULTS / cid / f"{split}.json")[0]["metrics"], path) is not None:
                    raise MintError(f"{cid}/{split}: results.json says '{label}' is absent but the registry has it")
                continue
            res, _ = read_json(RESULTS / cid / f"{split}.json")
            m = get_path(res["metrics"], path)
            if not isinstance(m, dict) or m.get("value") != quoted["value"] or list(m.get("ci", [])) != quoted["ci95"]:
                raise MintError(f"{cid}/{split}: features/results.json '{label}' is not the registry's {path}")
            compared += 1
        if not compared:
            raise MintError(f"{cid}: features/results.json quotes no number for '{label}'")
        self.ok("results_json_numbers_equal_registry", compared)
        return path

    def build(self):
        self_check_numbers()
        for feat in self.features["features"]:
            by_cand = {}
            for number in feat["numbers"]:
                by_cand.setdefault(number["candidate"], []).append((self.resolve(number["candidate"], number),
                                                                    number["metric"]))
            if not by_cand:
                self.not_carded.append({"name": feat["name"], "kind": "feature",
                                        "reason": "no tournament and no sealed result: nothing to sign"})
                continue
            claims = [c.strip() for c in feat["do_not_claim"].split(";") if c.strip() and c.strip() != "-"]
            extra = {"function": feat["py"], "what_it_does": feat["does"], "caveat": feat["caveat"],
                     "safe_wording": feat["slide"], "do_not_claim": claims}
            for cid, wanted in by_cand.items():
                for split in ("val", "final"):
                    card = self.card("feature", feat["name"], cid, split, wanted, extra)
                    if card is None:
                        self.pending.append({"name": feat["name"], "candidate_id": cid, "split": SPLIT_NAME[split],
                                             "reason": "the registry holds no result for this split yet"})
                    else:
                        self.add(card)
        for neg in self.features.get("completed_negative_results", []):
            src = NEGATIVES.get(neg["name"])
            if src is None:
                self.not_carded.append({"name": neg["name"], "kind": "negative_result", "reason": NOT_IN_REGISTRY})
                continue
            cands = src["candidates"]
            if cands == "promoted":
                cands = sorted(c for c, s in self.ledger.status.items() if s == "promoted"
                               and (FROZEN / c / "candidate.json").exists()
                               and read_json(FROZEN / c / "candidate.json")[0].get("track") == src["track"])
            extra = {"statement": neg["result"], "do_not_claim": []}
            for cid in cands:
                card = self.card("negative_result", neg["name"], cid, src["split"],
                                 [(m, m) for m in src["metrics"]], extra)
                if card is None:
                    raise MintError(f"{neg['name']}: {cid} has no {src['split']} result")
                self.add(card)
        ids = [c["card_id"] for c in self.cards]
        if len(set(ids)) != len(ids):
            raise MintError("duplicate card ids")
        return self


# ---------------------------------------------------------------- key and signing
def load_or_create_key():
    """The signing key lives outside the project and is created exactly once. It is never printed."""
    key_path = KEY_PATH.resolve()
    if PROJECT.resolve() in key_path.parents:
        raise MintError("the signing key must live outside the project folder")
    if key_path.exists():
        return serialization.load_pem_private_key(key_path.read_bytes(), password=None), False
    key_path.parent.mkdir(parents=True, exist_ok=True)
    key = Ed25519PrivateKey.generate()
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption())
    with open(key_path, "xb") as f:           # 'x': never overwrite an existing key
        f.write(pem)
    return key, True


def public_record(key):
    raw = key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return {
        "alg": "Ed25519",
        "key_id": sha256_bytes(raw)[:16],
        "public_key_b64": base64.b64encode(raw).decode("ascii"),
        "public_key_hex": raw.hex(),
        "jwk": {"kty": "OKP", "crv": "Ed25519", "x": base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")},
        "use": "Verifies the signatures on the Even Keel evidence cards (cards.json).",
        "held_by": "The team's own signing key. The private half stays on the team's machine, outside the project.",
        "not": "Not a third-party audit: the same team produced the results and holds the key.",
    }


def sign(obj, key, key_id):
    sig = key.sign(signed_bytes(obj))
    key.public_key().verify(sig, signed_bytes(obj))          # raises if the signature does not verify
    return dict(obj, signature={"alg": "Ed25519", "key_id": key_id, "value": base64.b64encode(sig).decode("ascii")})


def document(minter, key, minted_at):
    pub = public_record(key)
    cards = [sign(c, key, pub["key_id"]) for c in minter.cards]
    manifest = sign({
        "manifest_version": 1,
        "minted_at": minted_at,
        "intended_use": INTENDED_USE,
        "card_count": len(cards),
        "cards": {c["card_id"]: sha256_bytes(signed_bytes(c)) for c in cards},
        "pending": minter.pending,
        "not_carded": minter.not_carded,
    }, key, pub["key_id"])
    doc = {
        "schema": "evenkeel.cards.v1",
        "about": ("Signed evidence cards. A valid signature means the card's content is what the team's key signed "
                  "when the cards were minted from the research registry. It is not a third-party audit."),
        "intended_use": INTENDED_USE,
        "signing": {"alg": "Ed25519", "key_id": pub["key_id"], "public_key_file": "cards_public_key.json",
                    "signed": "every field of a card except 'signature'",
                    "canonical": "JSON, keys sorted, no spaces, UTF-8, numbers as JavaScript prints them (RFC 8785)",
                    "signature_encoding": "base64"},
        "checks_at_mint": dict(sorted(minter.checks.items()), ledger_lines_read=minter.ledger.lines),
        "manifest": manifest,
        "cards": cards,
    }
    return doc, pub


def strip_time(doc):
    d = json.loads(json.dumps(doc))
    d["manifest"].pop("signature", None)
    d["manifest"].pop("minted_at", None)
    return d


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true",
                    help="re-derive every card from the registry and compare with appdata/cards.json; writes nothing")
    args = ap.parse_args()
    try:
        minter = Minter().build()
        if args.check:
            if not KEY_PATH.exists():
                raise MintError("no signing key yet: mint first")
            key, _ = load_or_create_key()
            fresh, _ = document(minter, key, "check")
            on_disk = json.loads((APPDATA / "cards.json").read_text(encoding="utf-8"))
            same = strip_time(fresh) == strip_time(on_disk)
            print(f"check: {len(fresh['cards'])} cards re-derived from the registry; "
                  + ("identical to appdata/cards.json (signatures included)" if same
                     else "DIFFERENT from appdata/cards.json"))
            return 0 if same else 1
        key, created = load_or_create_key()
        doc, pub = document(minter, key, datetime.now(timezone.utc).isoformat(timespec="seconds"))
        APPDATA.mkdir(exist_ok=True)
        (APPDATA / "cards.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        (APPDATA / "cards_public_key.json").write_text(json.dumps(pub, indent=1) + "\n", encoding="utf-8")
    except MintError as e:
        print(f"refused: {e}")
        return 2
    kinds = {}
    for c in doc["cards"]:
        kinds[(c["kind"], c["split"])] = kinds.get((c["kind"], c["split"]), 0) + 1
    print(f"signing key: {'created' if created else 'reused'} (outside the project); key id {pub['key_id']}")
    print(f"cards: {len(doc['cards'])} signed, {sum(len(c['metrics']) for c in doc['cards'])} metrics; "
          + ", ".join(f"{n} {k} {s}" for (k, s), n in sorted(kinds.items())))
    print("checks: " + ", ".join(f"{k}={v}" for k, v in doc["checks_at_mint"].items()))
    print(f"pending: {len(minter.pending)}; not carded: {len(minter.not_carded)}")
    print(f"wrote {APPDATA / 'cards.json'} and {APPDATA / 'cards_public_key.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
