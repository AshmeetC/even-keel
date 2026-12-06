// Even Keel first-run walk-through. Self-contained: zero network requests, zero storage, zero libraries.
// URL parameters for review and deep links: ?step=1..5  ?door=claim|key  ?habit=breathe|earlier|caffeine|screens
//   ?measure=fixed_hr|fixed_rmssd|hours|sleep_score  ?coin=on|off  ?motion=reduce

const STEPS = [
  { n: 1, title: "What this is", nextLabel: "Next: Account" },
  { n: 2, title: "Make an account", nextLabel: "Next: Link band" },
  { n: 3, title: "Link your band", nextLabel: "Next: First trial" },
  { n: 4, title: "Pick your first trial", nextLabel: "Start. Flip coin" },
  { n: 5, title: "Tonight", nextLabel: "Start over" },
];

const DOORS = {
  claim: {
    num: "A",
    unit: "in-person code",
    explain: "For a band handed to you in person from our group. Type the 12-letter claim code and your Sensor Bio user id.",
  },
  key: {
    num: "B",
    unit: "your own key",
    explain: "For a band in another Sensor Bio organisation. On the real Account screen, the key is checked once with Sensor Bio and kept encrypted.",
  },
};

const HABITS = {
  breathe: {
    short: "Paced breathing before bed",
    on: "Breathe for five minutes with the pacer before bed.",
    off: "No paced breathing tonight.",
  },
  earlier: {
    short: "In bed 45 minutes earlier",
    on: "Be in bed 45 minutes earlier than usual.",
    off: "Go to bed at your usual time.",
  },
  caffeine: {
    short: "No caffeine after 2 PM",
    on: "No coffee, tea, cola or energy drinks after 2 PM.",
    off: "Have caffeine as you usually would.",
  },
  screens: {
    short: "No screens in the last hour",
    on: "No phone, laptop or TV in the hour before bed.",
    off: "Use screens as you usually would.",
  },
};

const MEASURES = {
  fixed_hr: "sleeping heart rate (fixed window)",
  fixed_rmssd: "beat-to-beat variation (fixed window)",
  hours: "hours asleep",
  sleep_score: "sleep score",
};

const state = {
  step: 1,
  door: "claim",
  habit: "breathe",
  measure: "fixed_hr",
  coin: null, // null | "ON" | "OFF"
};

const slides = [...document.querySelectorAll(".fr-slide")];
const tabs = [...document.querySelectorAll(".fr-tab")];
const prevBtn = document.getElementById("fr-prev");
const nextBtn = document.getElementById("fr-next");
const countEl = document.getElementById("fr-count");
const liveEl = document.getElementById("fr-live");
const stageEl = document.getElementById("main");

const doorBtns = [...document.querySelectorAll(".fr-door-btn")];
const doorPanels = [...document.querySelectorAll("[data-door-panel]")];
const doorNumEl = document.getElementById("fr-door-num");
const doorUnitEl = document.getElementById("fr-door-unit");
const doorExplainEl = document.getElementById("fr-door-explain");

const habitBtns = [...document.querySelectorAll(".fr-tile")];
const measureBtns = [...document.querySelectorAll(".fr-mbtn")];
const startTrialBtn = document.getElementById("fr-start-trial");

const coinBlock = document.getElementById("fr-coin-block");
const coinWordEl = document.getElementById("fr-coin-word");
const coinDoEl = document.getElementById("fr-coin-do");
const flipBtn = document.getElementById("fr-flip-btn");
const s5HabitEl = document.getElementById("fr-s5-habit");
const s5MeasureEl = document.getElementById("fr-s5-measure");
const night1Cell = document.querySelector('.fr-cell[data-night="1"]');
const night1Arm = night1Cell ? night1Cell.querySelector("b") : null;

const handleInput = document.getElementById("fr-handle");
const handleNote = document.getElementById("fr-handle-note");
const pwInput = document.getElementById("fr-pw");
const pwNote = document.getElementById("fr-pw-note");

const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)");

function isReducedMotion() {
  return document.documentElement.dataset.motion === "reduce" || prefersReduced.matches;
}

function syncMotion(queryMotion) {
  if (queryMotion === "reduce" || prefersReduced.matches) {
    document.documentElement.dataset.motion = "reduce";
  } else {
    document.documentElement.dataset.motion = "full";
  }
}

function fairCoin() {
  if (window.crypto && typeof window.crypto.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return (buf[0] & 1) === 0 ? "ON" : "OFF";
  }
  return Math.random() < 0.5 ? "ON" : "OFF";
}

function updateUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    params.set("step", String(state.step));
    if (state.coin) params.set("coin", state.coin.toLowerCase());
    else params.delete("coin");
    const qs = params.toString();
    const nextUrl = window.location.pathname + (qs ? "?" + qs : "");
    window.history.replaceState(null, "", nextUrl);
  } catch {
    // Ignore history errors on restricted schemes.
  }
}

function setDoor(key) {
  if (!DOORS[key]) return;
  state.door = key;
  const info = DOORS[key];
  doorNumEl.textContent = info.num;
  doorUnitEl.textContent = info.unit;
  doorExplainEl.textContent = info.explain;
  for (const btn of doorBtns) {
    const on = btn.dataset.door === key;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  for (const panel of doorPanels) {
    panel.hidden = panel.dataset.doorPanel !== key;
  }
}

function renderTonight({ animate = false } = {}) {
  const habit = HABITS[state.habit];
  const measureName = MEASURES[state.measure];
  s5HabitEl.textContent = habit.short;
  s5MeasureEl.textContent = `Measure: ${measureName}. Difference stays hidden until night 14.`;

  if (!state.coin) {
    coinBlock.dataset.state = "ready";
    coinWordEl.textContent = "?";
    coinDoEl.textContent = "Press the button to flip tonight's coin. It decides ON or OFF for night 1.";
    flipBtn.textContent = "Flip tonight's coin";
    if (night1Cell && night1Arm) {
      night1Cell.dataset.arm = "ready";
      night1Arm.textContent = "?";
    }
    return;
  }

  coinBlock.dataset.state = state.coin;
  coinWordEl.textContent = state.coin;
  coinDoEl.textContent = state.coin === "ON" ? habit.on : habit.off;
  flipBtn.textContent = "Flip again";

  if (night1Cell && night1Arm) {
    night1Cell.dataset.arm = state.coin;
    night1Arm.textContent = state.coin;
  }

  if (animate && !isReducedMotion()) {
    coinWordEl.classList.remove("is-slam");
    void coinWordEl.offsetWidth;
    coinWordEl.classList.add("is-slam");
  }
}

function setHabit(key) {
  if (!HABITS[key]) return;
  state.habit = key;
  for (const btn of habitBtns) {
    const on = btn.dataset.habit === key;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  renderTonight();
}

function setMeasure(key) {
  if (!MEASURES[key]) return;
  state.measure = key;
  for (const btn of measureBtns) {
    const on = btn.dataset.measure === key;
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", String(on));
  }
  renderTonight();
}

function goToStep(nextStep, { focusHeading = false, animate = true, syncUrl = true } = {}) {
  const clamped = Math.max(1, Math.min(STEPS.length, nextStep));
  const dir = clamped >= state.step ? "next" : "prev";
  const changed = clamped !== state.step;
  state.step = clamped;

  const meta = STEPS[state.step - 1];
  for (const slide of slides) {
    const active = Number(slide.dataset.step) === state.step;
    slide.hidden = !active;
    slide.classList.remove("is-enter-next", "is-enter-prev");
    if (active && animate && changed && !isReducedMotion()) {
      void slide.offsetWidth;
      slide.classList.add(dir === "next" ? "is-enter-next" : "is-enter-prev");
    }
  }

  for (const tab of tabs) {
    const active = Number(tab.dataset.go) === state.step;
    if (active) tab.setAttribute("aria-current", "step");
    else tab.removeAttribute("aria-current");
  }

  prevBtn.disabled = state.step === 1;
  nextBtn.textContent = meta.nextLabel;
  nextBtn.classList.toggle("fr-btn--quiet", state.step === 5);
  nextBtn.classList.toggle("fr-btn--primary", state.step !== 5 && state.step !== 4);
  nextBtn.classList.toggle("fr-btn--start", state.step === 4);
  countEl.textContent = `${state.step} of ${STEPS.length}`;
  liveEl.textContent = `Step ${state.step} of ${STEPS.length}: ${meta.title}.`;

  stageEl.scrollTop = 0;
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });

  if (focusHeading) {
    const heading = document.getElementById(`fr-h-${state.step}`);
    if (heading) heading.focus({ preventScroll: true });
  }

  if (syncUrl) updateUrl();
}

/* ---------- Events ---------- */
for (const tab of tabs) {
  tab.addEventListener("click", () => goToStep(Number(tab.dataset.go), { focusHeading: true }));
}

prevBtn.addEventListener("click", () => {
  if (state.step > 1) goToStep(state.step - 1, { focusHeading: true });
});

nextBtn.addEventListener("click", () => {
  if (state.step < STEPS.length) goToStep(state.step + 1, { focusHeading: true });
  else goToStep(1, { focusHeading: true });
});

for (const btn of doorBtns) {
  btn.addEventListener("click", () => setDoor(btn.dataset.door));
}

for (const btn of habitBtns) {
  btn.addEventListener("click", () => setHabit(btn.dataset.habit));
}

for (const btn of measureBtns) {
  btn.addEventListener("click", () => setMeasure(btn.dataset.measure));
}

startTrialBtn.addEventListener("click", () => {
  goToStep(5, { focusHeading: true });
});

flipBtn.addEventListener("click", () => {
  state.coin = fairCoin();
  renderTonight({ animate: true });
  updateUrl();
});

// Prevent any accidental native form submission
for (const form of document.querySelectorAll("form")) {
  form.addEventListener("submit", e => e.preventDefault());
}

// Show-only live hints on Step 2 inputs (nothing stored)
handleInput.addEventListener("input", () => {
  const v = handleInput.value.trim();
  if (!v) {
    handleNote.textContent = "3 to 20 letters, digits or dashes. Not your real name.";
    handleNote.classList.remove("is-ok");
    return;
  }
  const ok = /^[A-Za-z0-9-]{3,20}$/.test(v);
  handleNote.textContent = ok
    ? `Valid format (${v.length} characters). For show only.`
    : "Use 3 to 20 letters, digits or dashes only.";
  handleNote.classList.toggle("is-ok", ok);
});

pwInput.addEventListener("input", () => {
  const n = pwInput.value.length;
  if (!n) {
    pwNote.textContent = "At least 10 characters. Kept only as a salted hash on the real account.";
    pwNote.classList.remove("is-ok");
    return;
  }
  const ok = n >= 10;
  pwNote.textContent = ok
    ? `${n} characters. Ready on the real Account screen.`
    : `${n} of 10 characters so far.`;
  pwNote.classList.toggle("is-ok", ok);
});

// Keyboard navigation: Left / Right arrows move between steps unless typing inside an input
document.addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.key === "ArrowRight") {
    if (state.step < STEPS.length) {
      e.preventDefault();
      goToStep(state.step + 1, { focusHeading: true });
    }
  } else if (e.key === "ArrowLeft") {
    if (state.step > 1) {
      e.preventDefault();
      goToStep(state.step - 1, { focusHeading: true });
    }
  }
});

// Touch swipe navigation on the stage
let touchStartX = 0;
let touchStartY = 0;
let touchTracking = false;

stageEl.addEventListener("touchstart", e => {
  if (e.touches.length !== 1) return;
  if (e.target && e.target.closest("input, textarea, select")) return;
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  touchTracking = true;
}, { passive: true });

stageEl.addEventListener("touchend", e => {
  if (!touchTracking || !e.changedTouches.length) return;
  touchTracking = false;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
  if (dx < 0 && state.step < STEPS.length) goToStep(state.step + 1, { focusHeading: false });
  else if (dx > 0 && state.step > 1) goToStep(state.step - 1, { focusHeading: false });
}, { passive: true });

prefersReduced.addEventListener("change", () => syncMotion());

/* ---------- Boot from query string ---------- */
const params = new URLSearchParams(window.location.search);
syncMotion(params.get("motion"));
if (DOORS[params.get("door")]) setDoor(params.get("door"));
if (HABITS[params.get("habit")]) setHabit(params.get("habit"));
if (MEASURES[params.get("measure")]) setMeasure(params.get("measure"));
const qCoin = (params.get("coin") || "").toUpperCase();
if (qCoin === "ON" || qCoin === "OFF") state.coin = qCoin;
renderTonight();

const qStep = Number(params.get("step"));
goToStep(qStep >= 1 && qStep <= STEPS.length ? qStep : 1, { focusHeading: false, animate: false, syncUrl: false });
