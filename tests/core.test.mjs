import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PRESETS, rest, combine, AIR, WATER } from '../src/core/lure.js';
import { meshIntegrals } from '../src/core/shape.js';
import { addedMass, lureAddedMass } from '../src/physics/panel.js';
import { Lure, X } from '../src/physics/dynamics.js';
import { cast, dominant, sink, tow } from '../src/physics/scenarios.js';
import { fluidForces, G, hydroModel, plateCd90 } from '../src/physics/forces.js';
import { ellipsoid, lambCoefficients } from '../scripts/reference.mjs';

const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel + 1e-12, `${msg} ${a} 应接近 ${b}`);
const zero6 = () => Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0]);

test('网格积分：椭球的体积和惯量等于解析值', () => {
  const [a, b, c] = [5, 2, 3], q = meshIntegrals(ellipsoid(a, b, c, 80, 96)), V = 4 / 3 * Math.PI * a * b * c;
  near(q.V, V, 0.005); near(q.I[0][0], V / 5 * (b * b + c * c), 0.01); near(q.I[2][2], V / 5 * (a * a + b * b), 0.01);
});
test('合并部件：平行轴定理', () => {
  const o = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = combine([{ m: 1, r: [3, 0, 0], I: o }, { m: 3, r: [-1, 0, 0], I: o }]);
  assert.equal(r.c[0], 0); near(r.I[1][1], 12, 1e-12); assert.equal(r.I[0][0], 0);
});
test('面元法附加质量与 Lamb 解析解相差不超过 6%', () => {
  for (const s of [[1, 1, 1], [4, 1, 1], [5, 0.6, 1]]) {
    const M = addedMass(ellipsoid(...s)), V = 4 / 3 * Math.PI * s[0] * s[1] * s[2], L = lambCoefficients(...s);
    for (const i of [0, 1, 2]) assert.ok(Math.abs(M[i][i] / V - L[i]) < 0.06 * L[i] + 0.01, `${s} 方向 ${i}: ${M[i][i] / V} / ${L[i]}`);
  }
});
test('模板都能算出结果，总重等于各部件之和，静水状态符合名称', () => {
  for (const [k, { name, p }] of Object.entries(PRESETS)) {
    const r = evaluate(p); assert.ok(r.ok, k + r.errors);
    near(r.front.m, r.parts.reduce((s, q) => s + q.m, 0) + (r.slide?.m ?? 0), 1e-9, k);
    const h = rest(r, r.front, WATER.fresh.rho); if (/浮水/.test(name)) assert.ok(h.floats, k); if (/沉/.test(name)) assert.ok(!h.floats, k);
  }
});
test('静浮态：浮力等于重力时重心与浮心在同一条铅垂线上', () => {
  const r = evaluate(PRESETS.crank.p), h = rest(r, r.front, WATER.fresh.rho);
  assert.ok(h.floats && h.GM > 0); assert.ok(Math.abs(h.pitch) < Math.PI / 2);
});
test('真空中重心走抛物线，角动量守恒', () => {
  const r = evaluate({ ...PRESETS.balsa.p, hook1M: 0, hook2M: 0 }), sim = new Lure(r, { rho: 0, nu: 1e-5 }, zero6());
  const y = sim.state({ v: [10, 0, 10], w: [3, 5, 2] }), dy = new Float64Array(X.n); sim.deriv(0, y, dy);
  const cg = () => { const R = sim.R, c = sim.c; return [0, 1, 2].map(i => y[i] + R[3 * i] * c[0] + R[3 * i + 1] * c[1] + R[3 * i + 2] * c[2]); };
  const L = () => { // 绕重心的角动量，地面坐标
    const c = sim.c, m = sim.m, w = [y[10], y[11], y[12]], c2 = c[0] ** 2 + c[1] ** 2 + c[2] ** 2, I = sim.I.map((a, i) => a.map((v, j) => v - m * ((i === j ? c2 : 0) - c[i] * c[j])));
    const h = I.map(a => a[0] * w[0] + a[1] * w[1] + a[2] * w[2]); return [0, 1, 2].map(i => sim.R[3 * i] * h[0] + sim.R[3 * i + 1] * h[1] + sim.R[3 * i + 2] * h[2]);
  };
  const p0 = cg(), L0 = L(), v0 = (() => { const c = sim.c, w = [3, 5, 2]; return [10 + w[1] * c[2] - w[2] * c[1], w[2] * c[0] - w[0] * c[2], 10 + w[0] * c[1] - w[1] * c[0]]; })();
  const h = 5e-4, N = 2000; for (let i = 0; i < N; i++) sim.step(i * h, y, h); sim.deriv(N * h, y, dy);
  const p = cg(), T = N * h; for (let i = 0; i < 3; i++) assert.ok(Math.abs(p[i] - (p0[i] + v0[i] * T - (i === 2 ? G * T * T / 2 : 0))) < 1e-6, `轴 ${i}`);
  const L1 = L(); for (let i = 0; i < 3; i++) assert.ok(Math.abs(L1[i] - L0[i]) < 1e-4 * Math.hypot(...L0));
});
test('配重在管内滑动并撞止点时，总动量守恒', () => {
  const r = evaluate({ ...PRESETS.minnow.p, hook1M: 0, hook2M: 0 }), sim = new Lure(r, { rho: 0, nu: 1e-5 }, zero6());
  const y = sim.state({ v: [0, 0, 0] }); sim.locked = null; y[X.sd] = -1; // 向后滑
  const P = () => { const R = sim.R, m = sim.m, B = sim.ball, w = [y[10], y[11], y[12]], c = sim.c, at = q => [y[7] + w[1] * q[2] - w[2] * q[1], y[8] + w[2] * q[0] - w[0] * q[2], y[9] + w[0] * q[1] - w[1] * q[0]]; const a = at(c), b = at([y[X.s], 0, B.z]); b[0] += y[X.sd]; const p = a.map((v, i) => m * v + B.m * b[i]); return [0, 1, 2].map(i => R[3 * i] * p[0] + R[3 * i + 1] * p[1] + R[3 * i + 2] * p[2]); };
  sim.deriv(0, y, new Float64Array(X.n)); const p0 = P(), M = sim.m + sim.ball.m; let t = 0;
  while (!sim.locked && t < 1) { sim.step(t, y, 1e-4); t += 1e-4; }
  assert.equal(sim.locked, 'rear'); sim.deriv(t, y, new Float64Array(X.n)); const p = P();
  near(p[0], p0[0], 1e-3); assert.ok(Math.abs(p[2] - (p0[2] - M * G * t)) < 1e-5);
});
test('抛投：空气阻力使距离小于真空值，更重更细的铁板飞得更远', () => {
  const d = k => { const r = evaluate(PRESETS[k].p), c = cast(r, lureAddedMass(r)); assert.ok(c.distance > 5 && c.distance < c.vacuum, k); return c; };
  const a = d('minnow'), b = d('balsa'), c = d('jig'); assert.ok(c.distance > a.distance && a.distance > b.distance); assert.ok(a.rear, '默认出手速度应能甩动配重');
});
test('下沉：铁板下沉，浮水小胖子上浮', () => {
  const v = k => { const r = evaluate(PRESETS[k].p); return sink(r, lureAddedMass(r), WATER.fresh, { time: 3 }).speed; };
  assert.ok(v('jig') > 0.3); assert.ok(v('crank') < 0);
});
test('拖曳：带舌板的小胖子同频偏航横滚，俯仰频率为两倍（与东京电机大学水槽观测一致）', () => {
  const r = evaluate(PRESETS.crank.p), s = tow(r, lureAddedMass(r), WATER.fresh, { speed: 0.5, time: 6 }), f = s.frames.filter(q => q.t > 2.7), t = f.map(q => q.t);
  assert.ok(s.moving && !s.rolled); near(dominant(t, f.map(q => q.roll)).f, dominant(t, f.map(q => q.yaw)).f, 0.06); near(s.pitchFreq, 2 * s.freq, 0.1); assert.ok(s.down > 0);
});
test('主频率识别', () => { const t = Array.from({ length: 400 }, (_, i) => i * 0.01), q = dominant(t, t.map(v => 3 * Math.sin(2 * Math.PI * 4.3 * v))); near(q.f, 4.3, 0.02); near(q.a, 3, 0.05); });
test('自由落体且不转动时，轨道对配重没有法向力，也就没有摩擦', () => {
  const r = evaluate({ ...PRESETS.minnow.p, sMu: 0.2 }), sim = new Lure(r, { rho: 0, nu: 1e-5 }, zero6()), y = sim.state(), dy = new Float64Array(X.n);
  sim.locked = null; y[X.sd] = -1; y[X.s] -= 0.005; sim.deriv(0, y, dy); assert.ok(Math.abs(dy[X.sd]) < 1e-9, `${dy[X.sd]}`);
});
test('配重在一步中途撞止点：质心不跳动，角动量守恒', () => {
  const r = evaluate({ ...PRESETS.minnow.p, sMu: 0 }), sim = new Lure(r, { rho: 0, nu: 1e-5 }, zero6()), y = sim.state({ v: [0, 1, 0] }), B = sim.ball, h = 1e-3, M = sim.m + B.m;
  sim.locked = null; y[X.s] = B.x0 - 1e-4; y[X.sd] = 1;
  const cg = () => { sim.deriv(0, y, new Float64Array(X.n)); const c = [0, 1, 2].map(i => (sim.m * sim.c[i] + B.m * [y[X.s], 0, B.z][i]) / M), R = sim.R; return [0, 1, 2].map(i => y[i] + R[3 * i] * c[0] + R[3 * i + 1] * c[1] + R[3 * i + 2] * c[2]); };
  const a = cg(); sim.step(0, y, h); assert.equal(sim.locked, 'front'); const b = cg();
  assert.ok(Math.abs(b[0] - a[0] - B.m / M * h) < 1e-8); assert.ok(Math.abs(b[1] - a[1] - h) < 1e-8);
});
test('舌板绕自身纵轴转动时，中心不动也有阻尼', () => {
  const m = { ...hydroModel(evaluate(PRESETS.crank.p)), strips: [], hooks: [], aft: [] }, l = m.lip, w = 100, v = [0, 1, 2].map(i => -[w * (l.d[1] * l.c[2] - l.d[2] * l.c[1]), w * (l.d[2] * l.c[0] - l.d[0] * l.c[2]), w * (l.d[0] * l.c[1] - l.d[1] * l.c[0])][i]), out = new Float64Array(6);
  fluidForces(m, v, l.d.map(q => q * w), 998.2, 1e-6, out); near(out[3] * l.d[0] + out[5] * l.d[2], -0.5 * 998.2 * plateCd90(l.AR) * w * w * l.L * l.W ** 4 / 32, 1e-6);
});
test('配重滑动：大步长与细分步长一致（折返碰撞、低速摩擦、撞后不穿出）', () => {
  const run = (h, N, { s0, v, g, mu = 0, side = 0 }) => { // 用外力让身体沿 x 或 y 加速，相当于给配重相对加速度
    const r = evaluate({ ...PRESETS.minnow.p, sMu: mu }), sim = new Lure(r, { rho: 0, nu: 1e-5 }, zero6()), y = sim.state(); sim.locked = null; y[X.s] = sim.ball.x0 - s0; y[X.sd] = v;
    sim.external = (_, R, f) => { f[0] = g * sim.m; f[1] = side * sim.m; }; for (let i = 0; i < N; i++) { sim.step(i * h, y, h); assert.ok(y[X.s] <= sim.ball.x0 + 1e-12 && y[X.s] >= sim.ball.x1 - 1e-12); } return y;
  };
  const a = run(1e-3, 1, { s0: 1e-5, v: 0.1, g: 200 }), b = run(1e-6, 1000, { s0: 1e-5, v: 0.1, g: 200 }); near(a[X.sd], b[X.sd], 0.02);
  run(15e-3, 4, { s0: 1e-3, v: 1, g: 200 });
  const c = run(1e-3, 3, { s0: 0.01, v: 1e-4, g: 0, mu: 0.2, side: 300 }); assert.ok(Math.abs(c[X.sd]) < 1e-3, `${c[X.sd]}`);
});
