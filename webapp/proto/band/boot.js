// Standalone boot for webapp/proto/band/index.html.
// Wires URL query flags (?sample=1, ?motion=reduce) and the live Performance API badge in the top bar,
// then mounts createBandScreen() inside #main. Zero network requests to /api or /data/state.json.

import { h } from "../../js/ui/dom.js";
import { motion } from "../../js/ui/motion.js";
import { createBandScreen } from "./screen.js";

const main = document.getElementById("main");
const netbar = document.getElementById("bd-netbar");

const params = new URLSearchParams(location.search);
const query = Object.fromEntries(params.entries());
if (query.motion) motion.force(query.motion);

function setQuery(patch) {
  const next = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === null || v === undefined || v === "") next.delete(k);
    else next.set(k, String(v));
  }
  const qs = next.toString();
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
}

function renderNetBar(snap) {
  if (!netbar) return;
  const external = snap.externalCount > 0;
  const sampleN = snap.sampleFetches;
  let mainText = "Starting local worker…";
  let detailText = "";
  if (snap.ready) {
    if (snap.afterLoad === 0) {
      mainText = "0 requests after load";
    } else if (snap.afterNonSample === 0) {
      mainText = "0 during scoring";
      detailText = ` (${sampleN} local sample ${sampleN === 1 ? "GET" : "GETs"})`;
    } else {
      mainText = `${snap.afterLoad} requests after load`;
    }
  }

  const pill = h("a", {
    class: "bd-netpill",
    href: "#bd-network-proof",
    dataset: { warn: external ? "1" : "0" },
    title: "Live count from window.performance.getEntriesByType('resource')",
    onclick: e => {
      const target = document.getElementById("bd-network-proof") || document.querySelector(".bd-slip");
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: motion.reduced ? "auto" : "smooth", block: "center" });
      }
    },
  },
  h("span", { class: "bd-netpill__dot", "aria-hidden": "true" }),
  h("span", {}, mainText),
  detailText && h("span", { class: "bd-netpill__detail" }, detailText),
  h("span", { class: "bd-netpill__long" }, "· not uploaded"));

  netbar.replaceChildren(pill);
}

const screen = createBandScreen({
  workerUrl: new URL("./lib/exportlab_worker.js", import.meta.url),
  sampleUrls: [
    "/data/exportlab_sample.csv",
    new URL("./exportlab_sample.csv.txt", import.meta.url).href,
    new URL("./exportlab_sample.csv", import.meta.url).href,
  ],
  onNetUpdate: renderNetBar,
});

const root = h("div", { class: "screen", dataset: { screen: "/band" } });
main.replaceChildren(root);
screen.render(root, { query, setQuery, motion });
