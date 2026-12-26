// 外形。体坐标：x 向前（饵头为正），y 向左，z 向上，原点在全长中点。单位 mm。
export const LIMITS = {
  L: [20, 250], H: [4, 90], W: [2, 60], um: [0.15, 0.7], nose: [1.2, 4], tail: [1.1, 4], tailH: [0.03, 0.9], tailW: [0.03, 0.9],
  belly: [0.2, 0.8], n: [1.4, 5], wall: [0.6, 6], lipL: [0, 60], lipW: [2, 60], lipA: [0, 90], lipT: [0.5, 3], lipU: [0, 0.3],
};
/** 高度分布，s = 从饵头算起的相对位置 0–1。头部是超椭圆，尾部是幂函数，在最高处斜率连续。 */
const taper = (s, um, p, q, t) => s <= um ? Math.sqrt(Math.max(0, 1 - ((um - s) / um) ** p)) : t + (1 - t) * (1 - ((s - um) / (1 - um)) ** q);

export function section(p, s) {
  const h = p.H * taper(s, p.um, p.nose, p.tail, p.tailH), w = p.W / 2 * taper(s, p.um, p.nose, p.tail, p.tailW);
  return { x: p.L * (0.5 - s), top: h * (1 - p.belly), bot: h * p.belly, half: w };
}
/** 截面轮廓上的点：上下两半各是一段超椭圆，t 从 0 到 1 绕一圈，从左侧（+y）开始向上。 */
export function ringPoint(sec, n, t) {
  const a = 2 * Math.PI * t, c = Math.cos(a), s = Math.sin(a), k = 2 / n;
  const f = v => Math.sign(v) * Math.abs(v) ** k;
  return [sec.half * f(c), (s >= 0 ? sec.top : sec.bot) * f(s)];
}
/** 在曲率大的头尾两端加密。 */
export const spacing = N => Array.from({ length: N + 1 }, (_, i) => (1 - Math.cos(Math.PI * i / N)) / 2);

/** 外表面三角网格（封闭、法线朝外）。inset > 0 时给出内腔表面，按截面向内收缩壁厚。 */
export function bodyMesh(p, { nu = 64, nt = 48, inset = 0 } = {}) {
  const P = [], T = [];
  const secs = [];
  let range = [0, 1];
  if (inset > 0) {
    const ok = s => { const q = section(p, s); return Math.min(q.top, q.bot, q.half) > inset * 1.15; };
    const st = Array.from({ length: 801 }, (_, i) => i / 800).filter(s => ok(s) && s * p.L > inset && (1 - s) * p.L > inset);
    if (st.length < 20) return null;
    range = [st[0], st[st.length - 1]];
  }
  for (const c of spacing(nu)) {
    const s = range[0] + (range[1] - range[0]) * c, q = section(p, s);
    if (inset > 0) { q.top -= inset; q.bot -= inset; q.half -= inset; }
    secs.push(q);
  }
  const e = 1e-9;
  const start = secs[0].half > e || secs[0].top > e ? 0 : 1;
  P.push([secs[0].x, 0, (secs[0].top - secs[0].bot) / 2]);
  const rows = secs.slice(start);
  for (const q of rows) for (let j = 0; j < nt; j++) { const [y, z] = ringPoint(q, p.n, j / nt); P.push([q.x, y, z]); }
  const last = secs[secs.length - 1], end = P.length;
  P.push([last.x, 0, (last.top - last.bot) / 2]);
  const id = (i, j) => 1 + i * nt + (j % nt);
  for (let j = 0; j < nt; j++) {
    T.push([0, id(0, j), id(0, j + 1)]);
    for (let i = 0; i < rows.length - 1; i++) { const a = id(i, j), b = id(i, j + 1), c = id(i + 1, j), d = id(i + 1, j + 1); T.push([a, c, b], [b, c, d]); }
    T.push([id(rows.length - 1, j), end, id(rows.length - 1, j + 1)]);
  }
  return { P, T };
}

/** 舌板：矩形，前端带圆角。angle 是舌板与身体轴线的夹角：0 度平行身体向前伸，90 度垂直向下。 */
export function lip(p) {
  if (!(p.lipL > 0)) return null;
  const q = section(p, p.lipU), a = p.lipA * Math.PI / 180;
  const dir = [Math.cos(a), 0, -Math.sin(a)], normal = [Math.sin(a), 0, Math.cos(a)]; // normal 指向舌板上表面
  const root = [q.x, 0, -q.bot * 0.75];
  const r = Math.min(p.lipW / 2, p.lipL) * 0.6, area = p.lipL * p.lipW - (2 - Math.PI / 2) * r * r;
  const centre = root.map((v, i) => v + dir[i] * p.lipL * 0.5);
  return { root, dir, normal, centre, r, area, L: p.lipL, W: p.lipW, t: p.lipT, AR: p.lipW * p.lipW / area };
}
/** 舌板平面轮廓：u 沿舌板长度（根部为 0），v 为宽度方向。 */
export function lipOutline(l, N = 10) {
  const pts = [[0, l.W / 2]], r = l.r;
  for (const sg of [1, -1]) for (let i = 0; i <= N; i++) { const a = (sg > 0 ? N - i : i) / N * Math.PI / 2; pts.push([l.L - r + r * Math.cos(a), sg * (l.W / 2 - r + r * Math.sin(a))]); }
  pts.push([0, -l.W / 2]);
  return pts;
}
export function lipMesh(l) {
  const o = lipOutline(l), P = [], T = [], n = o.length;
  for (const k of [0.5, -0.5]) for (const [u, v] of o) P.push([0, 1, 2].map(i => l.root[i] + l.dir[i] * u + (i === 1 ? v : 0) + l.normal[i] * l.t * k));
  for (let i = 1; i < n - 1; i++) { T.push([0, i + 1, i], [n, n + i, n + i + 1]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; T.push([i, j, n + i], [j, n + j, n + i]); }
  if (meshIntegrals({ P, T }).V < 0) for (const t of T) t.reverse();
  return { P, T };
}

/** 封闭网格的体积、形心和（密度为 1 时）绕原点的惯量，由散度定理得到，对多面体是精确的。 */
export function meshIntegrals({ P, T }) {
  let V = 0; const c = [0, 0, 0], m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const [i, j, k] of T) {
    const a = P[i], b = P[j], d = P[k];
    const v = (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    V += v;
    for (let x = 0; x < 3; x++) {
      const s = a[x] + b[x] + d[x]; c[x] += v * s / 4;
      for (let y = 0; y < 3; y++) m[x][y] += v / 20 * (a[x] * a[y] + b[x] * b[y] + d[x] * d[y] + s * (a[y] + b[y] + d[y]));
    }
  }
  const tr = m[0][0] + m[1][1] + m[2][2];
  return { V, c: c.map(v => v / V), I: m.map((r, x) => r.map((v, y) => (x === y ? tr : 0) - v)) };
}
export function wettedArea({ P, T }) {
  let A = 0;
  for (const [i, j, k] of T) { const a = P[i], b = P[j], c = P[k], u = b.map((v, q) => v - a[q]), w = c.map((v, q) => v - a[q]); A += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }
  return A;
}
