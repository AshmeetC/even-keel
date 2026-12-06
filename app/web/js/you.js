/* View 1: You. Baseline against the group, the what-if sliders, tonight's forecast and the long view. */
(function () {
  const SB = window.SB;
  const { esc, num, clock, hm, date, span, C } = SB;

  function compare(you, g, lowerWord, higherWord) {
    if (you == null || !g || g.p25 == null) return null;
    if (you < g.p25) return lowerWord;
    if (you > g.p75) return higherWord;
    return "in the middle half";
  }

  SB.renderYou = function (el, D) {
    const Y = D.you, T = D.twin, L = D.longview, F = D.forecast_log;
    if (!Y) { el.innerHTML = `<p class="error">you.json is missing. Run app/export_data.py.</p>`; return; }
    const B = Object.fromEntries(Y.baseline.map((b) => [b.key, b]));
    const gN = Y.group.n_people;
    const bits = [];
    const c1 = compare(B.rhr.you, B.rhr.group, "slower", "faster");
    if (c1) bits.push(c1 === "in the middle half" ? "your resting heart rate sits in the middle of the group" : `your heart rests ${c1} than most`);
    const c2 = compare(B.hrv.you, B.hrv.group, "lower", "higher");
    if (c2) bits.push(c2 === "in the middle half" ? "your variability is typical" : `your variability runs ${c2}`);
    const c3 = compare(B.hours.you, B.hours.group, "short", "long");
    const c4 = compare(B.bed_median.you, B.bed_median.group, "early", "late");
    if (c3 || c4) bits.push(`your sleep runs ${[c3 === "in the middle half" ? "typical in length" : c3, c4 === "in the middle half" ? "at a usual hour" : c4].filter(Boolean).join(" and ")}`);

    el.innerHTML = `
      <header>
        <h1 id="h-you">${esc(SB.words(Y.n_nights).replace(/^./, (c) => c.toUpperCase()))} nights of you</h1>
        <p class="lede">From ${esc(span(Y.span))} the band recorded ${Y.n_nights} usable nights.
          <span class="soft">Next to ${gN} other people here, ${esc(bits.join(", "))}.</span></p>
      </header>

      <section class="block" aria-labelledby="h-who">
        <div class="intro"><h2 id="h-who">Who you are</h2>
          <p>Your averages, with the group's middle half for scale. The group is ${gN} people with at least four usable nights each; no one else's own value is shown.</p></div>
        <p class="legend"><span><i class="k-you"></i>You</span><span><i class="k-band"></i>Middle half of the group</span><span><i class="k-med"></i>Group median</span></p>
        <div class="strips" id="strips"></div>
      </section>

      <section class="block" aria-labelledby="h-moves">
        <div class="intro"><h2 id="h-moves">What moves you <span class="tag">Provisional model</span></h2>
          <p>Pick a bedtime and a number of hours asleep. The numbers show what nights like that have gone with, for you, with an 80% range. This is what tends to go together, not what a change would cause.</p></div>
        <div class="whatif" id="whatif"></div>
      </section>

      <section class="block" aria-labelledby="h-tonight">
        <div class="intro"><h2 id="h-tonight">Tonight's forecast</h2>
          <p>Written down before the night happens and never edited afterwards. What actually happened appears beside it after the next data pull.</p></div>
        <div class="grid2"><div id="forecast"></div><div id="backtest" class="panel backtest"></div></div>
      </section>

      <section class="block" aria-labelledby="h-long">
        <div class="intro"><h2 id="h-long">The long view</h2>
          <p>Where your current averages sit on curves published from large population studies. Those curves are averages over many thousands of people followed for years. They are not a prediction about you.</p></div>
        <div id="longview"></div>
      </section>`;

    /* ---------- who you are ---------- */
    const strips = el.querySelector("#strips");
    for (const b of Y.baseline) {
      const isBed = b.key === "bed_median";
      const g = b.group || {};
      const fmt = isBed ? (v) => clock(v) : b.key === "hours" ? (v) => num(v, 1) : (v) => num(v, 0);
      const youTxt = isBed ? clock(b.you) : b.key === "hours" ? hm(b.you) : num(b.you, 0);
      const unit = isBed ? "" : b.key === "hours" ? "" : b.unit;
      const groupTxt = g.p25 == null ? `Group not shown: ${esc(g.suppressed || "too few people")}.`
        : `Group middle half ${isBed ? clock(g.p25) + " to " + clock(g.p75) : fmt(g.p25) + " to " + fmt(g.p75) + " " + esc(b.unit)}, median ${isBed ? clock(g.median) : fmt(g.median)}; <b>n = ${g.n_people} people</b>, ${esc(span(Y.group.span))}.`;
      const div = document.createElement("div");
      div.className = "strip";
      div.innerHTML = `<div class="head"><h3>${esc(b.label)}</h3><span class="val">${esc(youTxt)}<small>${esc(unit)}</small></span></div>
        <div class="chart"></div>
        <p class="caption">${esc(b.note)} Axis in ${isBed ? "clock time" : esc(b.unit)}. You: <b>n = ${b.n_nights} nights</b>, ${esc(span(b.span))}. ${groupTxt}</p>`;
      strips.appendChild(div);
      SB.mount(div.querySelector(".chart"), (w) => SB.rangeStrip(w, { you: b.you, p25: g.p25, median: g.median, p75: g.p75, fmt,
        aria: `${b.label}: you ${youTxt}; group median ${isBed ? clock(g.median) : fmt(g.median)}` }));
    }

    renderWhatIf(el.querySelector("#whatif"), T);
    renderForecast(el.querySelector("#forecast"), F, T);
    renderBacktest(el.querySelector("#backtest"), T);
    renderLongView(el.querySelector("#longview"), L);
  };

  /* ---------- what moves you ---------- */
  function renderWhatIf(el, T) {
    if (!T || !T.grid) { el.innerHTML = `<p class="error">twin.json is missing.</p>`; return; }
    const G = T.grid, P = T.personal;
    const near = (arr, v) => arr.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs(arr[bi] - v) ? i : bi), 0);
    let hi = near(G.hours, P.usual.hours), bi = near(G.bed_h, P.usual.bed_h);
    const targets = [["rhr", "Resting heart rate", "bpm", 1], ["score", "Sleep score", "of 100", 0]];
    const S = T.slopes;
    const sl = (t, k) => S.targets[t][k];
    const sgn = (v, nd) => (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), nd);
    el.innerHTML = `
      <div>
        <div class="control"><label for="bed">Bedtime <output id="bedOut"></output></label>
          <input type="range" id="bed" min="0" max="${G.bed_h.length - 1}" step="1" value="${bi}" aria-describedby="whatifNote">
          <div class="ticks"><span>${clock(G.bed_h[0])}</span><span>${clock(G.bed_h[G.bed_h.length - 1])}</span></div></div>
        <div class="control"><label for="hrs">Hours asleep <output id="hrsOut"></output></label>
          <input type="range" id="hrs" min="0" max="${G.hours.length - 1}" step="1" value="${hi}" aria-describedby="whatifNote">
          <div class="ticks"><span>${hm(G.hours[0])}</span><span>${hm(G.hours[G.hours.length - 1])}</span></div></div>
        <button class="ghost" id="usual" type="button">Back to my usual night</button>
        <p class="whatif-note" id="whatifNote" aria-live="polite"></p>
      </div>
      <div class="readouts" id="readouts"></div>
        <ul class="slopes wide">
          <li>Across ${S.n_people} people and ${S.n_nights} nights (${esc(span(S.span))}), one more hour asleep than a person's own average went with a sleep score ${sgn(sl("score", "per_hour_more_asleep").estimate, 1)} points (80% range ${num(sl("score", "per_hour_more_asleep").lo80, 1)} to ${num(sl("score", "per_hour_more_asleep").hi80, 1)}) and a resting heart rate ${sgn(sl("rhr", "per_hour_more_asleep").estimate, 1)} bpm (${num(sl("rhr", "per_hour_more_asleep").lo80, 1)} to ${num(sl("rhr", "per_hour_more_asleep").hi80, 1)}).</li>
          <li>Going to bed one hour later than usual went with a sleep score ${sgn(sl("score", "per_hour_later_bedtime").estimate, 1)} points (${num(sl("score", "per_hour_later_bedtime").lo80, 1)} to ${num(sl("score", "per_hour_later_bedtime").hi80, 1)}) and a resting heart rate ${sgn(sl("rhr", "per_hour_later_bedtime").estimate, 1)} bpm (${num(sl("rhr", "per_hour_later_bedtime").lo80, 1)} to ${num(sl("rhr", "per_hour_later_bedtime").hi80, 1)}).</li>
          <li class="small">${esc(T.model_note)} Ranges come from ${num(S.n_resamples)} resamples of people. Slopes use only the open half of the group${T.wearer_in_open_half ? ", which includes you" : ", which does not include you"}.</li>
        </ul>
`;
    const ro = el.querySelector("#readouts");
    const cards = targets.map(([t, label, unit, nd]) => {
      const g = G.targets[t];
      const all = g.lo80.flat().concat(g.hi80.flat());
      const min = Math.floor(Math.min(...all)), max = Math.ceil(Math.max(...all));
      const d = document.createElement("div");
      d.className = "readout";
      d.innerHTML = `<p class="what">${esc(label)}</p><p class="num"><span class="v"></span><small>${esc(unit)}</small></p>
        <p class="range"></p><div class="bar"></div>`;
      ro.appendChild(d);
      return { t, label, unit, nd, g, min, max, d, bar: d.querySelector(".bar") };
    });
    const hrv = G.targets.hrv;
    const hrvLine = document.createElement("p");
    hrvLine.className = "caption";
    ro.appendChild(hrvLine);
    const cap = document.createElement("p");
    cap.className = "caption";
    cap.innerHTML = `White dot: the middle estimate. Bar: the 80% range. Dashed line: your own average. Based on <b>n = ${P.n_nights} of your nights</b> (${esc(span(P.span))}) and the group slopes described below.`;
    ro.appendChild(cap);

    const bed = el.querySelector("#bed"), hrs = el.querySelector("#hrs"), note = el.querySelector("#whatifNote");
    const usualVal = (t) => {
      const i = near(G.hours, P.usual.hours), j = near(G.bed_h, P.usual.bed_h);
      return G.targets[t].estimate[i][j];
    };
    function update() {
      hi = +hrs.value; bi = +bed.value;
      const bh = G.bed_h[bi], hh = G.hours[hi];
      el.querySelector("#bedOut").textContent = clock(bh);
      el.querySelector("#hrsOut").textContent = hm(hh);
      bed.setAttribute("aria-valuetext", clock(bh));
      hrs.setAttribute("aria-valuetext", hm(hh));
      for (const c of cards) {
        const est = c.g.estimate[hi][bi], lo = c.g.lo80[hi][bi], up = c.g.hi80[hi][bi];
        c.d.querySelector(".v").textContent = num(est, 0);
        c.d.querySelector(".range").textContent = `Nights like that have gone with ${num(lo, 0)} to ${num(up, 0)} ${c.unit === "of 100" ? "points" : c.unit}, 8 times in 10.`;
        c.draw = (w) => SB.intervalBar(w, { min: c.min, max: c.max, lo, hi: up, est, ref: usualVal(c.t), minLabel: num(c.min, 0), maxLabel: num(c.max, 0) });
        if (!c.mounted) { c.render = SB.mount(c.bar, (w) => c.draw(w)); c.mounted = true; } else c.render();
      }
      hrvLine.textContent = `Variability on nights like that: ${num(hrv.estimate[hi][bi], 0)} ms (80% range ${num(hrv.lo80[hi][bi], 0)} to ${num(hrv.hi80[hi][bi], 0)} ms).`;
      const R = P.observed_range;
      const out = hh < R.hours[0] - 0.01 || hh > R.hours[1] + 0.01 || bh < R.bed_h[0] - 0.01 || bh > R.bed_h[1] + 0.01;
      note.className = "whatif-note" + (out ? " out" : "");
      note.textContent = out
        ? `None of your ${P.n_nights} recorded nights looked like this (yours ran ${hm(R.hours[0])} to ${hm(R.hours[1])} asleep, bedtimes ${clock(R.bed_h[0])} to ${clock(R.bed_h[1])}), so this leans on the group's pattern more than yours.`
        : `Inside the range of your own ${P.n_nights} recorded nights.`;
    }
    bed.addEventListener("input", update);
    hrs.addEventListener("input", update);
    el.querySelector("#usual").addEventListener("click", () => {
      hrs.value = near(G.hours, P.usual.hours); bed.value = near(G.bed_h, P.usual.bed_h); update();
    });
    update();
  }

  /* ---------- tonight's forecast ---------- */
  function renderForecast(el, F, T) {
    const entries = (F && F.entries) || [];
    if (!entries.length) { el.innerHTML = `<div class="forecast"><p class="muted">No forecast has been frozen yet. Run the exporter.</p></div>`; return; }
    const e = entries[entries.length - 1];
    const k = [["rhr", "Resting heart rate", "bpm", 0], ["score", "Sleep score", "points", 0], ["hrv", "Variability", "ms", 0]];
    const frozen = e.frozen_at ? new Date(e.frozen_at) : null;
    const frozenTxt = frozen ? frozen.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "unknown time";
    const row = (vals, isActual) => k.map(([t, label, unit, nd]) => {
      const f = e.forecast[t];
      if (!isActual) return `<div><dt>${esc(label)}</dt><dd>${num(f.estimate, nd)} <span>${num(f.lo80, nd)} to ${num(f.hi80, nd)} ${esc(unit)}</span></dd></div>`;
      const a = vals && vals[t];
      const inside = a != null && a >= f.lo80 && a <= f.hi80;
      return `<div><dt>${esc(label)}</dt><dd>${a == null ? "n/a" : num(a, nd)} <span>${a == null ? "" : inside ? "inside the range" : "outside the range"}</span></dd></div>`;
    }).join("");
    const older = entries.slice(0, -1).filter((x) => x.actual);
    el.innerHTML = `<div class="forecast">
      <h3>Night ending ${esc(date(e.wake_date, true))}</h3>
      <p class="caption">Frozen ${esc(frozenTxt)}, assuming your usual night: bed around ${esc(e.assumed.bedtime)} and ${esc(hm(e.assumed.hours))} asleep. Built from <b>n = ${e.based_on_nights} nights</b>. Model: ${esc(e.model)}.</p>
      <dl>${row(null, false)}</dl>
      ${e.actual ? `<h3>What happened</h3><p class="caption">Bed at ${esc(e.actual.bedtime)}, ${esc(hm(e.actual.hours))} asleep.</p><dl>${row(e.actual, true)}</dl>`
        : `<p class="pending">Not known yet. The latest night pulled so far ended ${esc(date(F.latest_data_night, true))}; rerun the exporter after the next pull to fill this in.</p>`}
      ${older.length ? `<p class="caption">${older.length} earlier frozen ${older.length === 1 ? "forecast has" : "forecasts have"} an outcome recorded in forecast_log.json.</p>` : ""}
    </div>`;
  }

  /* ---------- backtest on past nights ---------- */
  function renderBacktest(el, T) {
    const bt = T && T.backtest;
    if (!bt || !bt.nights.length) { el.innerHTML = `<p class="muted">Not enough past nights to check the model against.</p>`; return; }
    el.innerHTML = `<h3>How it would have done on your past nights</h3>
      <div class="chart" data-t="rhr"></div><div class="chart" data-t="score"></div>
      <p class="caption"></p>`;
    const capParts = [];
    for (const [t, label, unit] of [["rhr", "Resting heart rate", "bpm"], ["score", "Sleep score", "points"]]) {
      const pts = bt.nights.filter((n) => n[t]);
      const s = bt.summary[t];
      if (s) capParts.push(`${label}: typical miss ${num(s.mae, 1)} ${unit} against ${num(s.mae_own_average, 1)} for your plain average; ${Math.round(s.interval_coverage_80 * 100)}% of nights inside the 80% range`);
      SB.mount(el.querySelector(`[data-t="${t}"]`), (w) => {
        const h = 150, padL = 34, padR = 8, top = 22, bot = 26;
        const vals = pts.flatMap((p) => [p[t].lo80, p[t].hi80, p[t].actual]);
        let lo = Math.min(...vals), hi = Math.max(...vals);
        const m = (hi - lo) * 0.1 || 1; lo -= m; hi += m;
        const y = SB.scale(lo, hi, h - bot, top);
        const x = (i) => padL + ((i + 0.5) / pts.length) * (w - padL - padR);
        let s2 = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)} forecasts against what happened">`;
        s2 += `<text x="0" y="12" text-anchor="start">${esc(label)} (${esc(unit)})</text>`;
        for (const tk of SB.ticks(lo, hi, 3)) s2 += `<line x1="${padL}" x2="${w - padR}" y1="${y(tk)}" y2="${y(tk)}" stroke="${C.line}"/><text x="${padL - 6}" y="${y(tk) + 4}" text-anchor="end">${num(tk, 0)}</text>`;
        pts.forEach((p, i) => {
          const v = p[t];
          s2 += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(v.lo80)}" y2="${y(v.hi80)}" stroke="${C.group}" stroke-width="10" stroke-linecap="round"/>`;
          s2 += `<line x1="${x(i) - 7}" x2="${x(i) + 7}" y1="${y(v.forecast)}" y2="${y(v.forecast)}" stroke="${C.dusk}" stroke-width="2"/>`;
          s2 += `<circle cx="${x(i)}" cy="${y(v.actual)}" r="5" fill="${C.you}"/>`;
          const narrow = (w - padL) / pts.length < 52;
          if (!narrow || pts.length <= 12 || i % 2 === 0) s2 += `<text x="${x(i)}" y="${h - 6}" text-anchor="middle">${esc(narrow && i > 0 ? String(+p.wake_date.slice(8, 10)) : date(p.wake_date))}</text>`;
        });
        return s2 + "</svg>";
      });
    }
    el.querySelector(".caption").innerHTML = `Grey bar: the 80% range forecast from earlier nights plus the bedtime and hours that really happened. Dark tick: the middle estimate. Pink dot: what the band reported. <b>n = ${bt.nights.length} nights</b>, from your 4th night on. ${esc(capParts.join(". "))}. ${esc(bt.note)}`;
  }

  /* ---------- long view ---------- */
  const LV = [
    ["steps_per_day", "Steps", (v) => num(v, 0), "steps a day", "n_days", "days", /step/i],
    ["sleep_hours", "Sleep length", (v) => hm(v), "asleep a night", "n_nights", "nights", /sleep.*(dur|length|hour|time)|hours.*sleep|sleep_h/i],
    ["sleep_regularity_index", "Sleep regularity", (v) => num(v, 0), "Sleep Regularity Index, 0 to 100", "n_nights", "nights", /regular|sri/i],
    ["resting_hr", "Resting heart rate", (v) => num(v, 0), "bpm while asleep", "n_nights", "nights", /rest.*(hr|heart)|rhr|heart.?rate/i],
  ];

  function evidenceItems(ev) {
    if (!ev) return [];
    const list = Array.isArray(ev) ? ev : ev.relationships || ev.items || ev.curves || ev.evidence || ev.entries || [];
    return Array.isArray(list) ? list : [];
  }
  function curvePoints(it) {
    const raw = it.curve || it.points || it.data || [];
    if (!Array.isArray(raw)) return [];
    return raw.map((p) => Array.isArray(p) ? { x: +p[0], y: +p[1], lo: p[2] != null ? +p[2] : null, hi: p[3] != null ? +p[3] : null }
      : { x: +(p.x ?? p.exposure), y: +(p.y ?? p.value ?? p.hr ?? p.rr), lo: p.lo ?? p.lower ?? null, hi: p.hi ?? p.upper ?? null })
      .filter((p) => isFinite(p.x) && isFinite(p.y)).sort((a, b) => a.x - b.x);
  }
  function studyText(it) {
    const s = it.study || it.source || it.citation || it.reference;
    if (!s) return "an unnamed study";
    if (typeof s === "string") return s;
    return [s.name || s.title || s.authors, s.year, s.n ? `n = ${num(s.n)}` : null, s.population].filter(Boolean).join(", ");
  }

  function renderLongView(el, L) {
    if (!L) { el.innerHTML = `<p class="error">longview.json is missing.</p>`; return; }
    const items = evidenceItems(L.evidence);
    let html = `<div class="lv-list">` + LV.map(([k, label, fmt, unit, nk, nu]) => {
      const v = L.you[k] || {};
      return `<div class="lv-item"><h3>${esc(label)}</h3><div class="v">${v.value == null ? "n/a" : esc(fmt(v.value))}</div>
        <p class="caption">${esc(unit)}. <b>n = ${v[nk] ?? 0} ${nu}</b>, ${esc(span(v.span))}.</p></div>`;
    }).join("") + `</div>`;
    if (L.evidence_status !== "loaded") {
      html += `<div class="empty"><strong>Published curves are not loaded.</strong>
        <p>The file <code>${esc(L.evidence_source)}</code> ${L.evidence_status === "not_loaded" ? "did not exist" : "could not be read (" + esc(L.evidence_status) + ")"} when the data was exported on ${esc(date(L.generated_at, true))}.
        Once it exists, rerun <code>app/export_data.py</code> and this section will place each of your averages on the curve from the named study.
        Until then nothing here compares you with a population curve.</p></div>`;
      el.innerHTML = html;
      return;
    }
    const matched = [];
    for (const it of items) {
      const name = String(it.exposure || it.x_name || it.metric || it.variable || it.name || "");
      const m = LV.find((d) => d[6].test(name));
      if (m) matched.push({ it, m, pts: curvePoints(it) });
    }
    if (!matched.length) {
      html += `<div class="empty"><strong>Published curves loaded, but none could be matched to steps, sleep length, regularity or resting heart rate.</strong>
        <p>${items.length} entries found. See CONTRACT.md for the shape this page reads.</p></div>`;
      el.innerHTML = html;
      return;
    }
    html += `<div class="grid2" id="curves"></div>`;
    el.innerHTML = html;
    const box = el.querySelector("#curves");
    for (const { it, m, pts } of matched) {
      const you = (L.you[m[0]] || {}).value;
      const d = document.createElement("div");
      d.className = "panel curve";
      const outcome = it.outcome || "the outcome";
      const measure = it.measure || it.y_label || "relative risk";
      const xUnit = it.x_unit || m[3];
      const inRange = pts.length && you != null && you >= pts[0].x && you <= pts[pts.length - 1].x;
      let atYou = null;
      if (inRange) {
        for (let i = 1; i < pts.length; i++) if (you <= pts[i].x) {
          const a = pts[i - 1], b = pts[i], f = (you - a.x) / (b.x - a.x || 1);
          atYou = a.y + f * (b.y - a.y); break;
        }
      }
      d.innerHTML = `<h3>${esc(m[1])} and ${esc(outcome)}</h3><div class="chart"></div>
        <p class="caption">${atYou != null ? `In this study, people averaging around ${esc(m[2](you))} had a ${esc(measure)} of about ${num(atYou, 2)}${it.reference_x != null ? ` compared with ${esc(m[2](it.reference_x))}` : ""}.` : `Your value (${you == null ? "n/a" : esc(m[2](you))}) is outside the range this study covered, so it is not placed on the curve.`}
        Population average from <b>${esc(studyText(it))}</b>, not a prediction about you. Horizontal axis: ${esc(xUnit)}; vertical: ${esc(measure)}. ${pts.length} points on the published curve.</p>`;
      box.appendChild(d);
      SB.mount(d.querySelector(".chart"), (w) => {
        if (pts.length < 2) return `<p class="muted small">The curve has too few points to draw.</p>`;
        const h = 180, padL = 40, padR = 10, top = 10, bot = 28;
        const xs = pts.map((p) => p.x), ys = pts.flatMap((p) => [p.y, p.lo, p.hi]).filter((v) => v != null && isFinite(v));
        const x = SB.scale(Math.min(...xs), Math.max(...xs), padL, w - padR);
        const ylo = Math.min(...ys), yhi = Math.max(...ys), pad = (yhi - ylo) * 0.1 || 0.1;
        const y = SB.scale(ylo - pad, yhi + pad, h - bot, top);
        let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(m[1])} curve">`;
        for (const t of SB.ticks(ylo, yhi, 3)) s += `<line x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}" stroke="${C.line}"/><text x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${num(t, 2)}</text>`;
        for (const t of SB.ticks(Math.min(...xs), Math.max(...xs), w < 420 ? 3 : 5)) s += `<text x="${x(t)}" y="${h - 8}" text-anchor="middle">${esc(m[2](t))}</text>`;
        if (pts.every((p) => p.lo != null && p.hi != null)) {
          s += `<path d="M${pts.map((p) => `${x(p.x)},${y(p.hi)}`).join("L")}L${pts.slice().reverse().map((p) => `${x(p.x)},${y(p.lo)}`).join("L")}Z" fill="${C.duskSoft}"/>`;
        }
        s += `<path d="M${pts.map((p) => `${x(p.x)},${y(p.y)}`).join("L")}" fill="none" stroke="${C.dusk}" stroke-width="2.5"/>`;
        if (atYou != null) s += `<line x1="${x(you)}" x2="${x(you)}" y1="${top}" y2="${h - bot}" stroke="${C.you}" stroke-dasharray="3 3"/><circle cx="${x(you)}" cy="${y(atYou)}" r="7" fill="${C.you}" stroke="#fff" stroke-width="2"/>`;
        return s + "</svg>";
      });
    }
  }
})();
