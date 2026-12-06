"""Build webapp/proto/manifest.json for the Bench screen (js/screens/bench.js).

Reads every webapp/proto/*/bench.json, adds hand-written entries for prototype folders that have none, puts them in
the order a judge from a wearable company would find most impressive, and makes a small JPEG thumbnail for each from
webapp/shots/bsrc_<folder>.png (a real picture of the page, taken with tools/shot.py) when one exists.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe webapp\\proto\\bench\\build_manifest.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROTO = HERE.parent
WEBAPP = PROTO.parent
SHOTS = WEBAPP / "shots"
THUMBS = HERE / "thumbs"

# Order on the wall: most impressive to a wearable company first. Folders not listed go last.
ORDER = ["dutycycle", "twosensors", "falsecalm", "findrate", "stage", "alertness", "trustcard",
         "signature", "hero", "pacer", "explain", "sound", "motion", "qr", "band", "privacy", "cards"]

# One heat tone per tile, chosen so neighbours differ.
TONE = {"dutycycle": "yellow", "twosensors": "red", "falsecalm": "blue", "findrate": "orange", "band": "pink",
        "stage": "ink", "alertness": "blue", "trustcard": "yellow", "signature": "red", "hero": "orange",
        "pacer": "blue", "explain": "yellow", "sound": "pink", "motion": "ink", "qr": "orange",
        "privacy": "ink", "cards": "yellow"}

# Presenter jump links, from each builder's report.
JUMPS = {
    "dutycycle": [["The trade-off", "/proto/dutycycle/?focus=rules"], ["Firmware header", "/proto/dutycycle/?focus=code"], ["What it rests on", "/proto/dutycycle/?focus=honest"]],
    "twosensors": [["Same heart", "/proto/twosensors/?cam=same&warm=25"], ["Someone else", "/proto/twosensors/?cam=other&warm=30"], ["Real camera, band live (not yet run)", "/proto/twosensors/?cam=camera&band=live"]],
    "falsecalm": [["The red corner", "/proto/falsecalm/?t=red"], ["Live route (not yet run)", "/proto/falsecalm/?source=live"]],
    "findrate": [["12-second sweep", "/proto/findrate/?source=sim&speed=30&state=running&at=0"], ["The poster", "/proto/findrate/?source=sim&state=done"], ["Real recording", "/proto/findrate/?source=replay&state=done"]],
    "stage": [["Real recording, replayed", "/proto/stage/?source=replay"], ["Simulated, in step", "/proto/stage/?source=sim&state=locked"], ["The verdict", "/proto/stage/?source=sim&state=done"], ["Live route (not yet run)", "/proto/stage/?source=live&state=running"], ["Rehearsal check", "/proto/stage/?rehearse=1"]],
    "alertness": [["Tonight slider", "/proto/alertness/#tonight"], ["Ten nights", "/proto/alertness/#nights"], ["The receipt", "/proto/alertness/#receipt"]],
    "trustcard": [["What they get", "/proto/trustcard/?view=get"], ["Simulated off week", "/proto/trustcard/?view=get&demo=off"], ["Why only changes", "/proto/trustcard/?at=why"]],
    "signature": [["Seal", "/proto/signature/seal.html"], ["Barcode", "/proto/signature/barcode.html"], ["Monogram", "/proto/signature/glyph.html"]],
    "hero": [["Strata", "/proto/hero/strata.html"], ["Ink draw", "/proto/hero/ink-draw.html"], ["Relief light", "/proto/hero/relief-light.html"]],
    "pacer": [["Water", "/proto/pacer/ripple-water.html"], ["Print", "/proto/pacer/ripple-print.html"], ["Type", "/proto/pacer/ripple-type.html"]],
    "explain": [["All five", "/proto/explain/"], ["Pacer check", "/proto/explain/pacer-check.html"], ["Sealed test", "/proto/explain/sealed-test.html"]],
    "motion": [["All six", "/proto/motion/"], ["Receipt print", "/proto/motion/receipt-print.html"], ["Verdict stamp", "/proto/motion/stamp-verdict.html"]],
}

# Folders with no bench.json of their own. Written from each folder's NOTES.md and its pages.
ADDED = {
    "band": {
        "title": "Try it with your own band",
        "one_line": "Started here: drop a raw band export and it is scored in this browser, not uploaded. It is now the Your band tab, still stamped PROTOTYPE, run so far on one wearer's 5 files and a synthetic sample.",
        "status": "IN THE APP",
        "would_take_to_test": "Exports from bands worn by people the engine has never seen, scored here and by the reference Python engine side by side, agreeing reading for reading.",
        "url": "/#/band?sample=1",
        "needs": "recording",
        "needs_note": "a raw band export; a synthetic sample is built in",
        "pitch_line": "Give us your own band's export and this page scores it on the laptop, nothing uploaded; the file on screen is a synthetic sample, and the engine has only met one real wearer.",
    },
    "signature": {
        "title": "Your heart, as a seal",
        "one_line": "Two weeks of the wearer's own heart rate, nights and readings printed as one mark: a 24-hour seal, a fortnight barcode, a monogram. Same data, same mark, every time.",
        "status": "STUDY",
        "would_take_to_test": "A design study, not a claim: it would need wearers shown their own mark among strangers' and counted on how often they pick their own.",
        "url": "/proto/signature/seal.html",
        "needs": "nothing",
        "pitch_line": "Raw nights are a fingerprint, so we printed yours as one: a seal drawn from your own two weeks.",
    },
    "hero": {
        "title": "The map, three ways",
        "one_line": "Three treatments of the two-week heart-rate map from the wearer's own readings: a raking light over printed plates, an ink plotter that draws and then floods, and cut-paper strata, one sheet per 5 beats a minute.",
        "status": "STUDY",
        "would_take_to_test": "Show each to wearers who have never seen the app and time how fast they find their own sleep and their busiest hour.",
        "url": "/proto/hero/strata.html",
        "needs": "nothing",
        "pitch_line": "Same two weeks of heart rate, three ways to print it; this one is cut paper, a sheet for every five beats.",
    },
    "pacer": {
        "title": "Three pacers",
        "one_line": "Three breathing pacers for a room: letterpress rings, a water surface from a real wave equation, and IN and OUT in type big enough for the back row. The heart trace beside them is simulated.",
        "status": "STUDY",
        "would_take_to_test": "Paced sessions with each pacer, scored by the tested pacer check, to see which one people actually follow best.",
        "url": "/proto/pacer/ripple-water.html",
        "needs": "nothing",
        "pitch_line": "Three ways to breathe with the screen; the water is a real wave equation, pushed by the breath.",
    },
    "explain": {
        "title": "Ten-second explainers",
        "one_line": "Five looping posters, each explaining one idea with no narration: breathing read from heartbeat gaps, the pacer check, one in 2,000, the sealed test, and why a short night fools the lowest-stretch number.",
        "status": "STUDY",
        "would_take_to_test": "Show each loop once to people who have never seen the app and ask them to say back what it means.",
        "url": "/proto/explain/",
        "needs": "nothing",
        "pitch_line": "Every method we tested has a ten-second poster, so nobody has to take our word for what it does.",
    },
    "sound": {
        "title": "A pacer you can hear",
        "one_line": "Breathing cues made in the browser with Web Audio and no sound files, tuned for laptop speakers in a noisy room: a tone that rises in and falls out, and a mark when a window passes.",
        "status": "STUDY",
        "would_take_to_test": "Eyes-closed paced sessions with sound only, scored by the tested pacer check, against the same people following the water.",
        "url": "/proto/sound/pacer-sound.html",
        "needs": "nothing",
        "pitch_line": "Close your eyes and breathe with the sound; nothing is downloaded, every tone is made in the browser.",
    },
    "motion": {
        "title": "Motion kit",
        "one_line": "Six motion studies for the receipts: a till slip printing, a receipt opening, a mechanical count-up, a route mask, a verdict stamp landing, and a light sweep.",
        "status": "STUDY",
        "would_take_to_test": "A design study: the test is frame timing on the pitch laptop and whether each moment reads from the back of the room.",
        "url": "/proto/motion/",
        "needs": "nothing",
        "pitch_line": "Every verdict lands like a rubber stamp and every receipt prints like a till.",
    },
    "qr": {
        "title": "Open on your phone",
        "one_line": "A QR code made in the browser, with no library, that opens this app on a phone on the same network so a judge can hold the receipts.",
        "status": "STUDY",
        "would_take_to_test": "Nothing to test on people: it either opens on a judge's phone on the venue network or it does not, so try it there before the pitch.",
        "url": "/proto/qr/demo.html",
        "needs": "nothing",
        "pitch_line": "Scan this and the receipts are in your hand.",
    },
    "privacy": {
        "title": "The privacy study",
        "one_line": "Started here as a prototype chapter: can one night of physiology be matched back to the person? It now lives in the Lab with its receipt.",
        "status": "IN THE LAB",
        "would_take_to_test": "Its test has a receipt in the Lab; this folder is the design that went there.",
        "url": "/#/lab?section=privacy",
        "needs": "nothing",
        "pitch_line": "This one left the bench: it is a Lab chapter now.",
    },
    "cards": {
        "title": "Signed receipts",
        "one_line": "Started here: every receipt as a signed card the browser checks against a pinned key, and a single changed digit voids it on screen. It now lives in the Lab.",
        "status": "IN THE LAB",
        "would_take_to_test": "A signature either checks or it does not; this folder is the design that went into the Lab.",
        "url": "/#/lab?section=cards",
        "needs": "nothing",
        "pitch_line": "This one left the bench: the receipts are signed, and the Lab checks them.",
    },
}

# Fields the bench sets over a folder's own bench.json, so a rebuild never brings back an older or wrong line. Each was
# also sent to that folder's owner; drop an entry here once their bench.json says the same thing.
OVERRIDE = {
    "stage": {
        "url": "/proto/stage/?source=replay",
        "needs_note": "a replay of a real band recording works now; built for a projector and a keyboard",
        "pitch_line": "This is the breathing check at room size: here on a replay of a real band recording, labelled on screen. With the phone app it takes the band's beats live, a route we have not run yet.",
    },
    "findrate": {
        "pitch_line": "Six a minute is the usual advice; this sweep finds the rate where your own heart swings most, using the pacer check from Breathe, and here the simulated heart peaks at five and the sweep finds it without being told.",
    },
}

# Folders that are not prototypes: harnesses for app screens, and the backup deck.
SKIP = {"bench", "cardcheck", "labchapters", "nights", "yourband", "deck"}


def thumb(folder):
    if (PROTO / folder / "thumb.jpg").exists():          # a folder's own picture wins: its builder chose the state it shows
        return f"/proto/{folder}/thumb.jpg"
    src = SHOTS / f"bsrc_{folder}.png"
    if not src.exists():
        return None
    from PIL import Image
    THUMBS.mkdir(exist_ok=True)
    out = THUMBS / f"{folder}.jpg"
    im = Image.open(src).convert("RGB")
    im = im.crop((0, 0, im.width, min(im.height, round(im.width * 0.625))))
    im.thumbnail((800, 500), Image.LANCZOS)
    im.save(out, "JPEG", quality=82, optimize=True)
    return f"/proto/bench/thumbs/{folder}.jpg"


def main():
    items = []
    for d in sorted(p for p in PROTO.iterdir() if p.is_dir()):
        f = d.name
        if f in SKIP:
            continue
        bj = d / "bench.json"
        if bj.exists():
            e = json.loads(bj.read_text(encoding="utf-8"))
            e["source"] = "bench.json"
        elif f in ADDED:
            e = dict(ADDED[f])
            e["source"] = "added by the bench"
        else:
            print("no entry for", f)
            continue
        e.update(OVERRIDE.get(f, {}))
        e["folder"] = f
        e["tone"] = TONE.get(f, "yellow")
        e["jumps"] = [{"label": a, "url": b} for a, b in JUMPS.get(f, [])]
        e["thumb"] = thumb(f)
        items.append(e)
    items.sort(key=lambda e: ORDER.index(e["folder"]) if e["folder"] in ORDER else 99)
    for i, e in enumerate(items):
        e["rank"] = i + 1
    out = {"built": __import__("datetime").datetime.now().isoformat(timespec="minutes"),
           "note": "Built by proto/bench/build_manifest.py from every proto/*/bench.json plus entries the bench wrote for folders without one.",
           "items": items}
    (PROTO / "manifest.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(len(items), "items:", ", ".join(f"{e['folder']}({e['status']})" for e in items))


if __name__ == "__main__":
    main()
