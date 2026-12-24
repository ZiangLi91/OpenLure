// 把假饵换算成格子单位，生成体坐标下的固体占比图，并给出刚体运动（拴线、六自由度）。
// 格子坐标与地面坐标同向：x 向前（来流沿 −x），y 向左，z 向上。
import { section } from '../core/shape.js';
import { hookDrag } from '../physics/forces.js';

export const ULAT = 0.06;
/** quality：假饵全长占多少格。air：空气工况（抛投时饵尾朝前）。 */
export function makeSetup(r, { fluid, speed, cells = 56, pitch = 0, yaw = 0, tail = false, free = false, mass = null, sect }) {
  const L = r.p.L / 1000, dx = L / cells, dt = ULAT * dx / speed, nu = fluid.nu * dt / dx ** 2, D = Math.max(r.p.H, r.p.W) / 1000 / dx;
  const lipDown = r.lip ? (r.lip.L * Math.sin(r.p.lipA * Math.PI / 180) + r.p.H / 2) / 1000 / dx : D / 2;
  const tip = r.lip ? Math.hypot(...r.lip.root.map((v, i) => v + r.lip.dir[i] * r.lip.L)) / 1000 / dx : 0, extra = Math.max(0, tip - cells / 2); // 舌板伸出饵头的部分另加上游长度
  const even = v => 8 * Math.ceil(v / 8), lateral = Math.max(D * 4, lipDown * 3.2, cells * 0.95);
  const nx = even(cells * (free ? 2.9 : 2.8) + extra), ny = even(lateral), nz = even(lateral + (free ? cells * 0.5 : 0)); // 拴线后饵会下潜，自由摆动时下方多留半个身长
  const map = solidMap(r, dx * 1000, sect), eye = r.eye.map(v => v / 1000 / dx);
  const s = { nx, ny, nz, dx, dt, tau: 3 * nu + 0.5, U: ULAT, rho: fluid.rho, map, Re: speed * L / fluid.nu, speed, cells, free };
  // 力的换算：F = F_lat · ρ dx⁴/dt²
  s.toN = fluid.rho * dx ** 4 / dt ** 2; s.toNm = s.toN * dx;
  const m = mass || r.front, mu = fluid.rho * dx ** 3; // 1 格子质量对应的 kg
  s.origin = [nx - cells * (free ? 1.05 : 1.0) - extra, (ny - 1) / 2, (nz - 1) / 2 + (free ? cells * 0.2 : 0)]; // 体坐标原点的初始位置
  const H = r.p.H, tips = [[r.p.L / 2, 0, 0], [-r.p.L / 2, 0, 0], [0, 0, H * (1 - r.p.belly)], [0, 0, -H * r.p.belly], [r.p.L * (0.5 - r.p.um), r.p.W / 2, 0], [r.p.L * (0.5 - r.p.um), -r.p.W / 2, 0]]; if (r.lip) for (const y of [-1, 1]) tips.push(r.lip.root.map((v, i) => v + r.lip.dir[i] * r.lip.L + (i === 1 ? y * r.lip.W / 2 : 0)));
  s.tips = tips.map(t => t.map(v => v / 1000 / dx)); // 用来检查有没有碰到边界
  s.body = { m: m.m / 1000 / mu, c: m.c.map(v => v / 1000 / dx), I: m.I.map(a => a.map(v => v * 1e-9 / mu / dx ** 2)), V: r.V / 1e9 / dx ** 3, cb: r.cb.map(v => v / 1000 / dx), eye, g: 9.80665 * dt * dt / dx };
  s.hooks = hookDrag(r).map(h => ({ r: h.r.map(v => v / dx), k: 0.5 * h.A / dx ** 2 })); // 鱼钩比网格细，按集中阻力加到自由摆动里
  s.q0 = eulerQuat((tail ? Math.PI : 0) + yaw, pitch, 0);
  return s;
}
export function eulerQuat(yaw, pitch, roll) { const a = yaw / 2, b = -pitch / 2, c = roll / 2, [cy, sy, cp, sp, cr, sr] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; return [cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy]; }

/** 反弹面比固体格点靠外约 0.6 格（由雷诺数 100 的圆球阻力标定，见 docs/validation.md），所以身体先向内收这么多。
 *  舌板只收 0.4 格，再收会薄到漏流。 */
export const SKIN = 0.6;
const LIP_SKIN = 0.4;
/** 体坐标下的固体占比（每格 5³ 个采样点，格宽的方框平均），步长半格。
 *  舌板比网格薄时会漏流，所以有效厚度至少取 2.2 格；收缩后仍有 1.4 格。 */
export function solidMap(r, dx, sect = section) {
  const p = r.p, l = r.lip, h = dx / 2, k0 = SKIN * dx, k1 = LIP_SKIN * dx, lt = l ? Math.max(l.t, 2.2 * dx) - 2 * k1 : 0;
  const lo = [-p.L / 2, -p.W / 2, -p.H * p.belly], hi = [p.L / 2, p.W / 2, p.H * (1 - p.belly)];
  if (l) for (const u of [0, l.L]) for (let i = 0; i < 3; i++) { const v = l.root[i] + l.dir[i] * u, e = i === 1 ? l.W / 2 : lt; lo[i] = Math.min(lo[i], v - e); hi[i] = Math.max(hi[i], v + e); }
  const n = [], o = []; for (let i = 0; i < 3; i++) { const a = Math.floor((lo[i] - 1.5 * dx) / h), b = Math.ceil((hi[i] + 1.5 * dx) / h); o.push(a * h); n.push(b - a + 1); }
  // 先在 0.1 dx·k 的细点阵上判断内外，再做方框平均。细点阵步长 = dx/4，方框含 5 点（端点半权）
  const f = dx / 4, fn = n.map(v => 2 * (v - 1) + 5), inside = new Uint8Array(fn[0] * fn[1] * fn[2]);
  for (let i = 0; i < fn[0]; i++) {
    const x = o[0] + (i - 2) * f, s = 0.5 - x / p.L, q = s > 0 && s < 1 ? sect(p, s) : null;
    for (let j = 0; j < fn[1]; j++) for (let k = 0; k < fn[2]; k++) {
      const y = o[1] + (j - 2) * f, z = o[2] + (k - 2) * f; let c = false;
      if (q && q.half > k0 && Math.abs(x) < p.L / 2 - k0) c = Math.abs(y / (q.half - k0)) ** p.n + Math.abs(z / ((z > 0 ? q.top : q.bot) - k0)) ** p.n < 1;
      if (!c && l) { const d = [x - l.root[0], y, z - l.root[2]], u = d[0] * l.dir[0] + d[2] * l.dir[2], t = d[0] * l.normal[0] + d[2] * l.normal[2]; if (u > 0 && u < l.L - k1 && Math.abs(t) < lt / 2 && Math.abs(y) < l.W / 2 - k1) { const a = u - (l.L - k1 - l.r), b = Math.abs(y) - (l.W / 2 - k1 - l.r); c = !(a > 0 && b > 0 && a * a + b * b > l.r * l.r); } }
      if (c) inside[i + fn[0] * (j + fn[1] * k)] = 1;
    }
  }
  const blur = (src, ax) => { const st = [1, fn[0], fn[0] * fn[1]][ax], out = new Float32Array(src.length), w = [0.125, 0.25, 0.25, 0.25, 0.125]; for (let k = 0; k < fn[2]; k++) for (let j = 0; j < fn[1]; j++) for (let i = 0; i < fn[0]; i++) { const c = [i, j, k][ax]; if (c < 2 || c >= fn[ax] - 2) continue; const id = i + fn[0] * (j + fn[1] * k); let s = 0; for (let e = -2; e <= 2; e++) s += w[e + 2] * src[id + e * st]; out[id] = s; } return out; };
  const b = blur(blur(blur(inside, 0), 1), 2), eps = new Float32Array(n[0] * n[1] * n[2]); let V = 0; const c = [0, 0, 0];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) { const v = b[2 * i + 2 + fn[0] * (2 * j + 2 + fn[1] * (2 * k + 2))]; eps[i + n[0] * (j + n[1] * k)] = v; V += v; c[0] += v * i; c[1] += v * j; c[2] += v * k; }
  // 单位换成格：步长 0.5
  // painted：写进求解器的固体体积、形心矩和二阶矩，用来扣除内部流体的惯性。先插值再截断，与 paint 相同；每个半格再分 2³ 点，代表任意对齐位置的平均
  let Vs = 0; const m1 = [0, 0, 0], m2 = [0, 0, 0], up = n[0] * n[1];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const t = i + n[0] * j + up * k, e = [eps[t], eps[t + 1], eps[t + n[0]], eps[t + n[0] + 1], eps[t + up], eps[t + up + 1], eps[t + up + n[0]], eps[t + up + n[0] + 1]]; if (Math.max(...e) <= 0.5) continue;
    for (let s = 0; s < 8; s++) {
      const q = [s & 1, s >> 1 & 1, s >> 2].map(b => 0.25 + 0.5 * b); let v = 0; for (let g = 0; g < 8; g++) v += e[g] * (g & 1 ? q[0] : 1 - q[0]) * (g & 2 ? q[1] : 1 - q[1]) * (g & 4 ? q[2] : 1 - q[2]);
      const w = 2 * v - 1; if (w > 0) { Vs += w; [i, j, k].forEach((g, a) => { const x = o[a] / dx + (g + q[a]) * 0.5; m1[a] += w * x; m2[a] += w * x * x; }); }
    }
  }
  const painted = { V: Vs / 64, m1: m1.map(v => v / 64), m2: m2.map(v => v / 64) };
  // 四周 1.5 格都是固体的点记为 2，求解器据此给饵身深处加阻尼
  let core = Uint8Array.from(eps, v => v > 0.9999 ? 1 : 0);
  for (const [st, len] of [[1, n[0]], [n[0], n[1]], [up, n[2]]]) { const s = core.slice(); for (let t = 0; t < s.length; t++) { if (!core[t]) continue; const at = Math.floor(t / st) % len; for (let e = -3; e <= 3; e++) if (at + e < 0 || at + e >= len || !core[t + e * st]) { s[t] = 0; break; } } core = s; }
  for (let t = 0; t < eps.length; t++) if (core[t]) eps[t] = 2;
  return { eps, n, o: o.map(v => v / dx), h: 0.5, painted, volume: V / 8, centre: c.map((v, i) => o[i] / dx + v / V * 0.5), radius: Math.max(...lo.map((v, i) => Math.hypot(v, hi[i]))) / dx };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function rot(q) { const [w, x, y, z] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]; }
const mv = (R, v) => [0, 1, 2].map(i => R[3 * i] * v[0] + R[3 * i + 1] * v[1] + R[3 * i + 2] * v[2]), mtv = (R, v) => [0, 1, 2].map(i => R[i] * v[0] + R[3 + i] * v[1] + R[6 + i] * v[2]);
function solve3(M, b) { const d = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); const D = d(...M), col = j => M.map((r, i) => r.map((v, k) => k === j ? b[i] : v)); return [0, 1, 2].map(j => d(...col(j)) / D); }

/** 刚体（格子单位）。位置是重心，速度为地面坐标，角速度为体坐标。
 *  浸没单元内的流体随物体一起运动，它的惯性要从测得的力里扣除；再加虚拟质量保证密度接近水时显式耦合稳定。 */
export class Body {
  constructor(s) {
    this.s = s; const b = s.body; this.q = s.q0.slice(); const R = rot(this.q);
    this.c = s.origin.map((v, i) => v + mv(R, b.c)[i]); this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.a = [0, 0, 0]; this.al = [0, 0, 0];
    const e = mv(R, b.eye.map((v, i) => v - b.c[i])); this.eye0 = this.c.map((v, i) => v + e[i]);
    this.Lead = s.cells * 0.9; this.anchor = this.eye0.map((v, i) => v + (i === 0 ? this.Lead : 0)); this.k = b.m * 0.02 ** 2; this.kc = 2 * 0.15 * b.m * 0.02; this.T = 0;
    this.mv = 1.5 * s.map.volume; const I = b.I, tr = b.V / 5 * (s.cells / 2) ** 2; // 虚拟转动惯量：同体积椭球的量级
    this.Iv = [0.045 * tr, 1.5 * tr, 1.5 * tr];
    const f = s.map.painted, d = [0, 1, 2].map(i => f.m2[i] - 2 * b.c[i] * f.m1[i] + b.c[i] ** 2 * f.V); this.Vi = f.V; this.d = f.m1.map((v, i) => v / f.V - b.c[i]); // d：内部流体形心相对重心
    this.If = [d[1] + d[2], d[0] + d[2], d[0] + d[1]];
    this.M = I.map((r, i) => r.map((v, j) => v + (i === j ? this.Iv[i] : 0)));
  }
  /** F：流体力 3 + 关于重心的力矩 3（地面坐标）。 */
  step(F) {
    const { s, k } = this, b = s.body, R = rot(this.q), e = mv(R, b.eye.map((v, i) => v - b.c[i])), wW = mv(R, this.w), ve = this.v.map((v, i) => v + cross(wW, e)[i]);
    const d = this.anchor.map((v, i) => v - this.c[i] - e[i]), len = Math.hypot(...d), u = d.map(v => v / len), rate = -(u[0] * ve[0] + u[1] * ve[1] + u[2] * ve[2]);
    this.T = Math.max(0, k * (len - this.Lead) + this.kc * rate) * (len > this.Lead ? 1 : 0); this.dir = u;
    const T = u.map(v => v * this.T), Tq = cross(e, T), rb = mv(R, b.cb.map((v, i) => v - b.c[i])), B = b.V * b.g, Bq = cross(rb, [0, 0, B]);
    F = [...F];
    for (const h of s.hooks) { const o = mv(R, h.r.map((v, i) => v - b.c[i])), c = cross(wW, o), vr = this.v.map((v, i) => v + c[i] + (i ? 0 : s.U)), k = -h.k * Math.hypot(...vr), D = vr.map(v => v * k), m = cross(o, D); for (let i = 0; i < 3; i++) { F[i] += D[i]; F[3 + i] += m[i]; } }
    const f = [0, 1, 2].map(i => F[i] + T[i]); f[2] += B - b.m * b.g;
    // 内部流体随物体运动，测得的力里含有它的惯性：平动、绕形心偏移的耦合、转动
    const dl = this.d, ex = cross(this.al, dl), cc = cross(this.w, cross(this.w, dl)), off = mv(R, ex.map((v, i) => v + cc[i])), am = mtv(R, this.a), tc = cross(dl, am), gi = cross(this.w, this.w.map((v, i) => v * this.If[i]));
    const a = f.map((v, i) => (v + this.Vi * off[i] + (this.Vi + this.mv) * this.a[i]) / (b.m + this.mv));
    const tq = mtv(R, [0, 1, 2].map(i => F[3 + i] + Tq[i] + Bq[i])), Iw = b.I.map(r => r[0] * this.w[0] + r[1] * this.w[1] + r[2] * this.w[2]), gy = cross(this.w, Iw);
    const al = solve3(this.M, tq.map((v, i) => v - gy[i] + gi[i] + this.Vi * tc[i] + (this.If[i] + this.Iv[i]) * this.al[i]));
    this.a = a; this.al = al; this.v = this.v.map((v, i) => v + a[i]); this.w = this.w.map((v, i) => v + al[i]); this.c = this.c.map((v, i) => v + this.v[i]);
    const [w, x, y, z] = this.q, [p, q, r] = this.w.map(v => v / 2), n = [w - x * p - y * q - z * r, x + w * p + y * r - z * q, y + w * q - x * r + z * p, z + w * r + x * q - y * p], l = Math.hypot(...n); this.q = n.map(v => v / l);
  }
  /** 把固体占比图转到当前姿态，写进求解器的包围盒。 */
  paint(S, nx, ny, nz) {
    const m = this.s.map, R = rot(this.q), b = this.s.body, o = mv(R, b.c).map((v, i) => this.c[i] - v); // 体坐标原点
    const ex = [Infinity, Infinity, Infinity], fx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) { const v = mv(R, [0, 1, 2].map(k => m.o[k] + ((i >> k) & 1) * (m.n[k] - 1) * m.h)); for (let k = 0; k < 3; k++) { ex[k] = Math.min(ex[k], v[k] + o[k]); fx[k] = Math.max(fx[k], v[k] + o[k]); } }
    const lim = [nx, ny, nz], lo = ex.map(v => Math.max(1, Math.floor(v))), hi = fx.map((v, k) => Math.min(lim[k] - 1, Math.ceil(v) + 1)), [w, h, d] = hi.map((v, k) => v - lo[k]);
    if (!(w > 0 && h > 0 && d > 0)) throw new Error('物体离开了计算区域');
    const E = !S.buf || S.buf.length < w * h * d ? (S.buf = new Float32Array(w * h * d * 1.3 | 0)) : S.buf, [n0, n1] = m.n, e = m.eps;
    let q = 0;
    for (let z = lo[2]; z < hi[2]; z++) for (let y = lo[1]; y < hi[1]; y++) for (let x = lo[0]; x < hi[0]; x++) {
      const X = x - o[0], Y = y - o[1], Z = z - o[2], a = (R[0] * X + R[3] * Y + R[6] * Z - m.o[0]) * 2, bb = (R[1] * X + R[4] * Y + R[7] * Z - m.o[1]) * 2, c = (R[2] * X + R[5] * Y + R[8] * Z - m.o[2]) * 2;
      const i = Math.floor(a), j = Math.floor(bb), k = Math.floor(c); let v = 0;
      if (i >= 0 && j >= 0 && k >= 0 && i < n0 - 1 && j < n1 - 1 && k < m.n[2] - 1) { const fa = a - i, fb = bb - j, fc = c - k, t = i + n0 * (j + n1 * k), up = n0 * n1; v = (1 - fc) * ((1 - fb) * (e[t] * (1 - fa) + e[t + 1] * fa) + fb * (e[t + n0] * (1 - fa) + e[t + n0 + 1] * fa)) + fc * ((1 - fb) * (e[t + up] * (1 - fa) + e[t + up + 1] * fa) + fb * (e[t + up + n0] * (1 - fa) + e[t + up + n0 + 1] * fa)); }
      E[q++] = Math.max(0, Math.min(1, 2 * v - 1)) + Math.max(0, v - 1); // 过半才算固体，再线性过渡，运动时受力连续
    }
    Object.assign(S, { eps: E, bx0: lo[0], bx1: hi[0], by0: lo[1], by1: hi[1], bz0: lo[2], bz1: hi[2], c: this.c, vel: [...this.v, ...mv(R, this.w)] });
  }
}
