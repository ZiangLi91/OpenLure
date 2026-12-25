// 几何与质量的边界情况。初稿由 DeepSeek 起草，浮沉临界的配重换算已改正（配重孔会挖掉一部分木料）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, MATERIALS, PRESETS, rest, WATER } from '../src/core/lure.js';
import { LIMITS, lip, meshIntegrals } from '../src/core/shape.js';

const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel + 1e-12, `${msg} ${a} 应接近 ${b}`);
const BARE = { ...PRESETS.balsa.p, hollow: false, lipL: 0, hookN: 0, w1M: 0, w2M: 0, ribM: 0, coatP: 0, coatC: 0, coatT: 0 }, wood = MATERIALS.balsa.rho;

test('最小和最大允许尺寸都能计算，质量等于密度乘体积', () => {
  for (const i of [0, 1]) { const r = evaluate({ ...BARE, L: LIMITS.L[i], H: LIMITS.H[i], W: LIMITS.W[i] }); assert.ok(r.ok); near(r.fixed.m, wood * r.V / 1000, 1e-9); }
});
test('只剩壳体时，重心等于外形形心', () => { const r = evaluate(BARE), q = meshIntegrals(r.outer); assert.equal(r.parts.length, 1); for (let i = 0; i < 3; i++) near(r.fixed.c[i], q.c[i], 1e-9); });
test('空心比实心轻，差值等于内腔体积乘密度', () => { const h = evaluate({ ...BARE, hollow: true, wall: 1.4 }); near(evaluate(BARE).fixed.m - h.fixed.m, wood * meshIntegrals(h.inner).V / 1000, 1e-9); });
test('舌板角 0° 沿轴线向前，90° 垂直向下', () => {
  for (const [lipA, dir, normal] of [[0, [1, 0, 0], [0, 0, 1]], [90, [0, 0, -1], [1, 0, 0]]]) { const l = lip({ ...PRESETS.crank.p, lipA }); for (let i = 0; i < 3; i++) { near(l.dir[i], dir[i], 1e-12); near(l.normal[i], normal[i], 1e-12); near(l.centre[i], l.root[i] + dir[i] * l.L / 2, 1e-12); } }
});
test('浮沉临界：比排水量轻 0.01 g 上浮，重 0.01 g 下沉', () => {
  const rho = WATER.fresh.rho, base = evaluate(BARE), need = (rho * base.V / 1e6 - base.fixed.m) / (1 - wood / MATERIALS[BARE.wMat].rho);
  for (const [d, floats] of [[-0.01, true], [0.01, false]]) { const r = evaluate({ ...BARE, w1M: need + d, w1X: 40, w1Z: 0 }), h = rest(r, r.front, rho); assert.equal(h.floats, floats); near(h.net, d * (1 - wood / MATERIALS[BARE.wMat].rho), 1e-6); }
});
test('实心饵的配重换成同密度材料时，惯量与没有配重时相同', () => {
  const base = { ...PRESETS.jig.p, ribM: 0, hookN: 0, material: 'lead', wMat: 'lead' }, a = evaluate(base), b = evaluate({ ...base, w1M: 1, w1X: 40, w1Z: 0 });
  near(b.fixed.m, a.fixed.m, 1e-9); for (let i = 0; i < 3; i++) near(b.fixed.I[i][i], a.fixed.I[i][i], 1e-9);
});
test('舌板埋进身体的部分不重复排水', () => {
  const p = { ...PRESETS.crank.p, eyeU: 0, hookN: 0 }, a = evaluate(p), b = evaluate({ ...p, lipL: 0 }), l = a.lip, over = b.V + l.area * l.t - a.V; assert.ok(over > 5 && over < 12, `${over}`);
});
test('舌板上的拴线环越界时改回板内并提示', () => { const r = evaluate({ ...PRESETS.crank.p, eyeU: 30 }); assert.equal(r.eyeU, 26 - 2.25); assert.ok(r.warnings.some(w => w.includes('拴线环'))); });
test('穿线孔完全埋在身体里时不影响排水，外露体积不会为负', () => { const r = evaluate({ ...PRESETS.crank.p, lipU: 0.3, lipA: 0, lipW: 2, lipL: 5, eyeU: 2.25 }); assert.ok(r.lipWet.V >= 0, `${r.lipWet.V}`); });
