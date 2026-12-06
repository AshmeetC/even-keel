// BENCH: everything built but not yet tested, on one wall. The Lab shows what was tested and what failed; the Bench shows
// what is being tried. Each tile is a poster: a real picture of the page, its title, one plain line, the PROTOTYPE (or STUDY)
// stamp, what it needs, what a real test would take, and a way in.
//
// The wall is read at runtime from proto/manifest.json (built by proto/bench/build_manifest.py from every proto/*/bench.json).
// URL: #/bench?open=<folder> (highlights one tile and scrolls to it)  &pitch=1 (shows the presenter's line on every tile)
//      &close=1 (the pitch's closing image: 600 ms in, a stamp slams onto the black close line)  &motion=reduce
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { loadLog, counts } from "./breathe/log.js";

const ROOT = new URL("../../", import.meta.url);                       // the app root, wherever the screen is mounted from
const at = u => new URL(String(u).replace(/^\//, ""), ROOT).href;
// the phone link counts as run only if this browser's Breathe session log holds a real session: breathed live with the band
// through the phone app, not simulated, replayed, from a test sender or an unknown sender (counts() in breathe/log.js). The
// storage flag "evenkeel.phone.seen" is not trusted: a test sender once set it.
// Read on every render. Returns the day of the first real session ("on Dec 6"), or null if there is none.
const phoneFirstRun = () => { try { const e = loadLog().find(counts); return e ? `on ${fmt.dateOf(e.when)}` : null; } catch { return null; } };
let SEEN = null;
const needs = () => ({ "live band": SEEN ? `The phone app streaming the band (first run ${SEEN}: a Breathe session reached this laptop)` : "The phone app streaming the band (not yet run)", recording: "A recording", nothing: "Nothing but this laptop" });
// a jump label or presenter line that says a live route has not run: once the phone link has run, say only what ran
const liveSaid = t => !SEEN || !t ? t : String(t).replace(/\s*\(not yet run\)/, ` (phone link first run ${SEEN})`).replace(/a route we have not run yet/, `a link first run ${SEEN} with a Breathe session`);
const STAMP_LINE = { PROTOTYPE: "Not yet tested on people it has never seen", STUDY: "A design study. Not a claim about anyone's body." };
const pad2 = n => String(n).padStart(2, "0");

export default {
  title: "Bench",
  css: "css/screens/bench.css",
  render(root, ctx) {
    const off = [];
    let alive = true;
    const pitch = ctx.query.pitch === "1";
    const close = ctx.query.close === "1";                               // the pitch's last image: a stamp slams onto the close line
    SEEN = phoneFirstRun();
    const NEEDS = needs();
    root.classList.add("bn");
    root.dataset.pitch = pitch ? "1" : "0";
    const boot = h("p", { class: "boot" }, "Reading the bench.");
    root.append(boot);

    fetch(at("proto/manifest.json"), { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error(`proto/manifest.json answered ${r.status}`); return r.json(); })
      .then(m => { if (alive) build(m); })
      .catch(err => {
        if (!alive) return;
        console.error(err);
        boot.replaceWith(h("div", { class: "empty" }, h("h2", {}, "The bench is empty."), h("p", {}, `The list of prototypes did not load: ${err.message}.`)));
      });

    function build(manifest) {
      const items = (manifest.items || []).filter(e => e && e.title && e.url);
      const protos = items.filter(e => e.status === "PROTOTYPE"), studies = items.filter(e => e.status === "STUDY"), moved = items.filter(e => e.status !== "PROTOTYPE" && e.status !== "STUDY");
      const onBench = protos.length + studies.length;
      const tiles = new Map();
      // two big posters lead; the rest run three to a row, and a row that would end two short closes on two big ones instead
      const protoSize = (i, n) => i < 2 || ((n - 2) % 3 === 2 && i >= n - 2) ? "big" : "mid";

      /* ---------- the head: the claim, the zero, the tally ---------- */
      const tallyRow = e => h("li", {},
        h("a", { class: "bn-tally__row", href: `#bn-${e.folder}`, onclick: ev => { ev.preventDefault(); select(e.folder, true); } },
          h("span", { class: "bn-tally__no" }, pad2(e.rank)),
          h("span", { class: "bn-tally__name" }, e.title),
          h("span", { class: "bn-tally__dots", "aria-hidden": "true" }),
          h("span", { class: "bn-tally__grade", dataset: { s: e.status } }, e.status)));
      const tally = h("aside", { class: "bn-tally", "aria-label": "Bench tally" },
        h("div", { class: "bn-tally__paper" },
          h("p", { class: "bn-tally__top" }, h("b", {}, "Even Keel"), h("span", {}, "bench tally")),
          h("p", { class: "bn-tally__built" }, manifest.built && !Number.isNaN(Date.parse(manifest.built)) ? `Printed ${fmt.stamp(Date.parse(manifest.built))}` : "Print date not recorded"),
          h("ol", { class: "bn-tally__rows" }, [...protos, ...studies].map(tallyRow)),
          h("dl", { class: "bn-tally__sum" },
            h("div", {}, h("dt", {}, "Prototype"), h("dd", {}, fmt.int(protos.length))),
            h("div", {}, h("dt", {}, "Study"), h("dd", {}, fmt.int(studies.length))),
            moved.length ? h("div", {}, h("dt", {}, "Left the bench"), h("dd", {}, fmt.int(moved.length))) : null,
            h("div", { class: "bn-tally__zero" }, h("dt", {}, "Tested on people it has never seen"), h("dd", {}, "0"))),
          h("p", { class: "bn-tally__close" }, "Three true things, not ten comforting ones. Even Keel.",
            close ? h("span", { class: "stamp bn-close-stamp" }, `0 of ${fmt.int(onBench)} tested`) : null),
          h("p", { class: "bn-tally__foot" }, "Tap a line to find its tile.")));

      const head = h("header", { class: "bn-head" },
        h("div", { class: "bn-head__words" },
          h("p", { class: "bn-kicker" }, `The bench · ${fmt.plural(protos.length, "prototype")} · ${fmt.plural(studies.length, "study", "studies")}`),
          h("h1", { tabindex: "-1" },
            h("span", { class: "bn-h1__a" }, "On the bench."),
            h("span", { class: "bn-h1__b" }, "Not yet tested."),
            h("span", { class: "bn-h1__c" }, "That is why it is here.")),
          h("div", { class: "bn-head__row" },
            h("div", { class: "bn-zero" },
              h("span", { class: "num" }, "0", h("span", { class: "unit" }, `of ${fmt.int(onBench)}`)),
              h("p", {}, "tested on people they have never seen.")),
            h("p", { class: "bn-lede" }, "The Lab shows what we tested on strangers, and what failed. This wall is what we are still trying: built, working, honest about it. Every tile wears its stamp and says what a real test would take before it could leave the bench."))),
        tally);

      /* ---------- one tile ---------- */
      function tile(e, size) {
        const st = e.status, url = at(e.url);
        const stampBox = st === "PROTOTYPE" || st === "STUDY"
          ? h("div", { class: "bn-tile__stampbox" }, h("span", { class: "stamp bn-stamp", style: { "--i": e.rank } }, st), h("p", {}, STAMP_LINE[st]))
          : null;
        const pic = h("a", { class: "bn-tile__pic", href: url, "aria-label": `Open ${e.title}` },
          e.thumb ? h("img", { src: at(e.thumb), alt: "", loading: e.rank > 6 ? "lazy" : "eager", decoding: "async", width: 800, height: 500 }) : h("span", { class: "bn-tile__nopic" }, "No picture yet"),
          h("span", { class: "bn-tile__no num", "aria-hidden": "true" }, pad2(e.rank)));
        const jumps = (e.jumps || []).filter(j => j.url && at(j.url) !== url);
        const el = h("article", { class: "bn-tile", id: `bn-${e.folder}`, dataset: { tone: e.tone || "yellow", size, status: st, folder: e.folder }, "aria-labelledby": `bn-t-${e.folder}` },
          h("div", { class: "bn-tile__head" }, pic, stampBox),
          h("div", { class: "bn-tile__body" },
            h("h3", { id: `bn-t-${e.folder}` }, e.title),
            h("p", { class: "bn-tile__line" }, e.one_line),
            h("dl", { class: "bn-tile__facts" },
              h("div", { class: "bn-fact bn-fact--needs" }, h("dt", {}, "Needs"), h("dd", {}, NEEDS[e.needs] || e.needs || "Nothing", e.needs_note ? h("span", {}, `: ${e.needs_note}`) : null)),
              h("div", { class: "bn-fact" }, h("dt", {}, st === "PROTOTYPE" ? "A real test would take" : st === "STUDY" ? "To learn anything it would take" : "Where it went"), h("dd", {}, e.would_take_to_test))),
            e.pitch_line ? h("p", { class: "bn-tile__say" }, h("b", {}, "Say "), `“${liveSaid(e.pitch_line)}”`) : null,
            h("div", { class: "bn-tile__go" },
              h("a", { class: "bn-open", href: url }, st === "IN THE LAB" ? "See the design" : "Open it", h("span", { "aria-hidden": "true" }, " →")),
              jumps.length ? h("ul", { class: "bn-jumps", "aria-label": `Jump into ${e.title}` }, jumps.map(j => h("li", {}, h("a", { href: at(j.url) }, liveSaid(j.label))))) : null)));
        el.addEventListener("click", ev => { if (!ev.target.closest("a")) select(e.folder, false); });
        tiles.set(e.folder, el);
        return el;
      }

      const wallProtos = h("section", { class: "bn-wall bn-wall--protos", "aria-labelledby": "bn-h-protos" },
        h("div", { class: "bn-wall__head" },
          h("h2", { id: "bn-h-protos" }, "Prototypes"),
          h("p", { class: "section__lede" }, SEEN ? `Working features, run on the wearer's own data, a replayed band recording or a labelled simulation. The phone link first ran ${SEEN}, streaming a Breathe session to this laptop. Each one is stamped, because none has met a stranger yet.` : "Working features, run on the wearer's own data, a replayed band recording or a labelled simulation; the live-band routes are built but not yet run. Each one is stamped, because none has met a stranger yet.")),
        h("div", { class: "bn-grid" }, protos.map((e, i) => tile(e, protoSize(i, protos.length)))));
      const wallStudies = studies.length ? h("section", { class: "bn-wall bn-wall--studies", "aria-labelledby": "bn-h-studies" },
        h("div", { class: "bn-wall__head" },
          h("h2", { id: "bn-h-studies" }, "Studies"),
          h("p", { class: "section__lede" }, "How it should look, sound and move. Design studies make no claim about anyone's body, so their tiles carry a STUDY stamp instead.")),
        h("div", { class: "bn-grid" }, studies.map(e => tile(e, "small")))) : null;
      const left = moved.length ? h("section", { class: "bn-left", "aria-labelledby": "bn-h-left" },
        h("h2", { id: "bn-h-left" }, "Left the bench"),
        h("p", { class: "section__lede" }, "These started here and moved into the app. They keep what they earned: a Lab chapter carries its receipt, and a tab that is still untested still says PROTOTYPE."),
        h("ul", { class: "bn-left__list" }, moved.map(e => {
          const a = h("a", { href: at(e.url), id: `bn-${e.folder}` }, h("span", { class: "bn-left__tag" }, e.status), h("b", {}, e.title), h("span", { class: "bn-left__line" }, e.one_line));
          tiles.set(e.folder, a);
          return h("li", {}, a);
        }))) : null;

      const foot = h("footer", { class: "bn-foot" },
        h("p", {}, "The band is a wellness device. Nothing on the bench is a diagnosis or medical advice; at most a prototype flags something worth a second look."),
        h("p", { class: "micro" }, `${fmt.plural(items.length, "entry", "entries")} in proto/manifest.json. ${fmt.int(items.filter(e => e.source === "bench.json").length)} were written by the people who built them; the rest were added from each folder's notes. Pictures are of the real pages.`));

      boot.replaceWith(head, wallProtos, ...(wallStudies ? [wallStudies] : []), ...(left ? [left] : []), foot);

      /* ---------- selection: ?open=<folder> ---------- */
      let current = null;
      function select(folder, scroll) {
        if (current && tiles.get(current)) delete tiles.get(current).dataset.open;
        current = tiles.has(folder) ? folder : null;
        ctx.setQuery({ open: current });
        if (!current) return;
        const el = tiles.get(current);
        el.dataset.open = "1";
        if (scroll) el.scrollIntoView({ block: el.offsetHeight > innerHeight - 120 ? "start" : "center", behavior: ctx.motion && ctx.motion.reduced ? "auto" : "smooth" });
      }
      if (ctx.query.open && tiles.has(ctx.query.open)) {
        const t = setTimeout(() => select(ctx.query.open, true), 120);
        off.push(() => clearTimeout(t));
      }
      const onKey = ev => { if (ev.key === "Escape" && current) select(null, false); };
      document.addEventListener("keydown", onKey);
      off.push(() => document.removeEventListener("keydown", onKey));
    }

    return () => { alive = false; off.forEach(fn => fn()); };
  },
};
