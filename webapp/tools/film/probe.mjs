// Stills of URLs at the film's viewport (1440x810 CSS px, 1920x1080 device px), to plan shots.
// node probe.mjs <outdir> <wait_ms> <url> [url ...]
import { chromium } from "playwright-core";
import fs from "node:fs";
const [out, wait, ...urls] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--hide-scrollbars", "--force-color-profile=srgb"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
const page = await ctx.newPage();
page.on("pageerror", e => console.log("pageerror", e.message));
let i = 0;
for (const u of urls) {
  await page.goto("about:blank");
  await page.goto(u);
  await page.waitForTimeout(Number(wait));
  const f = `${out}/p${String(i++).padStart(2, "0")}.png`;
  await page.screenshot({ path: f });
  console.log(f, u);
}
await browser.close();
