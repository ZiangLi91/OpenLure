// 重新算一遍 docs/validation.md 里的主要数字。约需两分钟。用法：npm run validate
import { evaluate, WATER } from '../src/core/lure.js';
import { CRANK_V1 } from './cases.mjs';
import { addedMass, lureAddedMass } from '../src/physics/panel.js';
import { fluidForces, hydroModel } from '../src/physics/forces.js';
import { quat, rotation } from '../src/physics/dynamics.js';
import { dominant, tow } from '../src/physics/scenarios.js';
import { makeSetup } from '../src/cfd/setup.js';
import { createRun, toSI } from '../src/cfd/run.js';
import { ellipsoid, lambCoefficients, schillerNaumann, sphereCd } from './reference.mjs';

const f = (v, n = 3) => v.toFixed(n);
console.log('1. 附加质量系数：面元法 / Lamb 解析解（x、y、z）');
for (const s of [[1, 1, 1], [4, 1, 1], [5, 0.6, 1]]) { const M = addedMass(ellipsoid(...s)), V = 4 / 3 * Math.PI * s[0] * s[1] * s[2], L = lambCoefficients(...s); console.log(`   半轴 ${s.join(':')}  ` + L.map((v, i) => `${f(M[i][i] / V)}/${f(v)}`).join('  ')); }

console.log('2. 圆球阻力系数：三维流场 / Schiller–Naumann');
for (const [Re, D, n] of [[100, 12, 2500], [300, 12, 4000], [1000, 12, 4000]]) console.log(`   Re ${Re}，直径 ${D} 格  ${f(await sphereCd(Re, D, n))}/${f(schillerNaumann(Re))}`);

console.log('3. 63 mm 米诺，1 m/s，固定偏航 10°：三维流场 / 快速模型');
const lure = (lipA = 50) => { const r = evaluate({ L: 63, H: 14, W: 10, hollow: false, material: 'foam', tail: 1.8, tailW: 0.3, tailH: 0.3, lipL: 12, lipW: 12, lipA, lipT: 1.2, hook1M: 0, hook2M: 0 }); return evaluate({ ...r.p, ribM: 6.49 - r.front.m, ribX: 27, ribZ: -3 }); };
const cold = { rho: 999.7, nu: 1.307e-6 }, r = lure(), a = 10 * Math.PI / 180;
{
  const s = makeSetup(r, { fluid: cold, speed: 1, cells: 44, yaw: a }), { sim } = await createRun(s, { gpu: false }), n = Math.round(1.5 * 0.063 / s.dt); await sim.run(n); const o = toSI(s, await sim.run(n));
  const R = rotation(quat(a, 0, 0), new Float64Array(9)), body = v => [0, 1, 2].map(i => R[i] * v[0] + R[3 + i] * v[1] + R[6 + i] * v[2]), F = body(o.F), v = body([1, 0, 0]), q = new Float64Array(6);
  fluidForces(hydroModel(r), v, [0, 0, 0], cold.rho, cold.nu, q);
  const A = lureAddedMass(r), P = [0, 1, 2].map(i => cold.rho * (A[i][0] * v[0] + A[i][1] * v[1] + A[i][2] * v[2])), munk = -(v[0] * P[1] - v[1] * P[0]), c = r.front.c[0] / 1000;
  console.log(`   侧向力 ${f(F[1] * 1e3, 1)}/${f(q[1] * 1e3, 1)} mN  下压力 ${f(-F[2] * 1e3, 1)}/${f(-q[2] * 1e3, 1)} mN  轴向阻力 ${f(-F[0] * 1e3, 1)}/${f(-q[0] * 1e3, 1)} mN  偏航力矩 ${f((body(o.M)[2] + c * F[1]) * 1e6, 0)}/${f((q[5] + munk) * 1e6, 0)} µN·m`);
}
console.log('4. 快速模型的摆动');
for (const [name, q, fluid, speed] of [['63 mm 米诺（论文实验约 5–6 Hz）', r, cold, 1], ['小胖子模板', evaluate(CRANK_V1), WATER.fresh, 0.5]]) { const s = tow(q, lureAddedMass(q), fluid, { speed, time: 6 }), k = s.frames.filter(v => v.t > 2.7), t = k.map(v => v.t); console.log(`   ${name}：偏航 ${f(dominant(t, k.map(v => v.yaw)).f, 1)} Hz ±${f(s.yawAmp, 0)}°，横滚 ${f(dominant(t, k.map(v => v.roll)).f, 1)} Hz ±${f(s.rollAmp, 0)}°，俯仰 ${f(s.pitchFreq, 1)} Hz`); }
