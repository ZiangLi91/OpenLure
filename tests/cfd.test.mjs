import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PRESETS, WATER } from '../src/core/lure.js';
import { Body, makeSetup, SKIN } from '../src/cfd/setup.js';
import { createRun, toSI } from '../src/cfd/run.js';
import { schillerNaumann, sphereCd } from '../scripts/reference.mjs';

test('圆球雷诺数 100 的阻力系数与公认值相差 12% 以内', async () => { const c = await sphereCd(100, 12, 2500), e = schillerNaumann(100); assert.ok(Math.abs(c / e - 1) < 0.12, `${c} / ${e}`); });
test('流场网格里的身体等于各向收缩 SKIN 格后的外形', () => {
  const r = evaluate({ ...PRESETS.balsa.p, lipL: 0, hookN: 0, coatP: 0, coatC: 0, coatT: 0 }), s = makeSetup(r, { fluid: WATER.fresh, speed: 0.8, cells: 72 }), k = 2 * SKIN * s.dx * 1000;
  const V = s.map.volume * (s.dx * 1000) ** 3, e = r.V * (1 - k / r.p.L) * (1 - k / r.p.H) * (1 - k / r.p.W); assert.ok(Math.abs(V / e - 1) < 0.06, `${V} / ${e}`);
});
test('左右对称的来流不产生侧向力，阻力向后', async () => {
  const s = makeSetup(evaluate(PRESETS.minnow.p), { fluid: WATER.fresh, speed: 0.8, cells: 32 }), { sim } = await createRun(s, { gpu: false }); await sim.run(300);
  const o = toSI(s, await sim.run(100)); assert.ok(o.F[0] < 0); assert.ok(Math.abs(o.F[1]) < 0.02 * Math.abs(o.F[0]), `${o.F}`);
});
test('很长很平的舌板也在计算区域内', () => { const s = makeSetup(evaluate({ ...PRESETS.crank.p, lipL: 60, lipA: 0 }), { fluid: WATER.fresh, speed: 0.8, cells: 32 }), S = {}; new Body(s).paint(S, s.nx, s.ny, s.nz); assert.ok(S.bx1 < s.nx - 8, `${S.bx1} / ${s.nx}`); });
test('内部流体补偿的体积等于实际写进网格的体积', () => {
  for (const k of ['jig', 'crank']) { const s = makeSetup(evaluate(PRESETS[k].p), { fluid: WATER.fresh, speed: 0.8, cells: 56, free: true }); let m = 0; for (let i = 0; i < 40; i++) { const b = new Body(s), S = {}; b.c = b.c.map((v, j) => v + (i * [0.618, 0.755, 0.57][j]) % 1); b.paint(S, s.nx, s.ny, s.nz); const w = (S.bx1 - S.bx0) * (S.by1 - S.by0) * (S.bz1 - S.bz0); for (let j = 0; j < w; j++) m += Math.min(1, S.eps[j]) / 40; } assert.ok(Math.abs(s.map.painted.V / m - 1) < 0.015, `${k} ${s.map.painted.V} / ${m}`); }
});
test('饵身内部相邻格子的密度振荡会衰减', async () => {
  const s = makeSetup(evaluate(PRESETS.crank.p), { fluid: WATER.fresh, speed: 0.5, cells: 48 }), { sim } = await createRun(s, { gpu: false }), l = sim.l, S = l.S, cells = []; assert.ok(S.eps.some(v => v === 2)); await sim.run(20);
  const w = S.bx1 - S.bx0, h = S.by1 - S.by0; for (let z = S.bz0; z < S.bz1; z++) for (let y = S.by0; y < S.by1; y++) for (let x = S.bx0; x < S.bx1; x++) if (S.eps[x - S.bx0 + w * (y - S.by0 + h * (z - S.bz0))] === 2) cells.push([x + s.nx * (y + s.ny * z), (x + y + z) % 2 ? 1 : -1]);
  const swing = () => { let m = 0; for (const [n, g] of cells) { let r = 0; for (let i = 0; i < 19; i++) r += l.A[i * l.N + n]; m += g * r / cells.length; } return Math.abs(m); };
  for (const [n, g] of cells) for (let i = 0; i < 19; i++) l.A[i * l.N + n] *= 1 + 0.05 * g;
  const a = swing(); let most = 0; await sim.run(60); for (let i = 0; i < 4; i++) { await sim.run(1); most = Math.max(most, swing()); } assert.ok(a > 0.04 && most < 0.05 * a, `${a} → ${most}`);
});
