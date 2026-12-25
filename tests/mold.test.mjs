import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { evaluate, PRESETS } from '../src/core/lure.js';
import { buildParts, clashes, setManifold } from '../src/cad/solid.js';
import { buildInjectionMold, coolingTime } from '../src/cad/mold.js';
import { capacity, meshOf, orient, pack, threeMF } from '../src/cad/print.js';
import { insertSheet, moldSheet, shellSheet } from '../src/cad/sheets.js';
import { sheetToDXF, sheetToSVG } from '../src/cad/export.js';

const m = await Module(); m.setup(); setManifold(m);
test('模板里吊环座、配重和轨道互不重叠', () => { for (const [k, q] of Object.entries(PRESETS)) assert.deepEqual(clashes(evaluate(q.p)), [], k); });
for (const [k, pairs] of [['minnow', 1], ['crank', 2], ['vib', 1], ['pencil', 4]]) test(`注塑模 ${PRESETS[k].name}，一模 ${pairs} 对：能脱模，两半模加塑件正好填满镶件，图纸完整`, () => {
  const r = evaluate(PRESETS[k].p), b = buildInjectionMold(r, { pairs }), D = b.data, [x, y, hA, hB] = D.box;
  assert.ok(D.undercut < 0.002, `倒扣 ${D.undercut}`); for (const n of ['cavity', 'core']) { assert.equal(b.solids[n].status(), 'NoError'); assert.equal(b.solids[n].decompose().length, 1, n); }
  const block = m.Manifold.cube([x, y, hA + hB]).translate([-x / 2, -y / 2, -hB]), sum = b.A0.volume() + b.B0.volume() + b.allParts.volume() + b.feed.intersect(block).volume(); assert.ok(Math.abs(sum - x * y * (hA + hB)) < 12, `体积差 ${sum - x * y * (hA + hB)} mm³`);
  assert.equal(D.at.length, 2 * pairs); assert.ok(D.pins.length >= 6 * pairs, '每半壳至少 3 根顶针');
  // 浇口长度：把分流道端头和塑件之间切开，只剩浇口的截面
  const q = D.at.find(v => v.s > 0), cut = b.feed.rotate([90, 0, 0]).slice(-(q.gate[1] + D.gate.y0 + 0.6)); const one = cut.decompose().filter(c => { const e = c.bounds(); return Math.abs((e.min[0] + e.max[0]) / 2 - q.gate[0]) < 1; }); assert.equal(one.length, 1); assert.ok(Math.abs(one[0].area() - D.gate.t * D.gate.w) < 0.05, `浇口截面 ${one[0].area()}`);
  for (const f of [shellSheet, moldSheet, insertSheet]) { const s = f(r, b); for (const t of [sheetToSVG(s), sheetToDXF(s)]) assert.ok(!/NaN|undefined|Infinity/.test(t), f.name); }
});
test('冷却时间：2 mm 的 ABS 约 4 到 8 秒，和壁厚平方成正比', () => { const a = coolingTime(2); assert.ok(a > 4 && a < 8, a); assert.ok(Math.abs(coolingTime(4) / a - 4) < 1e-9); });
test('打印排版：不重叠、不出界，放不下时返回空', () => {
  const S = [[90, 18], [90, 18], [14, 12], [30, 40]], at = pack(S, [220, 100]); assert.ok(at.every(Boolean)); at.forEach((a, i) => { assert.ok(a[0] >= 0 && a[1] >= 0 && a[0] + S[i][0] <= 220 && a[1] + S[i][1] <= 100); at.forEach((b, j) => i < j && assert.ok(a[0] + S[i][0] <= b[0] || b[0] + S[j][0] <= a[0] || a[1] + S[i][1] <= b[1] || b[1] + S[j][1] <= a[1])); });
  assert.deepEqual(pack([[300, 10]], [220, 220]), [null]); assert.equal(capacity([[300, 10]], [220, 220]), 0);
});
test('3MF：单位毫米，网格封闭，零件都落在平台上', async () => {
  const r = evaluate(PRESETS.crank.p), b = buildParts(r, { build: 'print' }), items = Object.entries(b.parts).map(([k, v], i) => { const o = orient(k, v, r); assert.ok(Math.abs(o.boundingBox().min[2]) < 1e-6); return { name: `件<${k}>`, colour: '#aabbcc', mesh: meshOf(o), at: [[i * 80, 0, 0]] }; });
  for (const { mesh } of items) { const e = new Map(); for (let t = 0; t < mesh.T.length; t += 3) for (let j = 0; j < 3; j++) { const k = `${mesh.T[t + j]},${mesh.T[t + (j + 1) % 3]}`; e.set(k, (e.get(k) || 0) + 1); } for (const [k, n] of e) { assert.equal(n, 1); assert.ok(e.has(k.split(',').reverse().join(','))); } assert.ok(mesh.T.every(i => i < mesh.P.length / 3)); }
  const t = await (await threeMF(items, 'a & b')).text(); assert.match(t, /unit="millimeter"/); assert.match(t, /name="件&lt;left&gt;"/); assert.match(t, /a &amp; b/); assert.equal((t.match(/<item /g) || []).length, 3); assert.ok(!/NaN/.test(t));
});
test('注塑模：水道太粗会报警；排气深槽不切进塑件', () => {
  const b = buildInjectionMold(evaluate(PRESETS.minnow.p), { pairs: 4, cool: 14, ejector: 8 }); assert.ok(b.notes.some(s => s.includes('水道')), b.notes.join());
  const r = evaluate({ ...PRESETS.crank.p, L: 40, H: 34, um: 0.6, nose: 1.4, lipL: 0, hookN: 0, w1M: 0, w2M: 0 }); assert.ok(r.ok, r.errors.join()); const c = buildInjectionMold(r); // 切掉的钢料里，深于排气槽的部分不能碰到塑件
  const steel = c.A0.subtract(c.solids.cavity), deep = steel.trimByPlane([0, 0, 1], 0.06), grown = c.allParts.translate([0, 0, 0.05]).add(c.allParts); assert.ok(deep.intersect(grown).volume() < 0.01, `重叠 ${deep.intersect(grown).volume()}`);
  const touch = m.Manifold.union(deep.trimByPlane([0, 0, -1], -0.45).decompose().filter(q => q.volume() > 0.01)); // 去掉布尔运算的零体积碎片
  assert.ok(touch.minGap(c.allParts, 5) > 0.8, `间距 ${touch.minGap(c.allParts, 5)}`);
});
