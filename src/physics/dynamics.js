// 六自由度刚体 + 管内滑动配重。Kirchhoff 方程（含附加质量），体坐标原点在全长中点，SI。
// 状态：位置 3、四元数 4（体→地）、体坐标速度 3、角速度 3、配重位置与速度 2、尾涡振子 2。
import { hydroModel, fluidForces, G } from './forces.js';

const SLIDE = 5e-5; // 配重滑动时的最大步长，s
export const X = { pos: 0, q: 3, v: 7, w: 10, s: 13, sd: 14, k: 15, kd: 16, n: 17 };
export function rotation(q, R) {
  const [w, x, y, z] = q;
  R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y);
  R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x);
  R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
  return R;
}
/** 航向、俯仰（抬头为正）、横滚，单位弧度。 */
export const angles = R => ({ yaw: Math.atan2(R[3], R[0]), pitch: Math.asin(Math.max(-1, Math.min(1, R[6]))), roll: Math.atan2(R[7], R[8]) });
export const quat = (yaw, pitch, roll) => { // pitch 抬头为正，即绕 y 轴负转
  const a = yaw / 2, b = -pitch / 2, c = roll / 2, [cy, sy, cp, sp, cr, sr] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy];
};

/** 对称正定不一定成立（配重耦合），用列主元消元。A 为 n×n 行优先，就地。 */
function solve(A, b, n) {
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i * n + k]) > Math.abs(A[p * n + k])) p = i;
    if (p !== k) { for (let j = k; j < n; j++) { const t = A[k * n + j]; A[k * n + j] = A[p * n + j]; A[p * n + j] = t; } const t = b[k]; b[k] = b[p]; b[p] = t; }
    for (let i = k + 1; i < n; i++) { const f = A[i * n + k] / A[k * n + k]; if (f) { for (let j = k; j < n; j++) A[i * n + j] -= f * A[k * n + j]; b[i] -= f * b[k]; } }
  }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= A[i * n + j] * b[j]; b[i] = s / A[i * n + i]; }
}

/** fluid：{rho, nu}；added：除以密度后的 6×6 附加质量；external(state, R, F6, t)：钓线等外力，体坐标、关于原点。 */
export class Lure {
  constructor(r, fluid, added, { external = null, shedding = null } = {}) {
    Object.assign(this, { r, fluid, external, shedding, hydro: hydroModel(r), rho: fluid.rho });
    const f = r.fixed; this.m = f.m / 1000; this.c = f.c.map(v => v / 1000);
    const I = f.I.map(a => a.map(v => v * 1e-9)), c = this.c, c2 = c[0] ** 2 + c[1] ** 2 + c[2] ** 2;
    this.I = I.map((a, i) => a.map((v, j) => v + this.m * ((i === j ? c2 : 0) - c[i] * c[j])));
    this.A = added.map(a => a.map(v => v * fluid.rho)).flat();
    this.V = r.V / 1e9; this.cb = r.cb.map(v => v / 1000);
    const s = r.slide; this.ball = s ? { m: s.m / 1000, z: s.z / 1000, x0: s.x0 / 1000, x1: s.x1 / 1000, k: s.k * 1e-9, kt: s.kt * 1e-9, hold: s.hold, mu: s.mu } : null;
    this.locked = s ? 'front' : null; this.R = new Float64Array(9); this.F = new Float64Array(6); this.f = new Float64Array(6); this.M = new Float64Array(49); this.b = new Float64Array(7); this.info = {};
  }
  state({ pos = [0, 0, 0], q = [1, 0, 0, 0], v = [0, 0, 0], w = [0, 0, 0], rear = false } = {}) {
    const y = new Float64Array(X.n); y.set(pos, 0); y.set(q, X.q);
    const R = rotation(q, this.R); for (let i = 0; i < 3; i++) y[X.v + i] = R[i] * v[0] + R[3 + i] * v[1] + R[6 + i] * v[2]; // v 为地面坐标
    y.set(w, X.w); y[X.k] = this.shedding ? 0.1 : 0;
    if (this.ball) { y[X.s] = rear ? this.ball.x1 : this.ball.x0; this.locked = rear ? 'rear' : 'front'; }
    return y;
  }
  /** 6×6 总质量矩阵（含附加质量和当前位置的配重），写入 n 阶矩阵 M。 */
  mass(y, M, n) {
    M.fill(0); const { m, c, I, A, ball } = this;
    const put = (m, c) => { for (let i = 0; i < 3; i++) M[i * n + i] += m; const S = [[0, m * c[2], -m * c[1]], [-m * c[2], 0, m * c[0]], [m * c[1], -m * c[0], 0]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { M[i * n + 3 + j] += S[i][j]; M[(3 + j) * n + i] += S[i][j]; } };
    put(m, c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[(3 + i) * n + 3 + j] += I[i][j];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) M[i * n + j] += A[i * 6 + j];
    if (ball) { const x = y[X.s], z = ball.z; put(ball.m, [x, 0, z]); const k = ball.m; M[3 * n + 3] += k * z * z + ball.k; M[4 * n + 4] += k * (x * x + z * z) + ball.kt; M[5 * n + 5] += k * x * x + ball.kt; M[3 * n + 5] -= k * x * z; M[5 * n + 3] -= k * x * z; }
  }
  /** 状态导数。locked 时配重与身体一起运动，并记录止点需要提供的力。 */
  deriv(t, y, dy) {
    const { R, F, f, M, b, m, c, I, A, ball, rho } = this, n = ball && !this.locked ? 7 : 6;
    const ql = Math.hypot(y[3], y[4], y[5], y[6]), q = [y[3] / ql, y[4] / ql, y[5] / ql, y[6] / ql];
    rotation(q, R);
    const v = [y[7], y[8], y[9]], w = [y[10], y[11], y[12]];
    for (let i = 0; i < 3; i++) dy[i] = R[3 * i] * v[0] + R[3 * i + 1] * v[1] + R[3 * i + 2] * v[2];
    dy[3] = -0.5 * (q[1] * w[0] + q[2] * w[1] + q[3] * w[2]); dy[4] = 0.5 * (q[0] * w[0] + q[2] * w[2] - q[3] * w[1]);
    dy[5] = 0.5 * (q[0] * w[1] - q[1] * w[2] + q[3] * w[0]); dy[6] = 0.5 * (q[0] * w[2] + q[1] * w[1] - q[2] * w[0]);
    // 尾涡振子（Facchinetti 等 2004）
    let shed = 0; const sh = this.shedding;
    if (sh) shed = sh.gain * y[X.k] / 2;
    fluidForces(this.hydro, v, w, rho, this.fluid.nu, F, shed, this.info);
    const g = [-G * R[6], -G * R[7], -G * R[8]]; // 重力在体坐标中的分量
    const load = (r, x, yy, z) => { F[0] += x; F[1] += yy; F[2] += z; F[3] += r[1] * z - r[2] * yy; F[4] += r[2] * x - r[0] * z; F[5] += r[0] * yy - r[1] * x; };
    load(c, m * g[0], m * g[1], m * g[2]); const B = -rho * this.V; load(this.cb, B * g[0], B * g[1], B * g[2]);
    if (this.external) { f.fill(0); this.external(y, R, f, t); for (let i = 0; i < 6; i++) F[i] += f[i]; }
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    // 刚体惯性力
    const inertial = (m, c) => { const wv = cross(w, v), wc = cross(w, cross(w, c)); return [0, 1, 2].map(i => -m * (wv[i] + wc[i])); };
    let a = inertial(m, c); F[0] += a[0]; F[1] += a[1]; F[2] += a[2];
    const wv = cross(w, v), cwv = cross(c, wv), Iw = [0, 1, 2].map(i => I[i][0] * w[0] + I[i][1] * w[1] + I[i][2] * w[2]), wI = cross(w, Iw);
    for (let i = 0; i < 3; i++) F[3 + i] -= m * cwv[i] + wI[i];
    // 附加质量的 Kirchhoff 项（包含 Munk 力矩）
    const P = [0, 0, 0], H = [0, 0, 0]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { P[i] += A[i * 6 + j] * v[j] + A[i * 6 + 3 + j] * w[j]; H[i] += A[18 + i * 6 + j] * v[j] + A[21 + i * 6 + j] * w[j]; }
    const wP = cross(w, P), wH = cross(w, H), vP = cross(v, P); for (let i = 0; i < 3; i++) { F[i] -= wP[i]; F[3 + i] -= wH[i] + vP[i]; }
    this.mass(y, M, n); for (let i = 0; i < 6; i++) b[i] = F[i];
    let ab = null;
    if (ball) {
      const x = y[X.s], r = [x, 0, ball.z], sd = this.locked ? 0 : y[X.sd];
      a = inertial(ball.m, r); const co = cross(w, [sd, 0, 0]); a = a.map((k, i) => k - 2 * ball.m * co[i] + ball.m * g[i]);
      const Tq = cross(r, a), Ib = [ball.k * w[0], ball.kt * w[1], ball.kt * w[2]], wb = cross(w, Ib);
      for (let i = 0; i < 3; i++) { b[i] += a[i]; b[3 + i] += Tq[i] - wb[i]; }
      ab = a;
      if (!this.locked) { // 第 7 行：配重沿轨道方向的运动
        const mb = ball.m; M[0 * 7 + 6] = mb; M[4 * 7 + 6] = mb * ball.z; M[6 * 7] = mb; M[6 * 7 + 4] = mb * ball.z; M[48] = mb;
        b[6] = a[0];
      }
    }
    if (n === 7) { // 轨道对配重的法向力 N = m·|(a − g) 的横向分量|，a 又与摩擦有关：方程对摩擦是线性的，解两次后迭代
      const x = y[X.s], mb = ball.m, e = this.e ??= new Float64Array(7), M2 = this.M2 ??= new Float64Array(49), dir = -Math.tanh(y[X.sd] / 0.005); M2.set(M); e.fill(0); e[6] = 1; solve(M, b, 7); solve(M2, e, 7);
      let fr = 0; for (let i = 0; i < 12; i++) { const s = k => b[k] + fr * e[k]; fr = dir * ball.mu * Math.hypot(mb * (s(1) + s(5) * x - s(3) * ball.z) - ab[1], mb * (s(2) - s(4) * x) - ab[2]); }
      for (let i = 0; i < 7; i++) b[i] += fr * e[i];
    } else solve(M, b, n);
    for (let i = 0; i < 6; i++) dy[7 + i] = b[i];
    dy[X.s] = dy[X.sd] = 0;
    if (ball) {
      if (this.locked) this.stop = ball.m * (b[0] + b[4] * ball.z) - ab[0]; // 身体要给配重的轴向力（向前为正）
      else { dy[X.s] = y[X.sd]; dy[X.sd] = b[6]; }
    }
    if (sh) {
      const l = this.hydro.lip, U = Math.hypot(v[0] + w[1] * l.c[2], v[2] - w[1] * l.c[0]), Om = 2 * Math.PI * sh.St * U / l.W;
      const ay = b[1] + b[5] * l.c[0] - b[3] * l.c[2] + w[2] * v[0] - w[0] * v[2];
      dy[X.k] = y[X.kd]; dy[X.kd] = -0.3 * Om * (y[X.k] ** 2 - 1) * y[X.kd] - Om * Om * y[X.k] + 12 * ay / l.W;
    } else dy[X.k] = dy[X.kd] = 0;
    return dy;
  }
  /** 推进一步。配重在轨道里滑动时改用短步长（低速摩擦很硬），每一小段都检查是否撞到止点。 */
  step(t, y, h) {
    if (!this.ball) return this.advance(t, y, h);
    const end = t + h; while (end - t > 1e-12) t += this.part(t, y, this.locked ? end - t : Math.min(end - t, SLIDE));
    return y;
  }
  /** 走一小段，返回实际走过的时间。撞到止点时停在碰撞时刻，算完冲量。 */
  part(t, y, h) {
    const B = this.ball, y0 = this.y0 ??= new Float64Array(X.n), lock = this.locked, back = u => { y.set(y0); this.locked = lock; this.advance(t, y, u); };
    y0.set(y); this.advance(t, y, h);
    if (this.locked) return h;
    if (lock && h > SLIDE) { h = SLIDE; back(h); if (this.locked) return h; } // 刚脱离止点，用短步长重走
    const s0 = y0[X.s], v0 = lock ? 0 : y0[X.sd], s1 = y[X.s], v1 = y[X.sd], a = (v1 - v0) / h; let stop = null, hi = h;
    if (s1 >= B.x0) stop = B.x0; else if (s1 <= B.x1) stop = B.x1;
    else if (v0 * v1 < 0) { const peak = s0 - v0 * v0 / 2 / a; if (peak >= B.x0) stop = B.x0; else if (peak <= B.x1) stop = B.x1; hi = -v0 / a; } // 段内碰到又折返
    if (stop === null) return h;
    let lo = 0, u = hi; const past = () => stop === B.x0 ? y[X.s] >= stop : y[X.s] <= stop;
    for (let i = 0; i < 40 && hi - lo > 1e-13; i++) { u = (lo + hi) / 2; back(u); if (past()) hi = u; else lo = u; }
    back(hi); y[X.s] = stop; this.hit(y); return Math.max(hi, 1e-12);
  }
  /** 经典四阶 Runge–Kutta。 */
  advance(t, y, h) {
    const n = X.n, k = this.K ??= [0, 1, 2, 3].map(() => new Float64Array(n)), z = this.Z ??= new Float64Array(n);
    this.deriv(t, y, k[0]);
    if (this.locked) { const F = this.stop, B = this.ball; if (B && ((this.locked === 'front' && F > B.hold) || (this.locked === 'rear' && F < 0))) { this.locked = null; y[X.sd] = 0; this.deriv(t, y, k[0]); } }
    for (let i = 0; i < n; i++) z[i] = y[i] + h / 2 * k[0][i]; this.deriv(t + h / 2, z, k[1]);
    for (let i = 0; i < n; i++) z[i] = y[i] + h / 2 * k[1][i]; this.deriv(t + h / 2, z, k[2]);
    for (let i = 0; i < n; i++) z[i] = y[i] + h * k[2][i]; this.deriv(t + h, z, k[3]);
    for (let i = 0; i < n; i++) y[i] += h / 6 * (k[0][i] + 2 * k[1][i] + 2 * k[2][i] + k[3][i]);
    const l = Math.hypot(y[3], y[4], y[5], y[6]); for (let i = 3; i < 7; i++) y[i] /= l;
    return y;
  }
  /** 配重停在止点：完全非弹性碰撞，动量和角动量守恒。 */
  hit(y) {
    const B = this.ball, front = y[X.s] === B.x0, M = new Float64Array(36), p = new Float64Array(6); this.mass(y, M, 6);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) p[i] += M[i * 6 + j] * y[7 + j];
    p[0] += B.m * y[X.sd]; p[4] += B.m * B.z * y[X.sd]; solve(M, p, 6);
    for (let i = 0; i < 6; i++) y[7 + i] = p[i]; y[X.sd] = 0; this.locked = front ? 'front' : 'rear';
  }
}
/** 体上一点的地面坐标位置和速度。 */
export function pointState(y, R, r) {
  const v = [y[7] + y[11] * r[2] - y[12] * r[1], y[8] + y[12] * r[0] - y[10] * r[2], y[9] + y[10] * r[1] - y[11] * r[0]];
  return { p: [0, 1, 2].map(i => y[i] + R[3 * i] * r[0] + R[3 * i + 1] * r[1] + R[3 * i + 2] * r[2]), v: [0, 1, 2].map(i => R[3 * i] * v[0] + R[3 * i + 1] * v[1] + R[3 * i + 2] * v[2]) };
}
/** 把地面坐标的力加到体坐标的 6 维力上。 */
export function applyForce(R, r, F, out) {
  const f = [0, 1, 2].map(i => R[i] * F[0] + R[3 + i] * F[1] + R[6 + i] * F[2]);
  out[0] += f[0]; out[1] += f[1]; out[2] += f[2]; out[3] += r[1] * f[2] - r[2] * f[1]; out[4] += r[2] * f[0] - r[0] * f[2]; out[5] += r[0] * f[1] - r[1] * f[0];
}
