// EXTENSION POINTS for the Lab. Each chapter is an empty, hidden <section> in the page (id="lab-<id>",
// data-chapter="<id>") that the Lab un-hides only when BOTH are true:
//   1. `render` below is a function, and
//   2. its data file exists and parses (chapters with `data: null` need no file).
// Until then nothing is fetched and nothing is shown, so the story has no holes in it.
//
// To fill one in: write js/screens/lab/<id>.js exporting `render(section, data, ctx) -> cleanup | void`, import it here and
// set `render`. The section arrives with class "section lab-ext"; start it with an <h2> (the chapter index reads `title`).
// `after` names the chapter it follows: "wall" | "failed" | "method" | "path" | "signature", or an earlier extension's id.
// Chapters with the same `after` keep their listed order. Linkable as #/lab?section=<id> like every other chapter.
import { render as renderCards } from "./chapters/cards.js";
import { render as renderPrivacy } from "./chapters/privacy.js";
import { render as renderLongviewCheck } from "./chapters/longview_method.js";

export const EXTENSIONS = [
  { id: "cards",          title: "Signed cards",           after: "wall",      data: "data/cards.json",    render: renderCards },          // signed evidence cards; ?tamper=1 voids one
  { id: "own-band",       title: "Your own band",          after: "path",      data: null,                 render: null },                 // now its own screen: #/band
  { id: "privacy",        title: "The privacy study",      after: "signature", data: "data/privacy.json",  render: renderPrivacy },
  { id: "longview",       title: "The long view",          after: "signature", data: "data/longview.json", render: null },                 // the wearer on the curves lives on #/nights
  { id: "longview-check", title: "Checking the long view", after: "signature", data: "data/longview.json", render: renderLongviewCheck },
];

/** Fetch an extension's data. Resolves to the parsed JSON, or null when the file is not there or is not JSON. */
export async function loadExtensionData(url) {
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
