// Contour lines by marching squares over a grid with gaps. grid[row][col] is a number or null.
// Coordinates returned are in grid units: x = column index, y = row index (fractional after interpolation).

/** Bilinear upsample by an integer factor k. A fine node is null when any corner it leans on is null. */
export function upsampleGrid(grid, k = 4) {
  const R = grid.length, C = grid[0].length, out = [];
  for (let i = 0; i <= (R - 1) * k; i++) {
    const row = new Array((C - 1) * k + 1), r0 = Math.min(R - 2, Math.floor(i / k)), fr = i / k - r0;
    for (let j = 0; j <= (C - 1) * k; j++) {
      const c0 = Math.min(C - 2, Math.floor(j / k)), fc = j / k - c0;
      const a = grid[r0][c0], b = grid[r0][c0 + 1], c = grid[r0 + 1][c0], d = grid[r0 + 1][c0 + 1];
      const need = [[a, (1 - fr) * (1 - fc)], [b, (1 - fr) * fc], [c, fr * (1 - fc)], [d, fr * fc]];
      let v = 0, ok = true;
      for (const [val, w] of need) { if (w > 1e-9) { if (val === null || val === undefined) { ok = false; break; } v += val * w; } }
      row[j] = ok ? v : null;
    }
    out.push(row);
  }
  return out;
}

/** Round contour levels covering the data: every `step`, from the first multiple above the minimum. */
export function contourLevels(grid, step = 5) {
  let lo = Infinity, hi = -Infinity;
  for (const row of grid) for (const v of row) if (v !== null && v !== undefined) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const out = [];
  if (lo === Infinity) return out;
  for (let L = Math.ceil(lo / step) * step; L <= hi; L += step) out.push(L);
  return out;
}

/** Line segments [[x1, y1, x2, y2], ...] where the surface crosses `level`. Cells touching a gap are skipped. */
export function contourSegments(grid, level) {
  const segs = [], R = grid.length, C = grid[0].length;
  const t = (a, b) => (level - a) / (b - a);
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
    const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
    if (a === null || b === null || c === null || d === null || a === undefined || b === undefined || c === undefined || d === undefined) continue;
    const code = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const top = [j + t(a, b), i], right = [j + 1, i + t(b, c)], bottom = [j + t(d, c), i + 1], left = [j, i + t(a, d)];
    const add = (p, q) => segs.push([p[0], p[1], q[0], q[1]]);
    switch (code) {
      case 1: case 14: add(left, bottom); break;
      case 2: case 13: add(bottom, right); break;
      case 3: case 12: add(left, right); break;
      case 4: case 11: add(top, right); break;
      case 6: case 9: add(top, bottom); break;
      case 7: case 8: add(left, top); break;
      case 5: add(left, top); add(bottom, right); break;
      case 10: add(left, bottom); add(top, right); break;
    }
  }
  return segs;
}

/** Segments -> one SVG path string. sx, sy scale grid units; ox, oy offset them. */
export function contourPath(grid, level, sx = 1, sy = 1, ox = 0, oy = 0) {
  let d = "";
  for (const [x1, y1, x2, y2] of contourSegments(grid, level)) d += `M${(ox + x1 * sx).toFixed(2)} ${(oy + y1 * sy).toFixed(2)}L${(ox + x2 * sx).toFixed(2)} ${(oy + y2 * sy).toFixed(2)}`;
  return d;
}

/** Contour as joined polylines [[[x, y], ...], ...] (grid units), longest first. Use these when a line has to draw in or carry a label. */
export function contourLines(grid, level) {
  const segs = contourSegments(grid, level), key = (x, y) => Math.round(x * 2000) + "," + Math.round(y * 2000);
  const ends = new Map(), used = new Uint8Array(segs.length);
  segs.forEach((sg, i) => { for (const k of [key(sg[0], sg[1]), key(sg[2], sg[3])]) { const a = ends.get(k); a ? a.push(i) : ends.set(k, [i]); } });
  const next = (k, from) => { const a = ends.get(k) || []; for (const i of a) if (!used[i] && i !== from) return i; return -1; };
  const walk = (pts, x, y, push) => {
    for (;;) {
      const i = next(key(x, y), -1);
      if (i < 0) return;
      used[i] = 1;
      const sg = segs[i], atStart = key(sg[0], sg[1]) === key(x, y);
      x = atStart ? sg[2] : sg[0]; y = atStart ? sg[3] : sg[1];
      push ? pts.push([x, y]) : pts.unshift([x, y]);
    }
  };
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts = [[segs[i][0], segs[i][1]], [segs[i][2], segs[i][3]]];
    walk(pts, segs[i][2], segs[i][3], true);
    walk(pts, segs[i][0], segs[i][1], false);
    out.push(pts);
  }
  return out.sort((a, b) => b.length - a.length);
}

const CR = t => [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];   // exact at the data
const BS = t => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];          // never overshoots

/**
 * Smooth surface through the cell centers of grid[row][col] (numbers or null), k fine nodes per cell.
 * Values pass exactly through the data (Catmull-Rom); `cov` says how much real data is under a node (1 land, 0 gap),
 * so a gap never gets an invented value: draw only where cov >= SEA. Returns {R, C, k, fw, fh, V, COV, lo, hi}.
 */
export const SEA = 0.36;
export function smoothField(grid, k = 8) {
  const R = grid.length, C = grid[0].length, has = v => v !== null && v !== undefined && !Number.isNaN(v);
  const vals = []; for (const row of grid) for (const v of row) if (has(v)) vals.push(v);
  if (!vals.length) return null;
  const lo = Math.min(...vals), hi = Math.max(...vals), mid = vals.slice().sort((a, b) => a - b)[vals.length >> 1];
  const F = grid.map(row => row.slice()), M = grid.map(row => row.map(v => (has(v) ? 1 : 0)));
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {       // gaps borrow from neighbors only so the surface stays smooth at the coast
    if (M[r][c]) continue;
    let sw = 0, sv = 0;
    for (let a = Math.max(0, r - 3); a <= Math.min(R - 1, r + 3); a++) for (let b = Math.max(0, c - 3); b <= Math.min(C - 1, c + 3); b++) {
      if (!M[a][b]) continue;
      const w = Math.exp(-((a - r) ** 2 + (b - c) ** 2) / 1.6); sw += w; sv += w * grid[a][b];
    }
    F[r][c] = sw > 0 ? sv / sw : mid;
  }
  const fw = C * k + 1, fh = R * k + 1, V = new Float32Array(fw * fh), COV = new Float32Array(fw * fh);
  const cl = (v, n) => (v < 0 ? 0 : v > n ? n : v);
  const xs = []; for (let j = 0; j < fw; j++) { const x = j / k - 0.5, c1 = Math.floor(x), t = x - c1; xs.push([c1, CR(t), BS(t)]); }
  for (let i = 0; i < fh; i++) {
    const y = i / k - 0.5, r1 = Math.floor(y), ty = y - r1, wy = CR(ty), by = BS(ty);
    for (let j = 0; j < fw; j++) {
      const [c1, wx, bx] = xs[j]; let v = 0, m = 0;
      for (let a = 0; a < 4; a++) { const rr = cl(r1 - 1 + a, R - 1), Fr = F[rr], Mr = M[rr];
        for (let b = 0; b < 4; b++) { const cc = cl(c1 - 1 + b, C - 1); v += wy[a] * wx[b] * Fr[cc]; m += by[a] * bx[b] * Mr[cc]; } }
      V[i * fw + j] = v < lo ? lo : v > hi ? hi : v; COV[i * fw + j] = m;
    }
  }
  return { R, C, k, fw, fh, V, COV, lo, hi };
}
