// 注塑模具方案：一模左右壳配对，侧浇口，一次分型。镶件由实体布尔运算得到；尺寸 mm，开模方向 z，分型面 z = 0，型腔在上（z > 0）。
import { section } from '../core/shape.js';
import { buildParts, kernel, ringSeats } from './solid.js';
import { moldability } from './moldable.js';

/** 塑料和工艺参数。ABS 数值的出处见“依据和误差”页。 */
export const ABS = { rho: 1.05, shrink: 0.005, melt: 240, mold: 60, eject: 85, alpha: 0.13, pressure: 35, vent: 0.04 };
export const MOLD = { pairs: 1, shrinkP: 0.5, cool: 8, ejector: 3, margin: 20, other: 12 };
/** 一维平板冷却时间 s：t = s²/(π²α)·ln(4/π·(Tm−Tw)/(Te−Tw))，s 壁厚 mm，α mm²/s。 */
export const coolingTime = (s, m = ABS) => s * s / (Math.PI ** 2 * m.alpha) * Math.log(4 / Math.PI * (m.melt - m.mold) / (m.eject - m.mold));
const up = (v, q = 5) => Math.ceil(v / q - 1e-9) * q;

export function buildInjectionMold(r, opt = {}) {
  const o = { ...MOLD, ...opt }, { Manifold } = kernel(), p = r.p, k = 1 + o.shrinkP / 100;
  if (!r.inner) throw new Error('注塑方案只适用于中空的塑料外壳。实心木、发泡和金属饵请用浇注模。');
  const b = buildParts(r, { build: 'inject' }), notes = [...b.notes], shells = b.outer.splitByPlane([0, 1, 0], 0);
  // 每半壳翻成分模面朝下、外表面朝上。左半 (x, −z, y)，右半 (x, z, −y)：两半的饵腹都朝向中间的流道
  const lay = (m, left) => m.rotate([left ? 90 : -90, 0, 0]).scale(k), half = { left: [lay(b.parts.left, true), lay(shells[0], true)], right: [lay(b.parts.right, false), lay(shells[1], false)] };
  const check = { left: moldability(half.left[0]), right: moldability(half.right[0]) };
  // 浇口放在饵腹最宽处附近，避开吊环槽和舌板
  const busy = [...ringSeats(r).filter(q => q[2][1] < 0).map(q => [q[0], 6]), ...(r.lip ? [[r.lip.root[0] + 2, 8]] : [])];
  let gx = null; for (let d = 0; d < 0.4 && gx === null; d += 0.01) for (const s of [p.um + d, p.um - d]) { const x = p.L * (0.5 - s); if (s > 0.15 && s < 0.85 && busy.every(q => Math.abs(q[0] - x) > q[1])) { gx = x; break; } }
  if (gx === null) { gx = p.L * (0.5 - p.um); notes.push('饵腹没有足够的空位放浇口，图中浇口与吊环槽靠得很近，需要人工调整。'); }
  const bot = p.H * p.belly * k, top = p.H * (1 - p.belly) * k, edge = section(p, 0.5 - gx / p.L).bot * k, deep = p.W / 2 * k, L = p.L * k;
  const vol = (half.left[0].volume() + half.right[0].volume()) * o.pairs, est = vol * ABS.rho / 1000 / (2 * o.pairs), D = +Math.min(8, Math.max(4, 1.2 * Math.cbrt(est * 2 * L / 2 / 100))).toFixed(1); // 分流道直径，经验式
  const gap = D / 2 + 5, gateT = +(0.6 * p.wall).toFixed(2), gateW = Math.max(1.5, +(p.wall * 1.6).toFixed(1)), land = 1.2, end = gap + bot - edge - land, /* 分流道端头到塑件边缘留出浇口长度 */ row = 2 * (gap + bot + top) + 24, P = o.pairs > 1 ? L / 2 + 14 + Math.abs(gx * k) : 0;
  const sites = o.pairs === 1 ? [[0, 0]] : o.pairs === 2 ? [[-P, 0], [P, 0]] : [[-P, -row / 2], [P, -row / 2], [-P, row / 2], [P, row / 2]];
  const at = sites.flatMap(([x, y], i) => [{ side: 'left', site: i, x: x - gx * k, y: y - gap - bot, gate: [x, y], s: -1 }, { side: 'right', site: i, x: x - gx * k, y: y + gap + bot, gate: [x, y], s: 1 }]);
  const put = (m, q) => m.translate([q.x, q.y, 0]), parts = at.map(q => put(half[q.side][0], q)), outers = at.map(q => put(half[q.side][1], q));
  // 镶件外形
  const x0 = Math.min(...at.map(q => q.x)) - L / 2, x1 = Math.max(...at.map(q => q.x)) + L / 2, yy = Math.max(...at.map(q => Math.abs(q.y))) + top, half2 = Math.max(-x0, x1) + o.margin, bx = up(2 * half2), by = up(2 * (yy + o.margin));
  const cz = deep + 2 * o.cool, hA = up(cz + 1.5 * o.cool), hB = up(3.5 * o.cool + 10), czB = -2 * o.cool; // 水道中心离型腔面 2 倍直径
  const cyl = (d, a, c, d2 = d) => { const v = c.map((q, i) => q - a[i]), h = Math.hypot(...v), m = Manifold.cylinder(h, d / 2, d2 / 2, 32); return (Math.abs(v[2]) > 0.5 * h ? (v[2] > 0 ? m : m.rotate([180, 0, 0])) : Math.abs(v[0]) > 0.5 * h ? m.rotate([0, v[0] > 0 ? 90 : -90, 0]) : m.rotate([v[1] > 0 ? -90 : 90, 0, 0])).translate(a); };
  const ball = (x, y) => Manifold.sphere(D / 2, 32).translate([x, y, 0]);
  // 主流道、分流道、浇口
  const runs = []; if (o.pairs === 4) runs.push([[0, -row / 2, 0], [0, row / 2, 0]]); if (o.pairs > 1) for (const y of new Set(sites.map(s => s[1]))) runs.push([[-P, y, 0], [P, y, 0]]);
  for (const [x, y] of sites) runs.push([[x, y - end + D / 2, 0], [x, y + end - D / 2, 0]]);
  const spr = { d0: 3.5, d1: +(3.5 + 2 * hA * Math.tan(1.5 * Math.PI / 180)).toFixed(1) }, sprue = cyl(spr.d1, [0, 0, 0], [0, 0, hA + 1], spr.d0), slug = cyl(D, [0, 0, 0], [0, 0, -1.5 * D]);
  const runner = Manifold.union([...runs.flatMap(([a, c]) => [cyl(D, a, c), ball(a[0], a[1]), ball(c[0], c[1])]), sprue, slug]);
  const gates = at.map(q => { const y0 = q.gate[1] + q.s * (end - D / 4), y1 = q.y - q.s * (edge - 0.35); return Manifold.cube([gateW, Math.abs(y1 - y0), gateT]).translate([q.gate[0] - gateW / 2, Math.min(y0, y1), 0]); });
  // 冷却水道：定模对正每排件；动模偏向外侧，给顶针让位。都沿 x 直通
  const lanes = [...new Set(at.map(q => +(q.y - q.s * (bot - top) / 2).toFixed(3)))], nl = Math.max(1, Math.round((bot + top) / (4.5 * o.cool))), spread = i => (i - (nl - 1) / 2) * (bot + top) / nl;
  const coolA = lanes.flatMap(y => Array.from({ length: nl }, (_, i) => y + spread(i))), coolB = lanes.flatMap(y => { if (nl > 1) return Array.from({ length: nl }, (_, i) => y + spread(i)); const q = at.find(a => Math.abs(a.y - a.s * (bot - top) / 2 - y) < 0.01); return [y + q.s * Math.max(0.35 * (bot + top), o.cool / 2 + 3.5 + o.ejector / 2)]; });
  // 顶针：在内腔底面上找平坦处，避开筋、水道，彼此尽量分散
  const pins = []; const rad = o.ejector / 2;
  for (const q of at.slice(0, 2)) {
    const c = check[q.side], cand = [], n = Math.ceil(rad / c.step), z = (i, j) => i < 0 || j < 0 || i >= c.nx || j >= c.ny ? NaN : c.floor[i * c.ny + j], lane = coolB.map(v => v - q.y);
    for (let i = 0; i < c.nx; i += 2) for (let j = 0; j < c.ny; j++) { const x = c.x0 + (i + 0.5) * c.step, y = c.y0 + (j + 0.5) * c.step; if (lane.some(v => Math.abs(v - y) < o.cool / 2 + 3 + rad)) continue; let lo = 1e9, hi = -1e9, ok = true; for (let a = -n; a <= n && ok; a++) for (let e = -n; e <= n; e++) if (Math.hypot(a, e) <= n) { const v = z(i + a, j + e); if (!Number.isFinite(v)) { ok = false; break; } lo = Math.min(lo, v); hi = Math.max(hi, v); } if (ok && hi - lo < 1.2 && lo > 0.5) cand.push([x, y, hi]); }
    const pick = []; while (cand.length && pick.length < Math.max(3, Math.min(6, Math.round(L / 18)))) { let best = null, far = -1; for (const v of cand) { const d = pick.length ? Math.min(...pick.map(w => Math.hypot(w[0] - v[0], w[1] - v[1]))) : Math.abs(v[0]); if (d > far) { far = d; best = v; } } if (pick.length && far < 2 * o.ejector) break; pick.push(best); }
    if (pick.length < 3) notes.push(`${q.side === 'left' ? '左' : '右'}壳内只找到 ${pick.length} 个合适的顶针位置，需要加顶针凸台、改用更细的顶针或推板顶出。`);
    for (const w of at.filter(v => v.side === q.side)) for (const [x, y, zz] of pick) pins.push({ x: w.x + x, y: w.y + y, z: zz, side: q.side });
  }
  const bore = Manifold.union([...pins.map(q => cyl(o.ejector, [q.x, q.y, -hB - 1], [q.x, q.y, q.z + 0.3])), cyl(Math.min(D, 6), [0, 0, -hB - 1], [0, 0, 0])]);
  // 排气：饵头、饵尾和饵背，浅槽接到通向镶件外的深槽
  const vents = []; const box = (xa, ya, xb, yb, h) => vents.push(Manifold.cube([Math.abs(xb - xa), Math.abs(yb - ya), h]).translate([Math.min(xa, xb), Math.min(ya, yb), 0]));
  for (const q of at) { const gy = q.y + q.s * (top + 4), hx = bx / 2 + 1; box(q.x < 0 && o.pairs > 1 ? -hx : q.x - L / 2 - 4, gy, q.x < 0 || o.pairs === 1 ? q.x + L / 2 + 4 : hx, gy + q.s * 2, 0.5); if (o.pairs === 1) box(-hx, gy, hx, gy + q.s * 2, 0.5); else if (q.x > 0) box(q.x - L / 2 - 4, gy, hx, gy + q.s * 2, 0.5);
    for (const s of [0.12, 0.5, 0.85]) { const x = q.x + (0.5 - s) * L, e = [-1, 0, 1].map(d => section(p, Math.min(0.99, Math.max(0.01, s + d * 2.6 / L))).top * k).concat(p.um > s - 2.6 / L && p.um < s + 2.6 / L ? section(p, p.um).top * k : []), y = q.y + q.s * (Math.min(...e) - 0.2), far = q.y + q.s * (Math.max(...e) + 1.3); /* 槽宽范围内轮廓最高处再往外 1.3 才变深 */ box(x - 2.5, y, x + 2.5, far, ABS.vent); box(x - 2.5, far, x + 2.5, gy + q.s * 0.5, 0.5); }
    for (const e of [-1, 1]) { const x = q.x + e * (L / 2 - 0.2); box(x, q.y - 2.5, x + e * 1.5, q.y + 2.5, ABS.vent); box(x + e * 1.5, q.y - 2.5, x + e * 3.5, gy, 0.5); } }
  const wA = Manifold.union(coolA.map(y => cyl(o.cool, [-bx, y, cz], [bx, y, cz]))), wB = Manifold.union(coolB.map(y => cyl(o.cool, [-bx, y, czB], [bx, y, czB])));
  const allParts = Manifold.union(parts), allOuter = Manifold.union(outers), feed = Manifold.union([runner, ...gates]);
  const A0 = Manifold.cube([bx, by, hA]).translate([-bx / 2, -by / 2, 0]).subtract(allOuter).subtract(feed), B0 = Manifold.cube([bx, by, hB]).translate([-bx / 2, -by / 2, -hB]).add(allOuter.subtract(allParts)).subtract(allParts).subtract(runner);
  const cavity = A0.subtract(Manifold.union(vents)).subtract(wA), core = Manifold.union(B0.subtract(wB).subtract(bore).decompose().filter(m => m.volume() > 1)); // 去掉布尔运算留下的碎屑
  // 数字：投影面积按实体投影，锁模力 = 面积 × 型腔压力 × 1.15
  const areaP = allParts.project().area(), areaR = feed.project().area(), thick = Math.max(p.wall, b.rib_t), mass = vol * ABS.rho / 1000 / k ** 3, scrap = feed.volume() * ABS.rho / 1000, cool = coolingTime(thick);
  const clamp = (areaP + Math.max(0, areaR)) * ABS.pressure * 1.15 / 1000;
  const uc = Math.max(check.left.undercut, check.right.undercut); if (uc > 0.002) notes.push(`有 ${(uc * 100).toFixed(1)}% 的投影面积存在倒扣，需要改结构或加滑块。`);
  if (p.wall < 1.14) notes.push(`壁厚 ${p.wall} mm，低于 ABS 注塑常用的 1.14 mm 下限，远端可能打不满。`); if (p.wall > 3.56) notes.push('壁厚超过 ABS 常用上限 3.56 mm，容易缩水。');
  const gapOf = c => c.length > 1 ? Math.min(...c.flatMap((a, i) => c.slice(i + 1).map(e => Math.abs(a - e)))) : Infinity, spacing = Number.isFinite(gapOf(coolB)) ? gapOf(coolB) : 0;
  for (const [n, c, hole] of [['定模', coolA, spr.d1], ['动模', coolB, Math.min(D, 6)]]) { if (gapOf(c) < o.cool + 3) notes.push(`${n}相邻水道之间的钢料不足 3 mm，会漏水或开裂。请减小水道直径。`); if (c.some(y => Math.abs(y) < (o.cool + hole) / 2 + 3)) notes.push(`${n}水道离中心的主流道或拉料杆孔不足 3 mm，会打穿。请减小水道直径。`); }
  const cutX = o.pairs === 1 ? 0 : P, slice = m => m.rotate([0, -90, 0]).slice(cutX).toPolygons().map(q => q.map(([a, y]) => [y, -a])), plan = (m, z) => m.slice(z).toPolygons().map(q => q.map(v => [...v]));
  const fix = m => slice(m); // 截面坐标：(y, z)
  // 局部放大：一对型腔附近
  const cs = m => m.rotate([0, -90, 0]).slice(cutX), yc = sites.at(-1)[1], win = gap + bot + top + 5, zlo = -10, zhi = deep + 6, { CrossSection } = kernel(), frame = CrossSection.square([zhi - zlo, 2 * win]).translate([-zhi, yc - win]), clip = m => cs(m).intersect(frame).toPolygons().map(q => q.map(([a, y]) => [y - yc, -a]));
  const views = { detail: { A: clip(cavity), B: clip(core), P: clip(allParts), R: clip(feed), win, zlo, zhi }, cavity: plan(cavity, 0.02), core: plan(core, 0.02), sectionA: fix(cavity), sectionB: fix(core), sectionP: fix(allParts), sectionR: fix(feed) };
  const inside = Object.fromEntries(['left', 'right'].map(s => [s, { open: plan(half[s][0].scale(1 / k), 0.05), outline: half[s][1].scale(1 / k).project().toPolygons().map(q => q.map(v => [...v])), deep: plan(half[s][0].scale(1 / k), Math.min(1.2, p.W / 4)) }]));
  return { solids: { cavity, core, left: parts[0], right: parts[1], feed }, A0, B0, allParts, feed, notes, views, inside,
    data: { pairs: o.pairs, shrink: o.shrinkP, box: [bx, by, hA, hB], sites, at: at.map(({ side, x, y, s, gate }) => ({ side, x, y, s, gate })), runner: { D, runs, sprue: spr, slug: 1.5 * D }, gate: { t: gateT, w: gateW, x: gx, land, y0: end }, cool: { d: o.cool, A: coolA, B: coolB, zA: cz, zB: czB, spacing }, pins, ejector: o.ejector, wall: p.wall, rib: b.rib_t, L, H: bot + top, deep, area: areaP, areaR, mass, scrap, shot: mass + scrap, coolT: cool, cycle: cool + o.other, other: o.other, clamp, undercut: uc, cutX, vent: ABS.vent, seats: ringSeats(r), dowels: b.pins, dowelD: b.pinD } };
}
