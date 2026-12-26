// 作用在假饵上的流体力（除附加质量外），体坐标，SI。空气和水用同一套公式，只换密度和黏度。
// 依据：细长体横流理论 Allen & Perkins 1951（NACA TR 1048）、Jorgensen 1973（NASA TN D-6996）；
//       尾端升力 Jones 1946（NACA TR 835）；阻力系数 Hoerner 1965《Fluid-Dynamic Drag》；小展弦比平板 Polhamus 1966（NASA TN D-3767）。
import { section } from '../core/shape.js';
import { interp } from './panel.js';

export const G = 9.80665;
/** 有限长圆柱与无限长圆柱的横流阻力之比（长径比，η）。 */
const ETA = [[1, 0.53], [2, 0.57], [5, 0.62], [10, 0.68], [20, 0.76], [40, 0.82]];
/** 椭圆截面横流阻力系数，t 是迎风宽度与顺流厚度之比。层流分离（截面雷诺数低于约 2×10⁵）。 */
export const ellipseCd = t => 1 / (1 / (0.015 * (1 + 1 / t) + 1.1 * t) ** 3 + 1 / 1.98 ** 3) ** (1 / 3); // Hoerner 3-11；宽板极限 1.98
/** 平板摩擦系数：层流 Blasius 与 Prandtl–Schlichting 过渡式（转捩雷诺数 5×10⁵）取大者。 */
export function skinFriction(Re) { const r = Math.max(Re, 100), lam = 1.328 / Math.sqrt(r); return Math.max(lam, r > 3e5 ? 0.455 / Math.log10(r) ** 2.58 - 1700 / r : 0); }
/** 小展弦比平板的法向力系数，a 是流向与板面的夹角（0 到 π/2）。 */
export function plateCN(a, AR) {
  const s = Math.sin(a), c = Math.cos(a), kp = 2 * Math.PI * AR / (2 + Math.sqrt(AR * AR + 4)), att = kp * s * c + Math.PI * s * s;
  const sep = plateCd90(AR) / 1.98 / (0.222 + 0.283 / Math.max(s, 1e-3)); // 完全分离（Hoerner 的二维板公式按有限展弦比折减）
  return att * sep / Math.max(1e-9, (att ** 4 + sep ** 4) ** 0.25);
}
export const plateCd90 = AR => interp([[1, 1.17], [2, 1.19], [5, 1.2], [10, 1.23], [20, 1.48], [40, 1.98]], Math.max(AR, 1 / AR)); // Hoerner 3-16 图
/** 压力中心离前缘的距离（占弦长）：贴附时 1/4，垂直来流时 1/2。 */
export const plateXcp = a => 0.25 + 0.25 * (2 * a / Math.PI);

export function hydroModel(r, N = 24) {
  const p = r.p, L = p.L / 1000, strips = [];
  let aMax = 0;
  for (let i = 0; i < N; i++) {
    const q = section(p, (i + 0.5) / N), h = (q.top + q.bot) / 1000, b = 2 * q.half / 1000;
    strips.push({ x: q.x / 1000, z: (q.top - q.bot) / 2000, h, b, dx: L / N, cy: ellipseCd(h / b), cz: ellipseCd(b / h) });
    aMax = Math.max(aMax, Math.PI / 4 * h * b);
  }
  const d = Math.sqrt(4 * aMax / Math.PI), eta = interp(ETA, L / d);
  const tail = section(p, 1), base = Math.PI * (tail.top + tail.bot) / 2 * tail.half / 1e6;
  const form = 1 + 1.5 * (d / L) ** 1.5 + 7 * (d / L) ** 3; // Hoerner 6-28，流线旋成体
  const hooks = hookDrag(r);
  let lip = null;
  if (r.lip) { const l = r.lip; lip = { c: l.centre.map(v => v / 1000), n: l.normal, d: l.dir, A: l.area / 1e6, L: l.L / 1000, W: l.W / 1000, AR: l.AR }; }
  // 后体分离：势流的横向力只积分到 x0，x0/L = 0.378 + 0.527·x1/L，x1 是截面积收缩最快处（Hopkins 1951，USAF DATCOM 4.2.1.1）。
  // 附加质量里已含全长的 Munk 力矩，所以把 x0 以后本不存在的恢复力扣掉，每段按截面虚拟质量的减少量计。
  const at = i => { const q = section(p, i / 200); return { x: q.x / 1000, z: (q.top - q.bot) / 2000, h: (q.top + q.bot) / 1000, b: 2 * q.half / 1000 }; };
  let i1 = 0, fall = 0; for (let i = Math.ceil(p.um * 200); i < 200; i++) { const a = at(i), b = at(i + 1), k = a.h * a.b - b.h * b.b; if (k > fall) { fall = k; i1 = i + 0.5; } }
  const x0 = Math.min(1, 0.378 + 0.527 * i1 / 200), aft = [], M = 8;
  for (let i = 0; i < M; i++) { const u = x0 + (1 - x0) * i / M, w = x0 + (1 - x0) * (i + 1) / M, a = at(u * 200), b = at(w * 200); aft.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y2: Math.max(0, a.h ** 2 - b.h ** 2), z2: Math.max(0, a.b ** 2 - b.b ** 2) }); }
  aft.push({ x: -L / 2, z: (tail.top - tail.bot) / 2000, y2: ((tail.top + tail.bot) / 1000) ** 2, z2: (2 * tail.half / 1000) ** 2 });
  return { aft, x0, L, d, eta, strips, S: r.area / 1e6, base, form, hooks, lip, aMax };
}
/** 鱼钩阻力：作用点（m）和 Cd·A（m²），Cd 取圆柱的 1.1。 */
export const hookDrag = r => r.hooks.map(h => ({ r: h.eye.map((v, i) => (0.5 * v + 0.5 * h.r[i]) / 1000), A: 1.1 * (hookArea(h.hm, h.kind) + ringArea(h.ring)) }));
/** 三本钩的迎流面积 m²（钢丝长乘直径），由重量估算：V = π/4·dw²·l。
 *  l = 120·dw（1.3 g 的钩约合线径 1.2 mm）和一半的投影比例都是估计值，不是测量值。 */
const hookArea = (m, kind) => { const n = kind === 'single' ? 45 : 120, V = m / 7.85e6, dw = Math.cbrt(4 * V / (n * Math.PI)); return n * dw * dw * 0.5; }; // 单钩只有一根钩条，长径比按 45 估计
/** 开口环：双圈钢丝，环面方向不定，迎流面积按正对时的一半估计。 */
const ringArea = q => q ? 0.5 * Math.PI * (q.od - q.wire) * 2 * q.wire / 1e6 : 0;

/** 各部件相对流体的速度产生的力和关于原点的力矩。v、w：体坐标中的平动（相对流体）和转动速度。
 *  shed：尾涡引起的舌板压力中心横向偏移（占板宽），由 dynamics.js 的振子给出。out 长 6。 */
export function fluidForces(m, v, w, rho, nu, out, shed = 0, info = null) {
  out.fill(0);
  const add = (x, y, z, fx, fy, fz) => { out[0] += fx; out[1] += fy; out[2] += fz; out[3] += y * fz - z * fy; out[4] += z * fx - x * fz; out[5] += x * fy - y * fx; };
  const U = Math.hypot(v[0], v[1], v[2]), q = 0.5 * rho;
  // 轴向：摩擦加形状阻力，尾端截平处的底部阻力 0.12（Hoerner，亚声速钝尾）
  const Cf = skinFriction(U * m.L / nu), ax = -q * v[0] * Math.abs(v[0]) * (Cf * m.form * m.S + 0.12 * m.base);
  add(0, 0, 0, ax, 0, 0);
  // 横流：每段按当地速度算，含转动
  for (const s of m.strips) {
    const vy = v[1] + w[2] * s.x - w[0] * s.z, vz = v[2] - w[1] * s.x, c = Math.hypot(vy, vz), k = -q * m.eta * s.dx * c;
    add(s.x, 0, s.z, 0, k * s.cy * s.h * vy, k * s.cz * s.b * vz);
    // 绕纵轴转动时上下缘受到的横流阻力：dF = ½ρ·Cd·|ωr|ωr 沿半高积分
    const R = Math.max(s.h, s.b) / 2, fl = Math.abs(s.h - s.b) / Math.max(s.h, s.b);
    out[3] -= q * 1.98 * fl * Math.abs(w[0]) * w[0] * R ** 4 / 2 * s.dx;
  }
  // 后体脱涡的横向力（Jones 1946 小展弦比翼理论，NACA TR 835，用到分离后的各截面）：只在尾端处于下游时存在
  if (v[0] > 0) for (const t of m.aft) { const vy = v[1] + w[2] * t.x - w[0] * t.z, vz = v[2] - w[1] * t.x, k = -rho * Math.PI / 4 * v[0]; add(t.x, 0, t.z, 0, k * t.y2 * vy, k * t.z2 * vz); }
  for (const h of m.hooks) { const x = v[0] + w[1] * h.r[2] - w[2] * h.r[1], y = v[1] + w[2] * h.r[0] - w[0] * h.r[2], z = v[2] + w[0] * h.r[1] - w[1] * h.r[0], k = -q * h.A * Math.hypot(x, y, z); add(...h.r, k * x, k * y, k * z); }
  if (m.lip) {
    const l = m.lip, c = l.c, x = v[0] + w[1] * c[2] - w[2] * c[1], y = v[1] + w[2] * c[0] - w[0] * c[2], z = v[2] + w[0] * c[1] - w[1] * c[0], V = Math.hypot(x, y, z);
    const wn = w[0] * l.d[0] + w[2] * l.d[2], md = -q * plateCd90(l.AR) * Math.abs(wn) * wn * l.L * l.W ** 4 / 32; out[3] += md * l.d[0]; out[5] += md * l.d[2]; // 绕板自身纵轴转动的阻尼，与平动无关
    if (V > 1e-9) {
      const vn = x * l.n[0] + z * l.n[2], vt = x * l.d[0] + z * l.d[2], a = Math.asin(Math.min(1, Math.abs(vn) / V)), CN = plateCN(a, l.AR), F = -q * l.A * CN * V * V * Math.sign(vn);
      const inplane = Math.hypot(vt, y) || 1, e = 0.5 - plateXcp(a), eL = e * l.L * vt / inplane, eW = e * l.W * y / inplane + shed * l.W; // 压力中心移向迎流的一边
      add(c[0] + l.d[0] * eL, eW, c[2] + l.d[2] * eL, F * l.n[0], 0, F * l.n[2]);
      // 板面摩擦（两面）
      const kf = -q * 2 * l.A * skinFriction(V * l.L / nu) * V; add(...c, kf * vt * l.d[0], kf * y, kf * vt * l.d[2]);
      if (info) { info.lipF = F; info.lipA = a; info.CN = CN; }
    }
  }
  return out;
}
