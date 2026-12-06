/* Routing between the three views and first render. Views render the first time they are shown,
   so charts are drawn at the real width of their container. */
(function () {
  const SB = window.SB;
  const views = { you: SB.renderYou, moments: SB.renderMoments, friends: SB.renderFriends };
  const done = {};
  let D = null;

  function show(name) {
    if (!views[name]) name = "you";
    for (const k of Object.keys(views)) {
      const sec = document.getElementById("view-" + k);
      sec.hidden = k !== name;
      const a = document.querySelector(`.tabs a[data-view="${k}"]`);
      if (k === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    if (D && !done[name]) {
      done[name] = true;
      try { views[name](document.getElementById("view-" + name), D); }
      catch (e) {
        console.error(e);
        document.getElementById("view-" + name).innerHTML = `<p class="error">This view could not be drawn: ${SB.esc(e.message)}</p>`;
      }
    }
  }

  window.addEventListener("hashchange", () => { show(location.hash.slice(1)); window.scrollTo(0, 0); });

  SB.load().then((data) => {
    D = data;
    const stamp = document.getElementById("stamp");
    const gen = data.meta && data.meta.generated_at ? new Date(data.meta.generated_at) : null;
    stamp.textContent = (data.you ? `Nights through ${SB.date(data.you.span.to, true)}. ` : "") +
      (gen ? `Exported ${gen.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : "") +
      (data.source === "bundle" ? " Read from data/bundle.js." : "");
    show(location.hash.slice(1) || "you");
  }).catch((e) => {
    document.getElementById("view-you").innerHTML = `<p class="error">${SB.esc(e.message)}</p>`;
    document.getElementById("stamp").textContent = "No data loaded";
  });
})();
