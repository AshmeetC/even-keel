/* View 2: Moments. Flagged candidate episodes, how often flags happen, the check-in loop and real sessions. */
(function () {
  const SB = window.SB;
  const { esc, num, date, span, C } = SB;

  SB.renderMoments = function (el, D) {
    const M = D.moments;
    if (!M) { el.innerHTML = `<p class="error">moments.json is missing. Run app/export_data.py.</p>`; return; }
    const Y = M.you, G = M.group, E = M.episodes;
    const gq = G.episodes_per_week || {};
    el.innerHTML = `
      <header>
        <h1 id="h-moments">${esc(SB.words(E.length).replace(/^./, (c) => c.toUpperCase()))} flagged ${E.length === 1 ? "moment" : "moments"}</h1>
        <p class="lede">In ${num(Y.watch_hours, 0)} hours of awake, still time (${esc(span({ from: Y.span.from, to: Y.span.to }))}), the band flagged ${E.length} candidate ${E.length === 1 ? "episode" : "episodes"} where your heart sped up and its variability dropped while you were not moving.
          <span class="soft">Most moments like these are ordinary life: coffee, a tense call, a gripping film. A flag is a prompt to check in, nothing more.</span></p>
      </header>

      <section class="block" aria-labelledby="h-often">
        <div class="intro"><h2 id="h-often">How often flags happen</h2><p>${esc(M.rule)}</p></div>
        <div class="counts">
          <div class="count"><b>${E.length}</b><span>candidate episodes for you, ${esc(span({ from: Y.span.from, to: Y.span.to }))}</span></div>
          <div class="count"><b>${num(Y.episodes_per_week, 1)}</b><span>a week for you. ${esc(Y.per_week_note)}</span></div>
          <div class="count"><b>${gq.median == null ? "n/a" : num(gq.median, 1)}</b><span>a week for the median person here; middle half ${gq.p25 == null ? "n/a" : num(gq.p25, 1) + " to " + num(gq.p75, 1)}, n = ${G.n_people} people</span></div>
          <div class="count"><b>${G.people_with_no_episode == null ? "n/a" : G.people_with_no_episode + " of " + G.n_people}</b><span>other people had no flagged episode at all (${G.total_episodes ?? "n/a"} episodes in ${num(G.total_watch_hours, 0)} watched hours across the group)</span></div>
        </div>
      </section>

      <section class="block" aria-labelledby="h-when">
        <div class="intro"><h2 id="h-when">When they happened</h2>
          <p>Each stem is one candidate episode; its height is how far your heart rate peaked above your own still-and-awake baseline of ${num(Y.baseline_hr, 0)} bpm.</p></div>
        <div class="panel timeline"><div class="chart" id="tl"></div>
          <p class="caption">Horizontal axis: date (local time). Vertical axis: peak beats per minute above your baseline. <b>n = ${E.length} episodes</b> from ${num(Y.eligible_bursts)} still, awake recordings (${num(Y.flagged_bursts)} of them flagged), ${esc(span({ from: Y.span.from, to: Y.span.to }))}.</p></div>
        <div class="episodes" id="eps"></div>
      </section>

      <section class="block" aria-labelledby="h-sens">
        <div class="intro"><h2 id="h-sens">What the flag misses</h2>
          <p>A quiet flag also misses things. The engine took ordinary still recordings, made the heart beat faster by a set amount and made its rhythm steadier, then counted how often the rule caught it.</p></div>
        <div class="panel"><div class="chart" id="inj"></div><p class="caption" id="injCap"></p></div>
      </section>

      <section class="block" aria-labelledby="h-loop">
        <div class="intro"><h2 id="h-loop">The check-in, step by step</h2>
          <p>What happens on the phone after a flag. Try it here: the breathing guide is real and runs for one minute. Nothing on this page sends a message or saves anything.</p></div>
        <div class="loop" id="loop"></div>
      </section>

      <section class="block" aria-labelledby="h-sessions">
        <div class="intro"><h2 id="h-sessions">Sessions from the iPhone app</h2>
          <p>Breathing sessions recorded with the band and exported from the phone app as a JSON log.</p></div>
        <div id="sessions"></div>
      </section>`;

    drawTimeline(el.querySelector("#tl"), M);
    drawEpisodes(el.querySelector("#eps"), M);
    drawInjection(el.querySelector("#inj"), el.querySelector("#injCap"), G);
    SB.loop(el.querySelector("#loop"), E[E.length - 1]);
    SB.sessions(el.querySelector("#sessions"), D.sessions || []);
  };

  const ms = (iso) => Date.parse(iso + ":00Z");

  function drawTimeline(el, M) {
    const E = M.episodes;
    const t0 = ms(M.you.span.from), t1 = ms(M.you.span.to);
    SB.mount(el, (w) => {
      const h = 124, padL = 34, padR = 12, base = 94, top = 10;
      const x = SB.scale(t0, t1, padL, w - padR);
      const maxUp = Math.max(40, ...E.map((e) => e.above_baseline_bpm));
      const y = SB.scale(0, maxUp, base, top);
      let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Timeline of ${E.length} candidate episodes">`;
      for (const v of [0, 20, 40].filter((v) => v <= maxUp)) s += `<line x1="${padL}" x2="${w - padR}" y1="${y(v)}" y2="${y(v)}" stroke="${C.line}"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v ? "+" + v : 0}</text>`;
      const day = 86400000;
      const step = w < 480 ? 4 : 2;
      for (let t = Math.ceil(t0 / day) * day, i = 0; t <= t1; t += day, i++) {
        s += `<line x1="${x(t)}" x2="${x(t)}" y1="${base}" y2="${base + 4}" stroke="${C.groupDeep}"/>`;
        if (i % step === 0) s += `<text x="${x(t)}" y="${base + 20}" text-anchor="middle">${esc(date(new Date(t).toISOString()))}</text>`;
      }
      for (const e of E) {
        const xe = x(ms(e.start_local));
        s += `<line x1="${xe}" x2="${xe}" y1="${base}" y2="${y(e.above_baseline_bpm)}" stroke="${C.you}" stroke-width="2"/><circle cx="${xe}" cy="${y(e.above_baseline_bpm)}" r="5" fill="${C.you}"/>`;
      }
      return s + "</svg>";
    });
  }

  function drawEpisodes(el, M) {
    if (!M.episodes.length) { el.innerHTML = `<p class="muted">No candidate episodes were flagged for you.</p>`; return; }
    for (const e of M.episodes.slice().reverse()) {
      const d = document.createElement("article");
      d.className = "ep";
      const when = new Date(ms(e.start_local));
      const wd = when.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
      d.innerHTML = `<div class="when">${esc(wd)}, ${esc(SB.time(e.start_local))}</div>
        <div class="facts"><span><b>${num(e.peak_hr, 0)} bpm</b> peak, ${num(e.above_baseline_bpm, 0)} above your ${num(e.baseline_hr, 0)}</span>
          <span><b>${num(e.minutes, 0)} min</b> long</span><span><b>${e.flagged_bursts}</b> flagged recordings</span>
          <span>variability down to <b>${num(e.min_rmssd, 0)} ms</b> from ${num(e.baseline_rmssd, 0)}</span></div>
        <div class="chart"></div>
        <p class="caption">Heart rate in each recording from 45 minutes before to 45 minutes after. Pink: flagged. Dashed: your baseline. Units: bpm against minutes from the start. <b>n = ${e.context.length} recordings</b>.</p>`;
      el.appendChild(d);
      SB.mount(d.querySelector(".chart"), (w) => {
        const h = 96, padL = 30, padR = 8, top = 6, bot = 20;
        const pts = e.context;
        const xs = pts.map((p) => p.min), ys = pts.map((p) => p.hr).concat([e.baseline_hr]);
        const x = SB.scale(Math.min(-45, ...xs), Math.max(45, ...xs), padL, w - padR);
        const lo = Math.min(...ys) - 4, hi = Math.max(...ys) + 4;
        const y = SB.scale(lo, hi, h - bot, top);
        let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Heart rate around this episode">`;
        for (const t of SB.ticks(lo, hi, 2)) s += `<text x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${num(t, 0)}</text><line x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}" stroke="${C.line}"/>`;
        for (const t of [-40, -20, 0, 20, 40, 60]) if (x(t) <= w - padR) s += `<text x="${x(t)}" y="${h - 4}" text-anchor="middle">${t > 0 ? "+" + t : t}</text>`;
        s += `<line x1="${padL}" x2="${w - padR}" y1="${y(e.baseline_hr)}" y2="${y(e.baseline_hr)}" stroke="${C.groupDeep}" stroke-dasharray="4 3"/>`;
        s += `<path d="M${pts.map((p) => `${x(p.min)},${y(p.hr)}`).join("L")}" fill="none" stroke="${C.group}" stroke-width="1.5"/>`;
        for (const p of pts) s += `<circle cx="${x(p.min)}" cy="${y(p.hr)}" r="${p.flagged ? 4.5 : 2.5}" fill="${p.flagged ? C.you : C.groupDeep}"/>`;
        return s + "</svg>";
      });
    }
  }

  function drawInjection(el, cap, G) {
    const rows = (G.simulated_shift_caught || []).filter((r) => r.median_caught_pct != null);
    if (!rows.length) { el.innerHTML = `<p class="muted">Not shown: fewer than 5 people.</p>`; return; }
    const at = (b) => rows.find((r) => r.added_bpm === b);
    const r10 = at(10), r20 = at(20);
    cap.innerHTML = `Horizontal axis: beats per minute added. Vertical axis: percent of altered recordings the rule flagged. Line: median person; band: middle half. <b>n = ${rows[0].n_people} people</b>, up to 400 recordings each. ${r10 && r20 ? `A rise of 10 bpm was caught about ${num(r10.median_caught_pct, 0)}% of the time and a rise of 20 bpm about ${num(r20.median_caught_pct, 0)}%.` : ""} ${esc(G.simulated_note)}`;
    SB.mount(el, (w) => {
      const h = 170, padL = 44, padR = 12, top = 12, bot = 28;
      const x = SB.scale(0, Math.max(...rows.map((r) => r.added_bpm)), padL, w - padR);
      const y = SB.scale(0, 100, h - bot, top);
      let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Share of simulated heart-rate rises the flag catches">`;
      for (const t of [0, 25, 50, 75, 100]) s += `<line x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}" stroke="${C.line}"/><text x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${t}%</text>`;
      for (const r of rows) s += `<text x="${x(r.added_bpm)}" y="${h - 8}" text-anchor="middle">+${r.added_bpm}</text>`;
      s += `<path d="M${rows.map((r) => `${x(r.added_bpm)},${y(r.p75)}`).join("L")}L${rows.slice().reverse().map((r) => `${x(r.added_bpm)},${y(r.p25)}`).join("L")}Z" fill="${C.duskSoft}"/>`;
      s += `<path d="M${rows.map((r) => `${x(r.added_bpm)},${y(r.median_caught_pct)}`).join("L")}" fill="none" stroke="${C.dusk}" stroke-width="2.5"/>`;
      for (const r of rows) s += `<circle cx="${x(r.added_bpm)}" cy="${y(r.median_caught_pct)}" r="4" fill="${C.dusk}"/>`;
      return s + "</svg>";
    });
  }

  /* ---------- the check-in loop ---------- */
  SB.loop = function (el, lastEp) {
    const steps = ["Check in", "Breathe", "Result", "Reach out"];
    let raf = null;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.innerHTML = `<ol class="steps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol><div class="stage" aria-live="polite"></div>`;
    const stage = el.querySelector(".stage");
    const mark = (i) => el.querySelectorAll(".steps li").forEach((li, j) => (j === i ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current")));
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = null; };

    function ask() {
      stop(); mark(0);
      const mins = lastEp ? num(lastEp.minutes, 0) : "a few";
      stage.innerHTML = `<h3>Are you okay?</h3>
        <p>Your heart has been running fast for about ${mins} minutes while you sat still. That is often nothing. Want a minute to settle?</p>
        <div class="btns"><button type="button" class="teal" data-go="breathe">Help me settle</button><button type="button" class="ghost" data-go="fine">I'm okay</button></div>
        <p class="small">Example wording, using the length of your most recent flagged episode.</p>`;
    }
    function fine() {
      mark(0);
      stage.innerHTML = `<h3>Good. Logged as ordinary.</h3><p>On the phone this answer is kept so the next flag can learn from it. Here nothing is saved.</p>
        <div class="btns"><button type="button" class="teal" data-go="breathe">Try the breathing anyway</button><button type="button" class="ghost" data-go="ask">Start over</button></div>`;
    }
    function breathe() {
      stop(); mark(1);
      stage.innerHTML = `<div class="pacer" aria-hidden="true"><div class="ring"></div><div class="orb"></div><div class="cue">Ready</div></div>
        <p class="pacer-meta" id="pm">Six breaths in one minute: five seconds in, five seconds out.</p>
        <div class="btns"><button type="button" class="teal" id="startP">Start one minute</button><button type="button" class="ghost" data-go="ask">Back</button></div>
        <p class="sr-only" id="srcue" aria-live="assertive"></p>`;
      stage.querySelector("#startP").addEventListener("click", run);
    }
    function run() {
      const orb = stage.querySelector(".orb"), cue = stage.querySelector(".cue"), pm = stage.querySelector("#pm"), sr = stage.querySelector("#srcue");
      const btn = stage.querySelector("#startP");
      btn.textContent = "Stop"; btn.className = "ghost";
      btn.removeEventListener("click", run);
      const T = 60000, P = 10000, t0 = performance.now();
      const started = Date.now();
      btn.addEventListener("click", () => { stop(); result(Date.now() - started, false); });
      let lastPhase = "";
      const frame = (now) => {
        const t = now - t0;
        if (t >= T) { stop(); result(Date.now() - started, true); return; }
        const inCycle = t % P, inhale = inCycle < P / 2;
        const f = inhale ? inCycle / (P / 2) : 1 - (inCycle - P / 2) / (P / 2);
        const eased = 0.5 - 0.5 * Math.cos(Math.PI * f);
        if (reduce) orb.style.opacity = String(0.35 + 0.65 * eased);
        else orb.style.transform = `scale(${0.42 + 0.58 * eased})`;
        const phase = inhale ? "Breathe in" : "Breathe out";
        if (phase !== lastPhase) { cue.textContent = phase; sr.textContent = phase; lastPhase = phase; }
        const left = Math.ceil((T - t) / 1000);
        pm.textContent = `Breath ${Math.min(6, Math.floor(t / P) + 1)} of 6. ${left} s left.`;
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    function result(elapsed, complete) {
      mark(2);
      const secs = Math.round(elapsed / 1000);
      const breaths = Math.min(6, Math.floor(elapsed / 10000));
      stage.innerHTML = `<div class="result"><h3>${complete ? "One minute of slow breathing" : "Stopped early"}</h3>
        <dl><dt>Pace</dt><dd>6 breaths a minute</dd><dt>Time</dt><dd>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}</dd>
        <dt>Full breaths</dt><dd>${breaths} of 6</dd>
        <dt>Heart rate</dt><dd>Before and after appear here when the band is connected through the phone app. This web page has no live reading.</dd></dl></div>
        <div class="btns"><button type="button" class="teal" data-go="reach">Text someone</button><button type="button" class="ghost" data-go="done">I feel settled</button></div>`;
    }
    function reach() {
      mark(3);
      stage.innerHTML = `<div class="phone"><h3>Text someone</h3>
        <label for="to">To</label><select id="to"><option>A friend you choose in the app</option><option>Family member</option><option>Roommate</option></select>
        <label for="msg">Message</label><textarea id="msg">Hey, I'm having a rough moment. Could you call me when you get a sec?</textarea>
        <div class="btns"><button type="button" id="send">Send (demo)</button></div><div id="sent"></div></div>
        <button type="button" class="ghost" data-go="ask">Start over</button>`;
      stage.querySelector("#send").addEventListener("click", () => {
        stage.querySelector("#sent").innerHTML = `<p class="notice">Not sent. This is a mock: nothing leaves this page and no contacts are read.</p>`;
      });
    }
    function done() {
      mark(2);
      stage.innerHTML = `<h3>Glad you're settled</h3><p>On the phone, the check-in closes and the band goes quiet. Here, nothing was saved.</p>
        <div class="btns"><button type="button" class="ghost" data-go="ask">Start over</button></div>`;
    }
    const go = { ask, fine, breathe, reach, done };
    stage.addEventListener("click", (ev) => { const b = ev.target.closest("[data-go]"); if (b) go[b.dataset.go](); });
    ask();
  };

  /* ---------- sessions from the iPhone app ---------- */
  const pick = (o, keys) => { for (const k of keys) if (o && o[k] != null) return o[k]; return null; };
  function normSession(raw) {
    const s = raw && (raw.session || raw);
    const start = pick(s, ["started_at", "start", "startTime", "start_time", "startedAt"]);
    const end = pick(s, ["ended_at", "end", "endTime", "end_time", "endedAt"]);
    let dur = pick(s, ["duration_s", "durationSeconds", "duration_sec", "duration"]);
    if (dur == null && start && end) dur = (Date.parse(end) - Date.parse(start)) / 1000;
    const samples = pick(s, ["hr_samples", "samples", "heart_rate", "hr", "series"]);
    const series = Array.isArray(samples) ? samples.map((p, i) => Array.isArray(p) ? { t: +p[0], hr: +p[1] } : typeof p === "number" ? { t: i, hr: p } : { t: +(p.t ?? p.t_s ?? p.time ?? i), hr: +(p.hr ?? p.bpm ?? p.value) }).filter((p) => isFinite(p.hr) && isFinite(p.t)) : [];
    return {
      start, dur,
      pace: pick(s, ["pace_bpm", "breaths_per_minute", "target_brpm", "pacer_brpm"]),
      hrBefore: pick(s, ["hr_before", "hrBefore", "start_hr"]), hrAfter: pick(s, ["hr_after", "hrAfter", "end_hr"]),
      coherence: pick(s, ["coherence_mean", "coherence", "avg_coherence"]),
      response: pick(s, ["response", "answer", "outcome", "check_in"]),
      trigger: pick(s, ["trigger", "source", "reason"]),
      series, keys: Object.keys(s || {}),
    };
  }

  SB.sessions = function (el, list) {
    el.innerHTML = `<div class="drop" id="drop"><p><strong>Drop a session log here</strong> or <label><input type="file" id="pickF" accept="application/json,.json" multiple hidden><u>choose a file</u></label>.</p>
      <p class="small">It is read in this browser only. To keep it, put the file in <code>app/web/data/sessions/</code> and rerun the exporter.</p></div>
      <div class="sessions" id="slist"></div>`;
    const box = el.querySelector("#slist");
    const show = (items, origin) => {
      for (const it of items) {
        const d = document.createElement("article");
        d.className = "session";
        if (it.error || !it.data) { d.innerHTML = `<h3>${esc(it.file)}</h3><p class="error">Could not read this file (${esc(it.error || "empty")}).</p>`; box.appendChild(d); continue; }
        const arr = Array.isArray(it.data) ? it.data : Array.isArray(it.data.sessions) ? it.data.sessions : [it.data];
        arr.forEach((raw, i) => {
          const s = normSession(raw);
          const el2 = document.createElement("article");
          el2.className = "session";
          const when = s.start ? new Date(s.start).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Unknown start";
          const facts = [["Length", s.dur != null ? `${Math.floor(s.dur / 60)}:${String(Math.round(s.dur % 60)).padStart(2, "0")}` : null],
            ["Pace", s.pace != null ? `${num(s.pace, 1)} breaths/min` : null], ["Heart rate before", s.hrBefore != null ? `${num(s.hrBefore, 0)} bpm` : null],
            ["Heart rate after", s.hrAfter != null ? `${num(s.hrAfter, 0)} bpm` : null], ["Coherence", s.coherence != null ? num(s.coherence, 2) : null],
            ["Answer", s.response], ["Started by", s.trigger]].filter((f) => f[1] != null);
          el2.innerHTML = `<h3>${esc(when)}</h3><p class="caption">${esc(it.file)}${arr.length > 1 ? `, session ${i + 1} of ${arr.length}` : ""}; ${origin}.</p>
            ${facts.length ? `<dl>${facts.map((f) => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join("")}</dl>` : `<p class="muted small">No recognised fields. Keys found: ${esc(s.keys.join(", "))}.</p>`}
            ${s.series.length > 2 ? `<div class="chart"></div><p class="caption">Heart rate during the session, bpm against seconds. <b>n = ${s.series.length} readings</b>.</p>` : ""}`;
          box.appendChild(el2);
          if (s.series.length > 2) SB.mount(el2.querySelector(".chart"), (w) => {
            const h = 80, padL = 30, padR = 6, top = 6, bot = 18;
            const ts = s.series.map((p) => p.t), hs = s.series.map((p) => p.hr);
            const x = SB.scale(Math.min(...ts), Math.max(...ts), padL, w - padR);
            const lo = Math.min(...hs) - 2, hi = Math.max(...hs) + 2, y = SB.scale(lo, hi, h - bot, top);
            let g = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Heart rate during session">`;
            for (const t of SB.ticks(lo, hi, 2)) g += `<text x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${num(t, 0)}</text><line x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}" stroke="${C.line}"/>`;
            g += `<text x="${padL}" y="${h - 3}">${num(Math.min(...ts), 0)} s</text><text x="${w - padR}" y="${h - 3}" text-anchor="end">${num(Math.max(...ts), 0)} s</text>`;
            return g + `<path d="M${s.series.map((p) => `${x(p.t)},${y(p.hr)}`).join("L")}" fill="none" stroke="${C.breath}" stroke-width="2"/></svg>`;
          });
        });
      }
    };
    if (list.length) show(list, "from data/sessions");
    else box.innerHTML = `<p class="muted" id="noS">No session logs in <code>data/sessions/</code> yet. Once the iPhone app exports one, real sessions appear here.</p>`;
    const read = (files) => {
      const n = box.querySelector("#noS"); if (n) n.remove();
      for (const f of files) {
        const fr = new FileReader();
        fr.onload = () => { let data = null, error = null; try { data = JSON.parse(fr.result); } catch (e) { error = "not valid JSON"; } show([{ file: f.name, data, error }], "opened in this browser, not saved"); };
        fr.readAsText(f);
      }
    };
    const drop = el.querySelector("#drop");
    ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => read(e.dataTransfer.files));
    el.querySelector("#pickF").addEventListener("change", (e) => read(e.target.files));
  };
})();
