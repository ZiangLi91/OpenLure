// “涂装和配件”页：钩位、钩和环的型号、配色、涂层。
import { HOOKS, hookKeys, hookWidth, nearestHook, nearestRing, RINGS, ringKeys, SOURCES } from '../core/fittings.js';
import { FINISH, PATTERNS, SCHEMES } from '../core/paint.js';
import { el, group, note, pickRow } from './dom.js';

const mm = (key, label, min, max, step = 0.5) => ({ key, label, min, max, step, unit: 'mm' });
export const HOOK_FIELDS = [1, 2, 3].map(i => [mm(`hook${i}X`, '离饵头', 0, 220), { key: `hook${i}M`, label: '自填重量（不含开口环）', min: 0, max: 12, step: 0.01, unit: 'g' }]);
export const PAINT_FIELDS = [
  { key: 'pSize', label: '图案大小', min: 1, max: 12, step: 0.1, unit: 'mm' }, { key: 'pNum', label: '图案个数', min: 1, max: 30, step: 1, unit: '个' }, { key: 'pHeadU', label: '头色长度（占全长，0 为没有）', min: 0, max: 0.5, step: 0.01, unit: '' }, { key: 'eyeD', label: '眼睛贴直径', min: 2, max: 14, step: 0.5, unit: 'mm' }];
export const COAT_FIELDS = [['coatP', '底漆干膜'], ['coatC', '色漆干膜'], ['coatT', '面漆干膜']].map(([key, label]) => ({ key, label, min: 0, max: 600, step: 5, unit: 'µm' }));
const COLOURS = [['pBack', '背色'], ['pSide', '侧色'], ['pBelly', '腹色'], ['pMark', '图案色'], ['pHeadC', '头色'], ['eyeC', '眼睛色']];
/** 读取保存的设计时用来校验的全部字段。 */
export const FINISH_FIELDS = [...HOOK_FIELDS.flat(), ...PAINT_FIELDS, ...COAT_FIELDS, { key: 'hookN', min: 0, max: 3, step: 1 }, ...[1, 2, 3].flatMap(i => [{ key: `hook${i}K`, options: ['manual', 'none', ...hookKeys] }, { key: `hook${i}R`, options: ['none', ...ringKeys] }]), { key: 'lineR', options: ['none', ...ringKeys] }, { key: 'pPat', options: Object.keys(PATTERNS) }, { key: 'pFin', options: Object.keys(FINISH) }, { key: 'build', options: ['print', 'inject'] }, ...COLOURS.map(([key]) => ({ key, colour: true }))];
/** 旧版设计文件没有钩和环的型号：按自填重量处理，不加涂层。 */
export const LEGACY = { hookN: 2, hook1K: 'manual', hook1R: 'none', hook2K: 'manual', hook2R: 'none', lineR: 'none', coatP: 0, coatC: 0, coatT: 0 };

export function finishPanel({ params: p, lure, set, setMany, control, redraw, sheets }) {
  const change = o => { setMany(o); redraw(); }, series = k => String(k).split(':')[0];
  const seriesPick = (label, id, value, on) => { const s = el('select', { id }); const og = (n, list) => { const g = el('optgroup', { label: n }); g.append(...list.map(([k, t]) => new Option(t, k))); s.append(g); }; og('三本钩', Object.entries(HOOKS).filter(q => q[1].kind === 'treble').map(([k, q]) => [k, q.name])); og('单钩', Object.entries(HOOKS).filter(q => q[1].kind === 'single').map(([k, q]) => [k, q.name])); og('其他', [['manual', '自填重量'], ['none', '不装钩']]); s.value = value; s.onchange = () => on(s.value); return el('div', { className: 'row pick' }, el('label', { textContent: label, htmlFor: id }), s); };
  const ringRows = (key, m) => { const v = p[key], k = series(v); return [pickRow(key === 'lineR' ? '拴线端开口环' : '开口环', `x-${key}`, [['none', '不装'], ...Object.entries(RINGS).map(([a, q]) => [a, q.name])], k, a => change({ [key]: a === 'none' ? 'none' : nearestRing(a, m) })), ...k !== 'none' ? [pickRow('环的号数', `x-${key}n`, RINGS[k].sizes.map(([n, q]) => [`${k}:${n}`, `${n}，外径 ${q.od}，${(q.lb * 0.4536).toFixed(0)} kg`]), v, a => change({ [key]: a }))] : []]; };
  const mounts = Array.from({ length: p.hookN }, (_, j) => { const i = j + 1, K = p[`hook${i}K`], k = series(K), [fx, fm] = HOOK_FIELDS[j], h = lure.hooks.find(q => q.key === K && Math.abs(q.eye[0] - Math.max(-p.L / 2, p.L / 2 - p[`hook${i}X`])) < p.L * 0.08), now = h?.hm ?? 0.5;
    return group(`钩位 ${i}`, seriesPick('鱼钩', `x-hook${i}K`, k, a => change({ [`hook${i}K`]: HOOKS[a] ? nearestHook(a, now) : a, ...(a === 'manual' ? { [`hook${i}M`]: +now.toFixed(2) } : {}) })), ...HOOKS[k] ? [pickRow('钩的号数', `x-hook${i}n`, HOOKS[k].sizes.map(([n, m]) => [`${k}:${n}`, `${n}  ${m} g`]), K, a => change({ [`hook${i}K`]: a }))] : [], ...k === 'manual' ? [control(fm)] : [], ...k !== 'none' ? [...ringRows(`hook${i}R`, 0.12), control(fx)] : []); });
  const colour = ([k, n]) => { const i = el('input', { type: 'color', id: `c-${k}`, value: p[k] }); i.oninput = () => set(k, i.value); return el('div', { className: 'row colour' }, el('label', { textContent: n, htmlFor: i.id }), i); }, used = COLOURS.filter(([k]) => (k !== 'pMark' || p.pPat !== 'none') && (k !== 'pHeadC' || p.pHeadU > 0));
  const scheme = Object.keys(SCHEMES).find(k => Object.entries(SCHEMES[k].p).every(([a, v]) => p[a] === v)) || '', pats = PAINT_FIELDS.filter(q => q.key === 'pHeadU' || q.key === 'eyeD' || p.pPat !== 'none' && (q.key === 'pSize' || p.pPat === 'bars' || p.pPat === 'dots'));
  return [group('钩位', pickRow('钩位数量', 'x-hookN', [0, 1, 2, 3].map(n => [n, n ? `${n} 个` : '不装钩']), p.hookN, v => change({ hookN: +v, ...(+v === 3 && p.hookN < 3 ? { hook3X: Math.round((p.hook1X + p.hook2X) / 2), hook3K: p.hook1K, hook3M: p.hook1M, hook3R: p.hook1R } : {}) })), el('p', { className: 'hint', textContent: '钩和环的重量会计入总重、重心和水中动作。换号数后请回“设计”页看配平。' })), ...mounts,
    group('拴线端', ...ringRows('lineR', 0.12)),
    group('配色', pickRow('从方案开始', 'x-scheme', [['', '自定义'], ...Object.entries(SCHEMES).map(([k, q]) => [k, q.name])], scheme, k => k && change({ ...SCHEMES[k].p })), ...used.map(colour), pickRow('图案', 'x-pPat', Object.entries(PATTERNS), p.pPat, v => change({ pPat: v })), ...pats.map(control), pickRow('表面效果', 'x-pFin', Object.entries(FINISH), p.pFin, v => set('pFin', v))),
    group('涂层厚度', ...COAT_FIELDS.map(control), el('p', { className: 'hint', textContent: '喷涂面漆常在几十微米，刷环氧会厚得多。密度按 1.4、1.3、1.15 假设。涂好后称一下增重，再把厚度改到对得上。' })),
    group('涂装图（A3）', el('div', { className: 'actions' }, ...sheets), note('DXF 按 1:1 输出分色线和图案，可以切遮喷板。'))];
}
/** 配件明细表。 */
export function fittingTable(lure) {
  const rows = [], lb = v => `${(v * 0.4536).toFixed(0)} kg（${v} lb）`, link = k => { const s = SOURCES[k]; return s ? el('a', { href: s[1], textContent: s[0], target: '_blank', rel: 'noopener' }) : '自己填写'; };
  for (const h of lure.hooks) { rows.push([h.name, `${h.kind === 'single' ? '单钩' : '三本钩'} ${h.label}`, `${h.hm.toFixed(2)} g`, h.kind === 'single' ? `长约 ${h.reach.toFixed(0)} mm（估算）` : `长约 ${h.reach.toFixed(0)}、宽约 ${hookWidth(h.hm).toFixed(0)} mm（估算）`, link(HOOKS[h.series]?.src)]); if (h.ring) rows.push(['　开口环', h.ring.label, `${h.ring.m} g`, `外径 ${h.ring.od}，内径 ${h.ring.id}，线径 ${h.ring.wire}，强度 ${lb(h.ring.lb)}`, link(RINGS[h.ring.key.split(':')[0]].src)]); }
  if (lure.lineRing) { const q = lure.lineRing; rows.push(['拴线端开口环', q.label, `${q.m} g`, `外径 ${q.od}，内径 ${q.id}，线径 ${q.wire}，强度 ${lb(q.lb)}`, link(RINGS[q.key.split(':')[0]].src)]); }
  if (!rows.length) return note('没有装钩和环。'); const t = el('table', { className: 'data' }); t.append(el('tr', {}, ...['位置', '型号', '重量', '尺寸和强度', '数据来源'].map(textContent => el('th', { textContent }))), ...rows.map(r => el('tr', {}, ...r.map(v => el('td', {}, v))))); return el('div', { className: 'scroll wideCell' }, t);
}
