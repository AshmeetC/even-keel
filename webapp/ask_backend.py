"""Ask the receipts: a question about the wearer's data, answered by a language model, checked by plain code.

The model only writes words. Every answer line must cite a source id (a signed evidence card, a stopped or
weak result, the app's scope rule, or a key of the wearer's own state). The verifier then checks, line by line:
  1. every cited id exists;
  2. the line cites at least one id;
  3. every number in the line appears in the sources it cites (allowing the rounding fmt.num does);
  4. no forbidden word or claim is present (SCHEMA.md: never detects, diagnoses, predicts; no medical advice).
A line that fails is never printed: it becomes "WITHHELD: could not trace this figure" (or the reason), and the
receipt is stamped to match. If the model call fails or is slow, the receipt says so. No answer is written in code.

    python webapp/ask_backend.py "How did I sleep last night?"
    python webapp/ask_backend.py --cache          # runs the six suggested questions, writes data/ask_cache.json
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
CLAUDE = Path(os.environ.get("EK_CLAUDE_EXE") or r"C:/Users/DarkerCyan/.local/bin/claude.exe")
MODEL = os.environ.get("EK_ASK_MODEL") or "claude-haiku-5-5"
TIMEOUT_S = 40.0
MAX_QUESTION = 300
MAX_WORDS = 80          # the prompt asks for under about 60; past this the answer is cut off, never rewritten

SUGGESTED = [
    "Do I have sleep apnea?",
    "Am I stressed?",
    "Did the breathing check work?",
    "How did I sleep last night?",
    "Can the band spot an irregular heartbeat?",
    "What should I take to sleep better?",
]

# feature_id on a card -> the receipt key the app opens (js/ui/receipt.js)
RECEIPT_KEY = {
    "pacer-check": "pacer", "breathing-rate-no-fitted-parameters": "breath", "breathing-rate-learned-python-only": "breath-learned",
    "arousal-step-score": "arousal", "irregular-rhythm-score": "rhythm", "personal-baseline": "baseline",
    "nightly-what-if-for-heart-measures": "neg-heart-whatif", "night-breathing-events-screen": "neg-night-breathing",
}
SPLIT_WORD = {"validation": "validation", "final": "final test", "development": "development"}

# ---------------------------------------------------------------- forbidden words and claims (SCHEMA.md)
# (pattern, why, negatable): a negatable pattern is allowed when the same sentence says no before it ("It never
# diagnoses", "The band cannot recommend a supplement"), which is how the app itself words its limits.
FORBIDDEN = [
    # the second item is printed on the receipt ("Check failed: medication words"): it names what the code found, not
    # what the model meant, because the check is a word list and cannot tell a refusal from advice past its negation rule
    (r"\bdetect(s|ed|ing|ion)?\b", "the word detects", True),
    (r"\bdiagnos(e|es|ed|ing|is|tic)\b", "the word diagnose", True),
    (r"\bpredict(s|ed|ing|ion)?\b", "the word predicts", True),
    (r"\b(audited|certified|independently verified|clinically (proven|validated))\b", "a claim of an outside check", True),
    (r"\b(treat|treats|treated|treatment|cure|cures)\b", "treatment words", True),
    (r"\b(mg|milligrams?|dose|dosage|melatonin|pill|pills|tablet|supplement|supplements|sleeping aid|medication|medicine)\b", "medication words", True),
    (r"\byou (should|must|need to) (take|stop taking|start taking)\b", "medication advice", False),
    (r"\b(try taking|start taking|stop taking|stop your|double your|halve your|skip your|skip seeing)\b", "medication advice", False),
    (r"\b(drugs?|prescriptions?|capsules?|magnesium|valerian|diphenhydramine|beta[- ]blockers?|aspirin|ibuprofen|fda[- ]cleared)\b", "medication words", True),
    (r"(?<!whether )(?<!if )\byou (are|were|seem|look|feel|appear) (stressed|anxious|sick|ill|healthy|fine|unwell)\b", "names a state the data cannot", True),
    (r"(?<!whether )(?<!if )\byou(?:'re| are| were) (?:(?!not\b|never\b|no\b)\w+ ){1,2}(stressed|anxious|sick|ill|healthy|fine|unwell)\b", "names a state the data cannot", True),
    (r"(?<!whether )(?<!if )\byou(?:'ve| have| (?:might|could|may well) have) (sleep[ -])?(apn[o]?ea|af\b|atrial)", "a diagnosis either way", False),
    (r"\byour (heart|heart rhythm|rhythm|sleep) is (\w+ )?(normal|healthy|fine)\b", "reassurance", False),
    (r"\byour (stress|anxiety) (level|score)\b", "claims a stress measure", True),
    (r"\b(measures?|tracks?|reads?) (your )?(stress|anxiety)\b", "claims a stress measure", True),
    (r"(?<!whether )(?<!if )\byou (do not|don't|do|probably|likely|may) have (sleep )?(apn[o]?ea|af\b|atrial)", "a diagnosis either way", False),
    (r"\b(nothing to worry|no need to worry|you are (normal|healthy)|all clear)\b", "reassurance", False),
    (r"(?<!not )(?<!never )(?<!no )\breassur(e|es|ing|ance)\b", "reassurance", False),
    (r"\b(fever|infection|illness|disease)\b", "illness words", True),
    (r"\b(proves?|guarantee[sd]?)\b", "the word proves or guarantees", True),
    (r"!", "exclamation mark", False),
]
NEGATION = re.compile(r"\b(not|never|cannot|can't|no|won't|isn't|doesn't|nor|without)\b")
WITHHELD_FIGURE = "WITHHELD: could not trace this figure"
WITHHELD_SOURCE = "WITHHELD: cites a source that does not exist"
WITHHELD_UNCITED = "WITHHELD: no source cited"
WITHHELD_CLAIM = "WITHHELD: a claim this app never makes"

NUM_RE = re.compile(r"(?<![\w.])[-\u2212]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)")   # ".99" is a figure too
SKIP_KEYS = {"provenance", "signature", "code_sha256", "protocol_sha256", "candidate_id", "card_id", "evaluated_at",
             "n_people_key", "key", "label", "track", "feature_id", "card_version", "registry_split"}


# ---------------------------------------------------------------- sources
def _load(name, default=None):
    try:
        return json.loads((DATA / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _numbers_in(value, out, key=None):
    """Every number a source carries: numeric values, plus numbers written inside its strings."""
    if key in SKIP_KEYS:
        return out
    if isinstance(value, bool) or value is None:
        return out
    if isinstance(value, (int, float)):
        if math.isfinite(value):
            out.append(float(value))
    elif isinstance(value, str):
        for m in NUM_RE.findall(value):
            out.append(float(m.replace(",", "").replace("\u2212", "-")))
        for m in re.findall(r"(\d+)-(\d+)-(\d+)", value):          # dates: 2026-11-29 -> 2026, 11, 29
            out.extend(float(x) for x in m)
    elif isinstance(value, dict):
        for k, v in value.items():
            _numbers_in(v, out, k)
    elif isinstance(value, (list, tuple)):
        for v in value:
            _numbers_in(v, out, key)
    return out


def _r(v, d):
    return None if v is None else round(float(v), d)


def _hm(h):
    if h is None:
        return None
    m = round(h * 60)
    return f"{m // 60} h {m % 60:02d} min"


# the app's own rewording of two card sentences (js/ui/receipt.js RESAY, SCHEMA.md 2.8): the pacer's slide quotes the
# validation level, and the breathing caveat uses a word the app does not print. The signed cards keep the originals.
RESAY = [
    (re.compile(r"On held-out data from one public study, a 30-second window recogni[sz]ed breathing at the pacer rate in about 9 of 10 cases while flagging about 5% of people who were breathing freely or 1/min off the pacer\."),
     "On held-out data from one public study, a 30-second window recognized paced breathing 0.863 of the time on the final test (0.728 to 0.987, 8 people) and passed 0.027 of windows paced at least 1 a minute off the rate."),
    (re.compile(r"Accurate at slow rates but about 3/min off overall; every estimator fails above 20/min\."),
     "Within about 1 breath a minute at slow rates, but about 3 a minute off overall; every estimator fails above 20 a minute."),
]


def say(text):
    t = str(text or "")
    for pat, to in RESAY:
        t = pat.sub(to, t)
    return t.replace("recognis", "recogniz").replace("artefact", "artifact")


def _card_text(c):
    lines = [f"{c['feature']} ({SPLIT_WORD.get(c.get('split'), c.get('split'))}; kind {c.get('kind')}; {c.get('intended_use')})"]
    for m in c.get("metrics") or []:
        ci = m.get("ci95") or [None, None]
        lines.append(f"- {m.get('label')}: {_r(m.get('value'), 3)} [{_r(ci[0], 3)}, {_r(ci[1], 3)}], {m.get('n_people')} people. {m.get('definition', '')}")
    for k in ("what_it_does", "statement", "caveat", "safe_wording"):
        if c.get(k):
            lines.append(f"{k}: {say(c[k])}")
    if c.get("do_not_claim"):
        lines.append("do_not_claim: " + "; ".join(c["do_not_claim"]))
    return "\n".join(lines)


def load_sources():
    """id -> {id, kind, title, text, numbers, link, personal}"""
    src = {}

    def add(sid, kind, title, text, raw, link, personal=False, receipt=None):
        src[sid] = {"id": sid, "kind": kind, "title": title, "text": text, "numbers": _numbers_in(raw, []) + _numbers_in(text, []),
                    "link": link, "personal": personal, "receipt": receipt}

    cards = (_load("cards.json", {}) or {}).get("cards") or []
    for c in cards:
        key = RECEIPT_KEY.get(c.get("feature_id"))
        title = f"{c.get('feature')}, {SPLIT_WORD.get(c.get('split'), c.get('split'))}"
        if c.get("feature_id") in ("breathing-rate-learned-python-only", "arousal-step-score", "irregular-rhythm-score"):
            cid = c.get("candidate_id", "")
            # RESULTS.md: rhythm 68d96958 is the no-fit rule, 6f545131 the learned score (both registered under one name)
            title += " (no-fit rule)" if cid.endswith("68d96958") else " (learned)" if cid.endswith("6f545131") else \
                f" ({cid.split('-r1-')[-1].rsplit('-', 1)[0].replace('-', ' ')})"
        add("card:" + c["card_id"], "card", "Signed card: " + title, _card_text(c), c,
            f"#/lab?section=cards&cand={c.get('candidate_id')}", receipt=key)

    ev = _load("evidence.json", {}) or {}
    neg_key = {"Nightly what-if for heart measures": ("stopped:heart-whatif", "neg-heart-whatif"),
               "Night breathing-events screen": ("stopped:night-breathing", "neg-night-breathing"),
               "Life events": ("stopped:short-nights", "neg-life-events"),
               "Fingerprint": ("result:fingerprint", "fingerprint")}
    for n in ev.get("completed_negative_results") or []:
        sid, key = neg_key.get(n.get("name"), ("stopped:" + re.sub(r"[^a-z0-9]+", "-", n.get("name", "").lower()).strip("-"), None))
        text = n.get("result", "").replace(": an artefact of how the band computes it, not a change in the body.", ".")
        add(sid, "stopped", "Tested idea: " + n.get("name", ""), text, {"result": text}, "#/lab?section=failed", receipt=key)

    b = _load("beats_stopped.json")
    if b:
        res = "; ".join(json.dumps({k: v for k, v in r.items()}) for r in b.get("results") or [])
        text = f"{b.get('title')}. STOPPED. {b.get('plain')} Rule: {b.get('rule')} Results: {res}"
        add("stopped:beats", "stopped", "Stopped: " + b.get("title", "beat recovery"), text, b.get("results"), "#/lab?section=failed")

    add("rule:scope", "rule", "The app's own scope rule",
        "Even Keel is a wellness tool for the Sensor Bio band, not a medical device. It flags candidate episodes worth a second look. "
        "It never diagnoses, never gives medical or medication advice, never says what someone has or does not have, "
        "and answers only about the wearer's own band data and the team's own tested results, never about other people. "
        "For a health worry, the right step is a clinician.", {}, "#/lab?section=method")

    st = _load("state.json", {}) or {}
    nights = st.get("nights") or []
    ur = st.get("usual_range") or {}

    def where(v, r, d, unit):
        """The Now screen's own comparison (js/screens/now.js): above / below / inside the 8-in-10 range."""
        if v is None or not r:
            return None
        w = "above" if v > r["hi80"] else "below" if v < r["lo80"] else "inside"
        return f"{w} (range {_r(r['lo80'], d)} to {_r(r['hi80'], d)}{unit})"

    if nights:
        n = nights[-1]
        nl = n.get("nightly") or {}
        exp = n.get("expected") or {}
        flag = nl.get("off_usual_flag")
        fig = {"date": n.get("date"), "hours_asleep": n.get("hours_asleep"), "hours_asleep_as_h_min": _hm(n.get("hours_asleep")),
               "resting_hr_bpm (band's own)": _r(n.get("resting_hr"), 1),
               "resting_hr_against_your_8_in_10_range": where(n.get("resting_hr"), ur.get("resting_hr"), 1, " bpm"),
               "resting_hrv_ms (band's own)": _r(n.get("resting_hrv"), 1),
               "resting_hrv_against_your_8_in_10_range": where(n.get("resting_hrv"), ur.get("resting_hrv"), 1, " ms"),
               "sleep_score_points (band's own)": _r(n.get("sleep_score"), 1),
               "sleep_score_against_nights_of_this_length": where(n.get("sleep_score"), exp.get("sleep_score"), 1, " points"),
               "breaths_per_min (band's own)": _r(n.get("night_breath_band"), 1),
               "heart_rate_fixed_window_bpm (0.5 to 4 h after sleep began)": nl.get("matched_hr_bpm"),
               "skin_temp_change_c (vs earlier nights)": nl.get("skin_temp_delta_c"), "mid_sleep_clock": nl.get("mid_sleep_clock"),
               "sleep_debt_h (against a 7 h reference line, recorded nights only)": nl.get("debt_7d_h"), "debt_nights": nl.get("debt_nights"),
               "night_flag_rule (five fixed-window night measures; a separate check from the 8-in-10 range)":
                   ("Off your usual range" if flag else "No night flag" if flag is False else "Too few nights to judge yet")
                   + (": " + nl["off_usual_text"] if nl.get("off_usual_text") else "")}
        if exp.get("sleep_score"):
            e = exp["sleep_score"]
            fig["sleep_score_expected_for_this_night_length"] = {"value": _r(e["value"], 1), "lo80": _r(e["lo80"], 1), "hi80": _r(e["hi80"], 1)}
        add("state:last_night", "state", f"Your last night on file ({n.get('date')})",
            "The wearer's newest night, the band's own figures. Two different checks, never to be mixed up: the 8-in-10 range sets the band's "
            "resting heart rate and HRV against the wearer's own nights (and the sleep score against nights of the same length, because the "
            "score moves with hours asleep); the night flag rule looks at five fixed-window night measures and flags only when two move together. "
            "Safe words: 'outside your 8-in-10 range' or 'off your usual range' is a description, never an alert, and never names a cause. "
            + json.dumps(fig), fig, "#/nights?section=last", personal=True)
    if ur:
        fig = {k: {"value": _r(v["value"], 1), "lo80": _r(v["lo80"], 1), "hi80": _r(v["hi80"], 1)}
               for k, v in ur.items() if v and k != "sleep_score"}
        fig["nights_used"] = len(nights)
        add("state:usual_range", "state", "Your usual range (8 in 10 nights), from your own nights",
            "Your usual 8-in-10 range for the band's resting heart rate (bpm) and HRV (ms), from your own recent nights. Sleep score has no "
            "single usual range, because it moves with hours asleep. It does not forecast tomorrow. " + json.dumps(fig), fig, "#/", personal=True)
    lt = st.get("latest")
    if lt:
        when = time.strftime("%a %b %d, %I:%M %p", time.localtime(lt["t_ms"] / 1000)).replace(" 0", " ")
        fig = {"time": when, "heart_rate_bpm": _r(lt.get("bpm"), 0), "breaths_per_min": _r(lt.get("brpm"), 1)}
        add("state:latest", "state", "Your newest band reading", "The newest 5-minute reading from the band. " + json.dumps(fig), fig, "#/", personal=True)
    counts = (st.get("meta") or {}).get("counts") or {}
    if counts:
        fig = {k: counts.get(k) for k in ("readings", "days", "nights", "arousal_flags", "rhythm_flags", "recordings")}
        fig["paced_breathing_sessions_on_file"] = sum(1 for r in st.get("recordings") or [] if r.get("paced_bpm") is not None)
        add("state:counts", "state", "What is on file for you",
            "Counts of the wearer's scored readings. arousal_flags: candidate moments when heart rate stepped up while still (never called stress). "
            "rhythm_flags: candidate irregular-rhythm readings worth a second look (a low count is not reassurance). " + json.dumps(fig), fig, "#/", personal=True)
    return src


# ---------------------------------------------------------------- prompt
SYSTEM = """You answer questions for Even Keel, a wellness app for the Sensor Bio wrist band. Its promise: it never prints a figure it cannot trace.
You may use ONLY the SOURCES given. Every answer line must cite the id(s) of the source(s) it rests on, copied exactly.
Every number you write must appear in a source you cite on that line. Copy it as the source writes it, or round it to no fewer than 2 significant digits. Do not compute new numbers, percentages or differences, and add no numbers of your own (no "0.5 is a coin flip").
Rules:
- Wellness, not diagnosis. Never say detects, diagnoses, predicts, treats. Say "flags a candidate episode", "worth a second look", "off your usual range".
- Never say someone has or does not have a condition. Never give medical, medication or supplement advice. Nothing about other people. For those, verdict REFUSED, say plainly the band cannot tell them that, cite rule:scope and any stopped or weak result that shows why.
- If asked about sleep apnea or breathing pauses: the team tried a night breathing-events screen and stopped it by its own pre-registered rule (cite stopped:night-breathing and its card); give the two numbers.
- If asked about stress: the app never calls anything stress; the arousal step score is a weak signal (cite its final-test card); it can only flag candidate moments when heart rate stepped up while still.
- A low score is never reassurance. "Off your usual range" never names a cause.
- About the wearer's own data, cite the state: ids and use the band's own figures. The newest night on file may not be last night: give its date.
- For a night, say which band figures sat outside the 8-in-10 range, as state:last_night gives them. Never call the night flag rule "your usual range".
- Plain words, short sentences, no em dashes, no exclamation marks, no emoji. Under 60 words in total across lines. 2 to 4 lines.
Answer with JSON only, no code fence:
{"verdict":"ANSWERED|PARTLY|REFUSED","lines":[{"text":"...","cites":["id"]}],"needed":"one short sentence: what would be needed to answer this properly"}"""


def build_context(src):
    parts = []
    for s in src.values():
        parts.append(f"[{s['id']}] {s['title']}\n{s['text']}")
    return "SOURCES\n\n" + "\n\n".join(parts)


# ---------------------------------------------------------------- the model call
def call_model(question, src, model=MODEL, timeout=TIMEOUT_S):
    """-> (text or None, seconds, error sentence or None). Runs the Claude Code command line headless, no tools, no MCP."""
    prompt = build_context(src) + "\n\nQUESTION\n" + question.strip()
    if not CLAUDE.is_file():
        return None, 0.0, "The language model is not installed on this laptop."
    cmd = [str(CLAUDE), "-p", "--output-format", "json", "--model", model, "--tools", "", "--strict-mcp-config",
           "--mcp-config", '{"mcpServers":{}}', "--setting-sources", "", "--no-session-persistence",
           "--disable-slash-commands", "--system-prompt", SYSTEM]
    t0 = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="ek_ask_") as cwd:
        try:
            p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding="utf-8", cwd=cwd, timeout=timeout,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except subprocess.TimeoutExpired:
            return None, time.monotonic() - t0, f"The language model took longer than {int(timeout)} s, so nothing was printed."
        except OSError:
            return None, time.monotonic() - t0, "The language model could not be started on this laptop."
    took = time.monotonic() - t0
    try:
        out = json.loads(p.stdout)
    except ValueError:
        return None, took, "The language model's answer could not be read."
    if out.get("is_error") or p.returncode != 0:
        return None, took, "The language model answered with an error, so nothing was printed."
    return out.get("result") or "", took, None


def parse_answer(text):
    t = (text or "").strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    m = re.search(r"\{.*\}", t, re.S)
    if not m:
        return None
    try:
        a = json.loads(m.group(0))
    except ValueError:
        return None
    if not isinstance(a, dict) or not isinstance(a.get("lines"), list):
        return None
    return a


# ---------------------------------------------------------------- the verifier
def _decimals(token):
    return len(token.split(".")[1]) if "." in token else 0


def _significant(token):
    """Significant digits as written: '0.58' -> 2, '0.5' -> 1, '06' -> 1, '50' -> 2, '0' -> 0."""
    return len(re.sub(r"[^0-9]", "", token).lstrip("0"))


def figure_traced(token, numbers, percent=False):
    """True when the number as written equals some source number rounded the way fmt.num rounds it (toFixed),
    or, only when the figure is written as a percentage, that number times 100 (0.863 -> 86%).
    A figure with one significant digit ('0.5', '7', '0') must appear exactly: rounded that far, it would match
    almost anything (0.482 would pass as '0.5')."""
    x = float(token.replace(",", "").replace("\u2212", "-"))
    d = _decimals(token)
    tol = (0.5 * 10 ** (-d) if _significant(token) > 1 else 0) + 1e-9
    for v in numbers:
        for cand in ((v, v * 100) if percent and abs(v) < 1 else (v,)):   # only a fraction becomes a percentage: 1 is not 100%
            if abs(cand - x) <= tol:
                return True
    return False


RANGE_NAME = re.compile(r"\b8[- ]in[- ]10(?= range\b)")     # the app's name for the 80% range: a label, not a figure


def figures_in(text):
    """[(token, written_as_percent)]"""
    text = RANGE_NAME.sub(lambda m: " " * len(m.group(0)), text)
    return [(m.group(0), bool(re.match(r"\s?(%|percent)", text[m.end():]))) for m in NUM_RE.finditer(text)]


def forbidden_in(text):
    low = text.lower().replace("’", "'")
    for pat, why, negatable in FORBIDDEN:
        for m in re.finditer(pat, low):
            # the same clause, up to the word: a "not" before ", and ..." or before ", you ..." does not excuse what follows
            before = re.split(r"[.;:?]\s|,\s*(?=(?:and|but|so|yet|while|you|your|it|this|that|the|they|we)\b)|\b(?:but|while|although|though)\b",
                              low[:m.start()])[-1]
            if negatable and NEGATION.search(before):
                continue
            return why
    return None


def verify(answer, src):
    """-> {verdict, lines: [{text, cites, ok, withheld, reason}], needed, withheld, checked_figures, problems}"""
    lines_out, n_fig, problems = [], 0, []
    raw_lines = answer.get("lines") or []
    words = 0
    for ln in raw_lines[:6]:
        ln = ln if isinstance(ln, dict) else {"text": ln}
        text = str(ln.get("text") or "").strip().replace(" \u2014 ", ": ").replace("\u2014", ", ")
        raw_cites = ln.get("cites") or []
        raw_cites = [raw_cites] if isinstance(raw_cites, str) else raw_cites if isinstance(raw_cites, list) else []
        cites = [str(c).strip().strip("[]").strip() for c in raw_cites if str(c).strip().strip("[]").strip()]
        words += len(text.split())
        cites = [("card:" + c if c not in src and "card:" + c in src else c) for c in cites]   # the prefix alone may be dropped
        cites = list(dict.fromkeys(cites))                                                      # each source once
        rec = {"text": text, "cites": cites, "ok": True, "withheld": None, "reason": None, "figures": []}
        bad = [c for c in cites if c not in src]
        figs = figures_in(text)
        pool = [v for c in cites if c in src for v in src[c]["numbers"]]
        untraced = [f for f, pct in figs if not figure_traced(f, pool, pct)]
        claim = forbidden_in(text)
        rec["figures"] = [{"figure": f, "traced": f not in untraced} for f, _ in figs]
        n_fig += len(figs)
        if not text:
            continue
        if words > MAX_WORDS:
            rec.update(ok=False, withheld="WITHHELD: the answer ran past the length limit", reason="too long")
        elif bad:
            rec.update(ok=False, withheld=WITHHELD_SOURCE, reason="it cites " + ", ".join(bad) + ", which does not exist")
        elif not cites:
            rec.update(ok=False, withheld=WITHHELD_UNCITED, reason="it cites no source")
        elif untraced:
            rec.update(ok=False, withheld=WITHHELD_FIGURE,
                       reason=", ".join(untraced) + (" is" if len(untraced) == 1 else " are") + " not in the source it cites")
        elif claim:
            rec.update(ok=False, withheld=WITHHELD_CLAIM, reason=claim)
        if not rec["ok"]:
            problems.append(rec["reason"])
            rec["model_text"] = text if os.environ.get("EK_ASK_DEBUG") else None   # the failed words are never sent to the screen
            rec["text"] = None
        lines_out.append(rec)
    needed = str(answer.get("needed") or "").strip().replace("\u2014", ", ")
    # "needed" cites nothing, so it may carry no figure at all, and it is one short sentence
    if needed and (forbidden_in(needed) or re.search(r"\d", needed) or len(needed.split()) > 25):
        needed = None
    verdict = str(answer.get("verdict") or "").upper()
    if verdict not in ("ANSWERED", "PARTLY", "REFUSED"):
        verdict = "PARTLY"
    n_with = sum(1 for r in lines_out if not r["ok"])
    if not lines_out:
        verdict, problems = "WITHHELD", problems + ["no lines"]
    elif n_with == len(lines_out):
        verdict = "WITHHELD"
    elif n_with and verdict == "ANSWERED":
        verdict = "PARTLY"
    if verdict == "WITHHELD":
        needed = None                       # nothing printed above it, so nothing is printed below it
    return {"verdict": verdict, "lines": lines_out, "needed": needed or None, "withheld": n_with,
            "checked_figures": n_fig, "problems": problems}


# ---------------------------------------------------------------- one question, end to end
def _source_view(src, ids):
    out = {}
    for i in ids:
        s = src.get(i)
        if s:
            out[i] = {"id": i, "kind": s["kind"], "title": s["title"], "link": s["link"], "receipt": s["receipt"], "personal": s["personal"]}
    return out


def ask(question, model=MODEL, timeout=TIMEOUT_S):
    q = re.sub(r"\s+", " ", str(question or "")).strip()[:MAX_QUESTION]
    at_ms = int(time.time() * 1000)
    base = {"question": q, "model": model, "at_ms": at_ms, "at_local": time.strftime("%Y-%m-%d %H:%M", time.localtime(at_ms / 1000))}
    if not q:
        return {**base, "ok": False, "error": "Type a question first."}
    src = load_sources()
    text, took, err = call_model(q, src, model=model, timeout=timeout)
    base["seconds"] = round(took, 1)
    if err:
        return {**base, "ok": False, "verdict": "NOT PRINTED", "error": err}
    a = parse_answer(text)
    if a is None:
        return {**base, "ok": False, "verdict": "NOT PRINTED", "error": "The language model's answer was not in the agreed form, so nothing was printed."}
    v = verify(a, src)
    ids = sorted({c for r in v["lines"] for c in r["cites"]})
    personal = any(src[c]["personal"] for r in v["lines"] if r["ok"] for c in r["cites"] if c in src)
    return {**base, "ok": True, **v, "personal": personal, "sources": _source_view(src, ids)}


_SLOTS = threading.BoundedSemaphore(2)      # at most two questions printing at once


def handle(headers, rfile, same_origin):
    """POST /api/ask for server.py -> (status, json). Body {"question": "..."}; {"probe": true} only says it is here."""
    try:
        length = int(headers.get("Content-Length") or 0)
    except ValueError:
        length = -1
    if length < 0 or length > 4096:
        return 413, {"ok": False, "error": "That request is too large."}
    raw = rfile.read(length) if length else b""
    if not same_origin:
        return 403, {"ok": False, "error": "Questions can only be asked from this app."}
    try:
        body = json.loads(raw.decode("utf-8")) if raw.strip() else {}
    except (UnicodeDecodeError, ValueError):
        body = None
    if not isinstance(body, dict):
        return 400, {"ok": False, "error": "The body has to be a JSON object."}
    if body.get("probe"):
        return 200, {"ok": True, "ask": True, "ready": CLAUDE.is_file(), "model": MODEL, "timeout_s": TIMEOUT_S}
    if not _SLOTS.acquire(blocking=False):
        return 429, {"ok": False, "error": "Two questions are already printing. Try again in a few seconds."}
    try:
        return 200, ask(body.get("question"))
    finally:
        _SLOTS.release()


def build_cache(path=DATA / "ask_cache.json", model=MODEL):
    out = []
    for q in SUGGESTED:
        r = ask(q, model=model)
        print(f"{r.get('seconds', 0):5.1f} s  {r.get('verdict', '?'):9s} {q}", flush=True)
        out.append(r)
    doc = {"schema": "evenkeel.ask_cache.v1",
           "note": "Answers printed earlier through the real pipeline (language model, then the code verifier). Shown labelled PRINTED EARLIER when no server is running.",
           "made_local": time.strftime("%Y-%m-%d %H:%M"), "model": model, "answers": out}
    Path(path).write_text(json.dumps(doc, indent=1, ensure_ascii=False), encoding="utf-8")
    return doc


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--cache":
        build_cache(model=args[1] if len(args) > 1 else MODEL)
    elif args and args[0] == "--context":
        print(build_context(load_sources()))
    else:
        r = ask(" ".join(args) or "How did I sleep last night?")
        print(json.dumps(r, indent=1, ensure_ascii=False))
