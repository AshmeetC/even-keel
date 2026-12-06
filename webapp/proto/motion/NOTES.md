# Even Keel Motion Kit — Builder Notes

Six self-contained motion studies under `webapp/proto/motion/` (served at `http://127.0.0.1:8770/proto/motion/`), built in the **Heat Poster** design language with local fonts (`../../fonts/`) and real data from `webapp/data/evidence.json`, `webapp/data/state.json`, and `webapp/data/program.json`.

Every function below uses **plain JS + CSS + Web Animations API**, animates **composite-only properties** (`transform`, `opacity`, `clip-path`), is **interruptible mid-flight**, and respects **`prefers-reduced-motion: reduce`** as well as Even Keel's **`html[data-motion="reduce"]`**.

## Quick Reference

| # | Study | Function to copy | Total duration | Primary easing | Composite properties |
|---|---|---|---|---|---|
| 1 | `receipt-print.html` | `printReceipt(printerEl, options)` | `2,250 ms` | `steps(22, end)`, `steps(N, end)`, `cubic-bezier(0.22, 1, 0.36, 1)` | `transform`, `clip-path`, `opacity` |
| 2 | `receipt-open.html` | `createReceiptOpener(config)` | `460 ms` open / `340 ms` close | `cubic-bezier(0.22, 1, 0.36, 1)` / `cubic-bezier(0.32, 0, 0.2, 1)` | `transform`, `clip-path`, `opacity` |
| 3 | `count-up.html` | `mechanicalCountUp(el, options)` | `720–1,100 ms` (by place value) | `cubic-bezier(0.18, 1.03, 0.28, 1)` | `transform` |
| 4 | `route-mask.html` | `createRouteMasker(stageEl, defaults)` | `360 ms` (`< 400 ms`) | `cubic-bezier(0.32, 0, 0.18, 1)` | `clip-path` |
| 5 | `stamp-verdict.html` | `landVerdict(slabEl, options)` | `380 ms` | 2-phase drop `(.55,.04,.85,.28)` -> lock `(.22,1,.36,1)` | `transform`, `opacity` |
| 6 | `light-sweep.html` | `lightSweep(blockEl, options)` | `780 ms` (`iterations: 1`) | `cubic-bezier(0.36, 0, 0.18, 1)` | `transform`, `opacity` |

### Shared helper (used by all six functions)

```js
function isMotionReduced(explicit) {
  if (typeof explicit === "boolean") return explicit;
  return document.documentElement.dataset.motion === "reduce"
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
```
When lifting into `webapp/js/ui/`, you can swap `isMotionReduced(options.reduced)` for `options.reduced ?? motion.reduced` from `js/ui/motion.js`.

---

## 1. Receipt Print (`receipt-print.html`)

### Timing & Easing
| Phase | Window | Duration | Easing | Target & Properties |
|---|---|---|---|---|
| 1. Thermal line feed | `0 → 980 ms` | `980 ms` | `steps(22, end)` | `.receipt` `transform: translate3d(0, -96%, 0) -> translate3d(0, 0, 0)` |
| 2. Typewriter line | `1020 → 1580 ms` | `560 ms` | `steps(chars, end)` | `[data-typewriter]` `clip-path: inset(0 100% 0 0) -> inset(0 0% 0 0)` + `[data-tw-caret]` `transform: translate3d(0..widthPx, 0, 0)` |
| 3. Tear tension & drop | `1620 → 1900 ms` | `280 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `.receipt` `translate3d(0, 0) -> (0, 3px) rot(0.55deg) -> (0, 25px) rot(-2deg) -> (0, 22px) rot(-1.5deg)` |
| 3b. Tear bar glint | `1640 → 1780 ms` | `140 ms` | `cubic-bezier(0.23, 1, 0.32, 1)` | `[data-tear-flash]` `transform: scaleX(0 -> 1)` + `opacity` |
| 4. Grade stamp slam | `1930 → 2250 ms` | `320 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `[data-stamp]` `scale(2.35 -> 0.91 -> 1.04 -> 1)` + `rotate(-16deg -> -7deg)` + `opacity` |
| 4b. Paper impact recoil | `2000 → 2160 ms` | `160 ms` | `cubic-bezier(0.23, 1, 0.32, 1)` | `.receipt` `translateY(+3.5px) rotate(-2.15deg)` recoil back to rest |
| 4c. Ink smear skid | `1995 → 2215 ms` | `220 ms` | `cubic-bezier(0.23, 1, 0.32, 1)` | `[data-stamp-smear]` `translate3d(0 -> 6px, 2.5px) scaleX(1 -> 1.07)` + `opacity(0 -> 0.56 -> 0.30)` |

### Exact function to copy

```js
const _printActive = new WeakMap();

function printReceipt(printerEl, options = {}) {
  const prev = _printActive.get(printerEl);
  if (prev) prev.cancel();

  const {
    lines = 22,
    feedDuration = 980,
    typeDuration = 560,
    tearDuration = 280,
    stampDuration = 320,
    tearDropPx = 22,
    restAngleDeg = -1.5,
    reduced = isMotionReduced(options.reduced),
    onPhase = null,
  } = options;

  const receipt = printerEl.querySelector(".receipt");
  const twText = printerEl.querySelector("[data-typewriter]");
  const twCaret = printerEl.querySelector("[data-tw-caret]");
  const stampEl = printerEl.querySelector("[data-stamp]");
  const smearEl = printerEl.querySelector("[data-stamp-smear]");
  const tearFlash = printerEl.querySelector("[data-tear-flash]");

  const settle = () => {
    if (receipt) receipt.classList.add("is-settled");
    if (onPhase) onPhase("settled");
  };

  if (!receipt || reduced || !receipt.animate) {
    settle();
    const noop = { finished: Promise.resolve(), cancel() {}, finish: settle };
    _printActive.set(printerEl, noop);
    return noop;
  }

  receipt.classList.remove("is-settled");
  const anims = [];
  const timers = [];
  let cancelled = false;

  const restTransform = `translate3d(0, ${tearDropPx}px, 0) rotate(${restAngleDeg}deg)`;
  const at = (ms, label) => {
    if (!onPhase) return;
    timers.push(setTimeout(() => { if (!cancelled) onPhase(label); }, ms));
  };

  // Phase 1: Line-by-line thermal feed emerging out of the slot
  at(0, "feeding lines");
  anims.push(receipt.animate([
    { transform: "translate3d(0, -96%, 0) rotate(0deg)" },
    { transform: "translate3d(0, 0px, 0) rotate(0deg)" },
  ], {
    duration: feedDuration,
    easing: `steps(${lines}, end)`,
    fill: "forwards",
  }));

  // Phase 2: Typewriter verification line (composite clip-path + translating block caret)
  const typeStart = feedDuration + 40;
  const charCount = Math.max(8, (twText?.textContent || "").trim().length);
  at(typeStart, "typewriter line");
  if (twText) {
    anims.push(twText.animate([
      { clipPath: "inset(0 100% 0 0)" },
      { clipPath: "inset(0 0% 0 0)" },
    ], {
      delay: typeStart,
      duration: typeDuration,
      easing: `steps(${charCount}, end)`,
      fill: "both",
    }));
  }
  if (twCaret && twText) {
    const widthPx = twText.getBoundingClientRect().width || charCount * 7.5;
    anims.push(twCaret.animate([
      { opacity: 1, transform: "translate3d(0, 0, 0)" },
      { opacity: 1, transform: `translate3d(${widthPx.toFixed(1)}px, 0, 0)` },
    ], {
      delay: typeStart,
      duration: typeDuration,
      easing: `steps(${charCount}, end)`,
      fill: "none",
    }));
  }

  // Phase 3: Tear tension + snap free off the serrated mouth
  const tearStart = typeStart + typeDuration + 40;
  at(tearStart, "tearing off slot");
  if (tearFlash) {
    anims.push(tearFlash.animate([
      { opacity: 0, transform: "scaleX(0)" },
      { opacity: 1, transform: "scaleX(1)", offset: 0.45 },
      { opacity: 0, transform: "scaleX(1)" },
    ], {
      delay: tearStart + 20,
      duration: 140,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      fill: "none",
    }));
  }
  anims.push(receipt.animate([
    { transform: "translate3d(0, 0px, 0) rotate(0deg)", offset: 0 },
    { transform: "translate3d(0, 3px, 0) rotate(0.55deg)", offset: 0.24 },
    { transform: `translate3d(0, ${tearDropPx + 3}px, 0) rotate(${restAngleDeg - 0.5}deg)`, offset: 0.72 },
    { transform: restTransform, offset: 1 },
  ], {
    delay: tearStart,
    duration: tearDuration,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    fill: "forwards",
  }));

  // Phase 4: Grade stamp slam with overshoot, paper impact recoil, and ink smear
  const stampStart = tearStart + tearDuration + 30;
  at(stampStart, "grade stamp slam");
  if (stampEl) {
    anims.push(stampEl.animate([
      { opacity: 0, transform: "translate3d(14px, -20px, 0) rotate(-16deg) scale(2.35)", offset: 0 },
      { opacity: 1, transform: "translate3d(2px, -2px, 0) rotate(-8.2deg) scale(0.91)", offset: 0.28 },
      { opacity: 1, transform: "translate3d(-1px, 1px, 0) rotate(-6.2deg) scale(1.04)", offset: 0.62 },
      { opacity: 1, transform: "translate3d(0, 0, 0) rotate(-7deg) scale(1)", offset: 1 },
    ], {
      delay: stampStart,
      duration: stampDuration,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "both",
    }));
  }
  const hitAt = stampStart + Math.round(stampDuration * 0.22);
  anims.push(receipt.animate([
    { transform: restTransform, offset: 0 },
    { transform: `translate3d(1px, ${tearDropPx + 3.5}px, 0) rotate(${restAngleDeg - 0.65}deg)`, offset: 0.35 },
    { transform: restTransform, offset: 1 },
  ], {
    delay: hitAt,
    duration: 160,
    easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    fill: "forwards",
  }));
  if (smearEl) {
    anims.push(smearEl.animate([
      { opacity: 0, transform: "translate3d(0, 0, 0) rotate(-7deg) scaleX(1)", offset: 0 },
      { opacity: 0.56, transform: "translate3d(3.5px, 1.5px, 0) rotate(-6.4deg) scaleX(1.04)", offset: 0.28 },
      { opacity: 0.30, transform: "translate3d(6px, 2.5px, 0) rotate(-5.8deg) scaleX(1.07)", offset: 1 },
    ], {
      delay: hitAt - 5,
      duration: 220,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      fill: "both",
    }));
  }

  const cleanup = () => {
    timers.forEach(clearTimeout);
    anims.forEach(a => { try { a.cancel(); } catch {} });
  };

  const finished = Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => {
    if (cancelled) return;
    cleanup();
    settle();
  });

  const controller = {
    finished,
    cancel() { if (cancelled) return; cancelled = true; cleanup(); },
    finish() { if (cancelled) return; cancelled = true; cleanup(); settle(); },
  };
  _printActive.set(printerEl, controller);
  return controller;
}
```

---

## 2. Receipt Open (`receipt-open.html`)

### Timing & Easing
| Phase | Duration | Easing | Target & Properties |
|---|---|---|---|
| Sheet FLIP rise (open) | `460 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `paper` anchored at `transform-origin: 50% 0%`, `transform` + `clip-path` unfurl from exact `.receipt-tab` rect |
| Scrim fade (open) | `340 ms` (`0.74 × open`) | `cubic-bezier(0.32, 0.72, 0, 1)` | `scrim` `opacity: 0 -> 1` |
| Body settle (open) | `240 ms` (`129 ms` delay) | `cubic-bezier(0.23, 1, 0.32, 1)` | `body` `opacity: 0 -> 1` + `translate3d(0, 12px -> 0, 0)` |
| Sheet fold back (close) | `340 ms` | `cubic-bezier(0.32, 0, 0.2, 1)` | Re-measures live trigger rect; captures live mid-flight transform/clip if interrupted |
| Scrim fade (close) | `265 ms` (`0.78 × close`) | `cubic-bezier(0.32, 0, 0.2, 1)` | `scrim` `opacity: live -> 0` |

**Key CSS anchor**: set `transform-origin: 50% 0%;` on `.r-sheet__paper` so clipping the bottom `stubClipPct%` keeps the visible stub aligned directly over the originating `.receipt-tab`.

### Exact function to copy

```js
function createReceiptOpener({
  sheet,
  paper,
  body,
  scrim,
  openDuration = 460,
  closeDuration = 340,
  restAngleDeg = -1.2,
  onState = null,
}) {
  let state = "closed";
  let activeTrigger = null;
  let anims = [];
  let token = 0;

  const stopAnims = (commit = false) => {
    for (const a of anims) {
      try {
        if (commit && a.commitStyles) a.commitStyles();
        a.cancel();
      } catch {}
    }
    anims = [];
  };

  const clearInline = () => {
    paper.style.transform = "";
    paper.style.clipPath = "";
    paper.style.opacity = "";
    scrim.style.opacity = "";
    if (body) { body.style.opacity = ""; body.style.transform = ""; }
  };

  const computeInvert = (triggerEl) => {
    clearInline();
    const from = triggerEl.getBoundingClientRect();
    const to = paper.getBoundingClientRect();
    const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
    const dy = from.top - to.top;
    const sx = Math.max(0.32, Math.min(1, from.width / Math.max(1, to.width)));
    const stubClipPct = Math.max(76, Math.min(93, Math.round((1 - from.height / Math.max(1, to.height)) * 100)));
    return { dx, dy, sx, stubClipPct };
  };

  const setState = (next) => {
    state = next;
    if (onState) onState(next);
  };

  function open(triggerEl, populateFn, opts = {}) {
    const myToken = ++token;
    const reduced = isMotionReduced(opts.reduced);

    if (activeTrigger && activeTrigger !== triggerEl) {
      activeTrigger.classList.remove("is-lifted");
    }
    stopAnims(false);
    clearInline();

    activeTrigger = triggerEl;
    if (populateFn) populateFn();
    sheet.classList.add("is-mounted");
    triggerEl.classList.add("is-lifted");

    if (reduced || !paper.animate) {
      scrim.style.opacity = "1";
      paper.style.transform = `rotate(${restAngleDeg}deg)`;
      setState("open");
      return Promise.resolve();
    }

    const { dx, dy, sx, stubClipPct } = computeInvert(triggerEl);
    setState("opening");

    const scrimAnim = scrim.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: Math.round(openDuration * 0.74),
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      fill: "forwards",
    });

    const paperAnim = paper.animate([
      {
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, 0.82) rotate(-1.5deg)`,
        clipPath: `inset(0 0 ${stubClipPct}% 0)`,
        opacity: 0.96,
        offset: 0,
      },
      {
        transform: `translate3d(${(dx * 0.34).toFixed(1)}px, ${(dy * 0.30 - 18).toFixed(1)}px, 0) scale(${(0.74 + 0.26 * sx).toFixed(3)}, 0.96) rotate(-2.5deg)`,
        clipPath: `inset(0 0 ${Math.round(stubClipPct * 0.34)}% 0)`,
        opacity: 1,
        offset: 0.44,
      },
      {
        transform: `translate3d(0, 0, 0) scale(1, 1) rotate(${restAngleDeg}deg)`,
        clipPath: "inset(0 0 0% 0)",
        opacity: 1,
        offset: 1,
      },
    ], {
      duration: openDuration,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "forwards",
    });

    anims = [scrimAnim, paperAnim];
    if (body) {
      anims.push(body.animate([
        { opacity: 0, transform: "translate3d(0, 12px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ], {
        delay: Math.round(openDuration * 0.28),
        duration: Math.round(openDuration * 0.52),
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "both",
      }));
    }

    return Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => {
      if (myToken !== token) return;
      stopAnims(true);
      clearInline();
      scrim.style.opacity = "1";
      setState("open");
    });
  }

  function close(opts = {}) {
    if (state === "closed" || state === "closing") return Promise.resolve();
    const myToken = ++token;
    const reduced = isMotionReduced(opts.reduced);
    const triggerEl = activeTrigger;

    const finishClose = () => {
      stopAnims(false);
      clearInline();
      sheet.classList.remove("is-mounted");
      if (triggerEl) {
        triggerEl.classList.remove("is-lifted");
        if (opts.restoreFocus) triggerEl.focus({ preventScroll: true });
      }
      activeTrigger = null;
      setState("closed");
    };

    if (reduced || !triggerEl || !paper.animate) {
      finishClose();
      return Promise.resolve();
    }

    const wasOpening = state === "opening";
    const livePaperStyle = getComputedStyle(paper);
    const liveTransform = wasOpening ? livePaperStyle.transform : `rotate(${restAngleDeg}deg)`;
    const liveClip = wasOpening && livePaperStyle.clipPath && livePaperStyle.clipPath !== "none"
      ? livePaperStyle.clipPath
      : "inset(0 0 0% 0)";
    const liveScrimOpacity = Number(getComputedStyle(scrim).opacity) || 1;

    stopAnims(false);
    const { dx, dy, sx, stubClipPct } = computeInvert(triggerEl);
    setState("closing");

    const scrimAnim = scrim.animate([{ opacity: liveScrimOpacity }, { opacity: 0 }], {
      duration: Math.round(closeDuration * 0.78),
      easing: "cubic-bezier(0.32, 0, 0.2, 1)",
      fill: "forwards",
    });

    const paperAnim = paper.animate([
      { transform: liveTransform, clipPath: liveClip, opacity: 1, offset: 0 },
      {
        transform: `translate3d(${(dx * 0.50).toFixed(1)}px, ${(dy * 0.46 - 10).toFixed(1)}px, 0) scale(${(0.56 + 0.44 * sx).toFixed(3)}, 0.92) rotate(-2deg)`,
        clipPath: `inset(0 0 ${Math.round(stubClipPct * 0.48)}% 0)`,
        opacity: 1,
        offset: 0.46,
      },
      {
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, 0.82) rotate(-1.5deg)`,
        clipPath: `inset(0 0 ${stubClipPct}% 0)`,
        opacity: 0.9,
        offset: 1,
      },
    ], {
      duration: closeDuration,
      easing: "cubic-bezier(0.32, 0, 0.2, 1)",
      fill: "forwards",
    });

    anims = [scrimAnim, paperAnim];
    if (body) {
      anims.push(body.animate([{ opacity: Number(getComputedStyle(body).opacity) || 1 }, { opacity: 0 }], {
        duration: Math.round(closeDuration * 0.4),
        easing: "ease-out",
        fill: "forwards",
      }));
    }

    return Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => {
      if (myToken !== token) return;
      finishClose();
    });
  }

  return {
    open,
    close,
    isOpen: () => state === "open" || state === "opening",
    getState: () => state,
  };
}
```

---

## 3. Mechanical Count-Up (`count-up.html`)

### Timing & Easing
| Parameter | Value | Notes |
|---|---|---|
| Per-column duration | `720 ms + (digitIndex × 95 ms)` | Rightmost digits roll longer like a real odometer |
| Column stagger | `55 ms × digitIndex` | Higher place values lock first, ones digit locks last |
| Reel steps | `min(13, 4 + digitIndex × 3)` | Deterministic upward drum rotation ending on the markup digit |
| Easing | `cubic-bezier(0.18, 1.03, 0.28, 1)` | Heavy detent lock with ~1–2% pawl settle |
| Property | `transform: translate3d(0, 0% -> -steps/(steps+1)*100%, 0)` | Composite-only; restores exact plain text node on settle |

**Zero-jump alignment rule**: match the numeral's resting `line-height` to the `.mc__slot` / `.mc__digit` height (`1.02em`), so switching back to plain text on `finished` produces zero vertical pixel shift.

### Required companion CSS

```css
.mc { display: inline-flex; align-items: baseline; font-variant-numeric: tabular-nums lining-nums; }
.mc__slot { position: relative; display: inline-flex; align-items: flex-start; justify-content: center; height: 1.02em; overflow: hidden; line-height: 1.02; vertical-align: top; }
.mc__reel { display: flex; flex-direction: column; align-items: center; will-change: transform; }
.mc__digit { display: flex; align-items: center; justify-content: center; height: 1.02em; line-height: 1.02; }
.mc__sep { display: inline-flex; align-items: center; height: 1.02em; line-height: 1.02; }
```

### Exact function to copy

```js
const _mcActive = new WeakMap();

function mechanicalCountUp(el, options = {}) {
  const prev = _mcActive.get(el);
  if (prev) prev.cancel();

  const targetText = options.to !== undefined
    ? String(options.to)
    : (el.dataset.mcValue || el.textContent.trim());
  el.dataset.mcValue = targetText;

  const {
    baseDuration = 720,
    perDigitDuration = 95,
    stagger = 55,
    baseSteps = 4,
    extraStepsPerDigit = 3,
    maxSteps = 13,
    delay = 0,
    easing = "cubic-bezier(0.18, 1.03, 0.28, 1)",
    reduced = isMotionReduced(options.reduced),
  } = options;

  const restorePlain = () => {
    el.classList.remove("mc");
    el.textContent = targetText;
  };

  if (reduced || !el.animate) {
    restorePlain();
    const noop = { finished: Promise.resolve(), cancel: restorePlain, finish: restorePlain };
    _mcActive.set(el, noop);
    return noop;
  }

  el.classList.add("mc");
  const frag = document.createDocumentFragment();
  const sr = document.createElement("span");
  sr.className = "sr-only";
  sr.textContent = targetText;
  frag.append(sr);

  const anims = [];
  let digitIndex = 0;

  for (const ch of targetText) {
    if (ch >= "0" && ch <= "9") {
      const targetDigit = Number(ch);
      const steps = Math.min(maxSteps, baseSteps + digitIndex * extraStepsPerDigit);
      const startDigit = ((targetDigit - steps) % 10 + 10) % 10;

      const slot = document.createElement("span");
      slot.className = "mc__slot";
      slot.setAttribute("aria-hidden", "true");

      const reel = document.createElement("span");
      reel.className = "mc__reel";

      for (let s = 0; s <= steps; s++) {
        const cell = document.createElement("span");
        cell.className = "mc__digit";
        cell.textContent = String((startDigit + s) % 10);
        reel.append(cell);
      }

      slot.append(reel);
      frag.append(slot);

      const finalShiftPct = -(steps / (steps + 1)) * 100;
      const colDuration = baseDuration + digitIndex * perDigitDuration;
      const colDelay = delay + digitIndex * stagger;

      anims.push({ reel, finalShiftPct, colDuration, colDelay });
      digitIndex++;
    } else {
      const sep = document.createElement("span");
      sep.className = "mc__sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = ch;
      frag.append(sep);
    }
  }

  el.replaceChildren(frag);

  const running = anims.map(({ reel, finalShiftPct, colDuration, colDelay }) =>
    reel.animate([
      { transform: "translate3d(0, 0%, 0)" },
      { transform: `translate3d(0, ${finalShiftPct.toFixed(4)}%, 0)` },
    ], {
      delay: colDelay,
      duration: colDuration,
      easing,
      fill: "both",
    })
  );

  let cancelled = false;
  const stop = () => { running.forEach(a => { try { a.cancel(); } catch {} }); };

  const finished = Promise.all(running.map(a => a.finished.catch(() => {}))).then(() => {
    if (cancelled) return;
    stop();
    restorePlain();
  });

  const controller = {
    finished,
    cancel() { if (cancelled) return; cancelled = true; stop(); restorePlain(); },
    finish() { if (cancelled) return; cancelled = true; stop(); restorePlain(); },
  };
  _mcActive.set(el, controller);
  return controller;
}
```

---

## 4. Route Mask (`route-mask.html`)

### Timing & Easing
| Phase | Window | Duration | Easing | Target & Properties |
|---|---|---|---|---|
| 1. Solid ink leading flood | `0 → 322 ms` | `322 ms` | `cubic-bezier(0.32, 0, 0.18, 1)` | `.route-ink-lead` `clip-path: circle(0px at x y) -> circle(Rpx at x y)` (`fill: "both"`) |
| 2. Incoming poster reveal | `38 → 360 ms` | `322 ms` | `cubic-bezier(0.32, 0, 0.18, 1)` | `.route-layer` `clip-path: circle(0px at x y) -> circle(Rpx at x y)` (`fill: "both"`) |
| Total | `0 → 360 ms` | **`360 ms`** | Strictly `< 400 ms` | Also supports `shape: "diagonal"` polygon blade |

**Critical detail caught in visual iteration**: `fill: "both"` is required on the delayed `revealAnim` so `clip-path: circle(0px)` holds during the `38 ms` ink-lead delay instead of flashing unclipped over the outgoing poster. On mid-flight interruption, active animations are `.pause()`d (never cancelled mid-frame) so the new ink shape expands smoothly over the frozen composite, followed by an atomic `stageEl.replaceChildren(nextLayer)` when the newest transition finishes.

### Required companion CSS

```css
.route-stage { position: relative; overflow: hidden; isolation: isolate; }
.route-layer { position: absolute; inset: 0; display: flex; flex-direction: column; overflow-y: auto; will-change: clip-path, opacity; }
.route-ink-lead { position: absolute; inset: 0; background: var(--ink); pointer-events: none; will-change: clip-path; }
```

### Exact function to copy

```js
function createRouteMasker(stageEl, defaults = {}) {
  const {
    duration = 360,         // hard cap < 400ms
    inkLeadMs = 38,         // solid ink rim leads the incoming poster by 38ms
    easing = "cubic-bezier(0.32, 0, 0.18, 1)",
  } = defaults;

  let activeAnims = [];
  let token = 0;

  function buildClipFrames(shape, x, y, w, h) {
    if (shape === "diagonal") {
      const fromRight = x > w * 0.5;
      return fromRight
        ? [
            { clipPath: "polygon(100% 0%, 100% 0%, 100% 0%, 100% 0%)" },
            { clipPath: "polygon(100% 0%, 100% 100%, -45% 100%, 35% 0%)" },
            { clipPath: "polygon(100% 0%, 100% 100%, 0% 100%, 0% 0%)" },
          ]
        : [
            { clipPath: "polygon(0% 0%, 0% 0%, 0% 0%, 0% 0%)" },
            { clipPath: "polygon(0% 0%, 145% 0%, 65% 100%, 0% 100%)" },
            { clipPath: "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)" },
          ];
    }
    const maxR = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 24;
    return [
      { clipPath: `circle(0px at ${x.toFixed(1)}px ${y.toFixed(1)}px)` },
      { clipPath: `circle(${maxR.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)` },
    ];
  }

  function mountImmediate(node) {
    activeAnims.forEach(a => { try { a.cancel(); } catch {} });
    activeAnims = [];
    const layer = document.createElement("div");
    layer.className = "route-layer";
    layer.append(node);
    stageEl.replaceChildren(layer);
    return layer;
  }

  function transition(nextNode, opts = {}) {
    const myToken = ++token;
    const reduced = isMotionReduced(opts.reduced);
    const hasCurrent = stageEl.children.length > 0;

    if (!hasCurrent || reduced || !stageEl.animate) {
      mountImmediate(nextNode);
      return { finished: Promise.resolve(), cancel() {} };
    }

    activeAnims.forEach(a => { try { a.pause(); } catch {} });
    activeAnims = [];

    const rect = stageEl.getBoundingClientRect();
    const x = opts.x !== undefined ? opts.x - rect.left : rect.width * 0.5;
    const y = opts.y !== undefined ? opts.y - rect.top : 0;
    const shape = opts.shape || "ink-drop";
    const totalMs = Math.min(390, opts.duration ?? duration);
    const leadMs = Math.max(24, Math.min(64, opts.inkLeadMs ?? inkLeadMs));
    const frames = buildClipFrames(shape, x, y, rect.width, rect.height);

    const inkLead = document.createElement("div");
    inkLead.className = "route-ink-lead";
    inkLead.setAttribute("aria-hidden", "true");

    const nextLayer = document.createElement("div");
    nextLayer.className = "route-layer";
    nextLayer.append(nextNode);

    stageEl.append(inkLead, nextLayer);

    const leadAnim = inkLead.animate(frames, {
      duration: totalMs - leadMs,
      easing,
      fill: "both",
    });
    const revealAnim = nextLayer.animate(frames, {
      delay: leadMs,
      duration: totalMs - leadMs,
      easing,
      fill: "both",
    });

    activeAnims = [leadAnim, revealAnim];

    const finished = Promise.all([
      leadAnim.finished.catch(() => {}),
      revealAnim.finished.catch(() => {}),
    ]).then(() => {
      if (myToken !== token) return;
      leadAnim.cancel();
      revealAnim.cancel();
      activeAnims = [];
      stageEl.replaceChildren(nextLayer);
    });

    return {
      finished,
      cancel() {
        if (myToken !== token) return;
        token++;
        leadAnim.cancel();
        revealAnim.cancel();
        activeAnims = [];
        stageEl.replaceChildren(nextLayer);
      },
    };
  }

  return { transition, mountImmediate };
}
```

---

## 5. Stamp Verdict (`stamp-verdict.html`)

### Timing & Easing
| Phase | Window | Duration | Easing | Target & Properties |
|---|---|---|---|---|
| 1. Weighted press drop (`0% → 54%`) | `0 → 205 ms` | `205 ms` | `cubic-bezier(0.55, 0.04, 0.85, 0.28)` | `.verdict-type` inside `overflow: hidden` aperture: `translate3d(0, -108%, 0) scale(1.05, 1.12) -> translate3d(0, 3%, 0) scale(1.01, 0.975)` |
| 1b. Dead platen lock (`54% → 100%`) | `205 → 380 ms` | `175 ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | `.verdict-type` settles dead on baseline `translate3d(0, 0%, 0) scale(1, 1)` |
| 2. Plinth recoil | `190 → 355 ms` | `165 ms` | `cubic-bezier(0.23, 1, 0.32, 1)` | `slabEl` recoils `translate3d(5px, 5px, 0)` into its fixed solid-ink shadow plinth and returns |

### Exact function to copy

```js
const _verdictActive = new WeakMap();

function landVerdict(slabEl, options = {}) {
  const prev = _verdictActive.get(slabEl);
  if (prev) prev.cancel();

  const {
    typeSelector = ".verdict-type",
    duration = 380,
    recoilPx = 5,
    reduced = isMotionReduced(options.reduced),
  } = options;

  const typeEl = slabEl.querySelector(typeSelector);
  if (!typeEl || reduced || !typeEl.animate) {
    const noop = { finished: Promise.resolve(), cancel() {}, finish() {} };
    _verdictActive.set(slabEl, noop);
    return noop;
  }

  const strikeAnim = typeEl.animate([
    { transform: "translate3d(0, -108%, 0) scale(1.05, 1.12)", opacity: 0.92, offset: 0, easing: "cubic-bezier(0.55, 0.04, 0.85, 0.28)" },
    { transform: "translate3d(0, 3%, 0) scale(1.01, 0.975)", opacity: 1, offset: 0.54, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    { transform: "translate3d(0, 0%, 0) scale(1, 1)", opacity: 1, offset: 1 },
  ], {
    duration,
    fill: "both",
  });

  const recoilAnim = slabEl.animate([
    { transform: "translate3d(0, 0, 0)", offset: 0 },
    { transform: `translate3d(${recoilPx}px, ${recoilPx}px, 0)`, offset: 0.34 },
    { transform: "translate3d(0, 0, 0)", offset: 1 },
  ], {
    delay: Math.round(duration * 0.50),
    duration: 165,
    easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    fill: "none",
  });

  let cancelled = false;
  const stop = () => {
    try { strikeAnim.cancel(); } catch {}
    try { recoilAnim.cancel(); } catch {}
  };

  const finished = Promise.all([
    strikeAnim.finished.catch(() => {}),
    recoilAnim.finished.catch(() => {}),
  ]).then(() => {
    if (!cancelled) stop();
  });

  const controller = {
    finished,
    cancel() { cancelled = true; stop(); },
    finish() { cancelled = true; stop(); },
  };
  _verdictActive.set(slabEl, controller);
  return controller;
}
```

---

## 6. Light Sweep (`light-sweep.html`)

### Timing & Easing
| Phase | Window | Duration | Easing | Target & Properties |
|---|---|---|---|---|
| Single emphasis sweep | `0 → 780 ms` | `780 ms` (`iterations: 1`) | `cubic-bezier(0.36, 0, 0.18, 1)` | `.ls-beam` `transform: translate3d(-140% -> 340%, 0, 0) skewX(-22deg)` + `opacity: 0 -> 1 (12%) -> 1 (84%) -> 0` |

**Stacking rule caught in visual iteration**: place `.ls-mask` at `z-index: 1` (inset `3px` inside the ink border) and give the printed numeral/labels `position: relative; z-index: 2`. That keeps jet-black ink crisp on orange/yellow blocks instead of washing letters out to grey while the sunlit band crosses behind them. Pass `tone: "dark"` (or `data-sweep-tone="dark"`) for cobalt blue / black blocks.

### Required companion CSS

```css
.ls-mask { position: absolute; inset: 3px; overflow: hidden; pointer-events: none; z-index: 1; }
.ls-beam { position: absolute; top: -25%; bottom: -25%; left: 0; width: 46%; opacity: 0; transform: translate3d(-140%, 0, 0) skewX(-22deg); will-change: transform, opacity; }
.ls-beam--light {
  background: linear-gradient(90deg, rgba(255,253,245,0) 0%, rgba(255,253,245,0.28) 24%, rgba(255,253,245,0.92) 48%, rgba(255,253,245,0.24) 60%, rgba(255,253,245,0) 68%, rgba(255,253,245,0.56) 76%, rgba(255,253,245,0) 88%);
}
.ls-beam--dark {
  mix-blend-mode: screen;
  background: linear-gradient(90deg, rgba(255,251,236,0) 0%, rgba(255,251,236,0.22) 22%, rgba(255,252,242,0.78) 48%, rgba(255,251,236,0.18) 62%, rgba(255,251,236,0) 70%, rgba(255,252,242,0.44) 78%, rgba(255,251,236,0) 90%);
}
```

### Exact function to copy

```js
const _sweepActive = new WeakMap();

function lightSweep(blockEl, options = {}) {
  const prev = _sweepActive.get(blockEl);
  if (prev) prev.cancel();

  const {
    duration = 780,
    delay = 0,
    angleDeg = -22,
    tone = blockEl.dataset.sweepTone || "light",
    easing = "cubic-bezier(0.36, 0, 0.18, 1)",
    reduced = isMotionReduced(options.reduced),
  } = options;

  if (reduced || !blockEl.animate) {
    const noop = { finished: Promise.resolve(), cancel() {}, finish() {} };
    _sweepActive.set(blockEl, noop);
    return noop;
  }

  let mask = blockEl.querySelector(":scope > .ls-mask");
  if (!mask) {
    mask = document.createElement("span");
    mask.className = "ls-mask";
    mask.setAttribute("aria-hidden", "true");
    const beam = document.createElement("span");
    beam.className = `ls-beam ls-beam--${tone === "dark" ? "dark" : "light"}`;
    mask.append(beam);
    blockEl.append(mask);
  }

  const beam = mask.firstElementChild;
  beam.className = `ls-beam ls-beam--${tone === "dark" ? "dark" : "light"}`;

  const anim = beam.animate([
    { transform: `translate3d(-140%, 0, 0) skewX(${angleDeg}deg)`, opacity: 0, offset: 0 },
    { opacity: 1, offset: 0.12 },
    { opacity: 1, offset: 0.84 },
    { transform: `translate3d(340%, 0, 0) skewX(${angleDeg}deg)`, opacity: 0, offset: 1 },
  ], {
    delay,
    duration,
    easing,
    iterations: 1,
    fill: "none",
  });

  const stop = () => { try { anim.cancel(); } catch {} };
  const finished = anim.finished.catch(() => {}).then(stop);

  const controller = { finished, cancel: stop, finish: stop };
  _sweepActive.set(blockEl, controller);
  return controller;
}
```

---

## Verification & Known Limitations

- **Verified via 3 rounds of `--live` captures** (`webapp/tools/shot.py --live`) at `1440×900` (mid-animation, mid-interruption, settled, and `?motion=reduce`) plus phone checks at `390×844 --scale 2`, all with zero script errors. Sample frames are saved under `webapp/proto/motion/shots/`.
- **Bugs caught and fixed through screenshot inspection**:
  1. `route-mask.html`: missing `fill: "both"` on the delayed poster reveal caused the incoming route to flash unclipped during the ink-lead delay; fixed and verified mid-wipe and mid-interruption. Also fixed `.poster` flex stretch height inside `.route-layer`.
  2. `light-sweep.html`: initial `z-index: 3` beam washed black printed digits to grey on yellow/orange blocks; moved `.ls-mask` behind typography at `z-index: 1`.
  3. `receipt-open.html`: center-origin FLIP shifted the top-clipped stub off the originating tab; re-anchored `transform-origin: 50% 0%` with top-to-top alignment and tightened sheet density so the entire opened receipt fits within `1440×900`.
  4. `count-up.html`: tightened digit reel pitch initially allowed adjacent digits to peek on overshoot and shifted baseline slightly on plain-text restore; unified `.num` and `.mc__digit` at `1.02em`.
  5. `receipt-print.html`: shortened typewriter lines and clamped font size so single-line monospace clipping stays inside `390px` phone viewports, and reordered `.stage` first on mobile.
- **What still needs a human eyeball on the pitch laptop**:
  - Motion feel and 60 Hz smoothness were verified from real-time mid-flight and settled captures rather than watching live video playback; exact durations (`38 ms` ink lead in `route-mask`, `380 ms` press drop in `stamp-verdict`, `780 ms` sheen in `light-sweep`) may benefit from ±15% tuning once watched live on the projector.
  - `receipt-open.html` captures mid-open close smoothly, and `close()` preserves the live computed `matrix()` transform if interrupted while opening, but interrupting a *close* mid-flight restarts `open()` from the trigger rect rather than from the mid-close floating rect.
  - `count-up.html` runs its mechanical roll on already-formatted strings (`78`, `46.8`, `2,680`); if a caller transitions from a 3-digit string to a 4-digit string mid-roll, the digit slots rebuild cleanly without jumping vertically, though the horizontal width expands immediately.
