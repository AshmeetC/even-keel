// Plan shots: one still per URL at the film's CSS viewport (1600x900), plus an optional JS expression printed per page.
// node probe2.mjs <outdir> <wait_ms> <url> [url ...]     env PROBE_JS="expression" prints its value per page
import { chromium } from "playwright-core";
import fs from "node:fs";
const [out, wait, ...urls] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--hide-scrollbars", "--force-color-profile=srgb"] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("pageerror", e => console.log("pageerror", e.message));
let i = 0;
for (const u of urls) {
  await page.goto("about:blank");
  await page.goto(u);
  await page.waitForTimeout(Number(wait));
  if (process.env.PROBE_JS) console.log(await page.evaluate(process.env.PROBE_JS).catch(e => "eval failed " + e.message));
  const f = `${out}/q${String(i++).padStart(2, "0")}.png`;
  await page.screenshot({ path: f });
  console.log(f, u);
}
await browser.close();
