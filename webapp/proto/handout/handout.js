// Even Keel — Judge Copy half-letter handout (2 per US Letter landscape page).
// Reads sealed results and signing key id from ../../data/cards.json and counts from ../../data/program.json,
// matching README.md and cards.json exactly. Encodes ?u=https://... locally with ./qr.js (zero network requests).

import { qrSvg } from "./qr.js";

const CARDS_URL = "../../data/cards.json";
const PROGRAM_URL = "../../data/program.json";

// Verified fallback matching webapp/data/cards.json and README.md, used only if local JSON fetch is unavailable.
const FALLBACK = {
  keyId: "00435a6f8c8f74bb",
  cardCount: 21,
  program: {
    candidates: 54,
    sealed_validation_runs: 49,
    one_time_final_runs: 13,
  },
  results: {
    pacerW30: { value: 0.862622793872794, ci95: [0.7284848484848484, 0.9871794871794872], n_people: 8 },
    pacerW20: { value: 0.7527337246087246, ci95: [0.544096644096644, 0.9175951825951826], n_people: 8 },
    rhythmFinal: { value: 0.6188875971394333, ci95: [0.31851611892267284, 0.9033129672396848], n_people: 62, n_band_people: 4 },
    rhythmVal: { value: 0.814982853754497, ci95: [0.7007333942409094, 0.9213153493642721], n_people: 57, n_band_people: 6 },
    nightBreath: { value: 0.5767195767195767, ci95: [0.35, 0.8055555555555556], n_people: 30, n_severe: 21, n_clear: 9 },
  },
};

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "dataset") Object.assign(node.dataset, v);
    else node.setAttribute(k, String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(typeof kid === "string" ? document.createTextNode(kid) : kid);
  }
  return node;
}

function fmtNum(v, d = 3) {
  return Number(v).toFixed(d);
}

function fmtCi(ci, d = 3) {
  return `[${fmtNum(ci[0], d)}, ${fmtNum(ci[1], d)}]`;
}

function findMetric(cards, cardId, labelOrKey) {
  const card = (cards || []).find(c => c.card_id === cardId);
  if (!card) return null;
  const m = (card.metrics || []).find(x => x.label === labelOrKey || x.key === labelOrKey);
  if (!m) return null;
  return {
    value: m.value,
    ci95: m.ci95,
    n_people: m.n_people,
    n_band_people: m.counts?.n_band_people ?? null,
    n_severe: m.counts?.n_severe ?? null,
    n_clear: m.counts?.n_clear ?? null,
  };
}

async function loadData() {
  try {
    const [cardsRes, progRes] = await Promise.all([
      fetch(CARDS_URL, { cache: "no-store" }),
      fetch(PROGRAM_URL, { cache: "no-store" }),
    ]);
    if (!cardsRes.ok || !progRes.ok) throw new Error("Local data fetch unavailable");
    const [cardsDoc, progDoc] = await Promise.all([cardsRes.json(), progRes.json()]);
    const cards = cardsDoc.cards || [];
    const pacerW30 = findMetric(cards, "pacer-check__pacecheck-r1-sinusoid-15070ff1__final", "sensitivity_w30");
    const pacerW20 = findMetric(cards, "pacer-check__pacecheck-r1-sinusoid-15070ff1__final", "sensitivity_w20");
    const rhythmFinal = findMetric(cards, "irregular-rhythm-score__rhythm-r1-learned-band-negatives-6f545131__final", "af_sensitivity_rate_matched");
    const rhythmVal = findMetric(cards, "irregular-rhythm-score__rhythm-r1-learned-band-negatives-6f545131__val", "af_sensitivity_rate_matched");
    const nightBreath = findMetric(cards, "night-breathing-events-screen__nightbreath-baseline-simple-a1b809f4__dev", "night_auroc");

    if (!pacerW30 || !pacerW20 || !rhythmFinal || !rhythmVal || !nightBreath) {
      throw new Error("Expected card metrics not found in cards.json");
    }

    return {
      source: "live",
      keyId: cardsDoc.signing?.key_id || FALLBACK.keyId,
      cardCount: cardsDoc.manifest?.card_count || cards.length || FALLBACK.cardCount,
      program: {
        candidates: progDoc.candidates ?? FALLBACK.program.candidates,
        sealed_validation_runs: progDoc.sealed_validation_runs ?? FALLBACK.program.sealed_validation_runs,
        one_time_final_runs: progDoc.one_time_final_runs ?? FALLBACK.program.one_time_final_runs,
      },
      results: { pacerW30, pacerW20, rhythmFinal, rhythmVal, nightBreath },
    };
  } catch {
    return { source: "fallback", ...FALLBACK };
  }
}

function parseTargetUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { state: "empty", url: "", message: "" };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { state: "invalid", url: trimmed, message: "Link must start with https:// or http://" };
    }
    const byteLen = new TextEncoder().encode(trimmed).length;
    if (byteLen > 213) {
      return { state: "toolong", url: trimmed, message: `Link is ${byteLen} bytes (QR max is 213)` };
    }
    return { state: "ok", url: trimmed, message: "" };
  } catch {
    return { state: "invalid", url: trimmed, message: "Enter a full URL starting with https://" };
  }
}

function makeSawtooth(position) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", `slip__edge slip__edge--${position}`);
  svg.setAttribute("viewBox", "0 0 360 8");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const pts = [];
  const teeth = 30;
  const step = 360 / teeth;
  const yBase = position === "top" ? 7.4 : 0.6;
  const yPeak = position === "top" ? 0.8 : 7.2;
  for (let i = 0; i < teeth; i++) {
    const x0 = i * step;
    pts.push(`${x0.toFixed(1)},${yBase}`);
    pts.push(`${(x0 + step / 2).toFixed(1)},${yPeak}`);
  }
  pts.push(`360,${yBase}`);
  const poly = document.createElementNS(ns, "polyline");
  poly.setAttribute("points", pts.join(" "));
  svg.append(poly);
  return svg;
}

function buildResultRow({ name, metric, value, ci, secondary, limit, grade, stampText }) {
  return el("li", { class: `item item--${grade}` },
    el("div", { class: "item__body" },
      el("h2", { class: "item__name" }, name),
      el("p", { class: "item__metric" }, metric),
      el("p", { class: "item__fig" },
        el("span", { class: "item__val" }, value),
        el("span", { class: "item__ci" }, ci),
      ),
      secondary && el("p", { class: "item__sub" }, secondary),
      el("p", { class: "item__limit" }, limit),
    ),
    el("div", { class: "item__stamp-col" },
      el("span", { class: `stamp stamp--${grade}` }, stampText),
    ),
  );
}

function buildQrBox(urlInfo) {
  if (urlInfo.state === "ok") {
    const holder = el("div", { class: "qrbox qrbox--ready" });
    holder.innerHTML = qrSvg(urlInfo.url, {
      ink: "#0C0A08",
      paper: "#FFFFFF",
      quiet: 4,
      label: `QR code opening ${urlInfo.url}`,
    });
    return holder;
  }

  const note = urlInfo.state === "empty"
    ? "Pass ?u=https://... in the address bar before printing."
    : urlInfo.message;

  return el("div", { class: "qrbox qrbox--unset", role: "note" },
    el("span", { class: "qrbox__title" }, "Link is not set yet"),
    el("span", { class: "qrbox__hint" }, note),
  );
}

function buildCopy(data, urlInfo) {
  const { pacerW30, pacerW20, rhythmFinal, rhythmVal, nightBreath } = data.results;
  const p = data.program;

  const rows = [
    {
      name: "Pacer check (30 s window)",
      metric: `Paced breathing recognized · ${pacerW30.n_people} unseen final people`,
      value: fmtNum(pacerW30.value, 3),
      ci: fmtCi(pacerW30.ci95, 3),
      secondary: `Pre-registered 20 s primary: ${fmtNum(pacerW20.value, 3)} ${fmtCi(pacerW20.ci95, 3)}`,
      limit: "One public ECG study; not yet recorded on the band itself.",
      grade: "held",
      stampText: "Held up",
    },
    {
      name: "Irregular rhythm score (learned)",
      metric: `AF-like bursts flagged, 1-in-2,000 budget · ${rhythmFinal.n_people} final people`,
      value: fmtNum(rhythmFinal.value, 3),
      ci: fmtCi(rhythmFinal.ci95, 3),
      secondary: `Val split: ${fmtNum(rhythmVal.value, 3)} ${fmtCi(rhythmVal.ci95, 3)} · ${rhythmFinal.n_band_people} wearers (<5) set final line`,
      limit: "Degraded ECG; never seen on a real band AF case. Candidate flag only.",
      grade: "weak",
      stampText: "Weak",
    },
    {
      name: "Night breathing-events screen",
      metric: `Open-split night AUROC vs 0.65 rule · ${nightBreath.n_people} people (${nightBreath.n_severe ?? 21} high, ${nightBreath.n_clear ?? 9} low)`,
      value: fmtNum(nightBreath.value, 2),
      ci: fmtCi(nightBreath.ci95, 2),
      secondary: "Needed 0.65 on the open split; stopped before any tournament.",
      limit: "Stopped by its own pre-registered rule. The app has no such screen.",
      grade: "stopped",
      stampText: "Stopped",
    },
  ];

  const tallyLine = `${p.candidates} candidates, ${p.sealed_validation_runs} sealed validation runs, ${p.one_time_final_runs} final runs`;

  return el("article", { class: "slip", "aria-label": "Even Keel Judge Copy" },
    makeSawtooth("top"),

    el("div", { class: "slip__inner" },
      el("header", { class: "slip__head" },
        el("div", { class: "slip__meta" },
          el("span", { class: "slip__team" }, "Team 18 · Hack the Waveform"),
          el("span", { class: "slip__copy" }, "Judge copy"),
        ),
        el("p", { class: "slip__brand" }, "Even Keel"),
        el("p", { class: "slip__tagline" }, "the health app that shows its receipts"),
      ),

      el("section", { class: "slip__use", "aria-label": "What a wearer does with it" },
        el("p", { class: "slip__sentence" },
          el("b", {}, "What a wearer does: "),
          "checks nights against their usual range, tests paced breathing, reviews candidate irregular-rhythm flags, and opens each receipt.",
        ),
      ),

      el("section", { class: "slip__results", "aria-label": "Sealed test results" },
        el("div", { class: "slip__colhead" },
          el("span", {}, "Results on unseen people"),
          el("span", {}, "95% interval · grade"),
        ),
        el("ul", { class: "items" }, rows.map(buildResultRow)),
      ),

      el("section", { class: "tally", "aria-label": "Research ledger summary" },
        el("p", { class: "tally__kicker" }, "Frozen before sealed data · person-split · stop rules written first"),
        el("p", { class: "tally__line" }, tallyLine),
      ),

      el("section", { class: "verify", "aria-label": "Verify on your own phone" },
        buildQrBox(urlInfo),
        el("div", { class: "verify__info" },
          el("p", { class: "verify__head" }, "Verify this on your own phone"),
          el("p", { class: "verify__lead" }, "Scan to open the public copy of Even Keel and inspect every receipt in your browser."),
          el("div", { class: "keybox" },
            el("span", { class: "keybox__k" }, `Signed card key ID · Ed25519 · ${data.cardCount} cards`),
            el("code", { class: "keybox__id" }, data.keyId),
            el("span", { class: "keybox__note" }, "Team's receipt of registry match; not an outside audit."),
          ),
          urlInfo.state === "ok" && el("p", { class: "verify__url" }, urlInfo.url),
        ),
      ),

      el("footer", { class: "slip__foot" },
        el("p", {}, "Wellness tool, not a diagnosis · candidate flags only · low score is not reassurance"),
      ),
    ),

    makeSawtooth("bottom"),
  );
}

/* ---------- screen scaling: keep exact 11in x 8.5in proportions without reflow ---------- */
function fitSheetToViewport() {
  const desk = document.getElementById("desk");
  const sheet = document.getElementById("sheet");
  const toolbar = document.querySelector(".toolbar");
  if (!desk || !sheet) return;
  const cs = getComputedStyle(desk);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const availW = Math.max(280, desk.clientWidth - padX);
  const sheetPxW = 11 * 96; // 1056px at 96 dpi
  const sheetPxH = 8.5 * 96; // 816px at 96 dpi
  let scale = Math.min(1, availW / sheetPxW);
  if (window.innerWidth >= 960) {
    const barH = toolbar ? toolbar.getBoundingClientRect().height : 0;
    const availH = Math.max(480, window.innerHeight - barH - padY);
    scale = Math.min(scale, availH / sheetPxH);
  }
  document.documentElement.style.setProperty("--sheet-scale", scale.toFixed(4));
  sheet.style.marginBottom = scale < 1 ? `${Math.round(sheetPxH * (scale - 1))}px` : "";
}

/* ---------- boot ---------- */
let DATA = null;

function render(rawUrl) {
  const urlInfo = parseTargetUrl(rawUrl);
  const left = document.getElementById("copy-left");
  const right = document.getElementById("copy-right");
  left.replaceChildren(buildCopy(DATA, urlInfo));
  right.replaceChildren(buildCopy(DATA, urlInfo));

  const status = document.getElementById("toolbar-status");
  const srcNote = DATA.source === "live"
    ? "Numbers loaded from cards.json and program.json."
    : "Using built-in snapshot matching cards.json and program.json.";
  const qrNote = urlInfo.state === "ok"
    ? `QR encodes ${urlInfo.url}.`
    : urlInfo.state === "empty"
      ? "QR link is not set yet (add ?u=https://...)."
      : `${urlInfo.message}.`;
  status.textContent = `${srcNote} ${qrNote} Print US Letter landscape at 100% scale, then cut down the center line.`;
  document.documentElement.dataset.ready = "1";
  document.documentElement.dataset.qr = urlInfo.state;
  fitSheetToViewport();
}

async function init() {
  const params = new URLSearchParams(location.search);
  const initialUrl = params.get("u") || "";
  const input = document.getElementById("url-input");
  const form = document.getElementById("url-form");
  const printBtn = document.getElementById("print-btn");
  const bwBtn = document.getElementById("bw-toggle");

  input.value = initialUrl;
  if (params.get("bw") === "1") {
    document.documentElement.dataset.bw = "1";
    bwBtn.setAttribute("aria-pressed", "true");
  }

  DATA = await loadData();
  render(initialUrl);

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const next = input.value.trim();
    const p = new URLSearchParams(location.search);
    if (next) p.set("u", next);
    else p.delete("u");
    const qs = p.toString();
    history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
    render(next);
  });

  printBtn.addEventListener("click", () => window.print());

  bwBtn.addEventListener("click", () => {
    const on = document.documentElement.dataset.bw !== "1";
    if (on) document.documentElement.dataset.bw = "1";
    else delete document.documentElement.dataset.bw;
    bwBtn.setAttribute("aria-pressed", String(on));
  });

  window.addEventListener("resize", fitSheetToViewport);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      document.documentElement.dataset.fonts = "1";
      fitSheetToViewport();
    });
  }
}

init();
