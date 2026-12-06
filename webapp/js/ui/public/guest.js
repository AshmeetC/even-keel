// GUEST POSTER: in the guest public copy (tools/build_public.py --variant guest) the screens drawn from the wearer's own
// readings (Now, Rhythm, Nights; see NEEDS_READINGS in js/ui/publicmode.js) open this instead. It says what the screen does on the wearer's laptop, that this
// copy carries no one's readings, and where to go that works fully here: your own band, the card check, the Lab, More, Export Lab.
import { h } from "../dom.js";
import { PUBLIC } from "../publicmode.js";

// one plain line per screen: what it does with the wearer's band (no numbers; the numbers live on the wearer's laptop)
const SCREENS = {
  "/": ["Now", "Now reads the band: last night and today, each set against the wearer's own usual range, each with its receipt."],
  "/breathe": ["Breathe", "Breathe paces slow breathing and checks, from the band's own beats, whether the heart followed the pacer."],
  "/rhythm": ["Rhythm", "Rhythm scores each 45-second reading for an irregular rhythm and flags a candidate episode worth a second look."],
  "/nights": ["Nights", "Nights lines up every night against the wearer's usual range, with a receipt for every number."],
};

export default {
  title: "Not in this copy",
  css: "css/public.css",
  render(root, ctx) {
    const [name, does] = SCREENS[ctx.path] || ["This screen", "This screen is drawn from the wearer's own readings."];
    root.classList.add("pg");
    root.append(
      h("section", { class: "pg-poster" },
        h("p", { class: "pg-kicker" }, name, h("span", {}, "No readings in this copy")),
        h("h1", { class: "pg-title", tabindex: "-1" }, h("span", {}, "No readings"), h("span", {}, "in this copy.")),
        h("p", { class: "pg-lede" }, "This copy carries no one's personal readings. ", does),
        h("p", { class: "pg-lede pg-lede--b" }, "Bring your own band and this screen shows your own nights. What is here works in full: the signed results, the failures, every other feature.")),
      h("nav", { class: "jg-more pg-go", "aria-label": "What works in this copy" },
        h("a", { class: "jg-more__a jg-more__a--yellow", href: PUBLIC.accounts ? "#/account" : "#/connect" }, h("b", {}, "Your own band"), h("span", {}, PUBLIC.accounts ? "Sign in, or connect it with your Sensor Bio key" : "Connect it with your Sensor Bio key, in this browser")),
        h("a", { class: "jg-more__a jg-more__a--red", href: "#/judge" }, h("b", {}, "Check a receipt"), h("span", {}, "Run the signature check on this phone")),
        h("a", { class: "jg-more__a jg-more__a--ink", href: "#/lab" }, h("b", {}, "The Lab"), h("span", {}, "What was tested, what held up, what failed")),
        h("a", { class: "jg-more__a jg-more__a--paper", href: "#/bench" }, h("b", {}, "More"), h("span", {}, "Every other feature, each on its own page")),
        h("a", { class: "jg-more__a jg-more__a--blue", href: "#/band" }, h("b", {}, "Export Lab"), h("span", {}, "Score a synthetic sample export in this browser")),
        ctx.path === "/breathe" ? null : h("a", { class: "jg-more__a jg-more__a--paper", href: "#/breathe?source=sim" }, h("b", {}, "The pacer"), h("span", {}, "Breathe with a simulated heart rhythm, scored by the real check"))));
    return null;
  },
};
