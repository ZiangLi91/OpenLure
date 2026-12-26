// 一只假饵：参数、材料、质量特性、浮力和静止姿态。长度 mm，质量 g，惯量 g·mm²。
import { hookSpec, ringSpec } from './fittings.js';
import { PAINT } from './paint.js';
import { bodyMesh, lip, lipMesh, meshIntegrals, section, wettedArea, ringPoint } from './shape.js';

// 密度 g/cm³，常见手册值。木材随含水率和批次变化很大，要称重后修正。
export const MATERIALS = {
  abs: { name: 'ABS（中空注塑或打印）', rho: 1.05 }, pla: { name: 'PLA', rho: 1.24 }, resin: { name: '光固化树脂', rho: 1.18 },
  balsa: { name: '轻木（巴尔沙）', rho: 0.16 }, paulownia: { name: '桐木', rho: 0.28 }, cedar: { name: '雪松', rho: 0.38 },
  foam: { name: '硬质发泡聚氨酯', rho: 0.4 }, zinc: { name: '锌合金', rho: 6.6 }, lead: { name: '铅', rho: 11.34 }, tungsten: { name: '钨合金', rho: 17.5 }, steel: { name: '钢', rho: 7.85 }, brass: { name: '黄铜', rho: 8.5 },
};
export const BODY = ['abs', 'pla', 'resin', 'balsa', 'paulownia', 'cedar', 'foam', 'zinc', 'lead', 'tungsten'], HEAVY = ['tungsten', 'lead', 'brass', 'steel'];
const PC = 1.2; // 聚碳酸酯舌板
export const WATER = { fresh: { name: '淡水 20 °C', rho: 998.2, nu: 1.004e-6 }, sea: { name: '海水 20 °C', rho: 1024.8, nu: 1.05e-6 } };
export const AIR = { rho: 1.204, nu: 1.516e-5 }; // 20 °C，101.325 kPa

const base = {
  L: 90, H: 17, W: 12, um: 0.35, nose: 2, tail: 1.6, tailH: 0.25, tailW: 0.3, belly: 0.5, n: 2.2, hollow: true, wall: 1.4, material: 'abs',
  lipL: 14, lipW: 12, lipA: 35, lipT: 1.2, lipU: 0.05,
  eyeX: 0, eyeZ: 0, eyeU: 0, // 拴线环：离饵头的距离（向后为正）、离轴线的高度；eyeU > 0 时改拴在舌板上，数值是离舌板根部的距离
  // 鱼钩：hookN 个钩位；K 是型号（'manual' 为自填重量 M，'none' 不装），R 是开口环型号。lineR 是拴线端的开口环。
  hookN: 2, hook1M: 1.3, hook1X: 32, hook1K: 'manual', hook1R: 'none', hook2M: 1.1, hook2X: 88, hook2K: 'manual', hook2R: 'none', hook3M: 1.1, hook3X: 60, hook3K: 'manual', hook3R: 'none', lineR: 'none',
  coatP: 0, coatC: 0, coatT: 0, // 底漆、色漆、面漆的干膜厚度，µm
  build: 'print', // 外壳结构：print 供打印，inject 供注塑
  ...PAINT,
  w1M: 0, w1X: 35, w1Z: -4, w2M: 0, w2X: 60, w2Z: -4, wMat: 'tungsten',
  ribM: 0, ribX: 45, ribZ: 0, // 外壳内部隔板、仓壁和开槽带来的附加重量（可为负）及其重心，由实体模型算出后写回
  slide: false, sD: 6, sN: 2, sA: 32, sB: 78, sZ: -1, sMat: 'tungsten', sHold: 0.15, sMu: 0.2, // 移动配重：直径、个数、前后止点、磁座吸力 N、摩擦系数
};
const coat = { coatP: 15, coatC: 20, coatT: 50 }, set = (h1, r1, h2 = h1, r2 = r1) => ({ hook1K: h1, hook1R: r1, hook2K: h2, hook2R: r2, ...coat });
export const PRESETS = {
  minnow: { name: '远投米诺（重心转移，慢沉）', p: { ...base, ...set('st46:#6', 'p03:#3'), H: 18, W: 13, tail: 2.2, slide: true, sD: 5.5, sN: 2, sA: 30, sB: 62, sZ: -2.4, wall: 1.2, hook1X: 26, w1M: 0.9, w1X: 17, w1Z: -3.6, w2M: 0.6, w2X: 70, w2Z: -2.9, ribM: 2.23, ribX: 40.2, ribZ: -1 } },
  crank: { name: '深潜小胖子（浮水）', p: { ...base, ...set('st36:#6', 'p03:#2'), pBack: '#2f8f2f', pSide: '#f2d21b', pBelly: '#f0701a', pMark: '#16240f', pPat: 'bars', pSize: 4, pNum: 8, pFin: 'gloss', L: 60, H: 24, W: 17, um: 0.36, nose: 2.2, tail: 1.5, tailH: 0.12, lipL: 26, lipW: 20, lipA: 22, lipT: 1.6, eyeU: 9, hook1M: 1.3, hook1X: 23.5, hook2M: 1.3, hook2X: 58, w1M: 2.6, w1X: 14, w1Z: -5.6, w2M: 1.1, w2X: 32, w2Z: -6.4, wall: 1.5, ribM: 1.66, ribX: 24.8, ribZ: -1.4 } },
  vib: { name: '无舌板颤泳型（VIB）', p: { ...base, ...set('st36:#6', 'p03:#2'), L: 65, H: 22, W: 10, um: 0.33, nose: 1.8, tail: 1.5, belly: 0.52, lipL: 0, eyeX: 17, eyeZ: 9, hook1M: 1.1, hook1X: 24.5, hook2M: 1.1, hook2X: 63, w1M: 2.5, w1X: 16, w1Z: -4, w2M: 2.4, w2X: 33, w2Z: -5.4, wall: 1.3, ribM: 0.94, ribX: 23.5, ribZ: -0.5 } },
  pencil: { name: '水面铅笔', p: { ...base, ...set('st46:#4', 'p03:#3'), pBack: '#f5f3ee', pSide: '#f8f7f3', pBelly: '#ffffff', pPat: 'none', pHeadU: 0.24, pHeadC: '#c4161c', pFin: 'gloss', L: 100, H: 16, W: 15, um: 0.5, nose: 1.8, tail: 1.8, tailH: 0.35, tailW: 0.35, lipL: 0, n: 2, hook1M: 1.3, hook1X: 40, hook2M: 1.3, hook2X: 98, w1M: 3.1, wall: 1.3, w1X: 78, w1Z: -1, ribM: 1.14, ribX: 51.7, ribZ: -1, w2M: 0 } },
  jig: { name: '铁板（铅，30 g 级）', p: { ...base, ...set('none', 'none', 'st56:#4', 'p12:#4'), hookN: 2, L: 80, H: 13, W: 6.5, um: 0.55, nose: 1.8, tail: 1.8, tailH: 0.25, tailW: 0.3, n: 1.7, hollow: false, material: 'lead', lipL: 0, hook1M: 0, hook2M: 1.2, hook2X: 81, ribM: -1.48, ribX: 40.8, ribZ: -0.1 } },
  balsa: { name: '轻木米诺（浮水）', p: { ...base, ...set('st36:#6', 'p03:#2'), pBack: '#5a6b2f', pSide: '#d8cf8a', pBelly: '#f3f1e6', pMark: '#e2b93b', pPat: 'scale', pSize: 2.4, pFin: 'pearl', L: 80, H: 15, W: 11, tailW: 0.35, hollow: false, material: 'balsa', lipL: 14, lipW: 14, lipA: 55, hook1X: 29, hook2X: 78, hook1M: 0.9, hook2M: 0.9, w1M: 1.7, w1X: 20, w1Z: -3.4 } },
};
export const DEFAULTS = PRESETS.minnow.p;

const ballVolume = D => Math.PI * D ** 3 / 6;
const point = (m, r, k = 0) => ({ m, r, I: [[k, 0, 0], [0, k, 0], [0, 0, k]] });
/** 平行轴定理合并各部件，返回总质量、重心、绕重心的惯量。 */
export function combine(parts) {
  const m = parts.reduce((s, q) => s + q.m, 0), c = [0, 1, 2].map(i => parts.reduce((s, q) => s + q.m * q.r[i], 0) / m);
  const I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const q of parts) { const d = q.r.map((v, i) => v - c[i]), d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) I[i][j] += q.I[i][j] + q.m * ((i === j ? d2 : 0) - d[i] * d[j]); }
  return { m, c, I };
}
const solidPart = (mesh, rho) => { // rho g/cm³
  const q = meshIntegrals(mesh), k = rho / 1000, d2 = q.c[0] ** 2 + q.c[1] ** 2 + q.c[2] ** 2;
  return { m: q.V * k, r: q.c, I: q.I.map((row, i) => row.map((v, j) => k * (v - q.V * ((i === j ? d2 : 0) - q.c[i] * q.c[j])))), V: q.V };
};
const negate = q => ({ ...q, m: -q.m, I: q.I.map(r => r.map(v => -v)) });

export function evaluate(input) {
  const p = { ...base, ...input }, errors = [], warnings = [];
  const X = d => p.L / 2 - d;
  const outer = bodyMesh(p), body = solidPart(outer, MATERIALS[p.material].rho), l = lip(p);
  const parts = [{ name: '壳体', ...body }];
  const metal = ['zinc', 'lead', 'tungsten'].includes(p.material), hollow = p.hollow && !metal;
  let inner = null;
  if (hollow) { inner = bodyMesh(p, { inset: p.wall }); if (inner) parts.push({ name: '内腔', ...negate(solidPart(inner, MATERIALS[p.material].rho)) }); else warnings.push('壁厚太大，放不下内腔，按实心计算。'); }
  const cavity = hollow && inner;
  if (p.ribM) parts.push({ name: '内部结构', ...point(p.ribM, [X(p.ribX), 0, p.ribZ], Math.abs(p.ribM) * (p.L / 6) ** 2) });
  let V = body.V; // 排水体积
  // 拴线环装在舌板上时，前后两个 1.5 mm 穿线孔必须都在板内
  const onLip = l && p.eyeU > 0 && l.L >= 4.5, eyeU = onLip ? Math.min(Math.max(p.eyeU, 2.25), l.L - 2.25) : 0;
  if (onLip && eyeU !== p.eyeU) warnings.push(`舌板上的拴线环要离根部 2.3 到 ${(l.L - 2.25).toFixed(1)} mm，已按 ${eyeU.toFixed(1)} mm 计算。`);
  if (l && p.eyeU > 0 && !onLip) warnings.push('舌板太短，放不下穿线孔，拴线环改装在身体上。');
  let wet = null; // 舌板露在身体外的部分，才另外排开水
  if (l) {
    const q = solidPart(lipMesh(l), PC); parts.push({ name: '舌板', ...q }); wet = lipOutside(p, l);
    if (onLip) { const v = Math.PI / 4 * 1.5 ** 2 * l.t; for (const e of [-1.5, 1.5]) {
      const c = l.root.map((o, i) => o + l.dir[i] * (eyeU + e)); parts.push(negate({ name: '穿线孔', ...point(v * PC / 1000, c) }));
      let n = 0; for (let k = 0; k < 40; k++) { const R = 0.75 * Math.sqrt((k + 0.5) / 40), a = k * 2.4, t = (k % 5 - 2) / 5 * l.t; if (!inBody(p, c.map((o, i) => o + l.dir[i] * R * Math.cos(a) + l.normal[i] * t + (i === 1 ? R * Math.sin(a) : 0)))) n++; }
      const x = v * n / 40; if (x > 0 && wet.V - x > 1e-9) wet = { V: wet.V - x, c: wet.c.map((o, i) => (o * wet.V - c[i] * x) / (wet.V - x)) }; // 孔埋在身体里的部分本来就不另外排水
    } }
    V += wet.V;
  }
  // 钩和环：当作挂在身体下缘的质点，也排开自身体积的水
  const eyeR = onLip ? l.root.map((v, i) => v + l.dir[i] * eyeU + l.normal[i] * l.t / 2) : [X(p.eyeX), 0, p.eyeZ];
  const mounts = [1, 2, 3].slice(0, Math.max(0, Math.round(p.hookN))).map(i => ({ d: p[`hook${i}X`], ...hookSpec(p[`hook${i}K`], p[`hook${i}M`]), ring: ringSpec(p[`hook${i}R`]) })).filter(h => h.hm > 0).sort((a, b) => a.d - b.d), names = [[], ['鱼钩'], ['前钩', '后钩'], ['前钩', '中钩', '后钩']][mounts.length];
  const hooks = mounts.map(({ d, ...h }, i) => {
    const name = names[i], m = h.hm + (h.ring?.m || 0);
    const s = d / p.L, tail = s > 0.93, q = section(p, Math.min(1, Math.max(0, s))), size = 9 * Math.cbrt(m);
    return { ...h, name, m, r: tail ? [-p.L / 2 - size * 0.5, 0, 0] : [X(d), 0, -q.bot - size * 0.5], size, eye: tail ? [-p.L / 2, 0, 0] : [X(d), 0, -q.bot] };
  });
  const tangle = []; for (let i = 1; i < hooks.length; i++) { const a = hooks[i - 1], b = hooks[i], gap = Math.hypot(a.eye[0] - b.eye[0], a.eye[2] - b.eye[2]), reach = a.reach + b.reach + (a.ring?.od || 0) + (b.ring?.od || 0); if (reach > gap) tangle.push(`${a.name}和${b.name}可能互相勾住：两个钩位相距 ${gap.toFixed(0)} mm，钩和环伸开合计约 ${reach.toFixed(0)} mm（按重量估算的钩长）。请换小一号或拉开钩位。`); }
  const lineRing = ringSpec(p.lineR); if (lineRing) { parts.push({ name: '拴线环', ...point(lineRing.m, eyeR) }); V += lineRing.m / 7.85 * 1000; }
  const coat = coating(p, outer); if (coat.m > 0) { parts.push({ name: '涂层', m: coat.m, r: coat.r, I: coat.I }); V += coat.V; }
  for (const h of hooks) { parts.push({ name: h.name, ...point(h.m, h.r, h.m * h.size ** 2 / 12) }); V += h.m / 7.85 * 1000; }
  const inside = (r, R) => { const q = section(p, Math.min(1, Math.max(0, 0.5 - r[0] / p.L))), t = cavity ? p.wall : 0.8; return Math.abs(r[0]) < p.L / 2 - R && r[2] + R <= q.top - t + 1e-6 && r[2] - R >= -q.bot + t - 1e-6 && R <= q.half - t + 1e-6; };
  const weights = [];
  for (const [name, m, d, z] of [['固定配重 1', p.w1M, p.w1X, p.w1Z], ['固定配重 2', p.w2M, p.w2X, p.w2Z]]) if (m > 0) {
    const rho = MATERIALS[p.wMat].rho, D = Math.cbrt(6 * m / rho * 1000 / Math.PI), r = [X(d), 0, z];
    weights.push({ name, m, r, D }); parts.push({ name, ...point(m, r, 0.1 * m * D * D) });
    if (!cavity) parts.push(negate({ name: name + '孔', ...point(MATERIALS[p.material].rho * ballVolume(D) / 1000, r, 0.1 * MATERIALS[p.material].rho * ballVolume(D) / 1000 * D * D) }));
    if (!inside(r, D / 2)) warnings.push(`${name}（等效球径 ${D.toFixed(1)} mm）放不进身体，请移动位置或换更重的材料。`);
  }
  let slide = null;
  if (p.slide) {
    const N = Math.round(p.sN), len = N * p.sD, m = N * ballVolume(p.sD) * MATERIALS[p.sMat].rho / 1000;
    const front = X(p.sA) - len / 2, rear = X(p.sB) + len / 2;
    slide = { m, D: p.sD, N, z: p.sZ, x0: front, x1: rear, travel: front - rear, k: 0.1 * m * p.sD ** 2, kt: m * (0.1 * p.sD ** 2 + p.sD ** 2 * (N * N - 1) / 12), hold: p.sHold, mu: p.sMu };
    if (slide.travel <= 0) errors.push('移动配重的行程不够：前后止点之间放不下这些珠子。');
    for (const x of [front, rear]) for (const e of [-1, 1]) if (!inside([x + e * (len - p.sD) / 2, 0, p.sZ], p.sD / 2)) { warnings.push('移动配重的轨道有一段超出内腔，请改小直径、个数或移动止点。'); slide.out = true; break; }
  }
  const fixed = combine(parts);
  if (!(fixed.m > 0)) errors.push('质量必须大于 0。');
  const state = s => { // s = 0 前止点，1 后止点
    if (!slide) return fixed;
    return combine([fixed2part(fixed), { m: slide.m, r: [slide.x0 + (slide.x1 - slide.x0) * s, 0, slide.z], I: [[slide.k, 0, 0], [0, slide.kt, 0], [0, 0, slide.kt]] }]);
  };
  const cb = (() => { const b = meshIntegrals(outer), it = [{ V: b.V, c: b.c }]; if (coat.V) it.push({ V: coat.V, c: coat.r }); if (lineRing) it.push({ V: lineRing.m / 7.85 * 1000, c: eyeR }); if (wet) it.push(wet); for (const h of hooks) it.push({ V: h.m / 7.85 * 1000, c: h.r }); const v = it.reduce((s, q) => s + q.V, 0); return [0, 1, 2].map(i => it.reduce((s, q) => s + q.V * q.c[i], 0) / v); })();
  return { ok: !errors.length, errors, warnings: [...new Set(warnings)], p, outer, inner: cavity ? inner : null, lip: l, hooks, tangle, lineRing, coat, weights, slide, eye: eyeR, onLip, eyeU, lipWet: wet, parts, fixed, front: state(0), rear: state(1), state, V, cb, area: wettedArea(outer) };
}
/** 三层涂料的干膜密度 g/cm³，按常见范围取的假设值；以自己的称重为准。 */
export const COATS = [['coatP', '底漆', 1.4], ['coatC', '色漆', 1.3], ['coatT', '面漆', 1.15]];
/** 涂层：均匀薄膜贴在外表面上，逐三角形积分。 */
function coating(p, mesh) {
  const t = COATS.reduce((s, [k]) => s + p[k], 0) / 1000, sigma = COATS.reduce((s, [k, , rho]) => s + p[k] / 1000 * rho / 1000, 0); if (!(t > 0)) return { m: 0, V: 0, t: 0, A: 0 };
  let A = 0; const c = [0, 0, 0], M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const q of mesh.T) { const [a, b, d] = q.map(i => mesh.P[i]), u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), s = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2, g = a.map((v, i) => (v + b[i] + d[i]) / 3); A += s; for (let i = 0; i < 3; i++) { c[i] += s * g[i]; for (let j = 0; j < 3; j++) M[i][j] += s * g[i] * g[j]; } }
  const r = c.map(v => v / A), C = M.map((q, i) => q.map((v, j) => sigma * (v - A * r[i] * r[j]))), tr = C[0][0] + C[1][1] + C[2][2];
  return { m: sigma * A, V: t * A, t, A, r, I: C.map((q, i) => q.map((v, j) => (i === j ? tr : 0) - v)) };
}
const inBody = (p, P) => { const s = 0.5 - P[0] / p.L; if (!(s > 0 && s < 1)) return false; const q = section(p, s); return Math.abs(P[1] / q.half) ** p.n + Math.abs(P[2] / (P[2] > 0 ? q.top : q.bot)) ** p.n < 1; };
/** 舌板在身体外面的体积和形心：沿板面和厚度取样判断是否在外形内。 */
function lipOutside(p, l) {
  let n = 0, all = 0; const c = [0, 0, 0], N = 120, K = 40;
  for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) for (let k = 0; k < 3; k++) {
    const u = (i + 0.5) / N * l.L, y = ((j + 0.5) / K - 0.5) * l.W, t = (k - 1) / 3 * l.t, a = u - l.L + l.r, b = Math.abs(y) - l.W / 2 + l.r; if (a > 0 && b > 0 && a * a + b * b > l.r * l.r) continue; all++;
    const P = [0, 1, 2].map(e => l.root[e] + l.dir[e] * u + l.normal[e] * t + (e === 1 ? y : 0));
    if (inBody(p, P)) continue;
    n++; for (let e = 0; e < 3; e++) c[e] += P[e];
  }
  return { V: l.area * l.t * n / all, c: n ? c.map(v => v / n) : l.centre.slice() };
}
const fixed2part = f => ({ m: f.m, r: f.c, I: f.I });

/** 身体截面在水平线 z 以下的面积、形心高度和水线宽度。 */
function cutSection(poly, z) {
  let A = 0, S = 0; const ys = [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (a[1] <= z) out.push(a);
    if ((a[1] <= z) !== (b[1] <= z)) { const t = (z - a[1]) / (b[1] - a[1]), y = a[0] + t * (b[0] - a[0]); out.push([y, z]); ys.push(y); }
  }
  for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length], c = a[0] * b[1] - b[0] * a[1]; A += c / 2; S += c * (a[1] + b[1]) / 6; }
  return { A, S, w: ys.length > 1 ? Math.max(...ys) - Math.min(...ys) : 0 };
}
/** 静水中的姿态。浮水时求水线和俯仰角（抬头为正）；下沉时求完全没入水中的俯仰角。不计钓线。 */
export function rest(r, mass, rho) {
  const W = mass.m / 1e6, B = rho * r.V / 1e9 / 1e3 * 1000, net = mass.m - rho * r.V / 1e6; // g
  const under = Math.atan2(r.cb[0] - mass.c[0], r.cb[2] - mass.c[2]); // 重心落到浮心正下方时的俯仰
  if (net >= 0) return { floats: false, net, pitch: under, BG: r.cb[2] - mass.c[2] };
  const N = 160, secs = Array.from({ length: N }, (_, i) => { const q = section(r.p, (i + 0.5) / N); return { x: q.x, poly: Array.from({ length: 40 }, (_, j) => ringPoint(q, r.p.n, j / 40)) }; }), dx = r.p.L / N;
  const hull = meshIntegrals(r.outer), swell = 1 + r.coat.V / hull.V, off = r.coat.V ? r.coat.r.map((v, i) => (v - hull.c[i]) * r.coat.V / (hull.V * swell)) : [0, 0, 0], extra = [...(r.lineRing ? [{ V: r.lineRing.m / 7.85 * 1000, c: r.eye }] : []), ...(r.lipWet ? [r.lipWet] : []), ...r.hooks.map(h => ({ V: h.m / 7.85 * 1000, c: h.r }))];
  const need = mass.m / rho * 1e6;
  const at = (th, d) => { // 水面：x sinθ + z cosθ = d
    const s = Math.sin(th), c = Math.cos(th); let V = 0, mx = 0, mz = 0, Iw = 0, Ay = 0;
    for (const q of secs) { const k = cutSection(q.poly, (d - q.x * s) / c); k.A *= swell; k.S *= swell; V += k.A * dx; mx += k.A * dx * q.x; mz += k.S * dx; Iw += k.w ** 3 / 12 * dx / c; Ay += k.w * dx; }
    mx += V * off[0]; mz += V * off[2]; // 涂层形心和身体形心不重合
    for (const e of extra) if (e.c[0] * s + e.c[2] * c < d) { V += e.V; mx += e.V * e.c[0]; mz += e.V * e.c[2]; }
    return { V, x: mx / V, z: mz / V, Iw, Ay };
  };
  const solve = th => { let a = -r.p.L, b = r.p.L; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (at(th, m).V < need) a = m; else b = m; } return { d: b, ...at(th, b) }; };
  // 恢复力矩（浮心相对重心的水平距离）为零且稳定的角度
  const arm = th => { const q = solve(th); return (q.x - mass.c[0]) * Math.cos(th) - (q.z - mass.c[2]) * Math.sin(th); }; // 大于 0 时浮力在重心前方，抬头
  const found = []; let prev = null;
  for (let i = -44; i <= 44; i++) { const th = i * Math.PI / 90, v = arm(th); if (prev && prev.v > 0 && v <= 0) { let a = prev.th, b = th; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (arm(m) > 0) a = m; else b = m; } found.push((a + b) / 2); } prev = { th, v }; }
  if (!found.length) return { floats: true, net, pitch: under, vertical: true, BG: r.cb[2] - mass.c[2] };
  const pitch = found.sort((a, b) => Math.abs(a - under) - Math.abs(b - under))[0], q = solve(pitch), s = Math.sin(pitch), c = Math.cos(pitch);
  const GM = q.Iw / q.V + ((q.x - mass.c[0]) * s + (q.z - mass.c[2]) * c); // 横稳心高
  return { floats: true, net, pitch, d: q.d, GM, BG: r.cb[2] - mass.c[2] };
}
