// NOW, while a visitor's own band is showing (connected by key, or synced from an account; js/visitor/hook.js routes here):
// the night card read back from their own nights (js/visitor/now.js), with the Today band of Trials above it, as on the
// laptop's Now. The Today band reads only this browser's trials and the visitor's nights.
import base from "../../visitor/now.js";

export default {
  ...base,
  render(root, ctx) {
    // the note's panel is styled with the other raw-export panels (css/screens/connect.css)
    if (!document.querySelector('link[href="css/screens/connect.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/screens/connect.css"; document.head.append(l); }
    const done = base.render(root, ctx);
    // loaded on its own and guarded, as in screens/now.js, so Now never breaks because of it
    import("../../trials/today.js").then(m => { if (root.isConnected) m.mountToday(root, ctx); }).catch(() => {});
    return done;
  },
};
