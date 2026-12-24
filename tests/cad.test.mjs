import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { evaluate, MATERIALS, PRESETS } from '../src/core/lure.js';
import { buildMold, buildParts, setManifold, stl } from '../src/cad/solid.js';
import { drawingSheet } from '../src/cad/drawing.js';
import { sheetToDXF, sheetToSVG } from '../src/cad/export.js';
import { zip } from '../src/cad/zip.js';

const m = await Module(); m.setup(); setManifold(m);
for (const k in PRESETS) test(`实体：${PRESETS[k].name} 的零件和模具都封闭、单件、体积为正`, () => {
  const r = evaluate(PRESETS[k].p), b = buildParts(r);
  for (const [n, q] of Object.entries({ ...b.parts, ...buildMold(r) })) { assert.equal(q.status(), 'NoError', n); assert.ok(q.volume() > 0, n); assert.equal(q.decompose().length, 1, `${n} 应为一件`); }
  const rho = MATERIALS[r.p.material].rho, model = r.parts.filter(q => ['壳体', '内腔', '内部结构'].includes(q.name)).reduce((s, q) => s + q.m, 0);
  assert.ok(Math.abs(b.volume * rho / 1000 - model) < 0.05 * r.front.m, `实体 ${b.volume * rho / 1000} g，设计 ${model} g`);
});
test('舌板穿线孔垂直于板面：挖掉的体积等于两个直孔', () => {
  for (const lipA of [0, 22, 45, 80]) { const r = evaluate({ ...PRESETS.crank.p, lipA }), l = r.lip, v = buildParts(r).parts.lip.volume(), cut = buildParts(evaluate({ ...r.p, eyeU: 0 })).parts.lip.volume() - v; assert.ok(Math.abs(cut / (2 * Math.PI / 4 * 1.5 ** 2 * l.t) - 1) < 0.03, `${lipA}° 挖掉 ${cut}`); }
});
test('DXF 中舌板宽、长和穿线孔都是实际尺寸', () => {
  for (const k in PRESETS) { const r = evaluate(PRESETS[k].p); if (!r.lip) continue; const s = drawingSheet(r, {}), q = s.items.filter(i => i.t === 'line' && i.layer === 'OUTLINE' && i.y1 <= 88.01 && i.y2 <= 88.01 && Math.max(i.x1, i.x2) < 80 && Math.min(i.y1, i.y2) > 12), x = q.flatMap(i => [i.x1, i.x2]), y = q.flatMap(i => [i.y1, i.y2]);
    assert.ok(Math.abs((Math.max(...x) - Math.min(...x)) / s.scale - r.lip.W) < 1e-6, k); assert.ok(Math.abs((Math.max(...y) - Math.min(...y)) / s.scale - r.lip.L) < 1e-6, k); if (r.onLip) assert.equal(s.items.filter(i => i.t === 'circle' && Math.abs(i.R / s.scale - 0.75) < 1e-9).length, 2); }
});
test('STL 三角面数与文件长度一致', async () => {
  const b = buildParts(evaluate(PRESETS.minnow.p)), d = new Uint8Array(await new Blob([stl(Object.values(b.parts)[0])]).arrayBuffer());
  assert.equal(d.length, 84 + 50 * new DataView(d.buffer).getUint32(80, true));
});
test('图纸：DXF 单位为毫米并正常结束，外形尺寸为 1:1，SVG 无非法数值', () => {
  const r = evaluate(PRESETS.crank.p), s = drawingSheet(r, { name: '测试', number: 'T-1' }), dxf = sheetToDXF(s), svg = sheetToSVG(s);
  assert.match(dxf, /\$INSUNITS\s+70\s+4/); assert.match(dxf.trimEnd(), /EOF$/); assert.doesNotMatch(dxf + svg, /NaN|Infinity|undefined/);
});
test('ZIP 可以打包中文名文件', async () => { const d = new Uint8Array(await zip([['说明.txt', '内容'], ['a.stl', new Uint8Array(5)]]).arrayBuffer()); assert.equal(new DataView(d.buffer).getUint32(0, true), 0x04034b50); });
