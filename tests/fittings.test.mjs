import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PRESETS } from '../src/core/lure.js';
import { HOOKS, hookKeys, hookSpec, ringKeys, ringSpec, RINGS, SOURCES } from '../src/core/fittings.js';
import { marks, SCHEMES } from '../src/core/paint.js';
import { compute, fields, processesFor, toCSV } from '../src/core/cost.js';
import { paintSheet } from '../src/cad/sheets.js';
import { sheetToDXF, sheetToSVG } from '../src/cad/export.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`), crank = PRESETS.crank.p;
test('钩和环的规格：号数越大越重，尺寸自洽，出处都存在', () => {
  for (const [k, s] of Object.entries(HOOKS)) { assert.ok(SOURCES[s.src], k); s.sizes.forEach((q, i) => i && assert.ok(q[1] > s.sizes[i - 1][1], `${k} ${q[0]}`)); }
  for (const [k, s] of Object.entries(RINGS)) { assert.ok(SOURCES[s.src], k); for (const [n, q] of s.sizes) assert.ok(Math.abs(q.id + 2 * q.wire - q.od) < 0.7 && q.id < q.od && q.m > 0 && q.lb > 0, `${k} ${n}`); }
  assert.ok(hookKeys.every(k => hookSpec(k)) && ringKeys.every(k => ringSpec(k)));
});
test('换钩、加环、加钩位：总重按规格表增减，重心按杠杆移动', () => {
  const a = evaluate({ ...crank, hookN: 1, hook1K: 'st36:#6', hook1R: 'none' }), b = evaluate({ ...crank, hookN: 1, hook1K: 'st46:#4', hook1R: 'p03:#3' });
  near(b.front.m - a.front.m, 0.76 - 0.5 + 0.12, 1e-6); assert.ok(b.front.c[2] < a.front.c[2]);
  assert.equal(evaluate({ ...crank, hookN: 3, hook3K: 'sbl55:#4', hook3X: 45 }).hooks.length, 3); assert.equal(evaluate({ ...crank, hookN: 0 }).hooks.length, 0);
  assert.equal(evaluate({ ...crank, hookN: 1, hook1K: 'g53:#1' }).hooks[0].kind, 'single');
});
test('涂层重量等于面积乘膜厚乘密度，颜色和图案不影响重量', () => {
  const a = evaluate({ ...crank, coatP: 0, coatC: 0, coatT: 0 }), b = evaluate({ ...crank, coatP: 0, coatC: 0, coatT: 100 });
  near(b.front.m - a.front.m, b.coat.A * 0.1 * 1.15 / 1000, 1e-6); for (const s of Object.values(SCHEMES)) near(evaluate({ ...crank, ...s.p }).front.m, evaluate(crank).front.m);
});
test('涂装图：每种配色都能出图，没有无效坐标', () => {
  for (const [k, s] of Object.entries(SCHEMES)) for (const n of ['minnow', 'vib', 'jig']) { const r = evaluate({ ...PRESETS[n].p, ...s.p }), d = paintSheet(r); assert.ok(marks(r.p).every(m => (m.pts || [[m.x, m.z]]).flat().every(Number.isFinite)), k); for (const t of [sheetToSVG(d), sheetToDXF(d)]) assert.ok(!/NaN|undefined|Infinity/.test(t), `${k} ${n}`); }
});

const geo = { printV: 10000, printH: 20, capacity: 4, mass: 10, scrap: 2, pairs: 2, clamp: 100, cycle: 18, eyes: 3 };
const fill = (r, mode, proc, x) => { const v = {}; for (const q of fields(r, mode, proc, geo).flatMap(g => g.items)) v[q.store || q.key] = q.pack ? { price: 0, size: 1 } : /^y\d$/.test(q.key) ? 100 : 0; for (const k of ['te', 'coatPS', 'coatCS', 'coatTS', 'moldLife', 'flow', 'layer', 'plate']) for (const s of [k, `${proc}.${k}`]) if (s in v) v[s] = 100; return Object.assign(v, x); };
test('成本：没填的项目会列出，不给出猜测值', () => {
  const r = evaluate(crank), c = compute(r, 'factory', 'inject', geo, {}); assert.ok(c.missing.some(s => s.includes('模具报价')) && c.missing.some(s => s.includes('成品率')));
  assert.deepEqual(compute(r, 'factory', 'inject', geo, fill(r, 'factory', 'inject', {})).missing, []);
  assert.ok(compute(r, 'factory', 'inject', geo, fill(r, 'factory', 'inject', { y2: 0 })).missing.length, '成品率不能为 0');
});
test('成本：注塑手算核对。成品率逐道往回推，模具按寿命买整套', () => {
  const r = evaluate(crank), v = fill(r, 'factory', 'inject', { qty: 1000, 'inject.y1': 80, y2: 50, 'inject.mat': { price: 20, size: 1 }, 'inject.regrind': 50, 'inject.machine': 36, 'inject.cycle': 20, 'inject.moldPrice': 5000, 'inject.moldLife': 1000 }), c = compute(r, 'factory', 'inject', geo, v);
  near(c.input.n1, 2500); near(c.pass, 0.4); // 1000 / 0.5 / 0.8
  // 料：每模 10 + 2×50% = 11 g，两只；机台：20 秒两只，36 元/时；模具：1250 模次，要两套
  near(c.lines.find(l => l.name.startsWith('ABS')).cost, 2500 * 5.5 / 1000 * 20); near(c.lines.find(l => l.name === '注塑机台时').cost, 2500 * 10 / 3600 * 36); assert.equal(c.lines.find(l => l.name === '模具').cost, 10000);
  near(c.total, 275 + 250 + 10000); near(c.unit, 10.525); near(c.lost, (275 + 250) * 0.6 / 1000); near(c.variable, 0.525);
});
test('成本：打印、整包采购、管理费、售价和保本数量', () => {
  const r = evaluate(crank), v = fill(r, 'diy', 'fdm', { qty: 10, wage: 60, 'fdm.mat': { price: 100, size: 1 }, 'fdm.flow': 10, 'fdm.machine': 3.6, 'fdm.partMin': 6, fixed: 50, over: 10, sale: 20 }), c = compute(r, 'diy', 'fdm', geo, v);
  // 10 cm³ × 1.05 = 10.5 g，1.05 元；1000 秒，1 元；人工 6 元；共 8.05 元/只，加一次性 50 元和 10% 杂费
  near(c.total, (80.5 + 50) * 1.1); near(c.unit, 14.355); near(c.cash, 100 + 10 + 50); assert.equal(c.breakEven, 5); // 55 / (20 − 8.855) = 4.9 near(c.margin, (20 - 14.355) / 20);
  assert.match(toCSV(r, c, 't'), /单只成本（元）,14\.355/);
});
test('成本：每种材料和做法都能算完，没有 NaN', () => {
  for (const material of ['abs', 'pla', 'resin', 'balsa', 'foam', 'lead']) for (const hollow of [true, false]) for (const mode of ['diy', 'factory']) { const r = evaluate({ ...crank, material, hollow }); if (!r.ok) continue; for (const proc of processesFor(r, mode)) { const c = compute(r, mode, proc, geo, fill(r, mode, proc, {})); assert.deepEqual(c.missing, [], `${material} ${mode} ${proc}`); assert.ok(Number.isFinite(c.unit)); } }
});
test('成本：小批量按整只、整模、整盘算', () => {
  const r = evaluate(PRESETS.minnow.p), hook = 'h_st46:#6', v = fill(r, 'factory', 'inject', { qty: 1, y2: 90, y3: 90, y4: 90, 'inject.y1': 90, [hook]: { price: 30, size: 3 }, 'inject.machine': 36, 'inject.cycle': 20 }), c = compute(r, 'factory', 'inject', geo, v);
  assert.deepEqual(Object.values(c.input), [5, 4, 3, 2]); assert.equal(c.lines.find(l => l.name.includes('ST-46')).packs, 2); near(c.lines.find(l => l.name === '注塑机台时').cost, 3 * 20 / 3600 * 36); // 5 只要 3 模
  const p = fill(r, 'diy', 'resin', { qty: 1, 'resin.plate': 10, 'resin.layer': 0.05, 'resin.layerT': 9, 'resin.machine': 1 }); near(compute(r, 'diy', 'resin', geo, p).lines.find(l => l.name === '打印机折旧').cost, 1);
});
test('成本：模具到寿命要追加，保本数量会算进去；比例超过 100% 不接受', () => {
  const r = evaluate({ ...crank, material: 'resin', hollow: false }), base = { qty: 1, 'pour.moldPrice': 100, 'pour.moldLife': 10 };
  assert.equal(compute(r, 'diy', 'pour', geo, fill(r, 'diy', 'pour', { ...base, sale: 5 })).breakEven, null); assert.equal(compute(r, 'diy', 'pour', geo, fill(r, 'diy', 'pour', { ...base, sale: 11 })).breakEven, 10); // 一副 100 元 ÷ 11 = 9.1
  assert.equal(compute(r, 'diy', 'pour', geo, fill(r, 'diy', 'pour', { ...base, fixed: 50, sale: 11 })).breakEven, 50); // 11q ≥ 50 + 100⌈q/10⌉，17 到 20 只时 11×20 = 220 < 250，要到 50 只
  const q = evaluate(crank); for (const x of [{ 'inject.regrind': 700 }, { te: 150 }]) assert.equal(compute(q, 'factory', 'inject', geo, fill(q, 'factory', 'inject', x)).missing.length, 1);
});
test('浮心：涂层按自己的形心计入', () => {
  const o = { ...PRESETS.minnow.p, hookN: 0, lineR: 'none', lipL: 0, coatP: 0, coatC: 0 }, a = evaluate({ ...o, coatT: 0 }), b = evaluate({ ...o, coatT: 500 }); near(b.cb[0], (a.cb[0] * a.V + b.coat.r[0] * b.coat.V) / (a.V + b.coat.V), 1e-6);
});
