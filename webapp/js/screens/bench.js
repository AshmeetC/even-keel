// MORE: the features that live on their own pages, grouped by what they are for (breathing, sleep, sharing, sensors, the
// band maker). Each tile is a poster: a real picture of the page, a NEW stamp, a short name, one line on what the person
// gets, and a way in. The design studies sit in one quiet row at the bottom.
//
// The route stays #/bench so old links keep working. Read at runtime from proto/manifest.json (written by hand; see its note).
// URL: #/bench?open=<folder> (highlights one tile and scrolls to it)
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";

const ROOT = new URL("../../", import.meta.url);                       // the app root, wherever the screen is mounted from
const at = u => new URL(String(u).replace(/^\//, ""), ROOT).href;

export default {
  title: "More",
  css: "css/screens/bench.css",
  render(root, ctx) {
    const off = [];
    let alive = true;
    root.classList.add("bn");
    const boot = h("p", { class: "boot" }, "Reading the list.");
    root.append(boot);

    fetch(at("proto/manifest.json"), { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error(`proto/manifest.json answered ${r.status}`); return r.json(); })
      .then(m => { if (alive) build(m); })
      .catch(err => {
        if (!alive) return;
        console.error(err);
        boot.replaceWith(h("div", { class: "empty" }, h("h2", {}, "Nothing to show."), h("p", {}, `The list did not load: ${err.message}.`)));
      });

    function build(manifest) {
      const items = (manifest.items || []).filter(e => e && e.title && e.url);
      const groups = (manifest.groups || []).map(g => ({ ...g, items: items.filter(e => e.status === "FEATURE" && e.group === g.id) })).filter(g => g.items.length);
      const features = groups.flatMap(g => g.items);
      const designs = items.filter(e => e.status === "DESIGN");
      const tiles = new Map();

      /* ---------- the head: the claim and a contents slip ---------- */
      const contents = h("aside", { class: "bn-tally", "aria-label": "Contents" },
        h("div", { class: "bn-tally__paper" },
          h("p", { class: "bn-tally__top" }, h("b", {}, "Even Keel"), h("span", {}, "more")),
          ...groups.map(g => h("div", { class: "bn-tally__group" },
            h("p", { class: "bn-tally__gname" }, g.name),
            h("ol", { class: "bn-tally__rows" }, g.items.map(e => h("li", {},
              h("a", { class: "bn-tally__row", href: `#bn-${e.folder}`, onclick: ev => { ev.preventDefault(); select(e.folder, true); } },
                h("span", { class: "bn-tally__name" }, e.title),
                h("span", { class: "bn-tally__dots", "aria-hidden": "true" }),
                h("span", { class: "bn-tally__grade" }, e.stamp || "Open"))))))),
          h("p", { class: "bn-tally__close" }, "The health app that shows its receipts."),
          h("p", { class: "bn-tally__foot" }, "Tap a line to find it.")));

      const head = h("header", { class: "bn-head" },
        h("div", { class: "bn-head__words" },
          h("p", { class: "bn-kicker" }, `More · ${fmt.plural(features.length, "feature")}`),
          h("h1", { tabindex: "-1" },
            h("span", { class: "bn-h1__a" }, "More from"),
            h("span", { class: "bn-h1__b" }, "your band."),
            h("span", { class: "bn-h1__c" }, "Breathing, sleep, sharing and sensors.")),
          h("p", { class: "bn-lede" }, "Each of these opens on its own page. Find the breathing pace your heart follows best, see your day from your nights, send one card to someone who worries, or check your pulse from a second sensor.")),
        contents);

      /* ---------- one tile ---------- */
      function tile(e, size) {
        const url = at(e.url);
        const pic = h("a", { class: "bn-tile__pic", href: url, "aria-label": `Open ${e.title}` },
          e.thumb ? h("img", { src: at(e.thumb), alt: "", loading: "eager", decoding: "async", width: 800, height: 500, onerror: ev => ev.target.replaceWith(h("span", { class: "bn-tile__nopic" }, e.title)) }) : h("span", { class: "bn-tile__nopic" }, e.title));
        const stamp = e.stamp ? h("div", { class: "bn-tile__stampbox" }, h("span", { class: "stamp bn-stamp" }, e.stamp)) : null;
        const jumps = (e.jumps || []).filter(j => j.url && at(j.url) !== url);
        const el = h("article", { class: "bn-tile", id: `bn-${e.folder}`, dataset: { tone: e.tone || "yellow", size, folder: e.folder }, "aria-labelledby": `bn-t-${e.folder}` },
          h("div", { class: "bn-tile__head" }, pic, stamp),
          h("div", { class: "bn-tile__body" },
            h("h3", { id: `bn-t-${e.folder}` }, e.title),
            h("p", { class: "bn-tile__line" }, e.one_line),
            e.opens_on ? h("p", { class: "bn-tile__on" }, e.opens_on) : null,
            h("div", { class: "bn-tile__go" },
              h("a", { class: "bn-open", href: url }, "Open", h("span", { "aria-hidden": "true" }, " →")),
              jumps.length ? h("ul", { class: "bn-jumps", "aria-label": `More ways into ${e.title}` }, jumps.map(j => h("li", {}, h("a", { href: at(j.url) }, j.label)))) : null)));
        el.addEventListener("click", ev => { if (!ev.target.closest("a")) select(e.folder, false); });
        tiles.set(e.folder, el);
        return el;
      }

      const sizeFor = n => n === 1 ? "wide" : n === 2 ? "big" : "mid";
      const sections = groups.map(g => h("section", { class: "bn-wall", id: `bn-g-${g.id}`, "aria-labelledby": `bn-h-${g.id}` },
        h("div", { class: "bn-wall__head" },
          h("h2", { id: `bn-h-${g.id}` }, g.name),
          g.line ? h("p", { class: "section__lede" }, g.line) : null),
        h("div", { class: "bn-grid" }, g.items.map(e => tile(e, sizeFor(g.items.length))))));

      const design = designs.length ? h("section", { class: "bn-design", "aria-labelledby": "bn-h-design" },
        h("h2", { id: "bn-h-design" }, "How it was designed"),
        h("ul", { class: "bn-design__list" }, designs.map(e => {
          const a = h("a", { href: at(e.url), id: `bn-${e.folder}` },
            e.thumb ? h("img", { src: at(e.thumb), alt: "", loading: "lazy", decoding: "async", width: 320, height: 200, onerror: ev => ev.target.remove() }) : null,
            h("b", {}, e.title), e.one_line ? h("span", {}, e.one_line) : null);
          tiles.set(e.folder, a);
          return h("li", {}, a);
        }))) : null;

      const foot = h("footer", { class: "bn-foot" },
        h("p", {}, "The band is a wellness device. Nothing here is a diagnosis or medical advice."),
        h("p", { class: "micro" }, "Pictures are of the real pages. Where a page shows a recording, a replay or a simulated signal, it says so on screen."));

      boot.replaceWith(head, ...sections, ...(design ? [design] : []), foot);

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
