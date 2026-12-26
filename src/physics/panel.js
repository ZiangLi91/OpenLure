// 附加质量：三维源面元法（Hess & Smith 1967）。理想流体，无限大水域。
// 每个三角形上源强为常数，在形心处满足法向速度条件；三角形的势和速度用解析式。
import { bodyMesh } from '../core/shape.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function panels({ P, T }) {
  const out = [];
  for (const [i, j, k] of T) {
    const v = [P[i], P[j], P[k]], n = cross(sub(v[1], v[0]), sub(v[2], v[0])), A2 = Math.hypot(...n);
    if (A2 < 1e-12) continue;
    const e = v.map((a, q) => { const b = v[(q + 1) % 3], d = sub(b, a), L = Math.hypot(...d), t = d.map(x => x / L); return { a, b, L, t }; });
    const N = n.map(x => x / A2);
    for (const q of e) q.m = cross(q.t, N); // 面内朝外的边法线
    out.push({ v, n: N, A: A2 / 2, c: [0, 1, 2].map(x => (v[0][x] + v[1][x] + v[2][x]) / 3), e, size: Math.max(...e.map(q => q.L)) });
  }
  return out;
}
/** 单位源强的三角形在点 x 处的 ∫dS/r 及其梯度。 */
function influence(p, x) {
  const d = sub(x, p.c), r = Math.hypot(...d);
  if (r > 6 * p.size) { const g = -p.A / r ** 3; return [p.A / r, g * d[0], g * d[1], g * d[2]]; }
  const h = dot(sub(x, p.v[0]), p.n);
  const R = p.v.map(v => sub(v, x)), l = R.map(q => Math.hypot(...q));
  const num = dot(R[0], cross(R[1], R[2])), den = l[0] * l[1] * l[2] + dot(R[0], R[1]) * l[2] + dot(R[1], R[2]) * l[0] + dot(R[2], R[0]) * l[1];
  let om = 2 * Math.atan2(Math.abs(num), den); if (Math.abs(h) < 1e-9 * p.size) om = 0; // 面上取极限时另行处理
  const sg = Math.sign(h); let phi = -Math.abs(h) * om; const g = [-sg * om * p.n[0], -sg * om * p.n[1], -sg * om * p.n[2]];
  for (let q = 0; q < 3; q++) {
    const e = p.e[q], a = l[q], b = l[(q + 1) % 3], ln = Math.log((a + b + e.L) / Math.max(1e-300, a + b - e.L)), dist = dot(sub(e.a, x), e.m);
    phi += dist * ln; for (let i = 0; i < 3; i++) g[i] -= e.m[i] * ln;
  }
  return [phi, g[0], g[1], g[2]];
}
/** 列主元 LU，就地分解，解多个右端项。 */
export function solveMany(A, B, n, m) {
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i * n + k]) > Math.abs(A[p * n + k])) p = i;
    if (p !== k) { for (let j = 0; j < n; j++) { const t = A[k * n + j]; A[k * n + j] = A[p * n + j]; A[p * n + j] = t; } for (let j = 0; j < m; j++) { const t = B[k * m + j]; B[k * m + j] = B[p * m + j]; B[p * m + j] = t; } }
    const d = 1 / A[k * n + k];
    for (let i = k + 1; i < n; i++) { const f = A[i * n + k] * d; if (f === 0) continue; for (let j = k + 1; j < n; j++) A[i * n + j] -= f * A[k * n + j]; for (let j = 0; j < m; j++) B[i * m + j] -= f * B[k * m + j]; }
  }
  for (let i = n - 1; i >= 0; i--) for (let j = 0; j < m; j++) { let s = B[i * m + j]; for (let k = i + 1; k < n; k++) s -= A[i * n + k] * B[k * m + j]; B[i * m + j] = s / A[i * n + i]; }
  return B;
}
/** 6×6 附加质量矩阵，除以流体密度，关于原点。输入网格的长度单位决定输出单位（长度的 3、4、5 次方）。 */
export function addedMass(mesh) {
  const p = panels(mesh), n = p.length, A = new Float64Array(n * n), F = new Float64Array(n * n), B = new Float64Array(n * 6);
  for (let i = 0; i < n; i++) {
    const c = p[i].c, N = p[i].n, w = cross(c, N);
    for (let k = 0; k < 3; k++) { B[i * 6 + k] = N[k]; B[i * 6 + 3 + k] = w[k]; }
    for (let j = 0; j < n; j++) { const f = influence(p[j], c); F[i * n + j] = f[0]; A[i * n + j] = i === j ? -2 * Math.PI : f[1] * N[0] + f[2] * N[1] + f[3] * N[2]; }
  }
  const rhs = B.slice(); solveMany(A, B, n, 6);
  const M = Array.from({ length: 6 }, () => new Array(6).fill(0));
  for (let i = 0; i < n; i++) for (let a = 0; a < 6; a++) { let phi = 0; for (let j = 0; j < n; j++) phi += F[i * n + j] * B[j * 6 + a]; for (let b = 0; b < 6; b++) M[a][b] -= phi * rhs[i * 6 + b] * p[i].A; }
  return M.map((r, i) => r.map((v, j) => (v + M[j][i]) / 2));
}

/** 矩形平板法向附加质量系数（长宽比，系数），DNV-RP-N103 附录 A 的表值，乘 ρ·π/4·b²·a。 */
const PLATE = [[1, 0.579], [1.25, 0.642], [1.59, 0.704], [2, 0.757], [2.5, 0.801], [3.17, 0.840], [4, 0.872], [5, 0.897], [6.25, 0.917], [8, 0.934], [10, 0.947]];
export function interp(t, x) { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, b] = [t[i - 1], t[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return t[t.length - 1][1]; }

/** 整只假饵的附加质量（SI，乘流体密度后即 kg、kg·m、kg·m²）。身体用面元法；舌板太薄，
 *  用矩形平板的理论值叠加，忽略两者的相互影响。 */
export function lureAddedMass(r) {
  const q = bodyMesh(r.p, { nu: 24, nt: 16 }), M = addedMass({ P: q.P.map(v => v.map(x => x / 1000)), T: q.T });
  if (r.lip) {
    const l = r.lip, a = Math.max(l.L, l.W) / 1000, b = Math.min(l.L, l.W) / 1000;
    const ma = Math.PI / 4 * b * b * a * interp(PLATE, a / b);
    const n = l.normal, c = l.centre.map(v => v / 1000), w = cross(c, n), u = [...n, ...w];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) M[i][j] += ma * u[i] * u[j];
  }
  return M;
}
