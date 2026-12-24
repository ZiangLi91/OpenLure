import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PRESETS, WATER } from '../src/core/lure.js';
import { Body, makeSetup, SKIN } from '../src/cfd/setup.js';
import { createRun, toSI } from '../src/cfd/run.js';
import { schillerNaumann, sphereCd } from '../scripts/reference.mjs';

test('圆球雷诺数 100 的阻力系数与公认值相差 12% 以内', async () => { const c = await sphereCd(100, 12, 2500), e = schillerNaumann(100); assert.ok(Math.abs(c / e - 1) < 0.12, `${c} / ${e}`); });
test('流场网格里的身体等于各向收缩 SKIN 格后的外形', () => {
  const r = evaluate({ ...PRESETS.balsa.p, lipL: 0, hook1M: 0, hook2M: 0 }), s = makeSetup(r, { fluid: WATER.fresh, speed: 0.8, cells: 72 }), k = 2 * SKIN * s.dx * 1000;
  const V = s.map.volume * (s.dx * 1000) ** 3, e = r.V * (1 - k / r.p.L) * (1 - k / r.p.H) * (1 - k / r.p.W); assert.ok(Math.abs(V / e - 1) < 0.06, `${V} / ${e}`);
});
test('左右对称的来流不产生侧向力，阻力向后', async () => {
  const s = makeSetup(evaluate(PRESETS.minnow.p), { fluid: WATER.fresh, speed: 0.8, cells: 32 }), { sim } = await createRun(s, { gpu: false }); await sim.run(300);
  const o = toSI(s, await sim.run(100)); assert.ok(o.F[0] < 0); assert.ok(Math.abs(o.F[1]) < 0.02 * Math.abs(o.F[0]), `${o.F}`);
});
test('很长很平的舌板也在计算区域内', () => { const s = makeSetup(evaluate({ ...PRESETS.crank.p, lipL: 60, lipA: 0 }), { fluid: WATER.fresh, speed: 0.8, cells: 32 }), S = {}; new Body(s).paint(S, s.nx, s.ny, s.nz); assert.ok(S.bx1 < s.nx - 8, `${S.bx1} / ${s.nx}`); });
