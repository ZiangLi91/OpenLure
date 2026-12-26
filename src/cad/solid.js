// 可制造的实体：对开外壳（配重仓、滑道、吊环槽、定位销、舌板槽）、舌板、模具。用 manifold 做布尔运算，保证水密。单位 mm。
import { MATERIALS } from '../core/lure.js';
import { bodyMesh, lipMesh, meshIntegrals, section } from '../core/shape.js';

let M = null;
export const setManifold = m => { M = m; };
export const kernel = () => M;
export const solid = ({ P, T }) => { const m = new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(P.flat()), triVerts: Uint32Array.from(T.flat()) }); m.merge(); const s = new M.Manifold(m); if (s.status() !== 'NoError') throw new Error(`实体无效：${s.status()}`); return s; };

/** 对开外壳。build = 'print'：两半都是平底，定位用同一根销插两边的孔，分模面朝下就能打印。
 *  build = 'inject'：改成薄筋结构，销做在左半上，保证沿开模方向没有倒扣（见 moldable.js 的检查）。fit：装配间隙，单边 mm。 */
export function buildParts(r, { pinD = 2, ring = true, fit = 0.15, build = r.p.build } = {}) {
  const FIT = fit, inject = build === 'inject' && !!r.inner, p = r.p, { Manifold } = M, fine = { nu: 90, nt: 72 }, outer = solid(bodyMesh(p, fine)), notes = ring ? clashes(r, fit) : [];
  const ball = (D, at) => Manifold.sphere(D / 2, 32).translate(at), rodY = (D, x, z) => Manifold.cylinder(p.W * 2, D / 2, D / 2, 28, true).rotate([90, 0, 0]).translate([x, 0, z]);
  const rodX = (D, x0, x1, z) => Manifold.cylinder(Math.abs(x1 - x0), D / 2, D / 2, 32).rotate([0, 90, 0]).translate([Math.min(x0, x1), 0, z]);
  const add = [], cut = [], keep = []; // 依次：加料、挖空、最后再补的柱子
  const cavity = r.inner ? solid(bodyMesh(p, { ...fine, inset: p.wall })) : null, tr = Math.max(0.7, 0.6 * p.wall); // 筋厚为壁厚的 60%，避免缩痕
  // 注塑用的筋：垂直于 x 或 z 的薄板，从分模面到外壳逐渐加厚，单边拔模 0.5°
  const plate = (axis, at, a, b, y0 = 0, t = tr) => { const B = p.W, e = t / 2 + B * Math.tan(0.5 * Math.PI / 180), half = s => Manifold.hull([[y0, t / 2], [B, e]].flatMap(([y, h]) => [-1, 1].flatMap(k => [a, b].map(v => axis ? [v, s * (y0 ? y : y || -0.01), at + k * h] : [at + k * h, s * (y0 ? y : y || -0.01), v])))); return half(1).add(half(-1)); };
  const post = (D, x, z) => { const B = p.W, e = B * Math.tan(0.5 * Math.PI / 180), q = Manifold.cylinder(B, D / 2, D / 2 + e, 28), one = q.rotate([-90, 0, 0]); return one.add(q.rotate([90, 0, 0])).translate([x, 0, z]); };
  if (inject) injectFeatures(); else {
  for (const w of r.weights) { add.push(ball(w.D + 2.4, w.r)); cut.push(ball(w.D + 2 * FIT, w.r)); }
  if (r.slide) { const s = r.slide, half = s.N * s.D / 2; add.push(rodX(s.D + 2.4, s.x0 + half + 1.2, s.x1 - half - 1.2, s.z)); cut.push(rodX(s.D + 2 * FIT, s.x0 + half + FIT, s.x1 - half - FIT, s.z)); }
  // 八字环（线径 1 mm，外径 5.5 mm）：埋进壳里，柱子穿过内圈承力
  const rib = x => add.push(Manifold.cube([1.6, p.W * 2, p.H * 2], true).translate([x, 0, 0])); // 隔板，把配重仓连到壳壁
  for (const w of r.weights) rib(w.r[0]);
  if (r.slide) for (const x of [r.slide.x0, r.slide.x1]) rib(x);
  if (ring) for (const [x, z, dir, deep, thin] of ringSeats(r)) {
    if (thin) notes.push(`${dir[0] < 0 ? '饵尾' : dir[0] > 0 ? '饵头' : '腹部'}太薄，吊环槽两侧壁厚不足 0.8 mm，请加宽或加高。`);
    const c = [x - dir[0] * deep, 0, z - dir[1] * deep];
    add.push(rodY(8.4, c[0], c[2])); cut.push(Manifold.cylinder(1.3, 2.95, 2.95, 28, true).rotate([90, 0, 0]).translate(c));
    const a = Math.atan2(dir[1], dir[0]) * 180 / Math.PI; cut.push(Manifold.cube([deep + 3, 1.3, 2.4], true).rotate([0, -a, 0]).translate([c[0] + dir[0] * (deep + 3) / 2, 0, c[2] + dir[1] * (deep + 3) / 2])); keep.push(rodY(2.2, c[0], c[2]));
  }
  }
  function injectFeatures() {
    for (const w of r.weights) { const R = w.D / 2 + FIT, [x, , z] = w.r; for (const k of [-1, 1]) add.push(plate(0, x + k * (R + tr / 2), z - R - tr, z + R + tr), plate(1, z + k * (R + tr / 2), x - R - tr, x + R + tr)); add.push(plate(0, x, z - R, z + R), plate(1, z, x - R, x + R)); cut.push(ball(2 * R, w.r)); }
    if (r.slide) { const s = r.slide, half = s.N * s.D / 2, R = s.D / 2 + FIT, a = s.x1 - half - FIT, b = s.x0 + half + FIT; for (const k of [-1, 0, 1]) add.push(plate(1, s.z + k * (R + tr / 2), a - tr, b + tr)); for (const x of [a - tr / 2, b + tr / 2]) add.push(plate(0, x, s.z - R - tr, s.z + R + tr)); cut.push(rodX(2 * R, a, b, s.z)); }
    if (ring) for (const [x, z, dir, deep, thin] of ringSeats(r)) {
      if (thin) notes.push(`${dir[0] < 0 ? '饵尾' : dir[0] > 0 ? '饵头' : '腹部'}太薄，吊环槽两侧壁厚不足 0.8 mm，请加宽或加高。`);
      const c = [x - dir[0] * deep, 0, z - dir[1] * deep], a = Math.atan2(dir[1], dir[0]) * 180 / Math.PI;
      add.push(post(5.9 + 2 * tr, c[0], c[2])); cut.push(rodY(5.9, c[0], c[2]).intersect(cavity.add(Manifold.cylinder(1.3, 2.95, 2.95, 28, true).rotate([90, 0, 0]).translate(c))));
      cut.push(Manifold.cube([deep + 3, 1.3, 2.4], true).rotate([0, -a, 0]).translate([c[0] + dir[0] * (deep + 3) / 2, 0, c[2] + dir[1] * (deep + 3) / 2]));
      keep.push(post(2.2, c[0], c[2]), plate(0, c[0], c[2] - 3.1, c[2] + 3.1, 0.65), plate(1, c[2], c[0] - 3.1, c[0] + 3.1, 0.65));
    }
  }
  if (r.lip) { const l = r.lip; add.push(solid(lipMesh({ ...l, t: l.t + 2.4, W: Math.min(l.W, p.W) }))); cut.push(solid(lipMesh({ ...l, t: l.t + 0.1, W: l.W + 0.1 }))); }
  // 定位销：沿中缝找离其他结构足够远的位置
  const pins = []; const busy = [...r.weights.map(w => [w.r[0], w.r[2], w.D / 2 + 1.2]), ...(ring ? ringSeats(r).map(([x, z, d, e]) => [x - e * d[0], z - e * d[1], 4.2]) : [])], sl = r.slide;
  for (let i = 1; i < 60 && pins.length < 6; i++) for (const side of [0.5, -0.5]) {
    const x = p.L * (0.5 - i / 60), q = section(p, i / 60), z = side > 0 ? q.top * side : q.bot * side, R = pinD / 2 + 1.1;
    if (q.half < 3 || (side > 0 ? q.top : q.bot) * 0.5 < R + 0.4) continue;
    if (busy.some(b => Math.hypot(b[0] - x, b[1] - z) < b[2] + R) || pins.some(b => Math.hypot(b[0] - x, b[1] - z) < p.L * 0.22)) continue;
    if (sl && Math.abs(z - sl.z) < sl.D / 2 + 1.2 + R && x > sl.x1 - sl.N * sl.D / 2 - 2 - R && x < sl.x0 + sl.N * sl.D / 2 + 2 + R) continue;
    if (r.lip && x > r.lip.root[0] - 6 && z < 0 || Math.abs(x) > p.L / 2 - Math.max(5, p.L * 0.06)) continue;
    pins.push([x, z]);
  }
  if (!inject) for (const [x, z] of pins) add.push(rodY(pinD + 2.2, x, z));
  if (pins.length < 2) notes.push('只放得下不到两个定位销，合模时要用夹具对准。');
  let body = outer;
  if (r.inner) body = outer.subtract(cavity).add(Manifold.union(add).intersect(outer));
  if (cut.length) body = body.subtract(Manifold.union(cut));
  if (keep.length) body = body.add(Manifold.union(keep).intersect(outer));
  let [left, right] = body.splitByPlane([0, 1, 0], 0);
  const hole = 2.4 + FIT;
  if (inject) for (const [x, z] of pins) { // 左半：实心销；右半：掏空的套筒
    const sleeve = post(pinD + 2 * FIT + 2 * tr, x, z).intersect(outer).trimByPlane([0, -1, 0], 0), bore = rodY(pinD + 2 * FIT, x, z).intersect(cavity).trimByPlane([0, -1, 0], -0.01);
    left = left.add(post(pinD, x, z).intersect(outer).trimByPlane([0, 1, 0], 0)).add(Manifold.cylinder(1.8, pinD / 2, pinD / 2 - 0.15, 28).rotate([90, 0, 0]).translate([x, 0.05, z])); right = right.add(sleeve).subtract(bore.add(Manifold.cylinder(2.2, pinD / 2 + FIT, pinD / 2 + FIT, 28).rotate([90, 0, 0]).translate([x, 0.05, z])));
  } else for (const [x, z] of pins) { // 两半都是盲孔，用直径 pinD 的短棒或耗材对准
    const D = pinD + 2 * FIT, depth = Math.min(hole, section(p, 0.5 - x / p.L).half - 1); if (depth > 0.8) { const h = rodY(D, x, z).trimByPlane([0, 1, 0], -depth).trimByPlane([0, -1, 0], -depth); left = left.subtract(h); right = right.subtract(h); }
  }
  const parts = { left, right };
  if (r.lip) { // 拴线环在舌板上时，前后各一个穿线孔
    const l = r.lip, hole = d => Manifold.cylinder(20, 0.75, 0.75, 20, true).rotate([0, p.lipA, 0]).translate(l.root.map((v, i) => v + l.dir[i] * (r.eyeU + d)));
    parts.lip = solid(lipMesh(l)); if (r.onLip) parts.lip = parts.lip.subtract(hole(-1.5)).subtract(hole(1.5));
  }
  return { parts, notes, inject, outer, volume: left.volume() + right.volume(), pins, pinD, rib_t: tr, rib: rib0(r, [left, right]) };
}
/** 实体外壳与设计页简化外壳（外形减内腔、减配重孔）的重量差和差值的重心。 */
function rib0(r, halves) {
  const P = [], T = []; for (const h of halves) { const g = h.getMesh(), o = P.length; for (let i = 0; i < g.vertProperties.length; i += g.numProp) P.push([...g.vertProperties.slice(i, i + 3)]); for (let i = 0; i < g.triVerts.length; i += 3) T.push([...g.triVerts.slice(i, i + 3)].map(v => v + o)); }
  const q = meshIntegrals({ P, T }), k = MATERIALS[r.p.material].rho / 1000, plan = r.parts.filter(a => a.name === '壳体' || a.name === '内腔' || /^固定配重.*孔$/.test(a.name)), m0 = plan.reduce((s, a) => s + a.m, 0), m = q.V * k - m0;
  const c = i => Math.abs(m) < 0.02 ? 0 : (q.V * k * q.c[i] - plan.reduce((s, a) => s + a.m * a.r[i], 0)) / m; return { m, x: r.p.L / 2 - c(0), z: c(2), total: q.V * k };
}
/** 吊环座：[x, z, 朝外方向, 埋入深度, 是否太薄]。深度从 3.4 mm 起，头尾太尖时往里挪到放得下的位置。 */
export function ringSeats(r) {
  const p = r.p, out = [], q = section(p, Math.min(1, Math.max(0, p.eyeX / p.L)));
  const seat = (x, z, dir) => {
    let d = 3.4; const room = d => { const c = section(p, Math.min(1, Math.max(0, 0.5 - (x - dir[0] * d) / p.L))); return c.half > 1.9 && (dir[1] || Math.min(c.top, c.bot) > 3.8); };
    if (dir[0]) while (d < 16 && !room(d)) d += 0.2;
    const rim = section(p, Math.min(1, Math.max(0, 0.5 - (x - dir[0] * 2) / p.L)));
    out.push([x, z, dir, d, rim.half < 1.45 || !room(d)]);
  };
  if (r.onLip); else if (p.eyeX > 0 && p.eyeZ > 0) seat(p.L / 2 - p.eyeX, q.top, [0, 1]); else seat(p.L / 2, 0, [1, 0]);
  for (const h of r.hooks) if (h.eye[0] <= -p.L / 2 + 1e-6) seat(-p.L / 2, 0, [-1, 0]); else seat(h.eye[0], h.eye[2], [0, -1]);
  return out;
}
/** 内部零件互相占位：吊环座、固定配重、配重轨道两两比较（侧视图上的距离，毫米）。 */
export function clashes(r, fit = 0.15) {
  const out = [], sl = r.slide, half = sl ? sl.N * sl.D / 2 + fit : 0, ws = r.weights.map(w => ({ name: w.name, x: w.r[0], z: w.r[2], R: w.D / 2 + fit })), hooks = r.hooks.slice(), seats = ringSeats(r).map(([x, z, d, e], i, a) => ({ name: a.length > hooks.length ? (i ? `${hooks[i - 1].name}吊环` : '拴线环') : `${hooks[i].name}吊环`, x: x - d[0] * e, z: z - d[1] * e, R: 2.95 }));
  const track = sl && (q => { const x = Math.min(Math.max(q.x, sl.x1 - half), sl.x0 + half), z = Math.min(Math.max(q.z, sl.z - sl.D / 2 - fit), sl.z + sl.D / 2 + fit); return Math.hypot(q.x - x, q.z - z) - q.R; });
  const all = [...seats, ...ws]; for (let i = 0; i < all.length; i++) { for (let j = i + 1; j < all.length; j++) { const d = Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z) - all[i].R - all[j].R; if (d < 0.4) out.push(`${all[i].name}和${all[j].name}${d < 0 ? `重叠 ${(-d).toFixed(1)} mm` : '之间的壁不足 0.4 mm'}，装不下，请错开。`); } if (track && track(all[i]) < 0.4) out.push(`${all[i].name}和移动配重轨道${track(all[i]) < 0 ? `重叠 ${(-track(all[i])).toFixed(1)} mm` : '之间的壁不足 0.4 mm'}，请错开。`); }
  return out;
}
/** 两半模具：长方体挖去外形，饵尾开浇口，四角定位锥。shrink 为线收缩率。 */
export function buildMold(r, { margin = 10, shrink = 0.006, gate = 6 } = {}) {
  const { Manifold } = M, p = r.p, body = solid(bodyMesh(p, { nu: 90, nt: 72 })).scale(1 + shrink), k = 1 + shrink, H = p.H * k + 2 * margin, L = p.L * k + 2 * margin, zc = p.H * k * (0.5 - p.belly), half = p.W * k / 2 + margin * 0.8;
  const sprue = Manifold.cylinder(margin + p.L * 0.06, gate / 2 * 1.6, gate / 2 * 0.6, 28).rotate([0, 90, 0]).translate([-L / 2, 0, 0]);
  const vent = Manifold.cylinder(margin + 2, 0.5, 0.5, 16).rotate([0, 90, 0]).translate([L / 2 - margin - 1, 0, 0]);
  const cav = body.add(sprue).add(vent), out = {};
  for (const sg of [1, -1]) {
    let m = Manifold.cube([L, half, H], true).translate([0, sg * half / 2, zc]).subtract(cav);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { const at = [x * (L / 2 - margin * 0.45), 0, zc + z * (H / 2 - margin * 0.45)], male = sg > 0, c = Manifold.cylinder(3 + (male ? 0 : 0.3), 2 + (male ? 0 : 0.15), 1.4 + (male ? 0 : 0.15), 28).rotate([90, 0, 0]).translate(at); m = male ? m.add(c) : m.subtract(c); }
    out[sg > 0 ? 'moldA' : 'moldB'] = m;
  }
  return out;
}
/** 二进制 STL。 */
export function stl(man, name = 'OpenLure') {
  const g = man.getMesh(), n = g.triVerts.length / 3, b = new ArrayBuffer(84 + 50 * n), d = new DataView(b), k = g.numProp, v = g.vertProperties;
  for (let i = 0; i < Math.min(80, name.length); i++) d.setUint8(i, name.charCodeAt(i) & 127);
  d.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const q = [0, 1, 2].map(j => { const a = g.triVerts[3 * t + j] * k; return [v[a], v[a + 1], v[a + 2]]; }), a = q[1].map((x, i) => x - q[0][i]), c = q[2].map((x, i) => x - q[0][i]), m = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], l = Math.hypot(...m) || 1, o = 84 + 50 * t;
    m.forEach((x, i) => d.setFloat32(o + 4 * i, x / l, true)); q.flat().forEach((x, i) => d.setFloat32(o + 12 + 4 * i, x, true));
  }
  return new Uint8Array(b);
}
