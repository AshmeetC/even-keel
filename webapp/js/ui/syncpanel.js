// SYNC PANEL: the band sync as a first-class moment. It says what a sync will do before it runs, shows time passing while
// it runs (the service reports no progress, so this is a clock, not a percentage), and then the outcome: the service's own
// sentence on failure, the service's own counts on success. State lives in ctx.sync (js/app.js); this redraws on "sync:change".
// Pictures: #/?sync=preview-busy | preview-ok | preview-new | preview-fail (a stand-in answer, labelled SIMULATED; no request is made).
import { h } from "./dom.js";
import { fmt } from "./format.js";
import { PUBLIC } from "./publicmode.js";

const ICON = () => { const t = document.createElement("template"); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6"/><path d="M18 2.5v4h-4M6 21.5v-4h4"/></svg>'; return t.content.firstChild; };

/** syncPanel(ctx) -> {el: <section class="syncpanel" data-phase="stale|fresh|busy|ok|fail">, destroy()} */
export function syncPanel(ctx) {
  const el = h("section", { class: "syncpanel", "aria-label": "Band sync" });
  const say = h("p", { class: "sr-only", role: "status" });

  function draw() {
    const a = ctx.sync, f = ctx.fresh;
    const phase = a.busy ? "busy" : a.last ? (a.last.ok ? "ok" : "fail") : f.stale ? "stale" : "fresh";
    const sim = a.busy ? a.simulated : !!(a.last && a.last.simulated);
    const secs = () => Math.max(0, Math.round((performance.now() - a.startedMs) / 1000));
    const facts = [f.heardLabel ? `Newest reading ${f.heardLabel}.` : "No readings yet.", f.lastNight ? `Newest night on file ${fmt.day(f.lastNight)}.` : "", f.built ? `Snapshot built ${f.built}.` : ""].filter(Boolean).join(" ");
    const canRun = a.available || sim;
    const button = label => canRun
      ? h("button", { class: "btn syncpanel__btn", type: "button", onclick: () => a.run() }, ICON(), label)
      : h("p", { class: "syncpanel__note" }, PUBLIC.on ? `These are the demo wearer's nights, printed earlier from the presenter's band. ${PUBLIC.accounts ? "Sign in" : "Connect your band"} to see your own.` : "You're viewing a saved snapshot, so syncing is off here. Everything on file is still here to browse.");
    let title, body, act;
    if (phase === "busy") {
      title = [h("span", {}, "Asking Sensor Bio "), h("span", { class: "syncpanel__secs", "data-sync-elapsed": "" }, `${secs()} s`)];
      body = [h("p", {}, "Checking for your newest nights, 5-minute readings, steps and scores, then adding anything new to what is already here."),
        h("p", { class: "syncpanel__fine" }, "The service does not report progress, so this is a clock, not a percentage.")];
      act = h("div", { class: "syncpanel__run", role: "progressbar", "aria-label": "Sync running", "aria-valuetext": "Sync running" }, h("i"));
    } else if (phase === "ok") {
      const l = a.last, news = a.newNights || [];
      title = `Synced in ${fmt.num(l.took_s, 0)} s`;
      body = [h("p", {}, l.new_readings || l.new_nights
        ? [h("b", {}, `${fmt.plural(l.new_readings, "new reading")}, ${fmt.plural(l.new_nights, "new night")}.`), news.length ? ` ${news.map(d => fmt.day(d)).join(", ")}: marked NEW below.` : ""]
        : `You're caught up: nothing newer has come off the band${f.heardShort ? ` since ${f.heardShort}` : ""}. If you only just took the band off or woke up, the phone may still be uploading; check back in a few minutes.`),
        h("p", { class: "syncpanel__fine" }, facts)];
      act = button("Sync again");
    } else if (phase === "fail") {
      title = "Couldn't reach Sensor Bio just now";
      body = [h("p", { class: "syncpanel__quote" }, a.last.error), h("p", { class: "syncpanel__fine" }, `Your earlier readings are untouched and still shown below. ${facts}`)];
      act = button("Try again");
    } else {
      title = f.heardMs ? `Newest reading ${f.ago}` : "No readings yet";
      body = [h("p", {}, "Syncing checks Sensor Bio for your newest nights and 5-minute readings and updates every screen. It usually takes under 10 seconds; the first one after start-up can take about 25."),
        h("p", {}, "Beat-to-beat readings (Rhythm, night breathing, recordings) come from a separate raw export and do not change with a sync."),
        h("p", { class: "syncpanel__fine" }, facts)];
      act = button("Sync band");
    }
    el.dataset.phase = phase;
    el.replaceChildren(
      h("div", { class: "syncpanel__head" },
        h("p", { class: "syncpanel__k" }, phase === "stale" ? "Ready to sync" : phase === "fresh" ? "Up to date" : "Band sync", sim && h("span", { class: "chip chip--sim" }, "Simulated")),
        h("h2", { class: "syncpanel__title" }, title)),
      h("div", { class: "syncpanel__body" }, body),
      h("div", { class: "syncpanel__act" }, act), say);
    say.textContent = phase === "busy" ? "Sync started." : phase === "ok" || phase === "fail" ? `${typeof title === "string" ? title : "Sync"}. ${el.querySelector(".syncpanel__body p").textContent}` : "";
  }
  document.addEventListener("sync:change", draw);
  draw();
  return { el, destroy() { document.removeEventListener("sync:change", draw); } };
}
