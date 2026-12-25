// 沿开模方向（z）的检查：把实体按网格投影，每个格子里应该只有一段料，否则就有倒扣，模具打不开。
export function columns(man, step = 0.4) {
  const g = man.getMesh(), v = g.vertProperties, k = g.numProp, b = man.boundingBox(), x0 = b.min[0], y0 = b.min[1], nx = Math.max(1, Math.ceil((b.max[0] - x0) / step)), ny = Math.max(1, Math.ceil((b.max[1] - y0) / step)), cells = Array.from({ length: nx * ny }, () => []);
  const e = 0.01237 * step; // 错开网格点，避免正好落在棱上
  for (let t = 0; t < g.triVerts.length; t += 3) {
    const [a, c, d] = [0, 1, 2].map(j => { const i = g.triVerts[t + j] * k; return [v[i], v[i + 1], v[i + 2]]; }), D = (c[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (c[1] - a[1]); if (Math.abs(D) < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(a[0], c[0], d[0]) - x0) / step - 1)), i1 = Math.min(nx - 1, Math.ceil((Math.max(a[0], c[0], d[0]) - x0) / step)), j0 = Math.max(0, Math.floor((Math.min(a[1], c[1], d[1]) - y0) / step - 1)), j1 = Math.min(ny - 1, Math.ceil((Math.max(a[1], c[1], d[1]) - y0) / step));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const x = x0 + (i + 0.5) * step + e, y = y0 + (j + 0.5) * step + 1.7 * e, u = ((x - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y - a[1])) / D, w = ((c[0] - a[0]) * (y - a[1]) - (x - a[0]) * (c[1] - a[1])) / D; if (u < 0 || w < 0 || u + w > 1) continue; cells[i * ny + j].push([a[2] + u * (c[2] - a[2]) + w * (d[2] - a[2]), D > 0 ? 1 : -1]); }
  }
  for (const c of cells) c.sort((p, q) => p[0] - q[0]);
  return { cells, nx, ny, x0, y0, step };
}
/** 返回倒扣格子占投影面积的比例、投影面积 mm²、每格第一层料的深度（没有料为 NaN）。gap：小于它的缝不算。 */
export function moldability(man, { step = 0.4, gap = 0.03 } = {}) {
  const c = columns(man, step), floor = new Float64Array(c.cells.length).fill(NaN), at = []; let n = 0;
  c.cells.forEach((q, i) => { if (q.length < 2) return; n++; floor[i] = q[0][0]; let d = 0, end = null, bad = 0; for (const [z, s] of q) { if (d === 0 && end !== null && z - end > gap) bad += z - end; d -= s; if (d === 0) end = z; } if (bad) at.push([c.x0 + (Math.floor(i / c.ny) + 0.5) * step, c.y0 + (i % c.ny + 0.5) * step, bad]); });
  return { ...c, floor, area: n * step * step, undercut: at.length / Math.max(1, n), at };
}
