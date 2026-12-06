// Dependency-free QR Code encoder (ISO/IEC 18004, Model 2)
// Byte mode, Error Correction Level M, Versions 1 to 10, standard 4-rule mask selection.
// Exports:
//   qrMatrix(text) -> boolean[][] (square array, true = dark module)
//   qrSvg(text, { size, ink, paper, quiet }) -> SVG markup string

const ALIGNMENT_CENTERS = [
  null,
  [],            // v1  (21x21)
  [6, 18],       // v2  (25x25)
  [6, 22],       // v3  (29x29)
  [6, 26],       // v4  (33x33)
  [6, 30],       // v5  (37x37)
  [6, 34],       // v6  (41x41)
  [6, 22, 38],   // v7  (45x45)
  [6, 24, 42],   // v8  (49x49)
  [6, 26, 46],   // v9  (53x53)
  [6, 28, 50],   // v10 (57x57)
];

// ISO/IEC 18004 Table 9 for Error Correction Level M (versions 1..10):
// [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
const EC_M_TABLE = [
  null,
  [10, 1, 16, 0, 0],   // v1:  16 data, 10 ec  (total 26,  byte cap 14)
  [16, 1, 28, 0, 0],   // v2:  28 data, 16 ec  (total 44,  byte cap 26)
  [26, 1, 44, 0, 0],   // v3:  44 data, 26 ec  (total 70,  byte cap 42)
  [18, 2, 32, 0, 0],   // v4:  64 data, 36 ec  (total 100, byte cap 62)
  [24, 2, 43, 0, 0],   // v5:  86 data, 48 ec  (total 134, byte cap 84)
  [16, 4, 27, 0, 0],   // v6: 108 data, 64 ec  (total 172, byte cap 106)
  [18, 4, 31, 0, 0],   // v7: 124 data, 72 ec  (total 196, byte cap 122)
  [22, 2, 38, 2, 39],  // v8: 154 data, 88 ec  (total 242, byte cap 152)
  [22, 3, 36, 2, 37],  // v9: 182 data, 110 ec (total 292, byte cap 180)
  [26, 4, 43, 1, 44],  // v10: 216 data, 130 ec (total 346, byte cap 213)
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_EXP[i + 255] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11D;
  }
  GF_EXP[510] = 1;
  GF_EXP[511] = 2;
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

const rsGenCache = new Map();
function rsGenerator(degree) {
  let gen = rsGenCache.get(degree);
  if (gen) return gen;
  // g(x) = prod_{i=0}^{degree-1} (x + alpha^i), stored highest-degree first without leading 1
  gen = new Uint8Array(degree + 1);
  gen[0] = 1;
  for (let i = 0; i < degree; i++) {
    const root = GF_EXP[i];
    for (let j = i + 1; j >= 1; j--) {
      gen[j] = gen[j] ^ gfMul(gen[j - 1], root);
    }
  }
  rsGenCache.set(degree, gen);
  return gen;
}

function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecCount - 1] = gfMul(gen[ecCount], factor);
  }
  return rem;
}

function chooseVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    const [, g1B, g1D, g2B, g2D] = EC_M_TABLE[v];
    const dataCodewords = g1B * g1D + g2B * g2D;
    const countBits = v <= 9 ? 8 : 16;
    const maxBytes = Math.floor((dataCodewords * 8 - 4 - countBits) / 8);
    if (byteLen <= maxBytes) return v;
  }
  throw new RangeError(`QR input too long (${byteLen} UTF-8 bytes); version 10 EC-M holds at most 213 bytes.`);
}

function encodeDataCodewords(bytes, version) {
  const [, g1B, g1D, g2B, g2D] = EC_M_TABLE[version];
  const totalDataCodewords = g1B * g1D + g2B * g2D;
  const totalDataBits = totalDataCodewords * 8;
  const countBits = version <= 9 ? 8 : 16;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode indicator: Byte mode = 0100
  pushBits(0b0100, 4);
  // Character count indicator
  pushBits(bytes.length, countBits);
  // Payload bytes
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalDataCodewords);
  const usedBytes = bits.length / 8;
  for (let i = 0; i < usedBytes; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    codewords[i] = b;
  }
  // Alternating pad codewords 0xEC, 0x11
  const pad = [0xEC, 0x11];
  for (let i = usedBytes; i < totalDataCodewords; i++) {
    codewords[i] = pad[(i - usedBytes) & 1];
  }
  return codewords;
}

function buildFinalCodewords(dataCodewords, version) {
  const [ecPerBlock, g1B, g1D, g2B, g2D] = EC_M_TABLE[version];
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;

  for (let i = 0; i < g1B; i++) {
    const blk = dataCodewords.subarray(offset, offset + g1D);
    offset += g1D;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }
  for (let i = 0; i < g2B; i++) {
    const blk = dataCodewords.subarray(offset, offset + g2D);
    offset += g2D;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }

  const maxDataLen = g2B > 0 ? g2D : g1D;
  const totalCodewords = g1B * (g1D + ecPerBlock) + g2B * (g2D + ecPerBlock);
  const out = new Uint8Array(totalCodewords);
  let k = 0;

  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) out[k++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      out[k++] = ecBlocks[b][i];
    }
  }
  return out;
}

function formatInfoBits(mask) {
  // EC Level M = 00 (2 bits), mask = 3 bits -> 5-bit payload
  const data = (0b00 << 3) | (mask & 7);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionInfoBits(version) {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= 0x1F25 << (i - 12);
  }
  return (version << 12) | rem;
}

function buildFunctionGrid(version) {
  const n = 17 + 4 * version;
  const modules = Array.from({ length: n }, () => new Array(n).fill(false));
  const isFunc = Array.from({ length: n }, () => new Array(n).fill(false));

  const setFunc = (r, c, dark) => {
    modules[r][c] = dark;
    isFunc[r][c] = true;
  };

  // Finder patterns + 1-module light separators
  const placeFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inBox &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    const dark = (i & 1) === 0;
    setFunc(6, i, dark);
    setFunc(i, 6, dark);
  }

  // Alignment patterns (versions 2..10)
  const centers = ALIGNMENT_CENTERS[version];
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      // Skip the three corners occupied by finder patterns
      if ((i === 0 && j === 0) || (i === 0 && j === centers.length - 1) || (i === centers.length - 1 && j === 0)) {
        continue;
      }
      const cr = centers[i];
      const cc = centers[j];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(cr + dr, cc + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format information areas + fixed dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) setFunc(8, n - 1 - i, false);
  for (let i = 0; i < 7; i++) setFunc(n - 1 - i, 8, false);
  setFunc(n - 8, 8, true); // fixed dark module at (4*v + 9, 8)

  // Version information (versions 7..10)
  if (version >= 7) {
    const vBits = versionInfoBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = i % 3;
      setFunc(a, n - 11 + b, dark); // top-right 6x3
      setFunc(n - 11 + b, a, dark); // bottom-left 3x6
    }
  }

  return { n, modules, isFunc };
}

function writeFormatInfo(modules, mask) {
  const n = modules.length;
  const bits = formatInfoBits(mask);
  const bit = (idx) => ((bits >>> idx) & 1) === 1;

  // Copy 1 (top-left): bit 14 (MSB) at (8,0) .. bit 0 (LSB) at (0,8)
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let k = 0; k < 15; k++) {
    const [r, c] = tlCoords[k];
    modules[r][c] = bit(14 - k);
  }

  // Copy 2 (bottom-left vertical then top-right horizontal): bit 14 at (n-1,8) .. bit 0 at (8,n-1)
  for (let k = 0; k < 7; k++) modules[n - 1 - k][8] = bit(14 - k);
  for (let k = 0; k < 8; k++) modules[8][n - 8 + k] = bit(7 - k);
}

function placeCodewords(modules, isFunc, codewords) {
  const n = modules.length;
  const totalBits = codewords.length * 8;
  let bitIndex = 0;
  let upward = true;

  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip vertical timing column
    for (let vert = 0; vert < n; vert++) {
      const r = upward ? n - 1 - vert : vert;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIndex < totalBits) {
          const byte = codewords[bitIndex >>> 3];
          dark = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }
}

const MASK_FNS = [
  (r, c) => ((r + c) & 1) === 0,
  (r, _c) => (r & 1) === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (((r >>> 1) + Math.floor(c / 3)) & 1) === 0,
  (r, c) => ((r * c) & 1) + ((r * c) % 3) === 0,
  (r, c) => ((((r * c) & 1) + ((r * c) % 3)) & 1) === 0,
  (r, c) => ((((r + c) & 1) + ((r * c) % 3)) & 1) === 0,
];

function applyMask(base, isFunc, mask) {
  const n = base.length;
  const fn = MASK_FNS[mask];
  const out = Array.from({ length: n }, (_, r) => {
    const src = base[r];
    const fnRow = isFunc[r];
    const dst = new Array(n);
    for (let c = 0; c < n; c++) {
      dst[c] = fnRow[c] ? src[c] : (fn(r, c) ? !src[c] : src[c]);
    }
    return dst;
  });
  writeFormatInfo(out, mask);
  return out;
}

// ISO/IEC 18004 Section 7.8.3.1 standard 4-rule penalty evaluation
function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;

  // Rule 1: 5+ consecutive same-color modules in a row or column
  for (let r = 0; r < n; r++) {
    const row = grid[r];
    let runColor = row[0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (row[c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += runLen - 2;
        runColor = row[c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += runLen - 2;
  }
  for (let c = 0; c < n; c++) {
    let runColor = grid[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += runLen - 2;
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += runLen - 2;
  }

  // Rule 2: 2x2 blocks of the same color (+3 each)
  for (let r = 0; r < n - 1; r++) {
    const r0 = grid[r];
    const r1 = grid[r + 1];
    for (let c = 0; c < n - 1; c++) {
      const v = r0[c];
      if (v === r0[c + 1] && v === r1[c] && v === r1[c + 1]) score += 3;
    }
  }

  // Rule 3: 1:1:3:1:1 finder-like patterns preceded or followed by 4 light modules (+40 each)
  const checkLinePattern = (get) => {
    for (let i = 0; i <= n - 11; i++) {
      const b0 = get(i), b1 = get(i + 1), b2 = get(i + 2), b3 = get(i + 3),
        b4 = get(i + 4), b5 = get(i + 5), b6 = get(i + 6), b7 = get(i + 7),
        b8 = get(i + 8), b9 = get(i + 9), b10 = get(i + 10);
      if (b0 && !b1 && b2 && b3 && b4 && !b5 && b6 && !b7 && !b8 && !b9 && !b10) score += 40;
      if (!b0 && !b1 && !b2 && !b3 && b4 && !b5 && b6 && b7 && b8 && !b9 && b10) score += 40;
    }
  };
  for (let r = 0; r < n; r++) {
    const row = grid[r];
    checkLinePattern((c) => row[c]);
  }
  for (let c = 0; c < n; c++) {
    checkLinePattern((r) => grid[r][c]);
  }

  // Rule 4: balance of dark modules vs 50% in 5% steps (+10 per step)
  let dark = 0;
  for (let r = 0; r < n; r++) {
    const row = grid[r];
    for (let c = 0; c < n; c++) if (row[c]) dark++;
  }
  const total = n * n;
  const k = Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1);
  score += k * 10;

  return score;
}

/**
 * Encode `text` (UTF-8, byte mode, EC level M, versions 1..10) into a square boolean matrix.
 * `true` = dark module (ink), `false` = light module (paper).
 */
export function qrMatrix(text) {
  if (typeof text !== "string") throw new TypeError("qrMatrix(text) expects a string.");
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const dataCodewords = encodeDataCodewords(bytes, version);
  const finalCodewords = buildFinalCodewords(dataCodewords, version);
  const { modules, isFunc } = buildFunctionGrid(version);
  placeCodewords(modules, isFunc, finalCodewords);

  let bestGrid = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(modules, isFunc, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }
  return bestGrid;
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Render `text` as a crisp, dependency-free SVG QR code.
 * Merges horizontal dark runs into a single `<path>` so adjacent modules never show hairline seams.
 */
export function qrSvg(text, opts = {}) {
  const {
    size = 320,
    ink = "#0C0A08",
    paper = "#F2E8D3",
    quiet = 4,
  } = opts;
  const q = Math.max(0, Math.floor(quiet));
  const matrix = qrMatrix(text);
  const n = matrix.length;
  const total = n + q * 2;

  const parts = [];
  for (let r = 0; r < n; r++) {
    const row = matrix[r];
    let c = 0;
    while (c < n) {
      if (!row[c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && row[c]) c++;
      const run = c - start;
      parts.push(`M${start + q} ${r + q}h${run}v1h-${run}z`);
    }
  }

  const sizeAttr = size != null ? ` width="${escapeAttr(size)}" height="${escapeAttr(size)}"` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg"${sizeAttr} viewBox="0 0 ${total} ${total}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR code for ${escapeAttr(text)}">` +
    `<rect width="${total}" height="${total}" fill="${escapeAttr(paper)}"/>` +
    `<path d="${parts.join("")}" fill="${escapeAttr(ink)}"/>` +
    `</svg>`
  );
}
