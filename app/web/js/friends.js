/* View 3: Friends. The wearer against the group, from aggregates over at least five people only. */
(function () {
  const SB = window.SB;
  const { esc, num, date, span, C } = SB;

  SB.renderFriends = function (el, D) {
    const F = D.friends;
    if (!F) { el.innerHTML = `<p class="error">friends.json is missing. Run app/export_data.py.</p>`; return; }
    const G = F.group;
    const fmt = (k, v) => (v == null ? "n/a" : k === "hours" ? SB.hm(v) : k === "steps_day" ? num(v, 0) : num(v, 0));
    const unitShort = (m) => (m.key === "hours" ? "" : m.key === "bed_kept_pct" ? "% of nights" : m.key === "sri" ? "of 100" : m.unit);
    const lastWeek = [...F.weeks].reverse().find((w) => w.you.nights_recorded >= 3) || F.weeks[F.weeks.length - 1];
    el.innerHTML = `
      <header>
        <h1 id="h-friends">You and the group</h1>
        <p class="lede">${esc(SB.words(G.n_people).replace(/^./, (c) => c.toUpperCase()))} other people wore the same band over the same weeks (${esc(span(G.span))}).
          <span class="soft">You see them only as a whole: no one else's numbers appear, and nothing is shown for fewer than ${F.min_group} people.</span></p>
      </header>

      <section class="block" aria-labelledby="h-where">
        <div class="intro"><h2 id="h-where">Where you sit</h2>
          <p>Each line runs from the lowest to the highest share of the group. The dot is you; the shaded part is where the middle half of the group would sit.</p></div>
        <div class="pct" id="pct"></div>
      </section>

      <section class="block" aria-labelledby="h-weeks">
        <div class="intro"><h2 id="h-weeks">Week by week</h2>
          <p>${lastWeek ? `In the week of ${esc(date(lastWeek.week_start))} you had ${lastWeek.you.nights_7h_plus} ${lastWeek.you.nights_7h_plus === 1 ? "night" : "nights"} with 7 hours or more asleep${lastWeek.group_nights_7h_plus.median != null ? `; the median person had ${num(lastWeek.group_nights_7h_plus.median, Number.isInteger(lastWeek.group_nights_7h_plus.median) ? 0 : 1)}` : ""}.` : ""} Weeks run Monday to Sunday.</p></div>
        <div class="grid2"><div class="panel weeks"><h3>Nights with 7 hours or more asleep</h3><div class="chart" id="wk1"></div><p class="caption" id="wk1c"></p></div>
          <div class="panel weeks"><h3>Days with 7,000 steps or more</h3><div class="chart" id="wk2"></div><p class="caption" id="wk2c"></p></div></div>
      </section>

      <section class="block" aria-labelledby="h-invite">
        <div class="intro"><h2 id="h-invite">Bring a friend in</h2>
          <p>A friend who also wears a band can see your weekly counts next to theirs, and you see theirs. Here is exactly what would be shared.</p></div>
        <div class="invite">
          <div class="two">
            <div><h4>Your friend would see</h4>
              <ul><li>How many nights a week you slept 7 hours or more</li><li>How many days a week you reached 7,000 steps</li><li>Whether you kept your usual bedtime, as a weekly count</li></ul></div>
            <div><h4>Your friend would never see</h4>
              <ul><li>Your heart rate, variability or sleep score</li><li>Flagged moments, check-ins or breathing sessions</li><li>Times, places, or any single night's detail</li></ul></div>
          </div>
          <p>Either of you can stop sharing at any time, and the other person's view goes blank straight away.</p>
          <div class="btns left"><button type="button" id="inv">Create an invite (demo)</button></div>
          <div id="invOut" aria-live="polite"></div>
        </div>
      </section>`;

    const box = el.querySelector("#pct");
    for (const m of F.metrics) {
      const g = m.group || {};
      const below = m.share_of_group_below_you_pct;
      const d = document.createElement("div");
      d.className = "pct-row";
      let where;
      if (below == null) where = "Not shown";
      else if (below <= 0) where = "Below the whole group";
      else if (below >= 100) where = "Above the whole group";
      else if (m.higher_is_more) where = `Higher than ${num(below, 0)}% of the group`;
      else where = `Lower than ${num(100 - below, 0)}% of the group`;
      d.innerHTML = `<div class="head"><h3>${esc(m.label)}</h3><span class="where">${esc(where)}</span></div>
        <div class="chart"></div>
        <p class="caption">${esc(m.note)} You: <b>${esc(fmt(m.key, m.you))} ${esc(unitShort(m))}</b> over <b>n = ${m.you_n} ${esc(m.you_n_unit)}</b>, ${esc(span(m.you_span))}. ${g.p25 == null ? `Group: ${esc(g.suppressed || "not shown")}.` : `Group middle half ${esc(fmt(m.key, g.p25))} to ${esc(fmt(m.key, g.p75))} ${esc(unitShort(m))}, median ${esc(fmt(m.key, g.median))}; <b>n = ${g.n_people} people</b>.`} Axis: percent of the group below you.</p>`;
      box.appendChild(d);
      SB.mount(d.querySelector(".chart"), (w) => {
        const h = 46, pad = 12, y = 16;
        const x = SB.scale(0, 100, pad, w - pad);
        let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(m.label)}: ${esc(where)}">`;
        s += `<line x1="${x(0)}" x2="${x(100)}" y1="${y}" y2="${y}" stroke="${C.line}" stroke-width="6" stroke-linecap="round"/>`;
        s += `<line x1="${x(25)}" x2="${x(75)}" y1="${y}" y2="${y}" stroke="${C.group}" stroke-width="6"/>`;
        s += `<line x1="${x(50)}" x2="${x(50)}" y1="${y - 9}" y2="${y + 9}" stroke="${C.groupDeep}" stroke-width="3"/>`;
        for (const t of [0, 25, 50, 75, 100]) s += `<text x="${x(t)}" y="${h - 2}" text-anchor="${t === 0 ? "start" : t === 100 ? "end" : "middle"}">${t}%</text>`;
        if (below != null) s += `<circle cx="${x(below)}" cy="${y}" r="8" fill="${C.you}" stroke="${C.panel}" stroke-width="3"/>`;
        return s + "</svg>";
      });
    }

    weekChart(el.querySelector("#wk1"), el.querySelector("#wk1c"), F.weeks, "nights_7h_plus", "nights_recorded", "group_nights_7h_plus", "nights");
    weekChart(el.querySelector("#wk2"), el.querySelector("#wk2c"), F.weeks, "days_7000_steps", "days_recorded", "group_days_7000_steps", "days");

    el.querySelector("#inv").addEventListener("click", () => {
      el.querySelector("#invOut").innerHTML = `<p class="notice">Demo only: no invite was created and nothing was sent. In the app this would make a one-time link that expires after 48 hours.</p>`;
    });
  };

  function weekChart(el, cap, weeks, youKey, recKey, groupKey, unit) {
    const minN = Math.min(...weeks.map((w) => (w[groupKey] || {}).n_people || 0));
    const maxN = Math.max(...weeks.map((w) => (w[groupKey] || {}).n_people || 0));
    cap.innerHTML = `Pink: you. Grey: the median person that week, with a line for the middle half. Vertical axis: ${unit} out of 7. Grey number under each week: ${unit} you had recorded. Group: people with at least 3 recorded ${unit} that week, <b>n = ${minN === maxN ? minN : minN + " to " + maxN} people</b>; weeks with fewer than 5 show no group bar. ${esc(span({ from: weeks[0].week_start, to: weeks[weeks.length - 1].week_start }))} (week starts).`;
    SB.mount(el, (w) => {
      const h = 220, padL = 26, padR = 6, top = 10, bot = 44;
      const y = SB.scale(0, 7, h - bot, top);
      const bw = (w - padL - padR) / weeks.length;
      const barW = Math.min(34, bw * 0.3);
      let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Weekly counts, you against the group median">`;
      for (const t of [0, 2, 4, 6]) s += `<line x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}" stroke="${C.line}"/><text x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
      s += `<line x1="${padL}" x2="${w - padR}" y1="${y(7)}" y2="${y(7)}" stroke="${C.line}" stroke-dasharray="3 3"/>`;
      weeks.forEach((wk, i) => {
        const cx = padL + bw * (i + 0.5);
        const you = wk.you[youKey], g = wk[groupKey] || {};
        if (wk.you[recKey] > 0) {
          s += `<rect x="${cx - barW - 2}" y="${y(you)}" width="${barW}" height="${Math.max(1, y(0) - y(you))}" rx="3" fill="${C.you}"/>`;
          s += `<text x="${cx - barW / 2 - 2}" y="${y(you) - 5}" text-anchor="middle">${you}</text>`;
        } else s += `<text x="${cx - barW / 2 - 2}" y="${y(0) - 5}" text-anchor="middle">no data</text>`;
        if (g.median != null) {
          s += `<rect x="${cx + 2}" y="${y(g.median)}" width="${barW}" height="${Math.max(1, y(0) - y(g.median))}" rx="3" fill="${C.group}"/>`;
          s += `<line x1="${cx + 2 + barW / 2}" x2="${cx + 2 + barW / 2}" y1="${y(g.p25)}" y2="${y(g.p75)}" stroke="${C.ink}" stroke-width="2"/>`;
        }
        s += `<text x="${cx}" y="${h - 24}" text-anchor="middle" font-weight="700">${esc(date(wk.week_start))}</text>`;
        s += `<text x="${cx}" y="${h - 8}" text-anchor="middle">${wk.you[recKey]} recorded</text>`;
      });
      return s + "</svg>";
    });
  }
})();
