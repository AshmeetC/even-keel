// node camtest_make.mjs OUT.y4m [seconds=100] [follow=1]
// Writes the SIMULATED fingertip (synth.js) as a 160x120, 30 fps Y4M video for Chrome's fake camera
// (--use-file-for-fake-video-capture), plus OUT.y4m.beats.json with the known beat times from the first frame.
// camtest.py then runs the real camera path of index.html on it: getUserMedia -> video -> canvas -> dsp.js.
import { openSync, writeSync, closeSync, writeFileSync } from "node:fs";
import { createSynthFinger, SYNTH } from "./synth.js";
import { mulberry32 } from "../../js/screens/breathe/engine.js";

// mode "torch": a bright camera light, red pushed past 255 so the camera clips it and the pulse is only in green and blue
// (tests the switch to the green channel). The tint is a guess at a lit fingertip, not a measured one.
const [out, secs = "100", follow = "1", mode = "normal"] = process.argv.slice(2);
const W = 160, H = 120, FPS = 30, N = Math.round(Number(secs) * FPS);
const fing = createSynthFinger({ rate: 6, follow: follow === "1", seed: 31 });
const rand = mulberry32(5);
const gauss = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };
const fd = openSync(out, "w");
writeSync(fd, `YUV4MPEG2 W${W} H${H} F${FPS}:1 Ip A1:1 C420jpeg\n`);
const Y = Buffer.alloc(W * H), U = Buffer.alloc(W * H / 4), V = Buffer.alloc(W * H / 4);
const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
for (let k = 0; k < N; k++) {
  let c = fing.colour(fing.trueTime(k, FPS));
  if (mode === "torch") { const d = c.r - SYNTH.dc[0]; c = { r: 270 + d, g: 120 + 0.6 * d, b: 45 + 0.1 * d }; }
  // full-range BT.601 (C420jpeg)
  const y0 = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b, u0 = 128 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b, v0 = 128 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  for (let i = 0; i < Y.length; i++) Y[i] = clamp(y0 + 0.5 * SYNTH.pixelNoise * gauss());
  for (let i = 0; i < U.length; i++) { U[i] = clamp(u0 + 0.3 * SYNTH.pixelNoise * gauss()); V[i] = clamp(v0 + 0.3 * SYNTH.pixelNoise * gauss()); }
  writeSync(fd, "FRAME\n"); writeSync(fd, Y); writeSync(fd, U); writeSync(fd, V);
}
closeSync(fd);
writeFileSync(out + ".beats.json", JSON.stringify({ seconds: N / FPS, beats: fing.beats.filter(t => t < N / FPS) }));
console.log(`wrote ${N} frames, ${fing.beats.length} known beats`);
