// node webapp/proto/directlink/test_hrm.mjs   (exit code 0 = all passed). Same cases as test_hrm.py.
import { readFileSync } from "node:fs";
import { parseHRM, createBeatClock, newSessionId, payload } from "./hrm.js";

const cases = JSON.parse(readFileSync(new URL("./hrm_cases.json", import.meta.url), "utf8"));
let fails = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, got, want) {
  if (eq(got, want)) console.log("ok   " + name);
  else { fails++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}

for (const c of cases) {
  for (const form of ["array", "dataview"]) {
    const u = Uint8Array.from(c.bytes);
    const input = form === "array" ? c.bytes : new DataView(new Uint8Array([9, 9, ...u]).buffer, 2, u.length);   // offset view, as browsers may give
    const m = parseHRM(input), tag = `${c.name} (${form})`;
    check(tag + " hr", m.hr, c.hr);
    check(tag + " rrPresent", m.rrPresent, c.rr_present);
    check(tag + " rr", m.rr.map(x => Math.round(x * 1000) / 1000), c.rr_ms);
    if ("contact" in c) check(tag + " contact", m.contact, c.contact);
    if ("energy" in c) check(tag + " energy", m.energy, c.energy);
  }
}
try { parseHRM([0]); check("one byte refused", "accepted", "Error"); } catch { check("one byte refused", "Error", "Error"); }

const clk = createBeatClock();
const b1 = clk.place([1000, 500], 10000);
check("clock first packet", b1, [{ t_ms: 9500, rr_ms: 1000 }, { t_ms: 10000, rr_ms: 500 }]);
check("clock continues", clk.place([800], 10900), [{ t_ms: 10800, rr_ms: 800 }]);
check("clock resyncs after a gap", clk.place([800], 20000), [{ t_ms: 20000, rr_ms: 800 }]);
check("clock never steps back", clk.place([900, 900], 20100), [{ t_ms: 20900, rr_ms: 900 }, { t_ms: 21800, rr_ms: 900 }]);

const id = newSessionId();
check("session id shape", /^bt-direct-[0-9a-z]{8}$/.test(id) && !/mock|test|fake|sim/i.test(id), true);
const p = payload({ session: id, seq: 1, beats: [], event: "start", device: "Test strap", now: 5 });
check("payload not simulated, names its source", [p.simulated, p.source, p.seq, p.event, p.t_ms], [false, "ble-direct", 1, "start", 5]);

console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
