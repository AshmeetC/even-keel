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
