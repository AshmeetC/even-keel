// EXTENSION POINTS for the Lab. Four chapters arrive in a later wave. Each one is an empty, hidden <section> in the page
// (id="lab-<id>", data-chapter="<id>") that the Lab un-hides only when BOTH are true:
//   1. `render` below is a function, and
//   2. its data file exists and parses (chapters with `data: null` need no file).
// Until then nothing is fetched and nothing is shown, so the story has no holes in it.
//
// To fill one in: write js/screens/lab/<id>.js exporting `render(section, data, ctx) -> cleanup | void`, import it here and
// set `render`. The section arrives with class "section lab-ext"; start it with an <h2> (the chapter index reads `title`).
// `after` names the built-in chapter it follows: "wall" | "failed" | "method" | "path" | "signature".
// Linkable as #/lab?section=<id> like every other chapter.
export const EXTENSIONS = [
  { id: "cards",    title: "Signed cards",      after: "wall",      data: "data/cards.json",    render: null },   // signed evidence cards
  { id: "own-band", title: "Your own band",     after: "path",      data: null,                 render: null },   // drop a raw export file and run the tested features on it
  { id: "privacy",  title: "The privacy study", after: "signature", data: "data/privacy.json",  render: null },
  { id: "longview", title: "The long view",     after: "signature", data: "data/longview.json", render: null },   // the wearer on published health curves
];

/** Fetch an extension's data. Resolves to the parsed JSON, or null when the file is not there or is not JSON. */
export async function loadExtensionData(url) {
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
