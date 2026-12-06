// Independent QR verification & decoder test suite (Node.js, zero dependencies).
// Run:
//   node webapp/proto/qr/test.mjs
//   node webapp/proto/qr/test.mjs --png <shot.png> <expectedUrl>

import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import { qrMatrix, qrSvg } from "./qr.js";

// =============================================================================
// Independent ISO/IEC 18004 tables & GF(256) arithmetic (for decoder & checks)
// =============================================================================
const SPEC = {
  // version: { size, align, ecPerBlock, blocks: [dataLen, ...], remBits }
  1:  { size: 21, align: [],           ecPerBlock: 10, blocks: [16],                      remBits: 0 },
  2:  { size: 25, align: [6, 18],      ecPerBlock: 16, blocks: [28],                      remBits: 7 },
  3:  { size: 29, align: [6, 22],      ecPerBlock: 26, blocks: [44],                      remBits: 7 },
  4:  { size: 33, align: [6, 26],      ecPerBlock: 18, blocks: [32, 32],                  remBits: 7 },
  5:  { size: 37, align: [6, 30],      ecPerBlock: 24, blocks: [43, 43],                  remBits: 7 },
  6:  { size: 41, align: [6, 34],      ecPerBlock: 16, blocks: [27, 27, 27, 27],          remBits: 7 },
  7:  { size: 45, align: [6, 22, 38],  ecPerBlock: 18, blocks: [31, 31, 31, 31],          remBits: 0 },
  8:  { size: 49, align: [6, 24, 42],  ecPerBlock: 22, blocks: [38, 38, 39, 39],          remBits: 0 },
  9:  { size: 53, align: [6, 26, 46],  ecPerBlock: 22, blocks: [36, 36, 36, 37, 37],      remBits: 0 },
  10: { size: 57, align: [6, 28, 50],  ecPerBlock: 26, blocks: [43, 43, 43, 43, 44],      remBits: 0 },
};

// Direct Russian-peasant GF(256) multiplication mod 0x11D (no shared tables)
function gfMulDirect(a, b) {
  let p = 0;
  let x = a;
  let y = b;
  for (let i = 0; i < 8; i++) {
    if (y & 1) p ^= x;
    const hi = x & 0x80;
    x = (x << 1) & 0xFF;
    if (hi) x ^= 0x1D;
    y >>>= 1;
  }
  return p;
}

function gfPowAlpha(exp) {
  let v = 1;
  for (let i = 0; i < exp; i++) v = gfMulDirect(v, 2);
  return v;
}

// Evaluate polynomial C(x) = sum c[i] x^(len-1-i) at x = alpha^j using Horner's rule
function rsSyndrome(codeword, j) {
  const x = gfPowAlpha(j);
  let acc = 0;
  for (let i = 0; i < codeword.length; i++) {
    acc = gfMulDirect(acc, x) ^ codeword[i];
  }
  return acc;
}

function bchRemainder(val, gen, dataBits, totalBits) {
  let r = val;
  const deg = totalBits - dataBits;
  for (let i = totalBits - 1; i >= deg; i--) {
    if ((r >>> i) & 1) r ^= gen << (i - deg);
  }
  return r;
}

const DEC_MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r, _c) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function independentPenalty(grid) {
  const n = grid.length;
  let total = 0;
  // N1
  const lineRuns = (get) => {
    let p = 0;
    let cur = get(0);
    let len = 1;
    for (let i = 1; i < n; i++) {
      if (get(i) === cur) len++;
      else {
        if (len >= 5) p += 3 + (len - 5);
        cur = get(i);
        len = 1;
      }
    }
    if (len >= 5) p += 3 + (len - 5);
    return p;
  };
  for (let r = 0; r < n; r++) total += lineRuns((c) => grid[r][c]);
  for (let c = 0; c < n; c++) total += lineRuns((r) => grid[r][c]);

  // N2
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const a = grid[r][c];
      if (a === grid[r][c + 1] && a === grid[r + 1][c] && a === grid[r + 1][c + 1]) total += 3;
    }
  }

  // N3
  const p1 = "10111010000";
  const p2 = "00001011101";
  for (let r = 0; r < n; r++) {
    const s = grid[r].map((b) => (b ? "1" : "0")).join("");
    for (let i = 0; i <= n - 11; i++) {
      const sub = s.slice(i, i + 11);
      if (sub === p1 || sub === p2) total += 40;
    }
  }
  for (let c = 0; c < n; c++) {
    let s = "";
    for (let r = 0; r < n; r++) s += grid[r][c] ? "1" : "0";
    for (let i = 0; i <= n - 11; i++) {
      const sub = s.slice(i, i + 11);
      if (sub === p1 || sub === p2) total += 40;
    }
  }

  // N4
  let dark = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (grid[r][c]) dark++;
  const pct = (dark * 100) / (n * n);
  const k = Math.max(0, Math.ceil(Math.abs(pct - 50) / 5) - 1);
  total += k * 10;
  return total;
}

// =============================================================================
// Full Independent QR Decoder (verifies structure, BCH, RS syndromes, payload)
// =============================================================================
function decodeQrMatrix(matrix, { checkOptimalMask = true } = {}) {
  assert(Array.isArray(matrix) && matrix.length >= 21, "Matrix must be at least 21x21");
  const n = matrix.length;
  assert.equal((n - 17) % 4, 0, `Invalid QR dimension ${n}`);
  const version = (n - 17) / 4;
  assert(version >= 1 && version <= 10, `Version ${version} outside 1..10`);
  for (let r = 0; r < n; r++) {
    assert.equal(matrix[r].length, n, `Row ${r} is not length ${n}`);
    for (let c = 0; c < n; c++) {
      assert.equal(typeof matrix[r][c], "boolean", `Cell (${r},${c}) is not boolean`);
    }
  }
  const spec = SPEC[version];
  const isFunc = Array.from({ length: n }, () => new Array(n).fill(false));

  // 1. Check 3 finder patterns + 1-module light separators
  const checkFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const expected =
          inBox &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        assert.equal(matrix[r][c], expected, `Finder mismatch at (${r},${c}) for v${version}`);
        isFunc[r][c] = true;
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, n - 7);
  checkFinder(n - 7, 0);

  // 2. Check timing patterns
  for (let i = 8; i < n - 8; i++) {
    const expected = i % 2 === 0;
    assert.equal(matrix[6][i], expected, `Horizontal timing mismatch at (6,${i})`);
    assert.equal(matrix[i][6], expected, `Vertical timing mismatch at (${i},6)`);
    isFunc[6][i] = true;
    isFunc[i][6] = true;
  }

  // 3. Check alignment patterns
  for (let i = 0; i < spec.align.length; i++) {
    for (let j = 0; j < spec.align.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === spec.align.length - 1) || (i === spec.align.length - 1 && j === 0)) {
        continue;
      }
      const cr = spec.align[i];
      const cc = spec.align[j];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const expected = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          assert.equal(matrix[cr + dr][cc + dc], expected, `Alignment mismatch at (${cr + dr},${cc + dc})`);
          isFunc[cr + dr][cc + dc] = true;
        }
      }
    }
  }

  // 4. Fixed dark module at (4*v + 9, 8)
  assert.equal(matrix[4 * version + 9][8], true, `Fixed dark module missing at (${4 * version + 9},8)`);
  isFunc[4 * version + 9][8] = true;

  // 5. Format information (both copies, BCH(15,5) syndrome check)
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmt1 = 0;
  for (const [r, c] of tlCoords) {
    fmt1 = (fmt1 << 1) | (matrix[r][c] ? 1 : 0);
    isFunc[r][c] = true;
  }
  let fmt2 = 0;
  for (let k = 0; k < 7; k++) {
    fmt2 = (fmt2 << 1) | (matrix[n - 1 - k][8] ? 1 : 0);
    isFunc[n - 1 - k][8] = true;
  }
  for (let k = 0; k < 8; k++) {
    fmt2 = (fmt2 << 1) | (matrix[8][n - 8 + k] ? 1 : 0);
    isFunc[8][n - 8 + k] = true;
  }
  assert.equal(fmt1, fmt2, `Format info copies disagree: 0x${fmt1.toString(16)} vs 0x${fmt2.toString(16)}`);
  const unmaskedFmt = fmt1 ^ 0x5412;
  assert.equal(bchRemainder(unmaskedFmt, 0x537, 5, 15), 0, "Format info BCH(15,5) syndrome non-zero");
  const ecLevelBits = (unmaskedFmt >>> 13) & 0b11;
  const mask = (unmaskedFmt >>> 10) & 0b111;
  assert.equal(ecLevelBits, 0b00, `Expected EC level M (00), got ${ecLevelBits.toString(2)}`);

  // 6. Version information (versions 7..10, both copies, BCH(18,6) syndrome check)
  let versionInfo = null;
  if (version >= 7) {
    let v1 = 0;
    let v2 = 0;
    for (let i = 17; i >= 0; i--) {
      const a = Math.floor(i / 3);
      const b = i % 3;
      v1 = (v1 << 1) | (matrix[a][n - 11 + b] ? 1 : 0);
      v2 = (v2 << 1) | (matrix[n - 11 + b][a] ? 1 : 0);
      isFunc[a][n - 11 + b] = true;
      isFunc[n - 11 + b][a] = true;
    }
    assert.equal(v1, v2, `Version info copies disagree: 0x${v1.toString(16)} vs 0x${v2.toString(16)}`);
    assert.equal(bchRemainder(v1, 0x1F25, 6, 18), 0, "Version info BCH(18,6) syndrome non-zero");
    assert.equal(v1 >>> 12, version, `Decoded version ${v1 >>> 12} != matrix version ${version}`);
    versionInfo = v1;
  }

  // 7. Read & unmask data + EC bits in zigzag order
  const maskFn = DEC_MASKS[mask];
  const rawBits = [];
  let up = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      const r = up ? n - 1 - vert : vert;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        const unmasked = maskFn(r, c) ? !matrix[r][c] : matrix[r][c];
        rawBits.push(unmasked ? 1 : 0);
      }
    }
    up = !up;
  }

  const totalCodewords = spec.blocks.reduce((sum, len) => sum + len + spec.ecPerBlock, 0);
  assert.equal(rawBits.length, totalCodewords * 8 + spec.remBits, `Unexpected bit count for v${version}`);
  // Remainder bits must all be 0
  for (let i = totalCodewords * 8; i < rawBits.length; i++) {
    assert.equal(rawBits[i], 0, `Non-zero remainder bit at index ${i}`);
  }

  const codewords = new Uint8Array(totalCodewords);
  for (let i = 0; i < totalCodewords; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | rawBits[i * 8 + j];
    codewords[i] = b;
  }

  // 8. De-interleave blocks & verify Reed-Solomon syndromes === 0 for every block
  const numBlocks = spec.blocks.length;
  const blockData = spec.blocks.map((len) => new Uint8Array(len));
  const blockEc = spec.blocks.map(() => new Uint8Array(spec.ecPerBlock));
  const maxDataLen = Math.max(...spec.blocks);
  let pos = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i < spec.blocks[b]) blockData[b][i] = codewords[pos++];
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < numBlocks; b++) {
      blockEc[b][i] = codewords[pos++];
    }
  }
  assert.equal(pos, totalCodewords);

  let syndromesChecked = 0;
  for (let b = 0; b < numBlocks; b++) {
    const full = new Uint8Array(blockData[b].length + spec.ecPerBlock);
    full.set(blockData[b], 0);
    full.set(blockEc[b], blockData[b].length);
    for (let j = 0; j < spec.ecPerBlock; j++) {
      const syn = rsSyndrome(full, j);
      assert.equal(syn, 0, `RS syndrome S_${j} non-zero (${syn}) in v${version} block ${b}`);
      syndromesChecked++;
    }
  }

  // 9. Decode byte-mode payload from concatenated data blocks
  const dataBytes = [];
  for (const blk of blockData) for (const b of blk) dataBytes.push(b);
  const dataBits = [];
  for (const b of dataBytes) {
    for (let i = 7; i >= 0; i--) dataBits.push((b >>> i) & 1);
  }
  let bi = 0;
  const readBits = (k) => {
    let v = 0;
    for (let i = 0; i < k; i++) v = (v << 1) | dataBits[bi++];
    return v;
  };
  const mode = readBits(4);
  assert.equal(mode, 0b0100, `Expected Byte mode (0100), got ${mode.toString(2)}`);
  const countBits = version <= 9 ? 8 : 16;
  const byteLen = readBits(countBits);
  const payload = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) payload[i] = readBits(8);

  // Verify terminator & pad bytes
  const termBits = Math.min(4, dataBits.length - bi);
  for (let i = 0; i < termBits; i++) assert.equal(readBits(1), 0, "Non-zero terminator bit");
  while (bi % 8 !== 0) assert.equal(readBits(1), 0, "Non-zero byte-alignment pad bit");
  let padIdx = 0;
  while (bi < dataBits.length) {
    const expectedPad = padIdx % 2 === 0 ? 0xEC : 0x11;
    assert.equal(readBits(8), expectedPad, `Unexpected pad codeword at index ${padIdx}`);
    padIdx++;
  }

  // 10. Independently verify optimal mask selection across all 8 masks
  if (checkOptimalMask) {
    // Reconstruct unmasked base grid
    const base = matrix.map((row, r) =>
      row.map((cell, c) => (isFunc[r][c] ? cell : (maskFn(r, c) ? !cell : cell)))
    );
    const chosenPenalty = independentPenalty(matrix);
    let minPenalty = Infinity;
    let bestMask = -1;
    for (let m = 0; m < 8; m++) {
      const cand = base.map((row, r) =>
        row.map((cell, c) => (isFunc[r][c] ? cell : (DEC_MASKS[m](r, c) ? !cell : cell)))
      );
      // Write format info for mask m
      const d = m;
      const rem = bchRemainder(d << 10, 0x537, 5, 15);
      const f = ((d << 10) | rem) ^ 0x5412;
      for (let k = 0; k < 15; k++) {
        const [r, c] = tlCoords[k];
        cand[r][c] = ((f >>> (14 - k)) & 1) === 1;
      }
      for (let k = 0; k < 7; k++) cand[n - 1 - k][8] = ((f >>> (14 - k)) & 1) === 1;
      for (let k = 0; k < 8; k++) cand[8][n - 8 + k] = ((f >>> (7 - k)) & 1) === 1;
      const p = independentPenalty(cand);
      if (p < minPenalty) {
        minPenalty = p;
        bestMask = m;
      }
    }
    assert.equal(
      chosenPenalty,
      minPenalty,
      `Mask ${mask} penalty (${chosenPenalty}) is not optimal (mask ${bestMask} has ${minPenalty})`
    );
  }

  const text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
  return { version, mask, text, dataBytes: Uint8Array.from(dataBytes), blockEc, versionInfo, syndromesChecked };
}

// =============================================================================
// Parse rendered SVG output from qrSvg() back into a boolean[][] matrix
// =============================================================================
function matrixFromSvg(svg, expectedQuiet = 4) {
  const vbMatch = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert(vbMatch, "SVG missing integer viewBox");
  const total = Number(vbMatch[1]);
  assert.equal(total, Number(vbMatch[2]), "SVG viewBox not square");

  const pathMatch = svg.match(/<path d="([^"]*)"/);
  assert(pathMatch, "SVG missing <path>");
  const d = pathMatch[1];

  const full = Array.from({ length: total }, () => new Array(total).fill(false));
  const cmdRe = /M(\d+) (\d+)h(\d+)v1h-\3z/g;
  let match;
  let matchedLen = 0;
  while ((match = cmdRe.exec(d)) !== null) {
    matchedLen += match[0].length;
    const x = Number(match[1]);
    const y = Number(match[2]);
    const w = Number(match[3]);
    for (let dx = 0; dx < w; dx++) {
      assert(y >= 0 && y < total && x + dx >= 0 && x + dx < total, "SVG path out of viewBox");
      full[y][x + dx] = true;
    }
  }
  assert.equal(matchedLen, d.length, "SVG path contained unexpected commands");

  // Confirm entire quiet zone is strictly light (false)
  for (let r = 0; r < total; r++) {
    for (let c = 0; c < total; c++) {
      if (r < expectedQuiet || r >= total - expectedQuiet || c < expectedQuiet || c >= total - expectedQuiet) {
        assert.equal(full[r][c], false, `Dark module intruded into quiet zone at (${r},${c})`);
      }
    }
  }

  const n = total - 2 * expectedQuiet;
  return Array.from({ length: n }, (_, r) => full[r + expectedQuiet].slice(expectedQuiet, expectedQuiet + n));
}

// =============================================================================
// Pure-Node PNG pixel reader + QR finder locator (to verify real browser shots)
// =============================================================================
function readPngRgb(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert(buf.subarray(0, 8).equals(sig), `${filePath} is not a PNG`);

  let off = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idats = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString("ascii");
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idats.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  assert.equal(bitDepth, 8, `Unsupported PNG bitDepth ${bitDepth}`);
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  assert(bpp > 0, `Unsupported PNG colorType ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * bpp;
  const pixels = new Uint8Array(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[srcOff + i];
      const a = i >= bpp ? pixels[dstOff + i - bpp] : 0;
      const b = y > 0 ? pixels[dstOff - stride + i] : 0;
      const c = y > 0 && i >= bpp ? pixels[dstOff - stride + i - bpp] : 0;
      let val;
      if (filter === 0) val = x;
      else if (filter === 1) val = (x + a) & 0xFF;
      else if (filter === 2) val = (x + b) & 0xFF;
      else if (filter === 3) val = (x + ((a + b) >>> 1)) & 0xFF;
      else if (filter === 4) val = (x + paeth(a, b, c)) & 0xFF;
      else throw new Error(`Unknown PNG filter ${filter}`);
      pixels[dstOff + i] = val;
    }
  }
  return { width, height, bpp, pixels };
}

function extractQrFromPng(filePath) {
  const { width, height, bpp, pixels } = readPngRgb(filePath);
  const isDark = (x, y) => {
    const idx = (y * width + x) * bpp;
    const lum = 0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2];
    return lum < 120;
  };

  // Scan horizontal rows for 1:1:3:1:1 dark:light:dark:light:dark runs (finder centers)
  const candidates = [];
  for (let y = 0; y < height; y += 2) {
    const runs = [];
    let cur = isDark(0, y);
    let len = 1;
    let start = 0;
    for (let x = 1; x < width; x++) {
      const d = isDark(x, y);
      if (d === cur) len++;
      else {
        runs.push({ dark: cur, start, len });
        cur = d;
        start = x;
        len = 1;
      }
    }
    runs.push({ dark: cur, start, len });

    for (let i = 0; i <= runs.length - 5; i++) {
      if (!runs[i].dark) continue;
      const r0 = runs[i].len, r1 = runs[i + 1].len, r2 = runs[i + 2].len, r3 = runs[i + 3].len, r4 = runs[i + 4].len;
      const total = r0 + r1 + r2 + r3 + r4;
      if (total < 28) continue; // require >= 4px per module
      const u = total / 7;
      const tol = Math.max(1.5, u * 0.3);
      if (
        Math.abs(r0 - u) <= tol &&
        Math.abs(r1 - u) <= tol &&
        Math.abs(r2 - 3 * u) <= tol * 1.5 &&
        Math.abs(r3 - u) <= tol &&
        Math.abs(r4 - u) <= tol
      ) {
        const cx = Math.round(runs[i].start + total / 2);
        // Verify vertical 1:1:3:1:1 through (cx, y)
        let top = y;
        while (top > 0 && isDark(cx, top - 1)) top--;
        let bot = y;
        while (bot < height - 1 && isDark(cx, bot + 1)) bot++;
        const centerDark = bot - top + 1;
        if (Math.abs(centerDark - 3 * u) > tol * 1.5) continue;
        let t1 = top - 1;
        while (t1 > 0 && !isDark(cx, t1)) t1--;
        let t0 = t1;
        while (t0 > 0 && isDark(cx, t0 - 1)) t0--;
        let b1 = bot + 1;
        while (b1 < height - 1 && !isDark(cx, b1)) b1++;
        let b0 = b1;
        while (b0 < height - 1 && isDark(cx, b0 + 1)) b0++;
        const v0 = t1 - t0 + 1;
        const v1 = top - t1 - 1;
        const v3 = b1 - bot - 1;
        const v4 = b0 - b1 + 1;
        if (
          Math.abs(v0 - u) <= tol &&
          Math.abs(v1 - u) <= tol &&
          Math.abs(v3 - u) <= tol &&
          Math.abs(v4 - u) <= tol
        ) {
          candidates.push({
            x0: runs[i].start,
            x1: runs[i + 4].start + r4,
            y0: t0,
            y1: b0 + 1,
            cx: (runs[i].start + runs[i + 4].start + r4) / 2,
            cy: (t0 + b0 + 1) / 2,
            mod: u,
          });
        }
      }
    }
  }

  // Cluster finder detections into 3 distinct centers
  const clusters = [];
  for (const c of candidates) {
    let found = null;
    for (const cl of clusters) {
      if (Math.hypot(cl.cx - c.cx, cl.cy - c.cy) < c.mod * 3) {
        found = cl;
        break;
      }
    }
    if (!found) {
      clusters.push({ items: [c], cx: c.cx, cy: c.cy });
    } else {
      found.items.push(c);
      found.cx = found.items.reduce((s, p) => s + p.cx, 0) / found.items.length;
      found.cy = found.items.reduce((s, p) => s + p.cy, 0) / found.items.length;
    }
  }
  assert.equal(clusters.length, 3, `Expected 3 QR finder patterns in ${filePath}, found ${clusters.length}`);

  // Identify top-left, top-right, bottom-left finders
  clusters.sort((a, b) => (a.cx + a.cy) - (b.cx + b.cy));
  const tl = clusters[0];
  const rest = clusters.slice(1).sort((a, b) => a.cx - b.cx);
  const bl = rest[0];
  const tr = rest[1];

  const avgMod =
    clusters.reduce((s, cl) => s + cl.items.reduce((a, p) => a + p.mod, 0) / cl.items.length, 0) / 3;
  const spanX = tr.cx - tl.cx;
  const spanY = bl.cy - tl.cy;
  const approxN = Math.round(((spanX + spanY) / 2) / avgMod) + 7;
  const version = Math.round((approxN - 17) / 4);
  const n = 17 + 4 * version;
  const stepX = spanX / (n - 7);
  const stepY = spanY / (n - 7);
  const originX = tl.cx - 3.5 * stepX;
  const originY = tl.cy - 3.5 * stepY;

  const matrix = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => {
      const px = Math.round(originX + (c + 0.5) * stepX);
      const py = Math.round(originY + (r + 0.5) * stepY);
      return isDark(px, py);
    })
  );
  return { matrix, version, modulePx: (stepX + stepY) / 2 };
}

// =============================================================================
// Independently Derived Known-Good Reference Vectors (6 cases across v1..v10)
// Each reference vector's data codewords & RS EC bytes are derived directly
// from ISO/IEC 18004 (Byte mode 0100, EC level M, GF(256) mod 0x11D).
// =============================================================================
function deriveReferenceCodewords(text, version) {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec = SPEC[version];
  const totalData = spec.blocks.reduce((a, b) => a + b, 0);
  const countBits = version <= 9 ? 8 : 16;

  // Bit stream: 0100 | len | bytes | terminator(<=4 zeros) | align | EC 11 ...
  let bits = "0100" + bytes.length.toString(2).padStart(countBits, "0");
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  bits += "0".repeat(Math.min(4, totalData * 8 - bits.length));
  while (bits.length % 8 !== 0) bits += "0";
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8), 2));
  let padToggle = 0;
  while (data.length < totalData) data.push(padToggle++ % 2 === 0 ? 0xEC : 0x11);

  // Independent RS generator polynomial via gfMulDirect
  const ecLen = spec.ecPerBlock;
  let g = [1];
  for (let i = 0; i < ecLen; i++) {
    const root = gfPowAlpha(i);
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= gfMulDirect(g[j], root);
    }
    g = next;
  }

  const ecBlocks = [];
  let off = 0;
  for (const len of spec.blocks) {
    const msg = data.slice(off, off + len);
    off += len;
    const work = msg.concat(new Array(ecLen).fill(0));
    for (let i = 0; i < msg.length; i++) {
      const coef = work[i];
      if (coef !== 0) {
        for (let j = 0; j < g.length; j++) work[i + j] ^= gfMulDirect(g[j], coef);
      }
    }
    ecBlocks.push(Uint8Array.from(work.slice(msg.length)));
  }
  return { dataBytes: Uint8Array.from(data), ecBlocks };
}

// =============================================================================
// Run Tests
// =============================================================================
const KNOWN_GOOD_CASES = [
  {
    name: "v1-M classic ASCII ('HELLO WORLD')",
    text: "HELLO WORLD",
    version: 1,
    // Hand-checked v1-M byte-mode prefix: 0x40 (mode 4 + len hi 0), 0xB4 (len lo B + 'H' hi 4), 0x84 ('H' lo 8 + 'E' hi 4)...
    expectedFirstThreeData: [0x40, 0xB4, 0x84],
  },
  {
    name: "v2-M local app origin ('http://127.0.0.1:8770/')",
    text: "http://127.0.0.1:8770/",
    version: 2,
    // 22 bytes (0x16): 0x41, 0x66 ('h'=0x68 -> hi 6), 0x87 ('h' lo 8 + 't'=0x74 hi 7)
    expectedFirstThreeData: [0x41, 0x66, 0x87],
  },
  {
    name: "v3-M LAN pitch address with route",
    text: "http://192.168.1.42:8770/#/rhythm",
    version: 3,
    expectedFirstThreeData: [0x42, 0x16, 0x87], // 33 bytes = 0x21
  },
  {
    name: "v4-M multi-block LAN URL with receipt query",
    text: "http://192.168.1.42:8770/#/?receipt=baseline&hours=7.5",
    version: 4,
    expectedFirstThreeData: [0x43, 0x66, 0x87], // 54 bytes = 0x36
  },
  {
    name: "v7-M with 18-bit BCH version info and 6 alignment patterns",
    text: "http://192.168.1.42:8770/#/?receipt=baseline&cell=2026-11-25T14&hours=7.5&asof=night&view=handoff-projector-demo-v7",
    version: 7,
    expectedVersionInfo: 0x07C94, // ISO/IEC 18004 Table D.1 exact value for Version 7
  },
  {
    name: "v8-M unequal block groups (2x38 + 2x39)",
    text: "http://192.168.1.42:8770/#/?demo=" + "evenkeel-".repeat(12) + "v8",
    version: 8,
    expectedVersionInfo: 0x085BC, // ISO/IEC 18004 Table D.1 exact value for Version 8
  },
  {
    name: "v10-M 16-bit byte count indicator & unequal blocks (4x43 + 1x44)",
    text: "http://192.168.1.42:8770/#/?handoff=" + "0123456789abcdef".repeat(11),
    version: 10,
    expectedVersionInfo: 0x0A4D3, // ISO/IEC 18004 Table D.1 exact value for Version 10
  },
];

function runCoreSuite() {
  let totalSyndromes = 0;

  // 1. Known-good reference cases (matrix + independent ref codewords + SVG round-trip)
  for (const tc of KNOWN_GOOD_CASES) {
    const matrix = qrMatrix(tc.text);
    const decoded = decodeQrMatrix(matrix);
    assert.equal(decoded.version, tc.version, `${tc.name}: version mismatch`);
    assert.equal(decoded.text, tc.text, `${tc.name}: decoded text mismatch`);

    const ref = deriveReferenceCodewords(tc.text, tc.version);
    assert.deepEqual(decoded.dataBytes, ref.dataBytes, `${tc.name}: data codewords mismatch vs reference`);
    assert.deepEqual(decoded.blockEc, ref.ecBlocks, `${tc.name}: RS EC codewords mismatch vs reference`);
    if (tc.expectedFirstThreeData) {
      assert.deepEqual(Array.from(decoded.dataBytes.slice(0, 3)), tc.expectedFirstThreeData, `${tc.name}: prefix mismatch`);
    }
    if (tc.expectedVersionInfo !== undefined) {
      assert.equal(decoded.versionInfo, tc.expectedVersionInfo, `${tc.name}: version info bits mismatch`);
    }

    // Round-trip through qrSvg()
    const svg = qrSvg(tc.text, { size: 400, ink: "#0C0A08", paper: "#F2E8D3", quiet: 4 });
    const fromSvg = matrixFromSvg(svg, 4);
    assert.deepEqual(fromSvg, matrix, `${tc.name}: SVG matrix != qrMatrix`);
    const decodedSvg = decodeQrMatrix(fromSvg);
    assert.equal(decodedSvg.text, tc.text, `${tc.name}: SVG round-trip decode mismatch`);
    totalSyndromes += decoded.syndromesChecked;
    console.log(
      `PASS  ${tc.name} -> v${decoded.version} (${matrix.length}x${matrix.length}), mask ${decoded.mask}, ` +
      `${decoded.syndromesChecked} RS syndromes = 0, SVG round-trip OK`
    );
  }

  // 2. Every version boundary 1..10 + empty string + UTF-8 multi-byte + overflow error
  const capacities = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
  for (let i = 0; i < capacities.length; i++) {
    const v = i + 1;
    const cap = capacities[i];
    const str = "A".repeat(cap);
    const dec = decodeQrMatrix(qrMatrix(str));
    assert.equal(dec.version, v, `Capacity ${cap} should encode as v${v}`);
    assert.equal(dec.text, str);
    totalSyndromes += dec.syndromesChecked;

    if (v < 10) {
      const nextStr = "B".repeat(cap + 1);
      const decNext = decodeQrMatrix(qrMatrix(nextStr));
      assert.equal(decNext.version, v + 1, `Length ${cap + 1} should spill into v${v + 1}`);
      assert.equal(decNext.text, nextStr);
      totalSyndromes += decNext.syndromesChecked;
    }
  }
  console.log("PASS  All version 1..10 capacity boundaries (14..213 bytes) verified");

  // Empty string and UTF-8 multi-byte round-trip
  for (const edge of ["", "Even Keel — receipts", "http://192.168.0.10:8770/#/?q=caf\u00e9&\u2713=1"]) {
    const dec = decodeQrMatrix(qrMatrix(edge));
    assert.equal(dec.text, edge);
    const svg = qrSvg(edge, { quiet: 2 });
    assert.equal(decodeQrMatrix(matrixFromSvg(svg, 2)).text, edge);
    totalSyndromes += dec.syndromesChecked;
  }
  assert.throws(() => qrMatrix("x".repeat(214)), RangeError, "214 bytes should throw RangeError");
  console.log(`PASS  Edge cases (empty, UTF-8, quiet=2, >213 overflow) verified (${totalSyndromes} total RS syndromes = 0)`);
}

// CLI mode: always run core suite; optionally also decode a rendered PNG screenshot
runCoreSuite();

const pngFlagIdx = process.argv.indexOf("--png");
if (pngFlagIdx !== -1) {
  const pngPath = process.argv[pngFlagIdx + 1];
  const expectedUrl = process.argv[pngFlagIdx + 2];
  assert(pngPath && expectedUrl, "Usage: node test.mjs --png <file.png> <expectedUrl>");
  const { matrix, version, modulePx } = extractQrFromPng(pngPath);
  const decoded = decodeQrMatrix(matrix);
  assert.equal(decoded.text, expectedUrl, `PNG QR decoded "${decoded.text}", expected "${expectedUrl}"`);
  console.log(
    `PASS  Rendered PNG scan (${pngPath}): v${version} (${matrix.length}x${matrix.length}, ` +
    `${modulePx.toFixed(1)} px/module), mask ${decoded.mask}, decoded "${decoded.text}"`
  );
}
