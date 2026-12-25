// A3 工程图：侧视、俯视、三个截面、舌板展开、型值表、重心和配重位置。
import { MATERIALS } from '../core/lure.js';
import { lipOutline, ringPoint, section } from '../core/shape.js';
import { textWidth } from './export.js';

const f1 = v => String(+v.toFixed(1)), f2 = v => String(+v.toFixed(2));
export function drawingSheet(r, info = {}) {
  const p = r.p, items = [], nose = Math.max(0, r.lip ? r.lip.root[0] + r.lip.dir[0] * r.lip.L - p.L / 2 : 0), S = [4, 3, 2.5, 2, 1.5, 1, 0.75, 0.5].find(s => (p.L + nose) * s <= 192 && p.H * s <= 62 && p.W * s <= 40 && (!r.lip || (r.lip.L * s <= 66 && r.lip.W * s <= 52))) || 0.5;
  const line = (x1, y1, x2, y2, layer = 'OUTLINE') => items.push({ t: 'line', x1, y1, x2, y2, layer }), circle = (x, y, R, layer = 'OUTLINE') => items.push({ t: 'circle', x, y, R, layer });
  const text = (x, y, s, h = 3.2, align = 'left', rot = 0) => items.push({ t: 'text', x, y, s, h, align, rot, layer: 'TEXT' });
  const poly = (pts, layer = 'OUTLINE', close = false) => { for (let i = 1; i < pts.length; i++) line(...pts[i - 1], ...pts[i], layer); if (close) line(...pts[pts.length - 1], ...pts[0], layer); };
  const tri = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a), L = 2.6, w = 0.45; items.push({ t: 'fill', pts: [[x, y], [x - L * c + w * s, y - L * s - w * c], [x - L * c - w * s, y - L * s + w * c]], layer: 'DIM' }); };
  for (const [x, y, w, h] of [[10, 10, 400, 277], [230, 10, 180, 44]]) poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 'FRAME', true);
  for (const y of [21, 32, 43]) line(230, y, 410, y, 'THIN'); line(320, 10, 320, 54, 'THIN');
  const mat = MATERIALS[p.material];
  [['名称', info.name || '假饵'], ['图号', info.number || 'OL-001'], ['身体材料', mat.name], ['总重（计算）', `${f2(r.front.m)} g`]].forEach(([a, b], i) => text(233, 46.5 - 11 * i, `${a}：${b}`, 3.8));
  [['比例', `${S}:1（A3）`], ['单位', 'mm'], ['日期', info.date || ''], ['状态', '草稿，未审核']].forEach(([a, b], i) => text(323, 46.5 - 11 * i, `${a}：${b}`, 3.8));

  const cx = 24 + (nose + p.L / 2) * S, y1 = 214, y2 = 136, X = x => cx - x * S; // 饵头朝左
  const Z = z => y1 + z * S, Y = y => y2 + y * S, N = 120, ss = Array.from({ length: N + 1 }, (_, i) => (1 - Math.cos(Math.PI * i / N)) / 2), q = ss.map(s => section(p, s));
  const dimH = (a, b, from, y, label) => { const up = y > from ? 1 : -1; for (const x of [a, b]) line(x, from + up, x, y + up * 1.5, 'DIM'); line(a, y, b, y, 'DIM'); const [l, h] = a < b ? [a, b] : [b, a]; if (h - l < textWidth(label, 3.2) + 6) { tri(l, y, 0); tri(h, y, Math.PI); line(l - 5, y, h + 5, y, 'DIM'); text(h + 6, y - 1, label); } else { tri(l, y, Math.PI); tri(h, y, 0); text((a + b) / 2, y + 0.8, label, 3.2, 'center'); } };
  const dimV = (a, b, from, x, label) => { const s = x > from ? 1 : -1; for (const y of [a, b]) line(from + s, y, x + s * 1.5, y, 'DIM'); line(x, a, x, b, 'DIM'); tri(x, Math.max(a, b), Math.PI / 2); tri(x, Math.min(a, b), -Math.PI / 2); text(x - 0.8, (a + b) / 2, label, 3.2, 'center', 90); };
  // 侧视
  poly([...q.map(c => [X(c.x), Z(c.top)]), ...q.slice().reverse().map(c => [X(c.x), Z(-c.bot)])], 'OUTLINE', true);
  line(X(p.L / 2) - 6, Z(0), X(-p.L / 2) + 6, Z(0), 'CENTER');
  if (r.inner) { const inn = q.filter(c => c.half > p.wall * 1.15 && Math.min(c.top, c.bot) > p.wall * 1.15 && Math.abs(c.x) < p.L / 2 - p.wall); poly([...inn.map(c => [X(c.x), Z(c.top - p.wall)]), ...inn.slice().reverse().map(c => [X(c.x), Z(-c.bot + p.wall)])], 'HIDDEN', true); }
  if (r.lip) { const l = r.lip, at = (u, t) => [X(l.root[0] + l.dir[0] * u + l.normal[0] * t), Z(l.root[2] + l.dir[2] * u + l.normal[2] * t)]; poly([at(0, l.t / 2), at(l.L, l.t / 2), at(l.L, -l.t / 2), at(0, -l.t / 2)], 'OUTLINE', true); const e = at(l.L, 0); text(Math.max(12, e[0] - 4), e[1] - 5, `舌板与轴线夹角 ${f1(p.lipA)}°`, 3); }
  for (const w of r.weights) { circle(X(w.r[0]), Z(w.r[2]), w.D / 2 * S, 'HIDDEN'); }
  if (r.slide) { const s = r.slide; for (const x of [s.x0, s.x1]) for (let i = 0; i < s.N; i++) circle(X(x + (i - (s.N - 1) / 2) * s.D), Z(s.z), s.D / 2 * S, 'HIDDEN'); const h = s.N * s.D / 2, R = s.D / 2; for (const k of [-1, 1]) line(X(s.x0 + h), Z(s.z + k * R), X(s.x1 - h), Z(s.z + k * R), 'HIDDEN'); }
  for (const h of r.hooks) circle(X(h.eye[0]), Z(h.eye[2]), 1.4, 'THIN'); circle(X(r.eye[0]), Z(r.eye[2]), 1.4, 'THIN');
  const mark = (c, name, dy) => { const x = X(c[0]), y = Z(c[2]); circle(x, y, 1.6, 'THIN'); line(x - 2.6, y, x + 2.6, y, 'THIN'); line(x, y - 2.6, x, y + 2.6, 'THIN'); line(x, y, x + 5, y + dy, 'DIM'); text(x + 5.5, y + dy - 1, name, 2.8); };
  const top = Z(p.H * (1 - p.belly)), bot = Z(-p.H * p.belly), low = Math.min(bot, r.lip ? Z(r.lip.root[2] + r.lip.dir[2] * r.lip.L) : bot);
  mark(r.front.c, r.slide ? '重心（配重在前）' : '重心', top - Z(r.front.c[2]) + 5); if (r.slide) mark(r.rear.c, '重心（配重在后）', top - Z(r.rear.c[2]) + 10); mark(r.cb, '浮心', top - Z(r.cb[2]) + 15);
  dimH(X(p.L / 2), X(-p.L / 2), bot, low - 12, f1(p.L)); dimV(top, bot, X(-p.L / 2), X(-p.L / 2) + 14, f1(p.H));
  // 俯视
  poly([...q.map(c => [X(c.x), Y(c.half)]), ...q.slice().reverse().map(c => [X(c.x), Y(-c.half)])], 'OUTLINE', true); line(X(p.L / 2) - 6, y2, X(-p.L / 2) + 6, y2, 'CENTER');
  if (r.lip) { const l = r.lip; poly(lipOutline(l).map(([u, v]) => [X(l.root[0] + l.dir[0] * u), Y(v)]), 'THIN'); }
  dimV(Y(p.W / 2), Y(-p.W / 2), X(-p.L / 2), X(-p.L / 2) + 14, f1(p.W));
  text(cx, top + 25, '侧视图', 4, 'center'); text(cx, Y(p.W / 2) + 4, '俯视图', 4, 'center');
  // 截面
  const cuts = [0.2, p.um, 0.75], bx = 280, sw = p.W * S + 14; cuts.forEach((s, i) => {
    const c = section(p, s), x0 = bx + Math.min(sw, 44) * i, k = S, y0 = 232; poly(Array.from({ length: 72 }, (_, j) => { const [y, z] = ringPoint(c, p.n, j / 72); return [x0 + y * k, y0 + z * k]; }), 'OUTLINE', true); line(x0 - 3, y0, x0 + 3, y0, 'CENTER'); line(x0, y0 - 3, x0, y0 + 3, 'CENTER');
    const nm = 'ABC'[i]; text(x0, y0 + p.H * (1 - p.belly) * k + 5, `${nm}—${nm}`, 3.5, 'center'); text(x0, y0 - p.H * p.belly * k - 6, `离饵头 ${f1(s * p.L)}`, 2.6, 'center'); const xx = X(c.x); line(xx, Z(c.top) + 1, xx, Z(c.top) + 4, 'THIN'); text(xx, Z(c.top) + 5, nm, 3, 'center'); line(xx, Z(-c.bot) - 1, xx, Z(-c.bot) - 4, 'THIN');
  });
  // 舌板展开
  if (r.lip) { const l = r.lip, k = S, x0 = 44, y0 = 88; poly(lipOutline(l).map(([u, v]) => [x0 + v * k, y0 - u * k]), 'OUTLINE', true); text(x0, y0 + 10, `舌板展开（聚碳酸酯，厚 ${f1(l.t)}）`, 3, 'center'); dimH(x0 - l.W / 2 * k, x0 + l.W / 2 * k, y0, y0 + 4, f1(l.W)); dimV(y0, y0 - l.L * k, x0 + l.W / 2 * k, x0 + l.W / 2 * k + 8, f1(l.L)); if (r.onLip) for (const d of [-1.5, 1.5]) circle(x0, y0 - (r.eyeU + d) * k, 0.75 * k); text(x0, y0 - l.L * k - 6, `角部圆角 R${f1(l.r)}`, 2.6, 'center'); }
  // 型值表：离饵头距离、上高、下高、半宽
  const tx = 92, ty = 104; text(tx, ty, '型值表（外形，截面为超椭圆，指数 ' + f2(p.n) + '）', 3.2); const cols = [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
  const row = (y, a) => a.forEach((v, i) => text(tx + 27 * i, y, v, 2.7)); row(ty - 6, ['离饵头', '背高', '腹高', '半宽']); cols.forEach((s, i) => { const c = section(p, s); row(ty - 10.6 - 4.2 * i, [f1(s * p.L), f2(c.top), f2(c.bot), f2(c.half)]); });
  // 部件表
  const bxr = 252; let yy = 176; const put = (a, b) => { text(bxr, yy, a, 2.9); text(bxr + 34, yy, b, 2.9); yy -= 5; }, fromNose = x => f1(p.L / 2 - x);
  text(bxr, yy + 1, '部件和位置（离饵头 / 离轴线高度）', 3.6); yy -= 6;
  put('拴线环', r.onLip ? `舌板上，离舌板根部 ${f1(r.eyeU)}` : `${fromNose(r.eye[0])} / ${f1(r.eye[2])}`); for (const h of r.hooks) { put(h.name + '吊环', `${fromNose(h.eye[0])} / ${f1(h.eye[2])}，钩和环 ${f2(h.m)} g`); put('　型号', `${h.kind === 'single' ? '单钩' : '三本钩'} ${h.label}${h.ring ? `；环 ${h.ring.label}` : ''}`); }
  for (const w of r.weights) put(w.name, `${fromNose(w.r[0])} / ${f1(w.r[2])}，${MATERIALS[p.wMat].name} ${f2(w.m)} g，⌀${f2(w.D)}`);
  if (r.slide) { const s = r.slide; put('移动配重', `${MATERIALS[p.sMat].name} ⌀${f1(s.D)}×${s.N}，共 ${f2(s.m)} g`); put('　前 / 后止点', `${fromNose(s.x0)} / ${fromNose(s.x1)}，高度 ${f1(s.z)}`); }
  put('重心', `${fromNose(r.front.c[0])} / ${f2(r.front.c[2])}${r.slide ? `；配重在后 ${fromNose(r.rear.c[0])}` : ''}`); put('浮心', `${fromNose(r.cb[0])} / ${f2(r.cb[2])}`); put('排水体积', `${f2(r.V / 1000)} cm³`); if (r.inner) put('壁厚', f2(p.wall));
  ['技术要求（建议值，投产前由工艺人员确认）', '1. 未注线性尺寸公差按 GB/T 1804-m；左右对称。', '2. 对开粘合或超声波焊接后做气密检查。', `3. 重量和重心为计算值，${r.coat.m ? `已计涂层 ${f2(r.coat.m)} g` : '未计涂装'}，未计胶水。`, '4. 由 OpenLure 按设计参数生成，未经实物校准。'].forEach((s, i) => text(240, 92 - 6 * i, s, i ? 2.9 : 3.6));
  return { items, scale: S };
}
