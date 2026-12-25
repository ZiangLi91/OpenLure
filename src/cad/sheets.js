// 涂装图、注塑件图、模具装配图、镶件图（A3）。模具图的轮廓直接取自实体的切片，不另外画。
import { COATS, MATERIALS } from '../core/lure.js';
import { section } from '../core/shape.js';
import { backLine, bellyLine, eyeAt, FINISH, headLine, marks, PATTERNS } from '../core/paint.js';
import { textWidth } from './export.js';

const f1 = v => String(+v.toFixed(1)), f2 = v => String(+v.toFixed(2)), SCALES = [4, 3, 2.5, 2, 1.5, 1, 0.75, 0.5, 0.4, 0.3, 0.25, 0.2];
/** 图框、标题栏和常用画法。 */
function sheet(info, title, S, extra = []) {
  const items = [], line = (x1, y1, x2, y2, layer = 'OUTLINE') => items.push({ t: 'line', x1, y1, x2, y2, layer }), circle = (x, y, R, layer = 'OUTLINE') => items.push({ t: 'circle', x, y, R, layer }), text = (x, y, s, h = 3.2, align = 'left', rot = 0) => items.push({ t: 'text', x, y, s, h, align, rot, layer: 'TEXT' });
  const poly = (pts, layer = 'OUTLINE', close = true) => { for (let i = 1; i < pts.length; i++) line(...pts[i - 1], ...pts[i], layer); if (close && pts.length > 2) line(...pts.at(-1), ...pts[0], layer); }, rect = (x, y, w, h, layer) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], layer), fill = (pts, rgb) => items.push({ t: 'fill', pts, rgb, layer: 'THIN' });
  const tri = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a), L = 2.6, w = 0.45; items.push({ t: 'fill', pts: [[x, y], [x - L * c + w * s, y - L * s - w * c], [x - L * c - w * s, y - L * s + w * c]], layer: 'DIM' }); };
  const dimH = (a, b, from, y, label) => { const u = y > from ? 1 : -1; for (const x of [a, b]) line(x, from + u, x, y + u * 1.5, 'DIM'); const [l, h] = a < b ? [a, b] : [b, a]; if (h - l < textWidth(label, 3) + 6) { tri(l, y, 0); tri(h, y, Math.PI); line(l - 5, y, h + 5, y, 'DIM'); text(h + 6, y - 1, label, 3); } else { line(l, y, h, y, 'DIM'); tri(l, y, Math.PI); tri(h, y, 0); text((a + b) / 2, y + 0.8, label, 3, 'center'); } };
  const dimV = (a, b, from, x, label) => { const u = x > from ? 1 : -1, lo = Math.min(a, b), hi = Math.max(a, b); for (const y of [a, b]) line(from + u, y, x + u * 1.5, y, 'DIM'); if (hi - lo < textWidth(label, 3) + 6) { tri(x, lo, Math.PI / 2); tri(x, hi, -Math.PI / 2); line(x, lo - 5, x, hi + 5, 'DIM'); text(x - 0.8, hi + 6 + textWidth(label, 3) / 2, label, 3, 'center', 90); } else { line(x, lo, x, hi, 'DIM'); tri(x, hi, Math.PI / 2); tri(x, lo, -Math.PI / 2); text(x - 0.8, (a + b) / 2, label, 3, 'center', 90); } };
  /** 45° 剖面线：对多边形组做奇偶扫描。 */
  const hatch = (polys, gap = 2.2, flip = false) => { const c = Math.SQRT1_2, R = ([x, y]) => flip ? [(x - y) * c, (x + y) * c] : [(x + y) * c, (y - x) * c], B = ([u, v]) => flip ? [(u + v) * c, (v - u) * c] : [(u - v) * c, (u + v) * c], P = polys.map(q => q.map(R)); let lo = Infinity, hi = -Infinity; for (const q of P) for (const v of q) { lo = Math.min(lo, v[1]); hi = Math.max(hi, v[1]); } for (let y = Math.ceil(lo / gap) * gap + 0.0137; y < hi; y += gap) { const xs = []; for (const q of P) q.forEach((a, i) => { const b = q[(i + 1) % q.length]; if (a[1] <= y !== b[1] <= y) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }); xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.15) line(...B([xs[i], y]), ...B([xs[i + 1], y]), 'DIM'); } };
  const bubble = (n, x, y, X, Y) => { line(x, y, X, Y, 'DIM'); circle(x, y, 0.5, 'DIM'); circle(X, Y, 3.2, 'THIN'); text(X, Y - 1.1, String(n), 3, 'center'); };
  rect(10, 10, 400, 277, 'FRAME'); rect(230, 10, 180, 44, 'FRAME'); for (const y of [21, 32, 43]) line(230, y, 410, y, 'THIN'); line(320, 10, 320, 54, 'THIN');
  [`名称：${info.name || '假饵'} ${title}`, `图号：${info.number || 'OL-001'}${info.suffix || ''}`, ...extra].slice(0, 4).forEach((s, i) => text(233, 46.5 - 11 * i, s, textWidth(s, 3.6) > 84 ? 2.9 : 3.6)); [`比例：${S}:1（A3）`, '单位：mm', `日期：${info.date || ''}`, '状态：草稿，未审核'].forEach((s, i) => text(323, 46.5 - 11 * i, s, 3.6));
  return { items, line, circle, text, poly, rect, fill, dimH, dimV, hatch, bubble, tri };
}
const fit = (...pairs) => SCALES.find(s => pairs.every(([v, room]) => v * s <= room)) || SCALES.at(-1);

/** 涂装图：侧视图上的分色线、图案和眼睛位置，色卡，涂层表。 */
export function paintSheet(r, info = {}) {
  const p = r.p, S = fit([p.L, 250], [p.H, 90]), d = sheet({ ...info, suffix: '-T' }, '涂装图', S, [`总膜厚：${f1(r.coat.t * 1000)} µm，增重 ${f2(r.coat.m)} g`, `表面效果：${FINISH[p.pFin]}`]), { line, circle, text, poly, rect, fill, dimH, dimV } = d;
  const cx = 24 + p.L / 2 * S, cy = 205, X = x => cx - x * S, Z = z => cy + z * S, N = 100, ss = Array.from({ length: N + 1 }, (_, i) => (1 - Math.cos(Math.PI * i / N)) / 2), q = ss.map(s => section(p, s)), low = Z(-p.H * p.belly), high = Z(p.H * (1 - p.belly));
  poly([...q.map(c => [X(c.x), Z(c.top)]), ...q.slice().reverse().map(c => [X(c.x), Z(-c.bot)])]);
  const from = p.pHeadU > 0 ? p.pHeadU + 0.02 : 0.01, mid = ss.filter(s => s > from && s < 0.99).map(s => p.L * (0.5 - s)); poly(mid.map(x => [X(x), Z(backLine(p, x))]), 'HIDDEN', false); poly(mid.map(x => [X(x), Z(bellyLine(p, x))]), 'HIDDEN', false);
  for (const m of marks(p)) m.t === 'circle' ? circle(X(m.x), Z(m.z), m.R * S, 'THIN') : poly(m.pts.map(v => [X(v[0]), Z(v[1])]), 'THIN', !!m.close);
  const h = headLine(p); if (h) poly(h.filter(([x, z]) => { const c = section(p, 0.5 - x / p.L); return z < c.top && z > -c.bot; }).map(v => [X(v[0]), Z(v[1])]), 'OUTLINE', false);
  const e = eyeAt(p); circle(X(e[0]), Z(e[1]), p.eyeD / 2 * S); line(X(e[0]) - 4, Z(e[1]), X(e[0]) + 4, Z(e[1]), 'CENTER'); line(X(e[0]), Z(e[1]) - 4, X(e[0]), Z(e[1]) + 4, 'CENTER');
  dimH(X(p.L / 2), X(e[0]), high, high + 9, f1(p.L / 2 - e[0])); dimH(X(p.L / 2), X(-p.L / 2), low, low - 12, f1(p.L)); dimV(high, low, X(-p.L / 2), X(-p.L / 2) + 14, f1(p.H)); text(cx, high + 20, '左侧（右侧对称）', 4, 'center');
  text(X(-p.L / 2) + 24, Z(p.H * 0.28), '背色', 3); text(X(-p.L / 2) + 24, Z(0), '侧色', 3); text(X(-p.L / 2) + 24, Z(-p.H * 0.32), '腹色', 3);
  const sw = [['背色', p.pBack], ['侧色', p.pSide], ['腹色', p.pBelly], ...(p.pPat === 'none' ? [] : [[`图案：${PATTERNS[p.pPat]}`, p.pMark]]), ...(p.pHeadU > 0 ? [['头色', p.pHeadC]] : []), [`眼睛 ⌀${f1(p.eyeD)}`, p.eyeC]]; text(24, 122, '色卡（sRGB 值，屏幕和打印会有色差，以实物样板为准）', 3.4);
  sw.forEach(([n, c], i) => { const x = 24 + (i % 3) * 62, y = 104 - Math.floor(i / 3) * 24; fill([[x, y], [x + 18, y], [x + 18, y + 12], [x, y + 12]], c); rect(x, y, 18, 12, 'THIN'); text(x + 21, y + 7, n, 3); text(x + 21, y + 1.5, c.toUpperCase(), 3); });
  let y = 122; const col = [240, 268, 300, 336, 372]; text(240, y, '涂层（从里到外）', 3.6); y -= 7; ['层', '干膜 µm', '假设密度', '干膜重 g', '占比'].forEach((s, i) => text(col[i], y, s, 2.9)); for (const [k, n, rho] of COATS) { y -= 6; const m = r.coat.m ? (r.coat.A || r.area) * p[k] / 1e6 * rho : 0; [n, f1(p[k]), f2(rho), f2(m), r.coat.m ? `${f1(m / r.coat.m * 100)}%` : '—'].forEach((s, i) => text(col[i], y, s, 2.9)); } y -= 6; text(240, y, `喷涂面积 ${f1(r.area / 100)} cm²（两侧合计，不含舌板）`, 2.9);
  ['技术要求（建议值）', '1. 虚线是颜色过渡的中线，用喷笔做渐变。', '2. 吊环孔、舌板和舌板槽喷涂前要遮蔽。', '3. 每层干透再喷下一层，时间按涂料说明书。', '4. DXF 为 1:1，可直接切割遮喷板。'].forEach((s, i) => text(24, 48 - 6 * i, s, i ? 2.9 : 3.4));
  return { items: d.items, scale: S, title: '涂装图' };
}

/** 注塑件图：左右壳内侧视图（实体切片），结构尺寸表。 */
export function shellSheet(r, m, info = {}) {
  const p = r.p, D = m.data, S = fit([p.L, 190], [p.H, 66]), d = sheet({ ...info, suffix: '-Z' }, '注塑外壳', S, [`材料：${MATERIALS[p.material].name}`, `单只重：${f2(D.mass / D.pairs)} g（左右壳合计）`]), { circle, text, poly, line, dimH, dimV, hatch, bubble } = d;
  const views = [['left', '左壳（内侧）', 228], ['right', '右壳（内侧）', 128]], x0 = 28 + p.L / 2 * S;
  for (const [k, n, cy] of views) { const at = q => q.map(([x, y]) => [x0 - x * S, cy + (k === 'left' ? -y : y) * S * (k === 'left' ? 1 : 1)]), v = m.inside[k], open = v.open.map(at); for (const q of v.outline) poly(at(q), 'THIN'); for (const q of open) poly(q); hatch(open, 1.6); text(x0, cy + p.H * (1 - p.belly) * S + 8, n, 3.8, 'center'); line(x0 - p.L / 2 * S - 5, cy, x0 + p.L / 2 * S + 5, cy, 'CENTER'); const lo = cy - p.H * p.belly * S, hi = cy + p.H * (1 - p.belly) * S; dimH(x0 - p.L / 2 * S, x0 + p.L / 2 * S, lo, lo - 9, f1(p.L)); if (k === 'left') { dimV(lo, hi, x0 + p.L / 2 * S, x0 + p.L / 2 * S + 12, f1(p.H)); } D.dowels.forEach(([x, z], i) => { circle(x0 - x * S, cy + z * S, 1, 'DIM'); text(x0 - x * S + 1.8, cy + z * S + 1, `P${i + 1}`, 2.4); }); }
  let y = 272; const T = (a, b) => { text(252, y, a, 2.9); text(296, y, b, 2.9); y -= 5.4; }; text(252, y, '结构尺寸', 3.6); y -= 6.5;
  T('外壳壁厚', f2(p.wall)); T('筋厚（分模面处）', `${f2(D.rib)}（壁厚的 ${Math.round(D.rib / p.wall * 100)}%）`); T('筋和柱的拔模', '单边 0.5°'); T('半壳高度', f1(p.W / 2)); T('吊环窝', '⌀5.9×1.3（两半合计），中柱 ⌀2.2'); T('吊环', '线径 1.0，外径 5.5 的八字环');
  if (r.lip) T('舌板槽', `宽 ${f1(r.lip.W + 0.1)}，厚 ${f2(r.lip.t + 0.1)}，与轴线 ${f1(p.lipA)}°`); T('定位销 / 套', `⌀${f1(D.dowelD)}×1.8 / ⌀${f2(D.dowelD + 0.3)}×2.2`); D.dowels.forEach(([x, z], i) => T(`　P${i + 1}`, `离饵头 ${f1(p.L / 2 - x)}，高 ${f1(z)}`));
  for (const w of r.weights) T(w.name, `仓 ⌀${f2(w.D + 0.3)}，离饵头 ${f1(p.L / 2 - w.r[0])}，高 ${f1(w.r[2])}`); if (r.slide) T('移动配重轨道', `⌀${f1(r.slide.D + 0.3)}，高 ${f1(r.slide.z)}`); T('开模方向倒扣', D.undercut < 0.002 ? '无（按 0.4 mm 网格检查）' : `${f1(D.undercut * 100)}% 面积有倒扣`);
  y -= 2; ['技术要求（建议值，由模具厂和塑胶厂确认）', '1. 未注线性尺寸公差按 GB/T 1804-m。', '2. 剖面线处为分模面上的料，两半配对生产。', '3. 超声波焊接时在左壳分模面加 90° 导能筋，高约 0.3，', '　 右壳不加；胶粘则不需要。', '4. 焊接后逐只做水下气密检查。', '5. 外表面不得有顶针印，浇口修平到 0.1 以内。'].forEach((s, i) => { text(252, y, s, i ? 2.8 : 3.4); y -= 5.2; });
  return { items: d.items, scale: S, title: '注塑件图' };
}

/** 模架尺寸：由镶件大小按常见做法推出，供选标准模架时参考。 */
export function moldBase(D) {
  const up = (v, q) => Math.ceil(v / q) * q, [bx, by, hA, hB] = D.box, w = up(by + 90, 10), l = up(bx + 90, 10), stroke = up(D.deep + 15, 5); // 顶出行程：塑件高度加余量
  const t = { top: 25, A: up(hA + 25, 5), B: up(hB + 30, 5), ejA: 15, ejB: 20, bottom: 25 }; t.C = up(t.ejA + t.ejB + stroke + 10, 10); t.sum = t.top + t.A + t.B + t.C + t.bottom; return { w, l, t, stroke, open: up(2 * D.deep + 60 + t.A, 10) };
}
/** 模具装配图：剖面、动模平面、明细和工艺参数。 */
export function moldSheet(r, m, info = {}) {
  const D = m.data, B = moldBase(D), t = B.t, S = fit([B.w, 175], [t.sum, 158], [B.l, 150]), d = sheet({ ...info, suffix: '-M' }, '注塑模装配图', S, [`型腔：${D.pairs} 对（左右壳各 ${D.pairs} 件）`, `收缩率：${f2(D.shrink)}%`]), { line, circle, text, poly, rect, dimH, dimV, hatch, bubble } = d;
  const cx = 30 + B.w * S / 2, z0 = 62 + (t.bottom + t.C + t.B) * S, X = y => cx + y * S, Z = z => z0 + z * S, w2 = B.w / 2, bk = (y0, y1, a, b, layer) => rect(X(y0), Z(a), (y1 - y0) * S, (b - a) * S, layer);
  // 板：分型面 z = 0
  bk(-w2 - 12, w2 + 12, t.A, t.A + t.top); bk(-w2, w2, 0, t.A); bk(-w2, w2, -t.B, 0); const zc = -t.B - t.C, cw = Math.min(38, B.w * 0.16); bk(-w2, -w2 + cw, zc, -t.B); bk(w2 - cw, w2, zc, -t.B); bk(-w2 - 12, w2 + 12, zc - t.bottom, zc); const eb = w2 - cw - 3; bk(-eb, eb, zc + 4, zc + 4 + t.ejB); bk(-eb, eb, zc + 4 + t.ejB, zc + 4 + t.ejB + t.ejA);
  const map = polys => polys.map(q => q.map(([y, z]) => [X(y), Z(z)])), secA = map(m.views.sectionA), secB = map(m.views.sectionB), secP = map(m.views.sectionP), secR = map(m.views.sectionR); for (const q of [...secA, ...secB]) poly(q); hatch(secA, 2.4); hatch(secB, 2.4, true); for (const q of [...secP, ...secR]) poly(q); hatch(secP, 0.9);
  // 浇口套、定位圈、导柱、顶针、复位杆、水道
  const [bx, by] = D.box, near = v => Math.abs(v) < 1e9; bk(-8, 8, t.A + 5, t.A + t.top, 'THIN'); bk(-6, -D.runner.sprue.d0 / 2, D.box[2], t.A + 5, 'THIN'); bk(D.runner.sprue.d0 / 2, 6, D.box[2], t.A + 5, 'THIN'); bk(-50 > -w2 ? -50 : -w2, 50 < w2 ? 50 : w2, t.A + t.top, t.A + t.top + 8); 
  for (const s of [-1, 1]) { const g = s * (w2 - 16); bk(g - 8, g + 8, -t.B, t.A - 5, 'HIDDEN'); line(X(g), Z(t.A), X(g), Z(-t.B) - 2, 'CENTER'); const rp = s * (by / 2 + 14); if (Math.abs(rp) < eb - 6) bk(rp - 5, rp + 5, zc + 4 + t.ejB, 0, 'HIDDEN'); }
  const ys = [...new Set(D.pins.map(q => +q.y.toFixed(1)))]; for (const y of ys) { const q = D.pins.find(v => +v.y.toFixed(1) === y); bk(y - D.ejector / 2, y + D.ejector / 2, zc + 4 + t.ejB, q.z, 'HIDDEN'); }
  const top = t.A + t.top, lbl = [['定模座板', t.top, t.A + t.top / 2], ['定模板 A', t.A, t.A / 2 + 6], ['动模板 B', t.B, -t.B / 2], ['垫块 C', t.C, zc + t.C / 2], ['动模座板', t.bottom, zc - t.bottom / 2]], rx = X(w2 + 12) + 9;
  let a = zc - t.bottom; for (const [k, h] of [['动模座板', t.bottom], ['垫块', t.C], ['B', t.B], ['A', t.A], ['定模座板', t.top]]) { dimV(Z(a), Z(a + h), X(w2 + 12) - (k === 'A' || k === 'B' || k === '垫块' ? 0 : 0), rx, f1(h)); a += h; } dimV(Z(zc - t.bottom), Z(top), X(w2 + 12), rx + 11, f1(t.sum)); dimH(X(-w2), X(w2), Z(zc - t.bottom), Z(zc - t.bottom) - 8, f1(B.w));
  text(cx, Z(top + 8) + 6, `剖面（过浇口，x = ${f1(D.cutX)}${D.pairs > 1 ? '；主流道在 x = 0' : ''}）`, 3.8, 'center');
  const L = X(-w2 - 12) - 7; [[1, X(-w2 - 6), Z(t.A + t.top / 2)], [2, X(-w2 + 4), Z(t.A - 6)], [3, X(-by / 2 + 3), Z(D.box[2] - 5)], [4, X(-by / 2 + 3), Z(-D.box[3] + 5)], [5, X(-w2 + 4), Z(-t.B + 6)], [6, X(-w2 + 5), Z(zc + t.C / 2)], [7, X(-eb + 4), Z(zc + 4 + t.ejB + t.ejA / 2)], [8, X(-eb + 4), Z(zc + 4 + t.ejB / 2)], [9, X(-w2 - 6), Z(zc - t.bottom / 2)]].forEach(([n, x, y], i, all) => { const yy = Z(top) - (Z(top) - Z(zc - t.bottom)) * i / (all.length - 1); bubble(n, x, y, Math.max(16, L), yy); });
  // 局部放大
  { const V = m.views.detail, ds = fit([2 * V.win, 165], [V.zhi - V.zlo, 62]), dx = 24 + V.win * ds, dz = 280 - 9 - V.zhi * ds, mp = q => q.map(([y, z]) => [dx + y * ds, dz + z * ds]); if (Z(top + 8) + 14 < dz + V.zlo * ds) { const a = V.A.map(mp), b = V.B.map(mp), c = V.P.map(mp), e = V.R.map(mp); for (const q of [...a, ...b]) poly(q, 'THIN'); hatch(a, 3); hatch(b, 3, true); for (const q of [...c, ...e]) poly(q); hatch(c, 1); text(dx, dz + V.zhi * ds + 3, `型腔处局部放大 ${ds}:1`, 3.4, 'center'); } }
  // 动模平面
  const px = 318, py = 214, k = Math.min(S, 150 / B.l, 86 / B.w), P = (x, y) => [px + x * k, py + y * k]; rect(px - B.l / 2 * k, py - B.w / 2 * k, B.l * k, B.w * k); for (const q of m.views.core) poly(q.map(v => P(...v)), 'THIN'); rect(px - bx / 2 * k, py - by / 2 * k, bx * k, by * k); for (const q of m.views.cavity) if (q.length > 8) poly(q.map(v => P(...v)), 'THIN');
  for (const y of D.cool.B) { const a = P(-B.l / 2, y), b = P(B.l / 2, y); for (const e of [-1, 1]) line(a[0], a[1] + e * D.cool.d / 2 * k, b[0], b[1] + e * D.cool.d / 2 * k, 'HIDDEN'); } for (const q of D.pins) circle(...P(q.x, q.y), D.ejector / 2 * k); for (const s of [-1, 1]) for (const e of [-1, 1]) { circle(...P(s * (B.l / 2 - 16), e * (B.w / 2 - 16)), 8 * k); }
  dimH(px - B.l / 2 * k, px + B.l / 2 * k, py - B.w / 2 * k, py - B.w / 2 * k - 7, f1(B.l)); text(px, py + B.w / 2 * k + 4, '动模平面（从分型面看）', 3.8, 'center');
  // 明细和参数
  let y = 152; const T = (n, a, b, x = 238) => { text(x, y, n, 2.7); text(x + 7, y, a, 2.7); text(x + 33, y, b, 2.7); y -= 4.7; }; text(238, y + 1, '明细（钢材为建议）', 3.4); y -= 5; const sz = (h, a = B.l, b = B.w) => `${f1(a)}×${f1(b)}×${f1(h)}`;
  T('1', '定模座板', `${sz(t.top, B.l, B.w + 24)}，中碳钢`); T('2', '定模板 A', `${sz(t.A)}，中碳钢`); T('3', '型腔镶件', `${sz(D.box[2], bx, by)}，P20`); T('4', '型芯镶件', `${sz(D.box[3], bx, by)}，P20`); T('5', '动模板 B', `${sz(t.B)}，中碳钢`); T('6', '垫块', `${f1(B.l)}×${f1(cw)}×${f1(t.C)}，2 件`); T('7', '推杆固定板', `厚 ${t.ejA}`); T('8', '推板', `厚 ${t.ejB}`); T('9', '动模座板', `${sz(t.bottom, B.l, B.w + 24)}`); T('10', '顶针', `⌀${f1(D.ejector)}，${D.pins.length} 根`); T('11', '导柱导套', '⌀16，4 套'); T('12', '复位杆', '⌀10，4 根');
  y = 153; const x2 = 326, G = (a, b) => { text(x2, y, a, 2.7); text(x2 + 32, y, b, 2.7); y -= 4.7; }; text(x2, y, '计算参数', 3.4); y -= 5; G('投影面积', `${f1((D.area + D.areaR) / 100)} cm²（含流道）`); G('锁模力', `${Math.ceil(D.clamp / 10) * 10} kN（35 MPa×1.15）`); G('每模射出', `${f1(D.shot)} g，水口料 ${f1(D.scrap)} g`); G('分流道 / 主流道', `⌀${f1(D.runner.D)} / ⌀${f1(D.runner.sprue.d0)}–${f1(D.runner.sprue.d1)}`); G('侧浇口', `厚 ${f2(D.gate.t)}×宽 ${f1(D.gate.w)}`); G('排气槽', `深 ${D.vent}，长 1.5，后接深 0.5`); G('冷却水道', `⌀${f1(D.cool.d)}，定模 ${D.cool.A.length} 条，动模 ${D.cool.B.length} 条`); G('冷却时间', `${f1(D.coolT)} s（公式）`); G('成型周期', `约 ${f1(D.cycle)} s（其余 ${f1(D.other)} s 为估计）`); G('顶出行程', `${f1(B.stroke)}`); G('开模行程', `≥ ${f1(B.open)}`);
  const notes = ['技术要求（建议值，投产前由模具设计人员审核）', '1. 模架按图中尺寸就近选标准件。', '2. 型腔抛光到涂装要求，型芯火花纹即可。', '3. 分型面配合间隙小于排气槽深度。', '4. 试模后按实测收缩率修正型腔。']; y = 84; notes.forEach((s, i) => { text(238, y, s, i ? 2.8 : 3.2); y -= 5; });
  return { items: d.items, scale: S, title: '模具装配图' };
}

/** 型腔、型芯镶件图：平面轮廓来自实体，坐标表给出浇口、顶针、水道。 */
export function insertSheet(r, m, info = {}) {
  const D = m.data, [bx, by, hA, hB] = D.box, S = fit([bx, 178], [by, 92]), d = sheet({ ...info, suffix: '-X' }, '型腔和型芯镶件', S, ['材料：P20 预硬钢（建议）', `收缩率 ${f2(D.shrink)}% 已计入`]), { line, circle, text, poly, rect, dimH, dimV } = d;
  const c1 = [18 + 96, 222], c2 = [18 + 96, 92], views = [[c1, m.views.cavity, '型腔镶件（定模，从分型面看）', D.cool.A, hA, D.cool.zA], [c2, m.views.core, '型芯镶件（动模，从分型面看）', D.cool.B, hB, -D.cool.zB]];
  for (const [[x0, y0], polys, name, cool, h, zc] of views) { const P = ([x, y]) => [x0 + x * S, y0 + y * S]; for (const q of polys) poly(q.map(P)); if (polys === m.views.core) { rect(x0 - bx / 2 * S, y0 - by / 2 * S, bx * S, by * S); } for (const y of cool) { for (const e of [-1, 1]) line(x0 - bx / 2 * S, y0 + (y + e * D.cool.d / 2) * S, x0 + bx / 2 * S, y0 + (y + e * D.cool.d / 2) * S, 'HIDDEN'); }
    line(x0 - bx / 2 * S - 4, y0, x0 + bx / 2 * S + 4, y0, 'CENTER'); line(x0, y0 - by / 2 * S - 4, x0, y0 + by / 2 * S + 4, 'CENTER'); text(x0, y0 + by / 2 * S + 5, `${name}，厚 ${f1(h)}，水道中心离分型面 ${f1(zc)}`, 3.2, 'center'); dimH(x0 - bx / 2 * S, x0 + bx / 2 * S, y0 - by / 2 * S, y0 - by / 2 * S - 7, f1(bx)); dimV(y0 - by / 2 * S, y0 + by / 2 * S, x0 + bx / 2 * S, x0 + bx / 2 * S + 9, f1(by)); }
  const show = D.pins.slice(0, 24); show.forEach((q, i) => { const x = c2[0] + q.x * S, y = c2[1] + q.y * S; circle(x, y, D.ejector / 2 * S); text(x + D.ejector / 2 * S + 0.5, y + 0.5, String(i + 1), 2.2); });
  let y = 276; const x0 = 236; text(x0, y, '坐标（原点为镶件中心，x 朝饵头，y 朝图上方）', 3.4); y -= 6; for (const c of [0, 86]) ['顶针', 'x', 'y', '顶端 z'].forEach((v, j) => text(x0 + c + j * 18, y, v, 2.9)); y -= 4.6; const y1 = y; show.forEach((q, i) => { const c = i % 2 ? 86 : 0; if (i % 2 === 0 && i) y -= 4.4; [String(i + 1), f2(q.x), f2(q.y), f2(q.z)].forEach((s, j) => text(x0 + c + j * 18, y, s, 2.6)); }); y -= 7;
  if (D.pins.length > show.length) { text(x0, y, `其余 ${D.pins.length - show.length} 根按各腔相同位置重复。`, 2.7); y -= 5; }
  const T = s => { text(x0, y, s, 2.8); y -= 4.9; }; T(`浇口中心：${D.sites.map(([x, yy]) => `(${f1(x)}, ${f1(yy)})`).join(' ')}`); T(`浇口在流道两侧各一个，厚 ${f2(D.gate.t)}，宽 ${f1(D.gate.w)}，开在定模`); T(`分流道 ⌀${f1(D.runner.D)} 圆形，两侧各半；主流道单边 1.5°`); T(`定模水道 y：${D.cool.A.map(f1).join('，')}`); T(`动模水道 y：${D.cool.B.map(f1).join('，')}`); T(`水道 ⌀${f1(D.cool.d)}，中心离型腔底约 ${f1(D.cool.zA - D.deep)}`); T(`拉料杆 ⌀${f1(Math.min(6, D.runner.D))}，在 (0, 0)`); T(`型腔深 ${f2(D.deep)}（含收缩）`);
  y = Math.min(y - 3, 100); ['说明', '1. 曲面以随附的 STL 或 3MF 网格为准，本图用于定位和核对。', '2. 顶针顶面按内腔曲面修形。', '3. 固定螺钉、吊模孔和水嘴由模具厂按模架布置。'].forEach((s, i) => { text(x0, y, s, i ? 2.8 : 3.2); y -= 5; });
  return { items: d.items, scale: S, title: '镶件图' };
}
