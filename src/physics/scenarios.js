// 三种试验：抛投飞行、静水下沉、拖曳水槽；以及钓线在水中的形状和泳层。
import { AIR } from '../core/lure.js';
import { angles, applyForce, Lure, pointState, quat, X } from './dynamics.js';
import { G, skinFriction } from './forces.js';

// 钓线：密度 g/cm³，弹性模量 GPa（编织线按 PE 纤维并折减空隙）
export const LINES = { pe: { name: 'PE 编织线', rho: 0.97, E: 40 }, nylon: { name: '尼龙线', rho: 1.14, E: 2.5 }, fluoro: { name: '碳氟线', rho: 1.78, E: 3 } };
/** 细长圆柱的轴向摩擦系数（按圆周面积）。取常数 0.015，是假设值：没有找到钓线的直接测量。 */
export const LINE_CT = 0.015;
export const CAST = { speed: 28, angle: 40, height: 2.2, radius: 2.6, line: 'pe', lineD: 0.165, spool: 0.02, wobble: 5, vary: 0 };

/** 抛投。出手时饵头朝后（被线拉着），饵尾朝前。 */
export function cast(r, added, opt = {}) {
  const o = { ...CAST, ...opt }, line = LINES[o.line], d = o.lineD / 1000, mu = line.rho * 1000 * Math.PI / 4 * d * d, th = o.angle * Math.PI / 180;
  const eye = r.eye.map(v => v / 1000), sim = new Lure(r, AIR, added), aCast = o.speed ** 2 / o.radius;
  // 挥杆时向心加速度把配重甩向饵尾；磁座吸不住就转移
  const rear = !!r.slide && r.slide.m / 1000 * aCast > r.slide.hold, need = r.slide ? r.slide.m / 1000 * aCast : 0;
  let tension = 0;
  sim.external = (y, R, f) => {
    const e = pointState(y, R, eye), V = Math.hypot(...e.v), out = Math.hypot(e.p[0], e.p[2] - o.height);
    const pay = Math.max(0, out > 0.01 ? (e.p[0] * e.v[0] + (e.p[2] - o.height) * e.v[2]) / out : V); // 放线速度；不再远离竿尖时线是松的
    // 放线张力：加速出线的动量 μV²、沿线的空气摩擦、线杯阻力
    tension = mu * pay * pay + 0.5 * AIR.rho * Math.PI * d * out * pay * pay * LINE_CT + o.spool * Math.tanh(pay / 0.5);
    const D = Math.max(1e-6, V); applyForce(R, eye, e.v.map(v => -v / D * tension), f);
  };
  const v0 = [o.speed * Math.cos(th), 0, o.speed * Math.sin(th)];
  const y = sim.state({ pos: [0, 0, o.height], q: quat(Math.PI + o.vary * Math.PI / 180, -th + o.wobble * Math.PI / 180, 0), v: v0, w: [0, 0, 0], rear });
  y[X.w + 1] = -o.speed / o.radius; // 出手瞬间饵随竿尖圆弧转动，饵尾向下转；饵头朝后时体坐标 y 轴与地面相反，所以取负
  const h = 5e-4, frames = []; let t = 0, t0 = 0, apex = 0, tumbles = 0, last = null, turn = 0, aoaSum = 0, drag = 0;
  const E0 = 0.5 * (r.rear.m / 1000) * o.speed ** 2;
  while (t < 15) {
    if (t >= t0) { frames.push(frame(t, y, sim, { tension })); t0 += 0.01; }
    sim.step(t, y, h); t += h; apex = Math.max(apex, y[2]);
    const R = sim.R, vg = [0, 1, 2].map(i => R[3 * i] * y[7] + R[3 * i + 1] * y[8] + R[3 * i + 2] * y[9]), V = Math.hypot(...vg);
    const lead = Math.acos(Math.max(-1, Math.min(1, -y[7] / V))); aoaSum += lead * h; // 饵尾方向与飞行方向的夹角
    const a = Math.atan2(-R[6], -R[0]); if (last !== null) { let k = a - last; k -= 2 * Math.PI * Math.round(k / 2 / Math.PI); turn += k; } last = a;
    if (y[2] <= 0) break;
    if (!Number.isFinite(y[0])) throw new Error('飞行计算发散');
  }
  frames.push(frame(t, y, sim, { tension }));
  const V = Math.hypot(y[7], y[8], y[9]);
  return { opt: o, distance: Math.hypot(y[0], y[1]), time: t, apex, landing: V, rear, need, turns: Math.abs(turn) / 2 / Math.PI, meanAngle: aoaSum / t * 180 / Math.PI, vacuum: vacuum(o), E0, frames };
}
const vacuum = o => { const th = o.angle * Math.PI / 180, vx = o.speed * Math.cos(th), vz = o.speed * Math.sin(th); return vx * (vz + Math.sqrt(vz * vz + 2 * G * o.height)) / G; };


function frame(t, y, sim, extra) { const a = angles(sim.R); return { t, p: [y[0], y[1], y[2]], q: [y[3], y[4], y[5], y[6]], s: sim.ball ? (sim.ball.x0 - y[X.s]) / (sim.ball.x0 - sim.ball.x1) : 0, V: Math.hypot(y[7], y[8], y[9]), ...a, ...extra }; }

/** 松线下沉（或上浮）。从水平静止开始，给很小的初始偏角打破对称。 */
export function sink(r, added, water, { time = 6, line = null } = {}) {
  const sim = new Lure(r, water, added), y = sim.state({ q: quat(0.02, 0.02, 0.05) }), h = 5e-4, frames = []; let t = 0, t0 = 0;
  while (t < time) { if (t >= t0) { sim.deriv(t, y, new Float64Array(X.n)); frames.push(frame(t, y, sim, {})); t0 += 0.02; } sim.step(t, y, h); t += h; if (!Number.isFinite(y[2])) throw new Error('下沉计算发散'); }
  frames.push(frame(t, y, sim, {}));
  const tail = frames.filter(f => f.t > time / 2), dz = tail[tail.length - 1].p[2] - tail[0].p[2], T = tail[tail.length - 1].t - tail[0].t;
  const amp = k => (Math.max(...tail.map(f => f[k])) - Math.min(...tail.map(f => f[k]))) / 2 * 180 / Math.PI;
  return { speed: -dz / T, pitch: tail.reduce((s, f) => s + f.pitch, 0) / tail.length * 180 / Math.PI, pitchAmp: amp('pitch'), rollAmp: amp('roll'), frames };
}

export const TOW = { speed: 0.8, time: 8, leader: 1, line: 'nylon', lineD: 0.285, gain: 0.05, St: 0.148 };
/** 拖曳：静水中以恒速拉动前导线的一端，等价于水槽里固定线头。 */
export function tow(r, added, water, opt = {}) {
  const o = { ...TOW, ...opt }, ln = LINES[o.line], d = o.lineD / 1000, k = ln.E * 1e9 * Math.PI / 4 * d * d / o.leader, eye = r.eye.map(v => v / 1000);
  const kk = Math.min(k, 3000), c = 2 * 0.1 * Math.sqrt(kk * (r.front.m / 1000)); // 线刚度封顶以保证步长内稳定；线阻尼比 0.1（假设，只影响拉直瞬间）
  const sim = new Lure(r, water, added, { shedding: r.lip && o.gain > 0 ? { gain: o.gain, St: o.St } : null });
  let T = 0, dir = [1, 0, 0]; const ramp = 0.5;
  const anchor = t => [eye[0] + o.leader + (t < ramp ? o.speed * t * t / 2 / ramp : o.speed * (t - ramp / 2)), 0, eye[2]], vel = t => o.speed * Math.min(1, t / ramp);
  sim.external = (y, R, f, t) => {
    const e = pointState(y, R, eye), a = anchor(t), D = a.map((v, i) => v - e.p[i]), L = Math.hypot(...D), u = D.map(v => v / L), ex = L - o.leader;
    const rate = u[0] * (vel(t) - e.v[0]) - u[1] * e.v[1] - u[2] * e.v[2]; T = ex > 0 ? Math.max(0, kk * ex + c * rate) : 0; dir = u;
    applyForce(R, eye, u.map(v => v * T), f);
  };
  const y = sim.state({ q: quat(0.03, 0, 0.03) }), h = 2.5e-4, frames = []; let t = 0, t0 = 0;
  while (t < o.time) {
    if (t >= t0) { sim.deriv(t, y, new Float64Array(X.n)); frames.push(frame(t, y, sim, { T, lift: T * dir[2], drag: T * dir[0], side: T * dir[1], anchor: anchor(t), q1: y[X.k] })); t0 += 0.01; }
    sim.step(t, y, h); t += h; if (!Number.isFinite(y[0])) throw new Error('拖曳计算发散');
  }
  return { opt: o, frames, ...analyse(frames.filter(f => f.t > o.time * 0.45), o, r) };
}
/** 主频率（离散傅里叶扫描，0.3–25 Hz）和幅值。 */
export function dominant(t, x) {
  const n = x.length, m = x.reduce((s, v) => s + v, 0) / n; let best = { f: 0, a: 0 }; const T = t[n - 1] - t[0];
  const amp = f => { let c = 0, s = 0; for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)), a = 2 * Math.PI * f * t[i]; c += w * (x[i] - m) * Math.cos(a); s += w * (x[i] - m) * Math.sin(a); } return 4 * Math.hypot(c, s) / n; };
  for (let f = Math.max(0.3, 1.5 / T); f < 25; f += 0.25 / T) { const a = amp(f); if (a > best.a) best = { f, a }; }
  return best;
}
function analyse(fr, o, r) {
  const t = fr.map(f => f.t), g = 180 / Math.PI, unwrap = k => { let off = 0, p = null; return fr.map(f => { if (p !== null) { if (f[k] - p > Math.PI) off -= 2 * Math.PI; else if (f[k] - p < -Math.PI) off += 2 * Math.PI; } p = f[k]; return (f[k] + off) * g; }); };
  const yaw = unwrap('yaw'), roll = unwrap('roll'), pitch = fr.map(f => f.pitch * g), mean = a => a.reduce((s, v) => s + v, 0) / a.length, half = a => (Math.max(...a) - Math.min(...a)) / 2;
  const fy = dominant(t, yaw), fr2 = dominant(t, roll), fp = dominant(t, pitch), D = mean(fr.map(f => f.drag)), Lf = mean(fr.map(f => f.lift)), T = mean(fr.map(f => f.T));
  const moving = half(yaw) > 1.5 || half(roll) > 1.5, freq = moving ? (fy.a > fr2.a * 0.5 ? fy.f : fr2.f) : 0;
  const rolled = Math.max(...roll.map(Math.abs)) > 100 || Math.abs(mean(roll)) > 45;
  return { freq, yawAmp: half(yaw), rollAmp: half(roll), pitchAmp: half(pitch), pitchFreq: fp.f, pitch: mean(pitch), roll: mean(roll), T, drag: D, down: Lf, lineAngle: Math.atan2(Lf, D) * g, rolled, moving, St: r.lip ? freq * r.lip.W / 1000 / o.speed : null };
}

/** 匀速收线时钓线在水里的稳态形状，从饵向上积分到水面，返回某一出线长度对应的深度。
 *  法向阻力系数按圆柱（White 拟合），切向 0.015（假设）。 */
export function dive(res, water, opt = {}) {
  const o = { line: 'pe', lineD: 0.165, rod: 1, max: 60, ...opt }, ln = LINES[o.line], d = o.lineD / 1000, U = res.opt.speed, q = 0.5 * water.rho * d * U * U;
  const wt = (ln.rho * 1000 - water.rho) * G * Math.PI / 4 * d * d, Re = U * d / water.nu, Cn = 1 + 10 / Re ** (2 / 3), ds = 0.02;
  let Tx = res.drag, Tz = res.down, x = 0, z = 0, s = 0; const pts = [[0, 0]], curve = [];
  if (Tz <= 0) return { depth: 0, curve: [], pts };
  while (s < o.max) {
    const T = Math.hypot(Tx, Tz), c = Tx / T, k = Tz / T; // 线的方向：向前 c，向上 k
    const un = k, ut = c, fn = q * Cn * un * Math.abs(un), ft = q * Math.PI * LINE_CT * ut * Math.abs(ut);
    // 水流相对线向后：法向力 n=(-k, c)·fn，向上抬线；切向力沿线向后下方。平衡：dT/ds = -(外力)
    const fx = -(fn * k + ft * c), fz = fn * c - ft * k - wt;
    Tx -= fx * ds; Tz -= fz * ds; x += c * ds; z += k * ds; s += ds; pts.push([x, z]); if (s >= curve.length + 1 - 1e-9) curve.push([s, z]);
    if (Tz <= 0.002 * Tx) { pts.level = true; break; } // 线已水平，继续放线不再变深
  }
  return { depth: z, curve, pts, saturated: !!pts.level, length: s };
}
