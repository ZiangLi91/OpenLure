// 测试和验证共用的标准解：椭球附加质量（Lamb，Hydrodynamics 第 5 章）、圆球阻力（Schiller–Naumann）。
import { spacing } from '../src/core/shape.js';
import { CpuLattice } from '../src/cfd/lattice.js';
import { Body, makeSetup } from '../src/cfd/setup.js';
import { evaluate } from '../src/core/lure.js';

export function ellipsoid(a, b, c, nu = 24, nt = 16) {
  const P = [[a, 0, 0]], T = [], s = spacing(nu), id = (i, j) => 1 + i * nt + j % nt;
  for (let i = 1; i < nu; i++) { const x = 1 - 2 * s[i], r = Math.sqrt(1 - x * x); for (let j = 0; j < nt; j++) P.push([a * x, b * r * Math.cos(2 * Math.PI * j / nt), c * r * Math.sin(2 * Math.PI * j / nt)]); }
  P.push([-a, 0, 0]); const e = P.length - 1;
  for (let j = 0; j < nt; j++) {
    T.push([0, id(0, j), id(0, j + 1)], [id(nu - 2, j), e, id(nu - 2, j + 1)]);
    for (let i = 0; i < nu - 2; i++) T.push([id(i, j), id(i + 1, j), id(i, j + 1)], [id(i, j + 1), id(i + 1, j), id(i + 1, j + 1)]);
  }
  return { P, T };
}
/** 三个平动方向的附加质量系数（除以排开流体的质量）。 */
export function lambCoefficients(a, b, c, N = 20000) {
  const f = e => { let s = 0; for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, l = t / (1 - t) * a * a; s += a * a / (1 - t) ** 2 / N / ((e * e + l) * Math.sqrt((a * a + l) * (b * b + l) * (c * c + l))); } return s * a * b * c; };
  return [a, b, c].map(e => { const k = f(e); return k / (2 - k); });
}
export const schillerNaumann = Re => 24 / Re * (1 + 0.15 * Re ** 0.687);
/** 三维流场里的圆球阻力系数，D 为直径占的格数。圆球走假饵同一条路（占比图、收缩、写格），只换截面函数和更大的计算区域。 */
export async function sphereCd(Re, D, steps) {
  const r = evaluate({ L: 60, H: 60, W: 60, n: 2, belly: 0.5, lipL: 0, hook1M: 0, hook2M: 0, hollow: false });
  const sect = (p, s) => { const h = p.L / 2 * Math.sqrt(Math.max(0, 1 - (1 - 2 * s) ** 2)); return { x: p.L * (0.5 - s), top: h, bot: h, half: h }; };
  const s = makeSetup(r, { fluid: { rho: 1000, nu: 1e-6 }, speed: Re * 1e-6 / 0.06, cells: D, sect });
  s.nx = D * 7; s.ny = s.nz = Math.round(D * 4.5); s.origin = [s.nx - D * 2.2, (s.ny - 1) / 2, (s.nz - 1) / 2];
  const l = await CpuLattice.create(s.nx, s.ny, s.nz, s.tau, s.U); new Body(s).paint(l.S, s.nx, s.ny, s.nz);
  let f = 0, k = 0; for (let i = 0; i < steps; i++) { l.step(); if (i > steps * 0.7) { f -= l.F[0]; k++; } }
  return f / k / (0.5 * s.U ** 2 * Math.PI / 4 * D * D);
}
