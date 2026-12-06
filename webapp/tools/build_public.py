"""Build a public, read-only static copy of the Even Keel app (no server, no sync, no live relay).

    python webapp/tools/build_public.py                 # both variants
    python webapp/tools/build_public.py --variant guest
    python webapp/tools/build_public.py --accounts      # only if the account functions (webapp/vercel/api) are deployed with it
    python webapp/tools/build_public.py --deploy        # THE FOLDER TO DEPLOY: public_build/deploy/even-keel/ (see public_build/DEPLOY.md)

Writes public_build/<variant>/ at the repository root:
  wearer  the app with data/state.json (the presenter's own readings; publishing them is the presenter's choice)
  guest   no one's personal readings: data/state.json, data/optical_recordings.json and data/dutycycle.json are left out,
          a small data/guest_state.json carries only the app's fixed thresholds (no readings), every prototype page
          that reads the wearer's data is replaced by a poster saying so, the Bench pictures of those pages become a
          plain "no readings" card, and data/ask_cache.json keeps only the answers marked "personal": false.
Both leave out tools/, vercel/ (server code), server.py, every *.py, *.md and report file, shots, caches and test fixtures.
index.html gets <meta name="evenkeel-public" content="<variant>"> so js/ui/publicmode.js knows it is a public copy
without asking a server, and <meta name="evenkeel-cards-key"> with the pinned signing key id (state.thresholds.cards_key_id).
The build fails if any text file in the output holds a name, an email address, a token or key, or a C:/Users or E:/ path.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

WEBAPP = Path(__file__).resolve().parents[1]
REPO = WEBAPP.parent
OUT = REPO / "public_build"

# what is never copied, in either variant
SKIP_DIRS = {"tools", "__pycache__", "shots", "node_modules", ".git",
             "vercel"}                         # the accounts back end's server code (webapp/vercel): never served as static files
SKIP_FILES = {"server.py", "build_state.py", "run_demo.ps1", "LEAD_NOTES.txt",
              "long_test.csv.txt"}             # a 7.7 MB synthetic test fixture for proto/yourband (?file=), never opened by the app
SKIP_SUFFIX = {".py", ".pyc", ".md", ".ps1", ".mjs", ".h"}
SKIP_NAME_RE = re.compile(r"(_REPORT|_REVIEW|_PLAN)\.json$|^REPORT|^NOTES", re.I)
# one person's readings: left out of the guest copy (data/SCHEMA.md sections 0 and 2; the files' own "what" lines)
PERSONAL = {
    "data/state.json": "the wearer's readings, nights, days, heart-rate map and recordings (SCHEMA.md section 2)",
    "data/optical_recordings.json": "the wearer's own raw green optical signal and beat intervals (its own 'what' line)",
    "data/dutycycle.json": "a simulation run on one wearer's own interval export (its 'source.wearer' line)",
    "data/ask_cache.json": "saved Ask answers that quote the wearer's own figures (ASK_REPORT.md, wire-up 3)",
}
# a prototype folder that fetches any of these is replaced by a poster in the guest copy
PERSONAL_REFS = re.compile(r"(state|optical_recordings|dutycycle)\.json[\"'`]|\"state\", \"evidence\"|\[\"state")
TEXT_SUFFIX = {".html", ".css", ".js", ".json", ".csv", ".txt", ".svg", ".webmanifest"}
# signed or hashed files are copied byte for byte (a changed byte would void a signature or a parity hash)
UNTOUCHED = {"cards.json", "cards_public_key.json", "rhythm_model.js", "rhythm_learned.js", "exportlab_sample.csv", "exportlab_sample.csv.txt"}
SEP = r"(?:\\\\|\\|/)+"
# provenance lines name files on the builder's drives: keep the project-relative part, drop the drive and the user folder
PATH_RULES = [
    (re.compile(r"[Cc]:" + SEP + r"Users" + SEP + r"[^\\/\"'\s]+" + SEP), "~/"),
    (re.compile(r"(?<![A-Za-z0-9])[Ee]:" + SEP), "data-drive/"),
]


def strip_paths(text: str) -> str:
    for rx, to in PATH_RULES:
        text = rx.sub(to, text)
    return text


def want(rel: Path) -> bool:
    if any(p in SKIP_DIRS or p.startswith(".") for p in rel.parts):     # also .env, .vercel, .git and any other dotfile
        return False
    if re.search(r"\.(env|pem|key)$|secret|credential", rel.name, re.I):
        return False
    if rel.name in SKIP_FILES or rel.suffix.lower() in SKIP_SUFFIX or SKIP_NAME_RE.search(rel.name):
        return False
    if rel.parts[0] == "proto" and rel.name == "test.mjs":
        return False
    return True


def private_words():
    """Words that must never appear in the output: this machine's user name and the git identity (never printed)."""
    words = set()
    for k in ("USERNAME", "USER"):
        v = os.environ.get(k)
        if v and len(v) >= 4:
            words.add(v)
    for key in ("user.name", "user.email"):
        try:
            v = subprocess.run(["git", "config", key], cwd=REPO, capture_output=True, text=True, timeout=10).stdout.strip()
        except Exception:
            v = ""
        if v and len(v) >= 4:
            words.add(v)
            if "@" in v:
                words.add(v.split("@")[0])
            else:
                words.update(p for p in v.split() if len(p) >= 4)
    return words


SCANS = [
    ("an email address", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")),
    ("a path under C:/Users", re.compile(r"[Cc]:[\\/]+Users", re.I)),
    ("a path on E:", re.compile(r"(?<![A-Za-z0-9])[Ee]:[\\/]+[A-Za-z_]")),
    ("a private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY|\"(?:private_key|d)\"\s*:\s*\"[A-Za-z0-9_\-+/=]{20,}\"")),
    ("a bearer token", re.compile(r"Bearer\s+[A-Za-z0-9._~+/-]{16,}")),
    ("an API key", re.compile(r"(api[_-]?key|secret|access[_-]?token)\s*[\"']?\s*[:=]\s*[\"'][A-Za-z0-9._-]{12,}", re.I)),
    ("a .evenkeel_keys path", re.compile(r"\.evenkeel_keys")),
]
# known harmless matches (a public package scope, not an address)
EMAIL_OK = re.compile(r"^[^@]+@(?:\d+\.)+\d+$|@media|@import|@font-face|@keyframes|@supports|@container|@layer|@property|@page", re.I)


def scan(root: Path):
    words = private_words()
    problems = []
    for f in sorted(root.rglob("*")):
        if not f.is_file() or f.suffix.lower() not in TEXT_SUFFIX or ".vercel" in f.relative_to(root).parts:
            continue
        text = f.read_text(encoding="utf-8", errors="replace")
        rel = f.relative_to(root).as_posix()
        for what, rx in SCANS:
            for m in rx.finditer(text):
                if what == "an email address" and EMAIL_OK.search(m.group(0)):
                    continue
                problems.append(f"{rel}: {what} at offset {m.start()}")
                break
        low = text.lower()
        for w in words:
            if w.lower() in low:
                problems.append(f"{rel}: a private name or identity (not printed)")
                break
    return problems


POSTER = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Not in this copy | Even Keel</title>
<style>
@font-face{{font-family:Archivo;src:url("{up}fonts/archivo-var-latin.woff2") format("woff2");font-weight:100 900;font-stretch:62% 125%}}
html{{background:#F2E8D3;color:#0C0A08}}body{{margin:0;font:17px/1.5 system-ui,sans-serif;padding:8vw 6vw;max-width:46rem}}
h1{{font-family:Archivo,system-ui;font-stretch:62%;font-weight:900;text-transform:uppercase;font-size:clamp(44px,12vw,120px);line-height:.86;margin:0 0 24px;letter-spacing:-.01em}}
.tag{{display:inline-block;border:3px solid #FF3D2E;color:#FF3D2E;font:800 14px/1 system-ui;letter-spacing:.12em;text-transform:uppercase;padding:8px 10px;transform:rotate(-2deg);margin-bottom:28px}}
a{{color:#0C0A08;font-weight:700}}p{{max-width:36rem}}
</style></head><body>
<p class="tag">Public site</p>
<h1>No readings in this copy</h1>
<p>This page runs on one wearer's own band readings. This public copy carries no one's personal readings for it, so the page stays on the presenter's laptop.</p>
<p><a href="{up}index.html#/bench">Back to More</a> &nbsp; <a href="{up}index.html#/judge">Check a signed receipt</a></p>
</body></html>
"""


def no_readings_picture(path: Path) -> bool:
    """Overwrite a Bench picture with a plain bone card that says the copy holds no readings. False if Pillow is missing."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception:
        return False
    w, h = 800, 500
    try:
        with Image.open(path) as old:
            w, h = old.size
    except Exception:
        pass
    img = Image.new("RGB", (w, h), (242, 232, 211))
    dr = ImageDraw.Draw(img)

    def font(size):
        for name in ("impact.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"):
            for base in (Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts", Path("/usr/share/fonts/truetype/dejavu")):
                try:
                    return ImageFont.truetype(str(base / name), size)
                except Exception:
                    continue
        return ImageFont.load_default()
    s = h / 500
    # top left only: the Bench lays its number (bottom left) and its stamp (right) over the picture
    big, tag = font(int(64 * s)), font(int(22 * s))
    x, y = int(40 * s), int(36 * s)
    dr.rectangle([x, y, x + int(170 * s), y + int(42 * s)], outline=(255, 61, 46), width=max(3, int(4 * s)))
    dr.text((x + int(12 * s), y + int(8 * s)), "PUBLIC SITE", font=tag, fill=(255, 61, 46))
    y += int(66 * s)
    for line in ("NO READINGS", "IN THIS COPY"):
        dr.text((x, y), line, font=big, fill=(12, 10, 8))
        y += int(72 * s)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "JPEG", quality=82)
    return True


def build(variant: str, accounts: bool = False, dest: Path = None, extra=None) -> Path:
    dest = dest or OUT / variant
    label = variant if dest == OUT / variant else dest.relative_to(OUT).as_posix()
    dest.mkdir(parents=True, exist_ok=True)
    for old in dest.iterdir():                     # empty it, but keep the folder (a test server may be serving from it)
        if old.name == ".vercel":                  # and keep a Vercel project link, so a rebuild deploys to the same project
            continue
        shutil.rmtree(old) if old.is_dir() else old.unlink()
    left_out, sanitized = [], []
    state =json.loads((WEBAPP / "data" / "state.json").read_text(encoding="utf-8"))
    key_id = (state.get("thresholds") or {}).get("cards_key_id")
    if not key_id:
        sys.exit("state.json has no thresholds.cards_key_id: cannot pin the signing key")

    for f in sorted(WEBAPP.rglob("*")):
        if not f.is_file():
            continue
        rel = f.relative_to(WEBAPP)
        if not want(rel):
            continue
        if variant == "guest" and rel.as_posix() in PERSONAL:
            left_out.append((rel.as_posix(), PERSONAL[rel.as_posix()]))
            continue
        out = dest / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        if f.suffix.lower() in TEXT_SUFFIX and rel.name not in UNTOUCHED:
            text = f.read_text(encoding="utf-8", errors="strict")
            clean = strip_paths(text)
            if clean != text:
                sanitized.append(rel.as_posix())
            out.write_text(clean, encoding="utf-8", newline="")
        else:
            shutil.copy2(f, out)

    # guest: prototype folders that read the wearer's data become posters
    postered = []
    if variant == "guest":
        for d in sorted((dest / "proto").iterdir()):
            if not d.is_dir():
                continue
            code = "".join(p.read_text(encoding="utf-8", errors="replace") for p in d.rglob("*") if p.suffix in (".js", ".html"))
            if not PERSONAL_REFS.search(code):
                continue
            pages = [p for p in d.rglob("*.html")]
            for p in pages:
                depth = len(p.relative_to(dest).parts) - 1
                p.write_text(POSTER.format(up="../" * depth), encoding="utf-8")
            for p in d.rglob("*.js"):
                p.unlink()
            left_out.append((f"proto/{d.name}/ (code)", "reads the wearer's data; its pages are replaced by a poster"))
            postered.append(d.name)
        # the Bench pictures of those pages are pictures of the wearer's charts: each becomes a plain "no readings" card
        man_p = dest / "proto" / "manifest.json"
        if man_p.exists():
            man = json.loads(man_p.read_text(encoding="utf-8"))
            for it in man.get("items", []):
                m = re.match(r"/proto/([^/?#]+)/", str(it.get("url") or ""))
                th = str(it.get("thumb") or "")
                if not (m and m.group(1) in postered and th.startswith("/proto/")):
                    continue
                pic = dest / th.lstrip("/")
                if not no_readings_picture(pic):
                    it["thumb"] = None            # no picture library: the Bench tile shows its own "no picture" box
                    if pic.exists():
                        pic.unlink()
                left_out.append((f"{th.lstrip('/')} (picture)", "a picture of the wearer's charts; replaced by a plain card"))
            man_p.write_text(json.dumps(man, indent=1, ensure_ascii=False), encoding="utf-8")
        for d in postered:                          # a prototype's own picture that the manifest does not name
            pic = dest / "proto" / d / "thumb.jpg"
            if pic.exists() and (f"proto/{d}/thumb.jpg (picture)", "a picture of the wearer's charts; replaced by a plain card") not in left_out:
                no_readings_picture(pic) or pic.unlink()
        # Ask: the guest copy keeps only the answers printed earlier that rest on no one's readings (each answer's "personal")
        ask_p = dest / "data" / "ask_cache.json"
        if ask_p.exists():
            ask = json.loads(ask_p.read_text(encoding="utf-8"))
            before = len(ask.get("answers") or [])
            ask["answers"] = [a for a in (ask.get("answers") or []) if a.get("personal") is False]
            ask_p.write_text(json.dumps(ask, indent=1, ensure_ascii=False), encoding="utf-8")
            left_out.append((f"data/ask_cache.json: {before - len(ask['answers'])} of {before} answers", "they quote the wearer's own readings"))
        # the app's fixed thresholds and the build time only: no readings, no nights, no days
        stub = {
            "guest": True,
            "meta": {"generated_local": state.get("meta", {}).get("generated_local"), "counts": {}, "sources": {}, "problems": []},
            "thresholds": state.get("thresholds"),
            "usual_range": None, "nights": [], "days": [], "hr_grid": None, "latest": None,
            "readings": None, "recordings": [], "exemplars": None, "nightly": None, "habits": None,
        }
        (dest / "data" / "guest_state.json").write_text(json.dumps(stub, indent=1), encoding="utf-8")

    # index.html: the public markers
    idx = dest / "index.html"
    html = idx.read_text(encoding="utf-8")
    marker = f'<meta name="evenkeel-public" content="{variant}">\n<meta name="evenkeel-cards-key" content="{key_id}">\n'
    if accounts:                                   # only when the account functions (webapp/vercel/api) are deployed beside it
        marker += '<meta name="evenkeel-accounts" content="on">\n'
    html = html.replace('<meta charset="utf-8">\n', '<meta charset="utf-8">\n' + marker, 1)
    if "evenkeel-public" not in html:
        sys.exit("index.html: could not place the public marker")
    idx.write_text(html, encoding="utf-8")

    cfg = {
        "cleanUrls": False,
        "headers": [
            {"source": "/data/(.*)", "headers": [{"key": "Cache-Control", "value": "no-cache"}]},
            {"source": "/(.*)", "headers": [{"key": "X-Content-Type-Options", "value": "nosniff"},
                                            {"key": "Referrer-Policy", "value": "no-referrer"}]},
        ],
    }
    if extra:                                      # the deploy folder: the account functions and their settings join in
        cfg = extra(dest, cfg, left_out)
    (dest / "vercel.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    (dest / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")

    problems = scan(dest)
    files = [p for p in dest.rglob("*") if p.is_file() and ".vercel" not in p.relative_to(dest).parts]
    size = sum(p.stat().st_size for p in files)
    print(f"[{label}] {len(files)} files, {size / 1e6:.1f} MB -> public_build/{label}/")
    for name, why in left_out:
        print(f"[{label}]   left out {name}: {why}")
    for name in sanitized:
        print(f"[{label}]   local file paths in provenance lines shortened: {name}")
    if problems:
        for p in problems:
            print(f"[{label}] FAIL {p}")
        for old in dest.iterdir():
            if old.name != ".vercel":
                shutil.rmtree(old) if old.is_dir() else old.unlink()
        sys.exit(f"[{label}] build refused: {len(problems)} finding(s); output removed")
    print(f"[{label}] scan clean: no name, email, token, key or C:/Users or E: path")
    return dest


DEPLOY = OUT / "deploy" / "even-keel"
FUNCS = WEBAPP / "vercel"
# what may go from webapp/vercel into the deploy folder: the functions, their shared code and the package file. Never
# ENV.md, set_env.ps1, a .env, a key file, tests or anything else in that folder.
FUNC_DIRS = ("api", "lib")


def add_functions(dest: Path, cfg: dict, left_out: list) -> dict:
    """api/, lib/ and package.json beside the static app, and one vercel.json: the static settings plus the functions' own."""
    for sub in FUNC_DIRS:
        if (dest / sub).exists():
            sys.exit(f"deploy: the static app already has a {sub}/ folder; refusing to mix it with the functions")
        for f in sorted((FUNCS / sub).rglob("*")):
            if not f.is_file():
                continue
            rel = f.relative_to(FUNCS)
            if f.suffix != ".js" or any(p.startswith(".") for p in rel.parts):
                left_out.append((f"vercel/{rel.as_posix()}", "not a function or shared module"))
                continue
            out = dest / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, out)
    if (dest / "package.json").exists():
        sys.exit("deploy: the static app already has a package.json")
    shutil.copy2(FUNCS / "package.json", dest / "package.json")
    fn = json.loads((FUNCS / "vercel.json").read_text(encoding="utf-8"))
    out = dict(cfg)
    out["functions"] = fn.get("functions") or {}
    out["headers"] = list(cfg.get("headers") or []) + list(fn.get("headers") or [])
    for k, v in fn.items():                        # anything else the functions' file sets, unless the static side set it
        if k not in ("functions", "headers") and k not in out:
            out[k] = v
    for name in ("ENV.md", "set_env.ps1"):
        if (FUNCS / name).exists():
            left_out.append((f"vercel/{name}", "set-up notes and the owner's key script stay on this laptop"))
    return out


def build_deploy() -> Path:
    """public_build/deploy/even-keel/: the wearer copy with accounts on, plus the account functions. Deploy this folder."""
    dest = build("wearer", accounts=True, dest=DEPLOY, extra=add_functions)
    # the functions must be able to find their shared code where they import it from (../../lib/...)
    missing = []
    for f in (dest / "api").rglob("*.js"):
        for m in re.finditer(r"from\s+[\"'](\.\.?/[^\"']+)[\"']", f.read_text(encoding="utf-8")):
            if not (f.parent / m.group(1)).resolve().exists():
                missing.append(f"{f.relative_to(dest).as_posix()} -> {m.group(1)}")
    if missing:
        sys.exit("deploy: imports that point nowhere: " + "; ".join(missing))
    print(f"[deploy] functions: {len(list((dest / 'api').rglob('*.js')))} in api/, {len(list((dest / 'lib').rglob('*.js')))} in lib/; every import resolves")
    return dest


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--variant", choices=["wearer", "guest", "both"], default="both")
    ap.add_argument("--accounts", action="store_true", help="the copy is deployed with the account functions: let it ask api/me")
    ap.add_argument("--deploy", action="store_true", help="build public_build/deploy/even-keel/ only: the wearer copy with accounts "
                    "on, plus api/, lib/, package.json and one merged vercel.json. This is the folder to deploy.")
    a = ap.parse_args()
    if a.deploy:
        build_deploy()
        return
    for v in (["wearer", "guest"] if a.variant == "both" else [a.variant]):
        build(v, accounts=a.accounts)


if __name__ == "__main__":
    main()
