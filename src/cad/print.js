// 3D 打印：把零件摆成平放的姿态、排到打印平台上，写成 3MF（带单位、名称和颜色）。
import { zip } from './zip.js';

const drop = m => { const b = m.boundingBox(); return m.translate([-b.min[0], -b.min[1], -b.min[2]]); };
/** 每个零件转到适合打印的方向：对开外壳分模面朝下，舌板平放，浇注模型腔朝上。 */
export function orient(name, m, r) {
  if (name === 'left' || name === 'moldB') return drop(m.rotate([90, 0, 0]));
  if (name === 'right' || name === 'moldA') return drop(m.rotate([-90, 0, 0]));
  if (name === 'lip') { const h = [r.p.lipA, -r.p.lipA].map(a => drop(m.rotate([0, a, 0]))); return h[0].boundingBox().max[2] < h[1].boundingBox().max[2] ? h[0] : h[1]; }
  return drop(m);
}
/** 朝下且与水平面夹角小于 45° 的面积（不含贴着平台的底面），占总表面积的比例。 */
export function overhang(m) {
  const g = m.getMesh(), k = g.numProp, v = g.vertProperties; let A = 0, all = 0;
  for (let t = 0; t < g.triVerts.length; t += 3) { const [a, b, c] = [0, 1, 2].map(j => { const i = g.triVerts[t + j] * k; return [v[i], v[i + 1], v[i + 2]]; }), u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); all += l / 2; if (n[2] < -Math.SQRT1_2 * l && (a[2] + b[2] + c[2]) / 3 > 0.05) A += l / 2; }
  return { area: A, ratio: A / all };
}
/** 货架式排版。sizes：每件 [宽, 深]；返回左下角坐标，放不下的为 null。 */
export function pack(sizes, [W, D], gap = 5) {
  const order = sizes.map((s, i) => [i, s]).sort((a, b) => b[1][1] - a[1][1]), out = Array(sizes.length).fill(null); let x = gap, y = gap, h = 0;
  for (const [i, [w, d]] of order) { if (x + w + gap > W) { x = gap; y += h + gap; h = 0; } if (x + w + gap > W || y + d + gap > D) continue; out[i] = [x, y]; x += w + gap; h = Math.max(h, d); }
  return out;
}
/** 一个平台最多放几套。 */
export function capacity(sizes, bed, gap = 5) { let n = 0; while (n < 200 && pack(Array.from({ length: n + 1 }, () => sizes).flat(), bed, gap).every(Boolean)) n++; return n; }

const xml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** items：[{ name, mesh:{ P: Float32Array(xyz…), T: Uint32Array }, colour:'#rrggbb', at:[[x,y,z]…] }]。遵循 3MF Core Specification 1.x。 */
export function threeMF(items, title = 'OpenLure') {
  const n = v => +v.toFixed(4), objects = items.map((q, i) => {
    const V = [], T = []; for (let j = 0; j < q.mesh.P.length; j += 3) V.push(`<vertex x="${n(q.mesh.P[j])}" y="${n(q.mesh.P[j + 1])}" z="${n(q.mesh.P[j + 2])}"/>`); for (let j = 0; j < q.mesh.T.length; j += 3) T.push(`<triangle v1="${q.mesh.T[j]}" v2="${q.mesh.T[j + 1]}" v3="${q.mesh.T[j + 2]}"/>`);
    return `<object id="${i + 2}" type="model" name="${xml(q.name)}" pid="1" pindex="${i}"><mesh><vertices>${V.join('')}</vertices><triangles>${T.join('')}</triangles></mesh></object>`;
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="zh-CN" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${xml(title)}</metadata><metadata name="Application">OpenLure</metadata><resources><basematerials id="1">${items.map(q => `<base name="${xml(q.name)}" displaycolor="${q.colour.toUpperCase()}"/>`).join('')}</basematerials>${objects.join('')}</resources><build>${items.flatMap((q, i) => q.at.map(t => `<item objectid="${i + 2}" transform="1 0 0 0 1 0 0 0 1 ${t.map(n).join(' ')}"/>`)).join('')}</build></model>`;
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model],
  ], 'model/3mf');
}
export function meshOf(m) { const g = m.getMesh(), k = g.numProp, P = new Float32Array(g.vertProperties.length / k * 3); for (let i = 0, j = 0; i < g.vertProperties.length; i += k, j += 3) P.set(g.vertProperties.subarray(i, i + 3), j); return { P, T: Uint32Array.from(g.triVerts) }; }
