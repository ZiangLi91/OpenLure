import { AIR, BODY, DEFAULTS, evaluate, HEAVY, MATERIALS, PRESETS, rest, WATER } from '../core/lure.js';
import { bodyMesh, section } from '../core/shape.js';
import { CAST, LINES, TOW } from '../physics/scenarios.js';
import { rot } from '../cfd/setup.js';
import { drawingSheet } from '../cad/drawing.js';
import { insertSheet, moldBase, moldSheet, paintSheet, shellSheet } from '../cad/sheets.js';
import { clashes, ringSeats } from '../cad/solid.js';
import { sheetToDXF, sheetToPDF, sheetToSVG } from '../cad/export.js';
import { zip } from '../cad/zip.js';
import { lineChart } from './charts.js';
import { costMode, costPanel, costProc, showCost } from './cost.js';
import { el, group, note, numberRow, pickRow, save, store } from './dom.js';
import { FINISH_FIELDS, finishPanel, fittingTable, LEGACY } from './finish.js';
import { createScene } from './scene.js';

const $ = id => document.getElementById(id), DEG = 180 / Math.PI, f = (v, d = 1) => Number.isFinite(v) ? v.toFixed(d) : '—';
const TABS = [['design', '设计'], ['finish', '涂装和配件'], ['cast', '抛投'], ['swim', '水中'], ['cfd', '流场'], ['make', '图纸和制造'], ['cost', '成本'], ['basis', '依据和误差']];
const mm = (key, label, min, max, step = 0.5) => ({ key, label, min, max, step, unit: 'mm' }), num = (key, label, min, max, step, unit) => ({ key, label, min, max, step, unit });
const GROUPS = [
  ['外形', [mm('L', '全长（不含舌板）', 25, 220), mm('H', '最大高度', 5, 70), mm('W', '最大宽度', 3, 50), num('um', '最高处位置（离饵头比例）', 0.2, 0.7, 0.01, ''), num('nose', '头部饱满度', 1.3, 4, 0.05, ''), num('tail', '尾部饱满度', 1.1, 4, 0.05, ''), num('tailH', '尾端高度比例', 0.05, 0.8, 0.01, ''), num('tailW', '尾端宽度比例', 0.05, 0.8, 0.01, ''), num('belly', '腹部占高度比例', 0.25, 0.75, 0.01, ''), num('n', '截面方圆（2 为椭圆）', 1.5, 5, 0.1, '')]],
  ['材料', [{ key: 'material', label: '身体材料', options: BODY }, { key: 'hollow', label: '中空', check: true }, mm('wall', '壁厚', 0.8, 5, 0.1), num('ribM', '内部结构附加重量', -20, 20, 0.01, 'g'), { key: 'build', label: '内部结构', options: ['print', 'inject'], names: { print: '打印用（隔板、销孔）', inject: '注塑用（薄筋、可脱模）' } }, mm('ribX', '附加重量离饵头', 0, 220, 0.1), mm('ribZ', '附加重量高度', -40, 40, 0.1), { measure: true }]],
  ['舌板', [mm('lipL', '长度（0 为无舌板）', 0, 50), mm('lipW', '宽度', 4, 50), num('lipA', '与身体轴线夹角', 0, 90, 1, '°'), mm('lipT', '厚度', 0.6, 3, 0.1), num('lipU', '安装位置（离饵头比例）', 0, 0.25, 0.01, '')]],
  ['拴线环', [mm('eyeX', '离饵头', 0, 80), mm('eyeZ', '离轴线高度', -30, 30), mm('eyeU', '装在舌板上：离根部（0 为不用）', 0, 40)]],
  ['固定配重', [{ key: 'wMat', label: '材料', options: HEAVY }, num('w1M', '配重 1 重量', 0, 40, 0.1, 'g'), mm('w1X', '配重 1 离饵头', 0, 200), mm('w1Z', '配重 1 高度', -30, 30, 0.1), num('w2M', '配重 2 重量', 0, 40, 0.1, 'g'), mm('w2X', '配重 2 离饵头', 0, 200), mm('w2Z', '配重 2 高度', -30, 30, 0.1)]],
  ['重心转移', [{ key: 'slide', label: '装移动配重', check: true }, { key: 'sMat', label: '珠子材料', options: HEAVY }, mm('sD', '珠子直径', 2, 16, 0.1), num('sN', '珠子个数', 1, 6, 1, '个'), mm('sA', '前止点（第一颗前缘）', 0, 200), mm('sB', '后止点（最后一颗后缘）', 0, 210), mm('sZ', '轨道高度', -25, 25, 0.1), num('sHold', '前端磁座吸力', 0, 5, 0.01, 'N'), num('sMu', '轨道摩擦系数（假设）', 0, 0.6, 0.01, '')]],
];
const FIELDS = [...GROUPS.flatMap(g => g[1]).filter(q => q.key && q.key !== 'build'), ...FINISH_FIELDS];
const [saved, persist] = store('openlure-v1', { params: null, preset: 'minnow', tab: 'design' }), raw = (() => { try { return JSON.parse(localStorage.getItem('openlure-v1'))?.params; } catch { return null; } })();
const params = { ...DEFAULTS }; if (raw) accept(raw);
/** 读入保存的设计。旧版文件没有钩环型号和涂层，按旧版的含义处理。 */
function accept(o) { if (o && !('hookN' in o)) Object.assign(params, LEGACY); for (const q of FIELDS) { const v = o?.[q.key]; if (q.options ? q.options.includes(v) : q.colour ? /^#[0-9a-f]{6}$/i.test(v) : q.check ? typeof v === 'boolean' : Number.isFinite(v) && v >= q.min && v <= q.max) params[q.key] = v; } }
saved.params = params;
const casting = { ...CAST }, towing = { ...TOW, water: 'fresh', depthLine: 'pe', depthD: 0.165 }, flow = { medium: 'water', speed: 0.8, cells: 48, pitch: 0, yaw: 0, free: true, time: 2, gpu: true }, info = { name: PRESETS[saved.preset]?.name.split('（')[0] || '假饵', number: 'OL-001' };

const [make, persistMake] = store('openlure-make-v1', { bedW: 220, bedD: 220, copies: 1, fit: 0.15, pairs: 1, shrinkI: 0.5, cool: 8, ejector: 3, margin: 20, other: 12, pourMargin: 10, shrinkP: 0.6, gate: 6 }), stamp = () => ({ ...info, date: new Date().toLocaleDateString('sv') });
const SHEETS = { main: { name: '饵体图', tag: '', draw: () => drawingSheet(lure, stamp()) }, paint: { name: '涂装图', tag: 'T', draw: () => paintSheet(lure, stamp()) }, shell: { name: '注塑件图', tag: 'Z', mold: true, draw: () => shellSheet(lure, molded, stamp()) }, mold: { name: '注塑模装配图', tag: 'M', mold: true, draw: () => moldSheet(lure, molded, stamp()) }, insert: { name: '型腔型芯镶件图', tag: 'X', mold: true, draw: () => insertSheet(lure, molded, stamp()) } };
let sheetKind = 'main', molded = null, printed = null;
const file = tag => `${info.number}${tag ? `-${tag}` : ''}`, sheetButtons = (get, tag) => [['PDF', 'pdf', sheetToPDF], ['DXF（1:1）', 'dxf', sheetToDXF], ['SVG', 'svg', sheetToSVG]].map(([textContent, ext, fn], i) => el('button', { className: i ? '' : 'primary', textContent, onclick: async () => { const s = get(); if (!s) return; const o = await fn(s); save(o instanceof Blob ? o : new Blob([o]), `${file(tag)}.${ext}`); } }));
const currentSheet = () => SHEETS[sheetKind].mold && !moldFresh() ? null : SHEETS[sheetKind].draw();

// 后台线程：每类任务只保留最新一次的结果
let url, worker, id = 0; const waiting = new Map();
function start() { url ??= URL.createObjectURL(new Blob([$('worker-code').textContent], { type: 'text/javascript' })); worker = new Worker(url); worker.onmessage = ({ data: d }) => { const w = waiting.get(d.id); if (!w) return; if (d.frame || d.progress || d.head) return w.on?.(d); waiting.delete(d.id); d.error ? w.no(new Error(d.error)) : w.ok(d.result); }; worker.onerror = e => { for (const w of waiting.values()) w.no(new Error(e.message || '后台计算出错')); waiting.clear(); }; }
const ask = (type, data, on) => new Promise((ok, no) => { waiting.set(++id, { ok, no, on }); worker.postMessage({ type, id, params: { ...params }, ...data }); });
const reset = () => { worker.terminate(); for (const w of waiting.values()) w.no(new Error('已停止')); waiting.clear(); start(); };
start();

let lure, tab = TABS.some(t => t[0] === saved.tab) ? saved.tab : 'design', scene = null, inWater = false, slideAt = 0, pinned = null;
const done = { cast: null, swim: null, cfd: null }, stale = { cast: true, swim: true, cfd: true };
try { scene = createScene($('view')); scene.setThrough(true); } catch (e) { console.error(e); $('view').textContent = '浏览器不支持 WebGL，无法显示三维画面，计算仍可使用。'; }

// —— 左侧画面切换 ——
for (const [k, n] of TABS) { const b = el('button', { textContent: n, id: `tab-${k}` }); b.setAttribute('role', 'tab'); b.onclick = () => show(k); $('tabs').append(b); }
function show(k) {
  tab = saved.tab = k; persist(); stopPlay();
  for (const [t] of TABS) $(`tab-${t}`).setAttribute('aria-selected', t === k);
  for (const e of document.querySelectorAll('[data-for]')) e.hidden = !e.dataset.for.split(' ').includes(k);
  $('side').replaceChildren(...panels[k]()); $('side').hidden = k === 'basis'; $('results').hidden = k === 'basis';
  document.querySelector('main').style.gridTemplateColumns = k === 'basis' ? '1fr' : '';
  scene?.setMarks(k !== 'finish'); scene?.setThrough(k !== 'finish' && $('through').getAttribute('aria-pressed') === 'true'); sync(); render();
}
const NUM = (name, value, unit, sub = '') => { const box = el('div'), dd = el('dd', { textContent: value }); dd.append(el('small', { textContent: unit }), el('i', { textContent: sub })); box.append(el('dt', { textContent: name }), dd); return box; };
const numbers = (...a) => $('numbers').replaceChildren(...a), warn = list => $('warnings').replaceChildren(...list.filter(Boolean).map(textContent => el('li', { textContent })));
const problem = t => { $('problem').hidden = !t; $('problem').textContent = t || ''; };

// —— 设计 ——
function control(q) {
  if (q.measure) return el('div', {}, el('button', { type: 'button', textContent: '按实体模型更新附加重量', onclick: measure }), el('p', { className: 'hint', textContent: '隔板、配重仓壁、吊环柱和开槽的重量。改了外形、壁厚或配重后请重新更新。' }));
  if (q.check) { const i = el('input', { type: 'checkbox', id: `f-${q.key}` }); i.onchange = () => set(q.key, i.checked); return el('div', { className: 'row check', id: `row-${q.key}` }, i, el('label', { textContent: q.label, htmlFor: i.id })); }
  if (q.options) { const r = pickRow(q.label, `f-${q.key}`, q.options.map(k => [k, q.names?.[k] ?? `${MATERIALS[k].name}（${MATERIALS[k].rho}）`]), params[q.key], v => set(q.key, v)); r.id = `row-${q.key}`; return r; }
  const n = el('input', { type: 'number', id: `f-${q.key}`, min: q.min, max: q.max, step: 'any' }), g = el('input', { type: 'range', id: `r-${q.key}`, min: q.min, max: q.max, step: q.step }); g.setAttribute('aria-label', q.label);
  const put = v => { if (Number.isFinite(v)) { v = Math.min(q.max, Math.max(q.min, v)); set(q.key, q.step === 1 ? Math.round(v) : +v.toFixed(3)); } else sync(); }; g.oninput = () => put(g.valueAsNumber); n.onchange = () => put(n.valueAsNumber);
  return el('div', { className: 'row', id: `row-${q.key}` }, el('label', { textContent: q.label, htmlFor: n.id }), n, el('span', { textContent: q.unit }), g);
}
const LOOK = /^(p[A-Z]|eye[DC]$)/; // 只影响外观的参数，不会让计算结果过期
function setMany(o) { Object.assign(params, o); if (Object.keys(o).some(k => !LOOK.test(k))) for (const t in stale) stale[t] = true; persist(); recompute(); }
const set = (k, v) => setMany({ [k]: v });
/** 重建右侧面板，保留滚动位置和焦点。 */
function redraw() { const side = $('side'), top = side.scrollTop, focus = document.activeElement?.id; side.replaceChildren(...panels[tab]()); sync(); side.scrollTop = top; if (focus) $(focus)?.focus({ preventScroll: true }); render(); }
function sync() {
  for (const q of [...FIELDS, ...GROUPS[1][1]]) { const e = q.key && $(`f-${q.key}`); if (!e) continue; if (q.check) e.checked = params[q.key]; else { e.value = params[q.key]; if ($(`r-${q.key}`)) $(`r-${q.key}`).value = params[q.key]; } }
  const hide = (keys, on) => keys.forEach(k => { const e = $(`row-${k}`); if (e) e.hidden = on; });
  hide(['ribX', 'ribZ'], !params.ribM); hide(['wall', 'build'], !params.hollow || !lure?.inner); hide(['hollow'], ['zinc', 'lead', 'tungsten'].includes(params.material)); hide(['lipW', 'lipA', 'lipT', 'lipU', 'eyeU'], !(params.lipL > 0)); hide(['eyeX', 'eyeZ'], !!lure?.onLip); hide(['sMat', 'sD', 'sN', 'sA', 'sB', 'sZ', 'sHold', 'sMu'], !params.slide);
}
const panels = {
  design: () => {
    const pre = pickRow('从模板开始', 'preset', Object.entries(PRESETS).map(([k, v]) => [k, v.name]), saved.preset, k => { saved.preset = k; Object.assign(params, PRESETS[k].p); info.name = PRESETS[k].name.split('（')[0]; for (const t in stale) stale[t] = true; persist(); recompute(); scene?.home(); });
    const file = el('input', { type: 'file', accept: '.json', hidden: true }); file.onchange = async () => { try { const o = JSON.parse(await file.files[0].text()).params; if (!o) throw 0; Object.assign(params, DEFAULTS); accept(o); recompute(); for (const t in stale) stale[t] = true; persist(); } catch { problem('这个文件不是 OpenLure 的设计文件。'); } file.value = ''; };
    const out = el('button', { textContent: '保存设计', onclick: () => save(new Blob([JSON.stringify({ format: 'openlure/1', params }, null, 1)], { type: 'application/json' }), 'openlure.json') }), inp = el('button', { textContent: '打开设计', onclick: () => file.click() });
    const pin = el('button', { textContent: pinned ? '取消对比' : '设为对比基准', onclick: () => { pinned = pinned ? null : lure; pin.textContent = pinned ? '取消对比' : '设为对比基准'; render(); } });
    return [group('模板和文件', pre, el('p', { className: 'hint', textContent: '模板尺寸是合理的起点，不对应任何在售产品。' }), el('div', { className: 'actions' }, out, inp, pin, file)), ...GROUPS.map(([n, items]) => group(n, ...items.map(control))), note('鱼钩、开口环、配色和涂层在“涂装和配件”页设置，重量已经计入这里。')];
  },
  finish: () => finishPanel({ params, lure, set, setMany, control, redraw, sheets: sheetButtons(() => paintSheet(lure, stamp()), 'T') }),
  cost: () => costPanel({ lure, geo: costGeo(), redraw, refresh: render }),
  cast: () => [group('抛投条件', numberRow(casting, ['speed', '出手速度', 5, 60, 'm/s', 1], dirty('cast')), numberRow(casting, ['angle', '出手仰角', 0, 80, '°', 0], dirty('cast')), numberRow(casting, ['height', '竿尖高度', 0.5, 10, 'm', 1], dirty('cast')), numberRow(casting, ['radius', '挥竿半径（竿长加手臂）', 1, 5, 'm', 1], dirty('cast')), numberRow(casting, ['wobble', '出手时饵的偏角', -60, 60, '°', 0], dirty('cast'))),
    group('钓线', ...lineRows(casting, 'line', 'lineD', 'cast'), numberRow(casting, ['spool', '出线阻力（假设）', 0, 0.5, 'N', 3], dirty('cast'))), el('div', { className: 'actions' }, runButton('计算抛投', runCast)), note('出手速度要自己测或估。同一根竿、同样力气下，不同重量的饵出手速度不同，这里不会自动换算。无风。')],
  swim: () => [group('拖曳', pickRow('水', 'x-water', Object.entries(WATER).map(([k, v]) => [k, v.name]), towing.water, v => { towing.water = v; dirty('swim')(); }), numberRow(towing, ['speed', '收线速度', 0.1, 4, 'm/s', 2], dirty('swim')), numberRow(towing, ['time', '模拟时长', 3, 20, 's', 0], dirty('swim'))),
    group('钓线（用来算泳层）', ...lineRows(towing, 'depthLine', 'depthD', 'swim')), group('尾涡激励', numberRow(towing, ['gain', '压力中心摆幅（占舌板宽）', 0, 0.3, '', 3], dirty('swim')), numberRow(towing, ['St', '斯特劳哈尔数', 0.05, 0.4, '', 3], dirty('swim')), note('0.148 来自倾斜平板的实验。摆幅 0.05 是假设值，设为 0 可以看没有尾涡时会不会自己摆起来。')),
    el('div', { className: 'actions' }, runButton('计算水中动作', runTow), el('button', { textContent: '松线下沉', onclick: runSink }), el('button', { textContent: '扫描收线速度', onclick: runSweep }))],
  cfd: () => { const air = flow.medium === 'air'; return [group('工况', pickRow('介质', 'x-medium', [['water', '水（饵头迎流）'], ['air', '空气（饵尾朝前飞）']], flow.medium, v => { flow.medium = v; flow.speed = v === 'air' ? 25 : 0.8; if (v === 'air') flow.free = false; show('cfd'); }), numberRow(flow, ['speed', '流速', 0.1, 60, 'm/s', 2], dirty('cfd')),
    ...air ? [] : [pickRow('方式', 'x-free', [['1', '拴线自由摆动'], ['0', '固定姿态测力']], flow.free ? '1' : '0', v => { flow.free = v === '1'; show('cfd'); })], ...!flow.free ? [numberRow(flow, ['pitch', '抬头角', -90, 90, '°', 0], dirty('cfd')), numberRow(flow, ['yaw', '偏航角', -90, 90, '°', 0], dirty('cfd'))] : [], numberRow(flow, ['time', '模拟时长', 0.01, 20, 's', 2], dirty('cfd'))),
    group('网格', pickRow('精细度', 'x-cells', [['32', '粗（全长 32 格）'], ['48', '中（48 格）'], ['72', '细（72 格）'], ['96', '很细（96 格）']], String(flow.cells), v => { flow.cells = +v; }), pickRow('计算设备', 'x-gpu', [['1', '显卡（没有时用 CPU）'], ['0', '只用 CPU']], flow.gpu ? '1' : '0', v => { flow.gpu = v === '1'; })),
    el('div', { className: 'actions' }, runButton('开始计算', runCfd), el('button', { textContent: '停止', onclick: () => worker.postMessage({ type: 'stop' }) })), el('p', { className: 'note', id: 'cfdInfo' }), note('真正求解三维非定常流动，不使用“水中”页的经验公式（鱼钩除外）。网格越细越可信，计算量约按精细度的四次方增加。摆幅还没有随网格收敛，请只在同一档网格之间比较，自由摆动至少算 4 秒。')]; },
  make: () => {
    const text = (k, l) => { const i = el('input', { value: info[k], id: `x-${k}`, maxLength: 40, oninput: () => { info[k] = i.value; render(); } }); return el('div', { className: 'row text' }, el('label', { textContent: l, htmlFor: i.id }), i); };
    const opt = (key, label, min, max, unit, dec, fn = () => {}) => numberRow(make, [key, label, min, max, unit, dec], () => { persistMake(); fn(); }), remold = () => { molded = null; render(); }, can = !!lure?.inner, list = Object.entries(SHEETS).filter(([k]) => can || !SHEETS[k].mold); if (!list.some(([k]) => k === sheetKind)) sheetKind = 'main';
    return [group('工程图（A3）', pickRow('图纸', 'x-sheet', list.map(([k, v]) => [k, v.name]), sheetKind, v => { sheetKind = v; redraw(); }), text('name', '名称'), text('number', '图号'), el('div', { className: 'actions' }, ...sheetButtons(currentSheet, SHEETS[sheetKind].tag))), el('p', { className: 'note', id: 'makeInfo' }),
      group('3D 打印', opt('bedW', '平台宽', 60, 600, 'mm', 0), opt('bedD', '平台深', 60, 600, 'mm', 0), opt('copies', '一次打几只（放不下会减少）', 1, 200, '只', 0), opt('fit', '装配间隙（单边）', 0, 0.5, 'mm', 2), el('div', { className: 'actions' }, el('button', { className: 'primary', textContent: '生成打印文件', onclick: () => printFiles(null) })), note('压缩包里有排好版的 3MF、单件 STL 和打印说明。外壳左右对开，分模面朝下。吊环按线径 1 mm、外径 5.5 mm 的八字环预留。')),
      can ? group('注塑模具', pickRow('一模几对', 'x-pairs', [['1', '1 对（左右各 1）'], ['2', '2 对'], ['4', '4 对']], String(make.pairs), v => { make.pairs = +v; persistMake(); remold(); }), opt('shrinkI', 'ABS 收缩率', 0, 2, '%', 2, remold), opt('cool', '水道直径', 5, 14, 'mm', 0, remold), opt('ejector', '顶针直径', 1.5, 8, 'mm', 1, remold), opt('margin', '型腔到镶件边', 12, 60, 'mm', 0, remold), opt('other', '开合模、射胶、顶出', 3, 60, '秒', 0, remold), el('div', { className: 'actions' }, el('button', { className: 'primary', textContent: '计算模具方案', onclick: () => { if (!SHEETS[sheetKind].mold) sheetKind = 'mold'; needMold().then(redraw, redraw); } }), el('button', { textContent: '下载模具文件', onclick: moldFiles })), note('压缩包里有四张图的 PDF 和 DXF、型腔和型芯镶件的 STL、方案说明。STL 是网格，没有 STEP，模具厂要按图纸和网格重建曲面。投产前请模具设计人员审核。')) : note('注塑模具只用于中空的塑料外壳。实心木、发泡和金属饵请用下面的浇注模。'),
      group('浇注模（自己做）', opt('pourMargin', '四周壁厚', 4, 30, 'mm', 0), opt('shrinkP', '材料收缩率', 0, 5, '%', 2), opt('gate', '浇口直径', 2, 15, 'mm', 1), el('div', { className: 'actions' }, el('button', { textContent: '生成两半模具', onclick: () => printFiles({ margin: make.pourMargin, shrink: make.shrinkP / 100, gate: make.gate }) })), note('也用打印平台尺寸排版。只有外形，不含舌板槽、吊环和配重位置。浇铅会产生有毒烟尘，模具材料也要耐得住浇铸温度。'))]; },
  basis: () => [],
};
const dirty = k => () => { stale[k] = true; render(); };
function lineRows(o, a, b, k) { return [pickRow('种类', `x-${a}`, Object.entries(LINES).map(([k, v]) => [k, v.name]), o[a], v => { o[a] = v; dirty(k)(); }), numberRow(o, [b, '线径', 0.04, 1, 'mm', 3], dirty(k))]; }
function runButton(t, fn) { return el('button', { className: 'primary', textContent: t, onclick: fn }); }

function recompute() {
  const r = evaluate(params); problem(r.ok ? '' : `${r.errors.join(' ')} 画面仍是上一个可行的方案。`);
  if (r.ok) { lure = r; scene?.update(r); $('slideSeg').style.display = r.slide ? '' : 'none'; if (!r.slide) slideAt = 0; }
  sync(); render();
}
const water = () => WATER[towing.water];
function showDesign() {
  const r = lure, m = slideAt ? r.rear : r.front, q = rest(r, m, water().rho), from = c => r.p.L / 2 - c, b = pinned && (slideAt ? pinned.rear : pinned.front), cmp = (v, w, d) => pinned ? `基准 ${f(w, d)}` : '';
  numbers(NUM('总重', f(m.m, 2), 'g', cmp(0, b?.m, 2) || `排水 ${f(r.V / 1000, 2)} cm³`),
    NUM('净浮力', f(-q.net, 2), 'g', pinned ? cmp(0, water().rho * pinned.V / 1e6 - b.m, 2) : Math.abs(q.net) < 0.02 * m.m ? '接近悬浮' : q.floats ? '浮水' : '下沉'),
    NUM('重心离饵头', f(from(m.c[0]), 1), 'mm', cmp(0, b && pinned.p.L / 2 - b.c[0], 1) || (r.slide ? `转移 ${f(r.front.c[0] - r.rear.c[0], 1)} mm` : `占全长 ${f(from(m.c[0]) / r.p.L * 100, 0)}%`)),
    NUM('重心低于浮心', f(r.cb[2] - m.c[2], 1), 'mm', cmp(0, b && pinned.cb[2] - b.c[2], 1) || (r.cb[2] - m.c[2] > 0 ? '不易侧翻' : '会翻肚')),
    NUM('静水姿态', `${q.pitch >= 0 ? '抬头' : '低头'} ${f(Math.abs(q.pitch) * DEG, 0)}`, '°', q.floats ? (q.vertical ? '接近竖直' : '浮在水面') : '没入水中'),
    NUM('绕竖轴惯量', f(m.I[2][2] / 1000, 2), 'g·cm²', cmp(0, b && b.I[2][2] / 1000, 2) || `绕纵轴 ${f(m.I[0][0] / 1000, 2)}`));
  $('charts').replaceChildren(); warn([...r.warnings, ...clashes(r), r.cb[2] < m.c[2] && '重心高于浮心，饵在水里会翻过来。请把配重放低。']);
  scene?.setSlide(slideAt); const c = Math.cos(q.pitch / 2), s = -Math.sin(q.pitch / 2); inWater ? scene?.pose([c, 0, s, 0], q.floats && q.d !== undefined ? q.d : null) : scene?.pose([1, 0, 0, 0]);
}

// —— 计算 ——
let busy = 0; const working = async (text, fn) => { const my = ++busy; problem(''); warn([text]); try { await fn(); } catch (e) { if (e.message !== '已停止') problem(e.message); } finally { if (busy === my) render(); } };
const runCast = () => working('正在计算抛投……', async () => { done.cast = await ask('cast', { opt: { ...casting } }); stale.cast = false; restart(); });
const runTow = () => working('正在计算水中动作，约几秒……', async () => { const r = await ask('tow', { water: water(), opt: { ...towing, line: 'nylon', lineD: 0.285 }, line: { line: towing.depthLine, lineD: towing.depthD } }); done.swim = { mode: 'tow', ...r }; stale.swim = false; restart(); });
const runSink = () => working('正在计算下沉……', async () => { done.swim = { mode: 'sink', ...await ask('sink', { water: water(), opt: {} }) }; stale.swim = false; restart(); });
const runSweep = () => working('正在扫描收线速度，约十秒……', async () => { const list = await ask('sweep', { water: water(), opt: { ...towing, line: 'nylon', lineD: 0.285 }, line: { line: towing.depthLine, lineD: towing.depthD }, speeds: [0.3, 0.5, 0.7, 0.9, 1.1, 1.4, 1.7, 2] }, d => warn([`正在扫描收线速度：${Math.round(d.progress * 100)}%`])); done.swim = { mode: 'sweep', list }; stale.swim = false; });
const runCfd = () => working('正在准备网格……', async () => {
  const air = flow.medium === 'air', free = flow.free && !air, s = { fluid: air ? AIR : water(), speed: flow.speed, cells: flow.cells, pitch: flow.pitch / DEG, yaw: flow.yaw / DEG, tail: air, free }, L = params.L / 1000;
  const c = done.cfd = { frames: [], setup: s, outline: outline() }; let last = 0; stale.cfd = false;
  await ask('cfd', { setup: s, gpu: flow.gpu, time: flow.time, every: free ? 0.01 : L / flow.speed / 10 }, d => { if (done.cfd !== c) return; if (d.head) { c.head = d.head; c.t0 = performance.now(); } else { const { side, top, ...rest } = d.frame; c.frames.push(rest); c.side = side; c.top = top; if (performance.now() - last > 120 && tab === 'cfd') { last = performance.now(); showCfd(true); } } });
  c.finished = true;
});
let wasm; async function unpack() { if (!wasm) { const b = Uint8Array.from(atob($('cad-wasm').textContent), c => c.charCodeAt(0)); wasm = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); } return wasm.slice(0); }
const measure = () => working('正在按实体模型称重……', async () => { const { rib } = await ask('parts', { wasm: await unpack() }); Object.assign(params, { ribM: +rib.m.toFixed(2), ribX: +Math.min(220, Math.max(0, rib.x)).toFixed(1), ribZ: +Math.min(40, Math.max(-40, rib.z)).toFixed(1) }); for (const t in stale) stale[t] = true; persist(); recompute(); });
const NAMES = { left: '左壳', right: '右壳', lip: '舌板', moldA: '模具A', moldB: '模具B', cavity: '型腔镶件', core: '型芯镶件', feed: '流道和浇口' };
const say = t => { if ($('makeInfo')) $('makeInfo').textContent = t; };
// 打印用量和模具方案都按当前参数缓存，参数变了才重算
const shape = () => JSON.stringify(Object.entries(params).filter(([k]) => !LOOK.test(k) && k !== 'build')), moldOpt = () => ({ pairs: make.pairs, shrinkP: make.shrinkI, cool: make.cool, ejector: make.ejector, margin: make.margin, other: make.other }), moldKey = () => shape() + JSON.stringify(moldOpt()), moldFresh = () => molded?.key === moldKey(), printKey = () => shape() + [make.bedW, make.bedD, make.fit];
const running = new Map(); // 同一个任务正在算时不重复提交
const once = (key, fn) => { if (!running.has(key)) running.set(key, fn().finally(() => running.delete(key))); return running.get(key); };
const needMold = () => { const key = moldKey(); return moldFresh() ? Promise.resolve(molded) : once(key, async () => { try { const m = await ask('mold', { wasm: await unpack(), opt: moldOpt() }); return molded = { ...m, key }; } catch (e) { molded = { key, error: e.message }; throw e; } }); };
const needPrint = () => { const key = printKey(); return printed?.key === key ? Promise.resolve(printed) : once(key, async () => { try { return printed = { ...await ask('print', { wasm: await unpack(), bed: [make.bedW, make.bedD], fit: make.fit }), key }; } catch (e) { printed = { key, error: e.message }; throw e; } }); };
const ribNote = (rib, build) => { if (!rib) return ''; const gap = rib.m - params.ribM; return Math.abs(gap) < 0.05 ? '' : `${build === 'inject' ? '注塑' : '打印'}结构的外壳重 ${f(rib.total, 2)} g，比设计页${gap > 0 ? '多' : '少'} ${f(Math.abs(gap), 2)} g。请到设计页把内部结构选成“${build === 'inject' ? '注塑用' : '打印用'}”，按“按实体模型更新附加重量”，再调配重。`; };
async function printFiles(m) {
  say('正在生成实体……');
  try {
    const p = params, r = await ask('print', { wasm: await unpack(), mold: m, files: true, bed: [make.bedW, make.bedD], fit: make.fit, copies: m ? 1 : make.copies, names: NAMES, colours: { left: p.pSide, right: p.pSide, lip: '#dfeaf0' }, title: `${info.name}${m ? ' 浇注模' : ''}` }), size = r.parts.map(q => `${NAMES[q.name]}：${q.size.map(v => f(v, 1)).join(' × ')} mm，体积 ${f(q.volume / 1000, 2)} cm³，悬空面 ${f(q.overhang * 100, 0)}%`);
    const text = [`${info.name} ${m ? '浇注模' : '外壳'}打印说明`, '', `平台 ${make.bedW} × ${make.bedD} mm，3MF 里放了 ${r.copies} 套，最多能放 ${r.capacity} 套。`, ...size, '', '建议的起点（要按自己的机器和材料试）', ...(m ? ['1. 型腔朝上，不加支撑。', '2. 浇注树脂或发泡前涂脱模剂。普通打印件不能用来浇铅。'] : [`1. 外壳分模面朝下。熔丝机用 0.4 mm 喷嘴，层厚 0.12，壁厚 ${p.wall} mm 要全部填实。`, '2. 悬空面主要在配重仓和内腔里。支撑只加在能拆掉的地方，或者用光固化。', `3. 单边间隙 ${make.fit} mm。先打一只，试装配重、吊环和定位销，紧就加大，松就减小。`, '4. 先装配重、舌板和八字环，再用环氧或氰基丙烯酸酯粘合，外面刷一层树脂防渗。', '5. 泡水检查有没有气泡，称重后再涂装。舌板最好用 PC 板切割，打印的舌板容易断。']), '', ...r.notes].join('\r\n');
    save(await zip([['打印说明.txt', '\ufeff' + text], [`${m ? '浇注模' : '外壳'}.3mf`, r.threeMF], ...Object.entries(r.stl).map(([k, v]) => [`${NAMES[k]}.stl`, v])]), `${info.number}-${m ? '浇注模' : '打印'}.zip`);
    say([`已生成，3MF 里有 ${r.copies} 套。`, !m && ribNote(r.rib, 'print'), ...r.notes].filter(Boolean).join(' '));
  } catch (e) { say(`没有生成：${e.message}`); }
}
async function moldFiles() {
  say('正在生成模具，约需几秒到十几秒……');
  try {
    const key = moldKey(), r = await ask('mold', { wasm: await unpack(), opt: moldOpt(), files: true }), { stl, ...m } = r; molded = { ...m, key }; const D = m.data, B = moldBase(D), S = [['注塑件图', 'shell'], ['注塑模装配图', 'mold'], ['型腔型芯镶件图', 'insert'], ['涂装图', 'paint']].map(([n, k]) => [n, SHEETS[k].draw()]), out = [];
    for (const [n, s] of S) out.push([`${n}.pdf`, new Uint8Array(await (await sheetToPDF(s)).arrayBuffer())], [`${n}.dxf`, sheetToDXF(s)]); for (const [k, v] of Object.entries(stl)) out.push([k === 'left' || k === 'right' ? `注塑件${NAMES[k]}（含收缩）.stl` : `${NAMES[k]}.stl`, v]);
    out.unshift(['方案说明.txt', '\ufeff' + [`${info.name} 注塑模具方案`, '', `一模 ${D.pairs} 对，左右壳各 ${D.pairs} 件，两板模，侧浇口。`, `模架约 ${B.w} × ${B.l} × ${B.t.sum} mm，镶件 ${D.box[0]} × ${D.box[1]} mm，开模行程至少 ${B.open} mm。`, `锁模力 ${f(Math.ceil(D.clamp / 10) * 10, 0)} kN 以上，每模射出 ${f(D.shot, 1)} g，其中水口料 ${f(D.scrap, 1)} g。`, `冷却 ${f(D.coolT, 1)} 秒，成型周期约 ${f(D.cycle, 0)} 秒。`, `收缩率 ${D.shrink}% 已放进型腔。`, `开模方向倒扣：${D.undercut < 0.002 ? '没有' : `${f(D.undercut * 100, 1)}% 面积`}。`, '', '要由模具厂确认：钢材、模架型号、螺钉和水嘴位置、排气、公差、试模后的收缩修正。', '这里没有做填充、保压和翘曲的模流分析。STL 是网格，不是可编辑的 STEP 曲面。', '', ...m.notes].join('\r\n')]);
    save(await zip(out), `${info.number}-注塑模.zip`); say(['模具文件已生成。', ...m.notes].join(' ')); if (tab === 'make') render();
  } catch (e) { say(`没有生成：${e.message}`); }
}
/** 成本页要用的几何量。还没算好时返回空值，算好后自动刷新。 */
function costGeo() {
  const proc = costProc(lure), print = proc === 'fdm' || proc === 'resin', P = printed?.key === printKey() ? printed : null, m = moldFresh() ? molded : null, D = m?.data;
  const ready = print ? !!P : proc === 'inject' ? !!m : true, error = print ? P?.error : proc === 'inject' ? m?.error : '';
  return { ready, error, eyes: ringSeats(lure).length, printV: P?.volume, printH: P?.height, capacity: P?.capacity, mass: D?.mass, scrap: D?.scrap, pairs: make.pairs, clamp: D?.clamp, cycle: D?.cycle };
}

// —— 结果 ——
let charts = [];
const old = k => stale[k] && '参数已改动，下面还是上一次的结果，请重新计算。';
function render() {
  if (!lure) return; const has = done[tab]?.frames?.length > 1; $('player').hidden = !(tab === 'cast' || tab === 'swim') || !has;
  if (tab === 'design') showDesign(); else if (tab === 'cast') showCast(); else if (tab === 'swim') showSwim(); else if (tab === 'cfd') showCfd(); else if (tab === 'make') showMake(); else if (tab === 'finish') showFinish(); else if (tab === 'cost') showCostTab();
}
function showMake() {
  const kind = SHEETS[sheetKind]; $('charts').replaceChildren(); numbers(); let list = [...lure.warnings, ...clashes(lure)];
  if (kind.mold && !moldFresh()) { $('sheet').replaceChildren(el('p', { className: 'wait', textContent: '正在计算模具方案，约需几秒到十几秒……' })); warn(list); const again = () => { if (tab === 'make' && SHEETS[sheetKind].mold) render(); }; needMold().then(again, again); return; }
  if (kind.mold && molded.error) { $('sheet').replaceChildren(el('p', { className: 'wait', textContent: `算不出模具方案：${molded.error}` })); warn(list); return; }
  $('sheet').innerHTML = sheetToSVG(kind.draw());
  if (kind.mold) { const D = molded.data; list = [params.material !== 'abs' && `模具按 ABS 计算，设计页选的是${MATERIALS[params.material].name}。`, ...lure.warnings, ...molded.notes]; numbers(NUM('锁模力', f(Math.ceil(D.clamp / 10) * 10, 0), 'kN', '注塑机至少要这么大'), NUM('每模射出', f(D.shot, 1), 'g', `水口料 ${f(D.scrap, 1)} g`), NUM('成型周期', f(D.cycle, 0), '秒', `其中冷却 ${f(D.coolT, 1)} 秒`), NUM('镶件', `${D.box[0]}×${D.box[1]}`, 'mm', `一模 ${D.pairs} 对`), NUM('开模倒扣', D.undercut < 0.002 ? '没有' : f(D.undercut * 100, 1), D.undercut < 0.002 ? '' : '%', '按 0.4 mm 网格检查')); }
  warn(list);
}
function showFinish() {
  const r = lure, rings = r.hooks.reduce((s, h) => s + (h.ring?.m || 0), 0) + (r.lineRing?.m || 0), hooks = r.hooks.reduce((s, h) => s + h.hm, 0), m = r.front, q = rest(r, m, water().rho);
  numbers(NUM('总重', f(m.m, 2), 'g', q.floats ? '浮水' : '下沉'), NUM('鱼钩', f(hooks, 2), 'g', `${r.hooks.length} 个钩位，占总重 ${f((hooks + rings) / m.m * 100, 0)}%（含环）`), NUM('开口环', f(rings, 2), 'g'), NUM('涂层', f(r.coat.m, 2), 'g', `总膜厚 ${f(r.coat.t * 1000, 0)} µm`), NUM('净浮力', f(-q.net, 2), 'g', '淡水或海水按“水中”页的选择'));
  $('charts').replaceChildren(fittingTable(r)); warn([...r.warnings, ...clashes(r), ...r.tangle]); scene?.setSlide(slideAt); scene?.pose([1, 0, 0, 0]);
}
function showCostTab() {
  const geo = costGeo(), proc = costProc(lure), box = $('costview'), need = proc === 'inject' ? needMold : needPrint; $('charts').replaceChildren();
  if (!geo.ready) { box.replaceChildren(el('p', { className: 'wait', textContent: '正在按实体模型计算用料……' })); numbers(); warn([]); const again = () => { if (tab === 'cost') redraw(); }; need().then(again, again); return; }
  if (geo.error) { box.replaceChildren(el('p', { className: 'wait', textContent: `算不出用料：${geo.error}` })); numbers(); warn([]); return; }
  if (costMode() === 'factory' && lure.inner) for (const [n, at, now] of [[needPrint, printed, printKey()], [needMold, molded, moldKey()]]) if (at?.key !== now) { const again = () => { if (tab === 'cost') render(); }; n().then(again, again); } // 另一种做法的用料，画对比曲线要用
  showCost({ lure, geo, table: box, charts: $('charts'), numbers, NUM, warn: list => warn([proc === 'inject' && params.material !== 'abs' && `注塑按 ABS 计算，设计页选的是${MATERIALS[params.material].name}。`, ...lure.warnings, ...list]) });
}
function showCast() {
  const c = done.cast; $('charts').replaceChildren(); charts = [];
  if (!c) { numbers(); warn([]); drawFlight(null, 0); $('charts').append(note('按“计算抛投”，看飞行轨迹、姿态和配重有没有转移。')); return; }
  numbers(NUM('飞行距离', f(c.distance, 1), 'm', `真空中 ${f(c.vacuum, 1)} m`), NUM('最高点', f(c.apex, 1), 'm', `飞行 ${f(c.time, 2)} s`), NUM('落水速度', f(c.landing, 1), 'm/s'), NUM('平均偏离飞行方向', f(c.meanAngle, 0), '°', '0° 为饵尾正对前方'), NUM('翻滚', f(c.turns, 1), '圈', c.turns > 1 ? '翻滚' : '没有翻滚'), ...lure.slide ? [NUM('配重转移', c.rear ? '已到尾部' : '没有转移', '', `甩力 ${f(c.need, 2)} N，吸力 ${f(lure.slide.hold, 2)} N`)] : []);
  warn([old('cast')]); const F = c.frames;
  charts = [lineChart($('charts'), [{ name: '速度', slot: 1, pts: F.map(q => [q.t, q.V]) }], { title: '飞行速度', x: '时间（s）', y: 'm/s', zero: true }), lineChart($('charts'), [{ name: '偏角', slot: 1, pts: F.map(q => [q.t, lead(q)]) }], { title: '饵尾偏离飞行方向的角度', x: '时间（s）', y: '°', zero: true, span: 10, digits: 0 })]; at(clock);
}
const lead = (q => { const R = rot(q.q), i = done.cast.frames.indexOf(q), a = done.cast.frames[Math.max(0, i - 1)], b = done.cast.frames[Math.min(done.cast.frames.length - 1, i + 1)], v = b.p.map((x, k) => x - a.p[k]), n = Math.hypot(...v) || 1; return Math.acos(Math.max(-1, Math.min(1, -(R[0] * v[0] + R[3] * v[1] + R[6] * v[2]) / n))) * DEG; });
const smooth = (F, k) => { let o = 0, p = null; return F.map(q => { if (p !== null) { if (q[k] - p > Math.PI) o -= 360; else if (p - q[k] > Math.PI) o += 360; } p = q[k]; return [q.t, q[k] * DEG + o]; }); };
const attitude = (F, title) => lineChart($('charts'), [{ name: '偏航', slot: 1, pts: smooth(F, 'yaw') }, { name: '横滚', slot: 2, pts: smooth(F, 'roll') }, { name: '俯仰', slot: 3, pts: smooth(F, 'pitch') }], { title, x: '时间（s）', y: '°', span: 10 });
function showSwim() {
  const c = done.swim; $('charts').replaceChildren(); charts = [];
  if (!c) { numbers(); warn([]); scene?.pose([1, 0, 0, 0]); $('charts').append(note('按“计算水中动作”，看拖曳时的摆动、阻力和泳层。')); return; }
  if (c.mode === 'sweep') { const L = c.list, bad = L.filter(q => q.rolled).map(q => q.speed); numbers(); warn([old('swim'), bad.length && `这些速度下饵会侧翻：${bad.join('、')} m/s。`]); const x = '收线速度（m/s）', C = (t, y, s, o = {}) => lineChart($('charts'), s, { title: t, y, x, zero: true, dots: true, ...o });
    C('摆动频率', 'Hz', [{ name: '频率', slot: 1, pts: L.map(q => [q.speed, q.freq]) }], { span: 2 }); C('摆幅（半幅）', '°', [{ name: '偏航', slot: 1, pts: L.map(q => [q.speed, q.yaw]) }, { name: '横滚', slot: 2, pts: L.map(q => [q.speed, q.roll]) }], { span: 5 }); C('线拉力', 'N', [{ name: '拉力', slot: 1, pts: L.map(q => [q.speed, q.T]) }], { digits: 2 }); C('最大泳层', 'm，向下为深', [{ name: '深度', slot: 1, pts: L.map(q => [q.speed, q.depth]) }], { down: true, span: 0.5 }); $('charts').append(table(['速度 m/s', '频率 Hz', '偏航 °', '横滚 °', '拉力 N', '泳层 m'], L.map(q => [q.speed, f(q.freq), f(q.yaw), f(q.roll), f(q.T, 2), f(q.depth)]))); return; }
  if (c.mode === 'sink') { numbers(NUM(c.speed >= 0 ? '下沉速度' : '上浮速度', f(Math.abs(c.speed), 2), 'm/s', '后半段平均'), NUM('平均俯仰', f(c.pitch, 0), '°', '抬头为正'), NUM('俯仰摆幅', f(c.pitchAmp, 1), '°'), NUM('横滚摆幅', f(c.rollAmp, 1), '°', c.rollAmp > 90 ? '翻滚下沉' : c.rollAmp > 3 ? '左右摇摆' : '不摇摆')); warn([old('swim')]); charts = [lineChart($('charts'), [{ name: '深度', slot: 1, pts: c.frames.map(q => [q.t, -q.p[2]]) }], { title: '深度', x: '时间（s）', y: 'm，向下为深', down: true, digits: 2 }), attitude(c.frames, '姿态')]; at(clock); return; }
  numbers(NUM('摆动频率', c.freq ? f(c.freq, 1) : '基本不摆', c.freq ? 'Hz' : '', c.St && c.freq ? `St = ${f(c.St, 2)}` : ''), NUM('偏航 / 横滚', `${f(c.yawAmp, 0)} / ${f(c.rollAmp, 0)}`, '°', '后半段最大半幅'), NUM('游动姿态', `${c.pitch >= 0 ? '抬头' : '低头'} ${f(Math.abs(c.pitch), 0)}`, '°'), NUM('线拉力', f(c.T, 2), 'N', `约 ${f(c.T / 9.80665 * 1000, 0)} gf`), NUM('最大泳层', c.dive.depth > 0 ? f(c.dive.depth, 1) : '水面', c.dive.depth > 0 ? 'm' : '', c.dive.depth > 0 ? `放线 ${f(c.dive.length, 0)} m${c.dive.saturated ? '后不再变深' : ''}` : '舌板下压不够'));
  warn([old('swim'), c.rolled && '饵会侧翻或打转。可以把配重放低、缩小舌板或降低速度。', !lure.lip && '没有舌板的饵靠身体两侧交替脱涡振动，这一页的简化模型算不出来，请用“流场”页的自由摆动。']);
  charts = [attitude(c.frames, '姿态')]; if (c.dive.curve.length > 1) lineChart($('charts'), [{ name: '深度', slot: 1, pts: c.dive.curve }], { title: '放线长度和泳层', x: '入水线长（m）', y: 'm，向下为深', down: true, zero: true }); at(clock);
}
const table = (h, rows) => { const d = el('details', {}, el('summary', { textContent: '数据表' })), t = el('table', { className: 'data' }); t.append(el('tr', {}, ...h.map(textContent => el('th', { textContent }))), ...rows.map(r => el('tr', {}, ...r.map(v => el('td', { textContent: v }))))); d.append(t); return d; };
function showCfd(live = false) {
  const c = done.cfd, box = $('charts'); drawFlow(c); if (!c?.frames.length) { if (!live) { numbers(); warn([]); box.replaceChildren(note('按“开始计算”。粗网格配显卡通常最快，先用它看趋势，再加细。')); } return; }
  const F = c.frames, q = F[F.length - 1], half = F.slice(F.length >> 1), mean = g => half.reduce((s, v) => s + g(v), 0) / half.length, h = c.head, amp = k => { const v = smooth(half, k).map(p => p[1]); return (Math.max(...v) - Math.min(...v)) / 2; };
  if ($('cfdInfo')) { const el = (performance.now() - c.t0) / 1000, tot = flow.time; $('cfdInfo').textContent = `${h.kind === 'gpu' ? '显卡' : 'CPU'}，${h.nx}×${h.ny}×${h.nz} 格，每格 ${f(h.dx * 1000, 2)} mm，雷诺数 ${Math.round(h.Re).toLocaleString()}。已算 ${f(q.t, q.t < 1 ? 3 : 2)} s${c.finished ? '' : `，预计还要 ${Math.max(0, Math.round(el / q.t * (tot - q.t)))} 秒`}。`; }
  const S = c.setup, qA = 0.5 * S.fluid.rho * S.speed ** 2 * Math.PI / 4 * lure.p.H * lure.p.W / 1e6, drag = S.free ? mean(v => v.T) : -mean(v => v.F[0]), unit = v => Math.abs(v) < 1 ? [f(v * 1000, 0), 'mN'] : [f(v, 2), 'N'];
  if (S.free) numbers(NUM('偏航 / 横滚', `${f(amp('yaw'), 0)} / ${f(amp('roll'), 0)}`, '°', '后半段最大半幅'), NUM('平均俯仰', f(mean(v => v.pitch) * DEG, 0), '°', '抬头为正'), NUM('线拉力', ...unit(drag), '后半段平均')); else numbers(NUM('阻力', ...unit(drag), `Cd = ${f(drag / qA, 2)}（按最大截面）`), NUM('升力', ...unit(mean(v => v.F[2])), '向上为正'), NUM('侧向力', ...unit(mean(v => v.F[1]))), NUM('俯仰力矩', f(-mean(v => v.M[1]) * 1000, 2), 'mN·m', '绕重心，抬头为正'), NUM('偏航力矩', f(mean(v => v.M[2]) * 1000, 2), 'mN·m', '绕重心'));
  warn([!live && old('cfd')]); if (F.length < 3) return; box.replaceChildren(); const P = F.slice(1);
  if (S.free) { attitude(P, '姿态'); lineChart(box, [{ name: '拉力', slot: 1, pts: P.map(v => [v.t, v.T * 1000]) }], { title: '线拉力', x: '时间（s）', y: 'mN', zero: true, digits: 0 }); } else lineChart(box, [{ name: '阻力', slot: 1, pts: P.map(v => [v.t, -v.F[0] * 1000]) }, { name: '升力', slot: 2, pts: P.map(v => [v.t, v.F[2] * 1000]) }, { name: '侧向力', slot: 3, pts: P.map(v => [v.t, v.F[1] * 1000]) }], { title: '受力', x: '时间（s）', y: 'mN', digits: 1 });
}

// —— 回放 ——
let clock = 0, playing = 0;
const frames = () => done[tab]?.frames || [];
function at(t) {
  const F = frames(); if (!F.length || !(tab === 'cast' || tab === 'swim')) return; const T = F[F.length - 1].t; clock = Math.min(t, T); let i = Math.min(F.length - 1, Math.round(clock / T * (F.length - 1))); while (i > 0 && F[i].t > clock) i--; const q = F[i];
  $('seek').value = clock / T; $('clock').textContent = `${clock.toFixed(2)} s`; charts.forEach(c => c.now(clock)); if (tab === 'cast') drawFlight(done.cast, i); else { scene?.setSlide(q.s); scene?.pose(q.q); }
}
function stopPlay() { cancelAnimationFrame(playing); playing = 0; $('play').textContent = '播放'; }
function play() { stopPlay(); const F = frames(); if (F.length < 2) return; const T = F[F.length - 1].t; if (clock >= T - 1e-3) clock = 0; $('play').textContent = '暂停'; let p = performance.now(); const go = n => { at(clock + Math.min(0.1, (n - p) / 1000) * +$('rate').value); p = n; if (clock >= T) return stopPlay(); playing = requestAnimationFrame(go); }; playing = requestAnimationFrame(go); }
const restart = () => { clock = 0; };
$('play').onclick = () => playing ? stopPlay() : play(); $('seek').oninput = () => { stopPlay(); at(+$('seek').value * frames().at(-1).t); };

// —— 二维画面 ——
const outline = () => { const N = 60, a = [], b = []; for (let i = 0; i <= N; i++) { const s = (1 - Math.cos(Math.PI * i / N)) / 2, c = section(lure.p, s); a.push([c.x, 0, c.top]); b.unshift([c.x, 0, -c.bot]); } const w = [], v = []; for (let i = 0; i <= N; i++) { const s = (1 - Math.cos(Math.PI * i / N)) / 2, c = section(lure.p, s); w.push([c.x, c.half, 0]); v.unshift([c.x, -c.half, 0]); } const l = lure.lip, lp = l && [0, l.L].map(u => l.root.map((x, i) => x + l.dir[i] * u)); return { side: [...a, ...b], top: [...w, ...v], lip: lp, lipW: l?.W, c: lure.front.c }; };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n), ink = n => { const e = $('probe') || document.body.appendChild(el('i', { id: 'probe', hidden: true })); e.style.color = `var(${n})`; return getComputedStyle(e).color; };
function canvas(id) { const c = $(id), w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio); if (c.width !== w * d || c.height !== h * d) { c.width = w * d; c.height = h * d; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
function drawFlight(c, i) {
  const [g, w, h] = canvas('flight'); if (!w) return; const soft = ink('--soft'), rule = ink('--rule'), line = ink('--s1'), dark = ink('--ink'), hot = ink('--accent'); g.font = '13px system-ui, sans-serif';
  if (!c) return; const m = 46, base = h - 104, S = Math.min((w - 2 * m) / Math.max(c.distance, 1), (base - 70) / Math.max(c.apex, 1)), X = x => m + x * S, Z = z => base - z * S;
  g.fillStyle = 'rgba(61,143,196,.16)'; g.fillRect(0, base, w, h - base); g.strokeStyle = rule; g.fillStyle = soft; g.lineWidth = 1; const step = [1, 2, 5, 10, 20].find(v => v * S > 55) || 50;
  for (let x = 0; x <= (w - m) / S; x += step) { g.beginPath(); g.moveTo(X(x), base); g.lineTo(X(x), base + 6); g.stroke(); g.fillText(`${x} m`, X(x) - 9, base + 21); }
  g.beginPath(); g.strokeStyle = line; g.lineWidth = 2; c.frames.forEach((q, k) => k ? g.lineTo(X(q.p[0]), Z(q.p[2])) : g.moveTo(X(q.p[0]), Z(q.p[2]))); g.stroke();
  const o = outline(), draw = (q, x, z, s, solid) => { const R = rot(q.q), P = v => [x + (R[0] * v[0] + R[2] * v[2]) * s, z - (R[6] * v[0] + R[8] * v[2]) * s]; g.beginPath(); o.side.forEach((v, k) => k ? g.lineTo(...P(v)) : g.moveTo(...P(v))); g.closePath(); g.fillStyle = solid ? 'rgba(95,143,138,.55)' : 'rgba(95,143,138,.3)'; g.fill(); g.strokeStyle = dark; g.lineWidth = 1; g.stroke(); if (o.lip) { g.beginPath(); g.moveTo(...P(o.lip[0])); g.lineTo(...P(o.lip[1])); g.lineWidth = 2; g.stroke(); }
    if (solid) { const sl = lure.slide; if (sl) { g.fillStyle = dark; const xs = sl.x0 + (sl.x1 - sl.x0) * q.s; for (let k = 0; k < sl.N; k++) { g.beginPath(); g.arc(...P([xs + (k - (sl.N - 1) / 2) * sl.D, 0, sl.z]), sl.D / 2 * s, 0, 7); g.fill(); } } g.fillStyle = hot; g.beginPath(); g.arc(...P(lure.state(q.s).c), 4, 0, 7); g.fill(); } };
  for (let k = 0; k < c.frames.length; k += Math.max(1, Math.round(c.frames.length / 9))) draw(c.frames[k], X(c.frames[k].p[0]), Z(c.frames[k].p[2]), 46 / lure.p.L, false);
  const q = c.frames[i], a = c.frames[Math.max(0, i - 1)], b = c.frames[Math.min(c.frames.length - 1, i + 1)]; g.fillStyle = hot; g.beginPath(); g.arc(X(q.p[0]), Z(q.p[2]), 5, 0, 7); g.fill();
  const bx = w - 150, bz = 100; draw(q, bx, bz, 190 / lure.p.L, true); const vx = b.p[0] - a.p[0], vz = b.p[2] - a.p[2], n = Math.hypot(vx, vz) || 1; g.strokeStyle = hot; g.lineWidth = 2; g.beginPath(); g.moveTo(bx, bz); g.lineTo(bx + vx / n * 80, bz - vz / n * 80); g.stroke(); g.fillStyle = soft; g.fillText('当前姿态，红线为飞行方向，红点为重心', bx - 118, 20);
}
const RAMP = [[15, 25, 45], [23, 87, 172], [61, 143, 196], [157, 200, 247], [246, 249, 252]];
function drawFlow(c) {
  const [g, w, h] = canvas('flow'); if (!w || !c?.side) return; const { nx, ny, nz, dx, U } = c.head, narrow = w < 700, q = c.frames[c.frames.length - 1], R = rot(q.q), soft = ink('--ink'), S = narrow ? Math.min((w - 32) / nx, (h - 70) / (nz + ny)) : Math.min((w - 48) / 2 / nx, (h - 80) / Math.max(nz, ny)); g.font = '13px system-ui, sans-serif';
  const pane = (data, m, x0, y0, title, k) => { // 流向从左到右：x 轴取反；k = 2 竖直面，1 水平面
    const im = new ImageData(nx, m); for (let j = 0; j < m; j++) for (let i = 0; i < nx; i++) { const o = 3 * (i + nx * j), v = Math.min(1, Math.hypot(data[o], data[o + 1], data[o + 2]) / U / 1.5) * 4, a = Math.min(3, Math.floor(v)), t = v - a, p = 4 * ((nx - 1 - i) + nx * (m - 1 - j)); for (let e = 0; e < 3; e++) im.data[p + e] = RAMP[a][e] + (RAMP[a + 1][e] - RAMP[a][e]) * t; im.data[p + 3] = 255; }
    const t = new OffscreenCanvas(nx, m); t.getContext('2d').putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(t, x0, y0, nx * S, m * S); g.fillStyle = soft; g.fillText(title, x0, y0 - 8);
    const mmc = 1000 * dx, P = v => { const d = v.map((x, i) => (x - c.outline.c[i]) / mmc), W = [0, 1, 2].map(i => q.c[i] + R[3 * i] * d[0] + R[3 * i + 1] * d[1] + R[3 * i + 2] * d[2]); return [x0 + (nx - W[0]) * S, y0 + (m - W[k]) * S]; };
    g.beginPath(); c.outline[k === 2 ? 'side' : 'top'].forEach((v, i) => i ? g.lineTo(...P(v)) : g.moveTo(...P(v))); g.closePath(); g.fillStyle = 'rgba(244,114,48,.9)'; g.fill(); if (c.outline.lip) { const [a, b] = c.outline.lip, L = c.outline.lipW / 2; g.beginPath(); if (k === 2) { g.moveTo(...P(a)); g.lineTo(...P(b)); g.lineWidth = 3; } else { [[a, -1], [b, -1], [b, 1], [a, 1]].forEach(([v, s], i) => { const z = P([v[0], s * L, v[2]]); i ? g.lineTo(...z) : g.moveTo(...z); }); g.closePath(); g.lineWidth = 1.5; } g.strokeStyle = '#f47230'; g.stroke(); }
  };
  const y = 44; if (narrow) { pane(c.side, nz, 16, y, '侧面（竖直中面）', 2); pane(c.top, ny, 16, y + nz * S + 26, '俯视（过重心的水平面）', 1); } else { const top = Math.max(y, (h - Math.max(nz, ny) * S) / 2 - 10); pane(c.side, nz, 16, top, '侧面（竖直中面），水从左向右流', 2); pane(c.top, ny, 32 + nx * S, top, '俯视（过重心的水平面）', 1); }
  const lw = 160, lx = 16, ly = h - 24, gr = g.createLinearGradient(lx, 0, lx + lw, 0); RAMP.forEach((v, i) => gr.addColorStop(i / 4, `rgb(${v})`)); g.fillStyle = gr; g.fillRect(lx, ly, lw, 10); g.fillStyle = soft; g.fillText(`流速 0 到 ${f(c.setup.speed * 1.5, c.setup.speed < 5 ? 1 : 0)} m/s`, lx + lw + 10, ly + 10);
}
new ResizeObserver(() => { if (tab === 'cast' && done.cast) at(clock); if (tab === 'cfd') drawFlow(done.cfd); }).observe($('stage'));

$('through').onclick = () => { const v = $('through').getAttribute('aria-pressed') !== 'true'; $('through').setAttribute('aria-pressed', v); scene?.setThrough(v); };
$('home').onclick = () => scene?.home(); $('water').onclick = () => { inWater = !inWater; $('water').setAttribute('aria-pressed', inWater); render(); };
for (const b of $('slideSeg').children) b.onclick = () => { slideAt = +b.dataset.s; for (const c of $('slideSeg').children) c.setAttribute('aria-pressed', c === b); render(); };
recompute(); show(tab);
