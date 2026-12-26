// 成本核算。价格、人工、成品率全部由用户填写，这里只负责用量、工时和报废的计算。金额单位：元。
import { COATS, MATERIALS } from './lure.js';

export const PROCESSES = {
  fdm: { name: '3D 打印（熔丝 FDM）' }, resin: { name: '3D 打印（光固化）' }, inject: { name: '注塑（左右壳）' }, pour: { name: '浇注（模具灌铅、发泡、树脂）' }, carve: { name: '削木或车铣（按毛坯）' },
};
export const MODES = { diy: '自己做', factory: '工厂量产' };
/** 按材料给出可用的做法，第一个为默认。 */
export function processesFor(r, mode) {
  const m = r.p.material; if (['zinc', 'lead', 'tungsten'].includes(m)) return ['pour'];
  if (['balsa', 'paulownia', 'cedar'].includes(m)) return ['carve']; if (m === 'foam') return ['pour', 'carve'];
  return mode === 'factory' ? (r.inner ? ['inject', 'resin', 'fdm'] : ['resin', 'fdm', 'pour']) : m === 'resin' ? ['resin', 'pour', 'fdm'] : ['fdm', 'resin', 'pour'];
}
const plain = k => MATERIALS[k].name.replace(/（.*$/, '');
const num = (key, label, unit, def = null, hint = '') => ({ key, label, unit, def, hint }), packed = (key, label, unit) => ({ key, label, unit, pack: true });
/** 需要填写的项目。store 是保存时用的键：各种做法的耗材、机器和外壳成品率分开存，互不影响。
 *  def 为 null 的必须由用户填；有默认值的可以改。geo：几何和模具给出的量。 */
export function fields(r, mode, proc, geo) {
  const p = r.p, diy = mode === 'diy', g = [], add = (name, ...items) => g.push({ name, items: items.flat().filter(Boolean) }), own = (name, ...items) => g.push({ name, items: items.flat().filter(Boolean).map(q => ({ ...q, store: `${proc}.${q.key}` })) }), print = proc === 'fdm' || proc === 'resin';
  add('数量和人工', num('qty', '要做出的合格品', '只', diy ? 10 : 10000), num('wage', diy ? '自己的工时单价（不计可填 0）' : '人工单价（含社保）', '元/时'), print || proc === 'inject' ? num('power', '电价', '元/度') : null);
  if (print) own('打印外壳', packed('mat', `${plain(p.material)} 耗材`, 'kg'), num('waste', '支撑和废料占比', '%', 15, '默认值，按切片软件的结果改'), num('machine', '打印机折旧', '元/时'), num('watt', '平均功率', 'W', proc === 'fdm' ? 120 : 60, '默认值'),
    proc === 'fdm' ? num('flow', '平均挤出流量', 'mm³/s', 6, '默认值，用切片软件的时间反推更准') : [num('layer', '层厚', 'mm', 0.05, '默认值'), num('layerT', '每层时间', '秒', 8, '默认值，含曝光和抬升')], num('plate', '每盘放几只', '只', geo.capacity || 1, '按平台尺寸算出，可改'), num('partMin', '取件、去支撑、打磨', '分/只'), num('y1', '外壳成品率', '%'));
  if (proc === 'inject') own('注塑外壳', packed('mat', 'ABS 粒料', 'kg'), num('regrind', '水口料回用比例', '%', 0), num('machine', `注塑机台时费（锁模力 ${geo.clamp ? Math.ceil(geo.clamp / 10) * 10 : '—'} kN 以上）`, '元/时'), num('cycle', '成型周期', '秒', geo.cycle ? +geo.cycle.toFixed(0) : 20, '冷却按公式，其余动作按 12 秒估计'), num('moldPrice', '模具报价（每套）', '元'), num('moldLife', '模具寿命', '模次', 300000, '假设值，向模具厂确认'), num('y1', '注塑成品率', '%'));
  if (proc === 'pour') own('浇注身体', packed('mat', `${plain(p.material)} 原料`, 'kg'), num('waste', '浇口和损耗', '%', 10, '默认值'), num('moldPrice', '模具（每副）', '元'), num('moldLife', '每副模具能浇', '只'), num('partMin', '浇注和修边', '分/只'), num('y1', '浇注成品率', '%'));
  if (proc === 'carve') own('加工身体', packed('blank', '木料毛坯', '只'), num('partMin', '加工时间', '分/只'), num('y1', '加工成品率', '%'));
  add('配重和装配', r.lip ? packed('lip', '舌板', '片') : null, r.weights.length ? packed('lead', `固定配重（${plain(p.wMat)}）`, 'g') : null, r.slide ? packed('bead', `移动配重珠 ⌀${+p.sD.toFixed(1)}`, '颗') : null, geo.eyes ? packed('eye', '八字环或线环', '只') : null, num('glue', '胶水和辅料', '元/只'), num('asmMin', '装配时间', '分/只'), num('y2', '装配成品率（含漏水）', '%'));
  if (r.coat.m > 0) add('涂装', ...COATS.filter(([k]) => p[k] > 0).flatMap(([k, n]) => [packed(k, `${n}（干膜 ${p[k]} µm）`, 'g'), num(`${k}S`, `${n}固体份（重量比）`, '%', k === 'coatT' ? 50 : 35, '默认值，看涂料说明书')]), num('te', '喷涂上漆率', '%', 40, '默认值，刷涂或浸涂可填 90 以上'), num('coatMin', '喷涂和图案', '分/只'), num('jig', '喷油夹具、遮喷板、移印版', '元', 0), num('y3', '涂装成品率', '%'));
  else add('涂装', num('y3', '涂装成品率', '%', 100, '没有涂层，按 100%'));
  const parts = hardware(r); add('钩、环和包装', ...parts.map(h => packed(h.key, h.label, '只')), num('eyes3d', '眼睛贴', '元/对', 0), num('box', '包装', '元/只', 0), num('finMin', '装钩、检验、包装', '分/只'), num('y4', '总检成品率', '%'));
  add('其他', num('fixed', '开发、打样等一次性费用', '元', 0), num('over', '管理费和杂费', '%', 0), num('sale', '售价（可不填）', '元/只', 0));
  return g;
}
/** 钩和环按型号合并。 */
export function hardware(r) {
  const m = new Map(), put = (key, label, n = 1) => { const q = m.get(key) || { key: `h_${key}`, label, n: 0 }; q.n += n; m.set(key, q); };
  for (const h of r.hooks) { put(h.key === 'manual' ? `manual${h.hm}` : h.key, h.kind === 'single' ? `单钩 ${h.label}` : h.key === 'manual' ? `鱼钩（${h.label}）` : `三本钩 ${h.label}`); if (h.ring) put(h.ring.key, `开口环 ${h.ring.label}`); }
  if (r.lineRing) put(r.lineRing.key, `开口环 ${r.lineRing.label}`); return [...m.values()];
}
const CAPPED = /^(regrind|te|coat[PCT]S)$/, up = v => Math.ceil(v - 1e-9); // 不能超过 100% 的比例；向上取整
/** v：用户填写的值；pack 类的值是 { price, size }。返回 missing（还没填的项目）和核算结果。 */
export function compute(r, mode, proc, geo, v, qty = null) {
  const groups = fields(r, mode, proc, geo), missing = [], val = {};
  for (const g of groups) for (const q of g.items) { const x = v[q.store || q.key]; if (q.pack) { if (Number.isFinite(x?.price) && x.price >= 0 && x.size > 0) val[q.key] = x; else missing.push(q.label); } else if (Number.isFinite(x) ? /^y\d$/.test(q.key) ? x > 0 && x <= 100 : x >= 0 && !(CAPPED.test(q.key) && x > 100) : false) val[q.key] = x; else if (Number.isFinite(x)) missing.push(`${q.label}（填写的数超出范围）`); else if (q.def !== null) val[q.key] = q.def; else missing.push(q.label); }
  for (const k of ['moldLife', 'flow', 'plate', 'te', 'layer', 'coatPS', 'coatCS', 'coatTS']) if (val[k] === 0) missing.push(`${groups.flatMap(g => g.items).find(q => q.key === k).label}（不能为 0）`);
  if (qty !== null) val.qty = qty; const Q = Math.max(1, Math.round(val.qty || 1)), y = k => (val[k] ?? 100) / 100, y4 = y('y4'), y3 = y('y3'), y2 = y('y2'), y1 = y('y1');
  // 每道工序要投入的数量：从合格品往回推，每道都取整只
  const n4 = up(Q / y4), n3 = up(n4 / y3), n2 = up(n3 / y2), n1 = up(n2 / y1), lines = [], p = r.p, print = proc === 'fdm' || proc === 'resin';
  const line = (stage, name, n, per, unit, price, o = {}) => lines.push({ stage, name, n, per, unit, price, cost: n * per * price, ...o }), buy = (stage, name, n, per, unit, key) => { const q = val[key]; if (q) line(stage, name, n, per, unit, q.price / q.size, { packs: Math.ceil(n * per / q.size - 1e-9), pack: q }); }, work = (stage, name, n, key) => { if (val[key] !== undefined && val.wage !== undefined) line(stage, name, n, val[key] / 60, '时', val.wage, { labour: true }); };
  const A = '外壳', B = '配重和装配', C = '涂装', D = '钩、环和包装', time = {};
  if (print) {
    const g = geo.printV * MATERIALS[p.material].rho / 1000, w = 1 + (val.waste ?? 0) / 100; buy(A, `${plain(p.material)} 耗材`, n1, g * w / 1000, 'kg', 'mat');
    const h = proc === 'fdm' ? geo.printV * w / val.flow / 3600 : up(geo.printH / val.layer) * val.layerT / 3600 * up(n1 / val.plate) / n1; /* 光固化没放满的一盘也要曝光完 */ time.machine = h * 3600;
    if (val.machine !== undefined) line(A, '打印机折旧', n1, h, '时', val.machine); if (val.power !== undefined) line(A, '打印用电', n1, h * val.watt / 1000, '度', val.power); work(A, '取件、去支撑、打磨', n1, 'partMin');
  }
  if (proc === 'inject') {
    const shots = up(n1 / geo.pairs), k = shots / n1, use = geo.mass + geo.scrap * (1 - (val.regrind ?? 0) / 100); buy(A, 'ABS 粒料（含水口料）', n1, use * k / 1000, 'kg', 'mat'); const h = val.cycle / 3600 * k; /* 按整模计 */ time.machine = h * 3600;
    if (val.machine !== undefined) line(A, '注塑机台时', n1, h, '时', val.machine); if (val.moldPrice !== undefined) line(A, '模具', Math.max(1, Math.ceil(shots / val.moldLife - 1e-9)), 1, '套', val.moldPrice, { fixed: true }); time.shots = shots;
  }
  if (proc === 'pour') { const m = r.parts.filter(q => ['壳体', '内腔', '内部结构'].includes(q.name) || /孔$/.test(q.name) && q.name !== '穿线孔').reduce((s, q) => s + q.m, 0); buy(A, `${plain(p.material)} 原料`, n1, m * (1 + (val.waste ?? 0) / 100) / 1000, 'kg', 'mat'); if (val.moldPrice !== undefined && val.moldLife > 0) line(A, '浇注模具', Math.max(1, Math.ceil(n1 / val.moldLife - 1e-9)), 1, '副', val.moldPrice, { fixed: true }); work(A, '浇注和修边', n1, 'partMin'); }
  if (proc === 'carve') { buy(A, '木料毛坯', n1, 1, '只', 'blank'); work(A, '加工', n1, 'partMin'); }
  if (r.lip) buy(B, '舌板', n2, 1, '片', 'lip'); if (r.weights.length) buy(B, '固定配重', n2, r.weights.reduce((s, w) => s + w.m, 0), 'g', 'lead'); if (r.slide) buy(B, '移动配重珠', n2, r.slide.N, '颗', 'bead'); if (geo.eyes) buy(B, '八字环或线环', n2, geo.eyes, '只', 'eye');
  if (val.glue !== undefined) line(B, '胶水和辅料', n2, 1, '只', val.glue); work(B, '装配', n2, 'asmMin');
  if (r.coat.m > 0) { for (const [k, n, rho] of COATS) if (p[k] > 0) buy(C, `${n}（湿料）`, n3, r.coat.A * p[k] / 1000 * rho / 1000 / (val[`${k}S`] / 100) / (val.te / 100), 'g', k); work(C, '喷涂和图案', n3, 'coatMin'); if (val.jig) line(C, '夹具和版', 1, 1, '批', val.jig, { fixed: true }); }
  for (const h of hardware(r)) buy(D, h.label, n4, h.n, '只', h.key); if (val.eyes3d) line(D, '眼睛贴', n4, 1, '对', val.eyes3d); if (val.box) line(D, '包装', n4, 1, '只', val.box); work(D, '装钩、检验、包装', n4, 'finMin');
  if (val.fixed) line('其他', '一次性费用', 1, 1, '批', val.fixed, { fixed: true });
  const sub = lines.reduce((s, q) => s + q.cost, 0), over = sub * (val.over || 0) / 100; if (over) line('其他', '管理费和杂费', 1, 1, '批', over, { over: true });
  const total = sub + over, fixed = lines.filter(q => q.fixed).reduce((s, q) => s + q.cost, 0) * (1 + (val.over || 0) / 100), unit = total / Q, variable = (total - fixed) / Q, sale = val.sale || 0;
  // 整包购买的实际支出，人工不算现金
  const cash = lines.filter(q => !q.labour && !q.over).reduce((s, q) => s + (q.pack ? q.packs * q.pack.price : q.cost), 0), stages = [A, B, C, D, '其他'].map(s => [s, lines.filter(q => q.stage === s).reduce((a, q) => a + q.cost, 0) / Q]).filter(q => q[1] > 0);
  const scrap = 1 - y1 * y2 * y3 * y4, lost = total - compute0(lines, Q);
  return { groups, missing: [...new Set(missing)], val, Q, lines, stages, total, unit, fixed, variable, cash, sale, margin: sale ? (sale - unit) / sale : null, breakEven: sale && qty === null ? breakEven(r, mode, proc, geo, v, sale) : null, input: { n1, n2, n3, n4 }, pass: 1 - scrap, lost: Math.max(0, lost) / Q, time };
}
/** 保本数量：从下限往上找第一个收入够付总成本的数量。模具到寿命要再买一套，所以不能用一次除法。 */
function breakEven(r, mode, proc, geo, v, sale) {
  const gain = sale - compute(r, mode, proc, geo, v, 1e6).variable; if (gain <= 0) return null; let q = 1;
  for (let i = 0; i < 3000 && q < 1e7; i++) { const c = compute(r, mode, proc, geo, v, q); if (sale * q >= c.total - 1e-6) return q; q = Math.max(q + 1, Math.ceil(c.fixed / gain - 1e-6)); } return null;
}
/** 假设没有报废时的总成本，用来看报废摊到每只多少钱。 */
const compute0 = (lines, Q) => lines.reduce((s, q) => s + (q.fixed || q.over ? q.cost : q.cost * Q / q.n), 0);
/** 成本随数量的变化。 */
export function curve(r, mode, proc, geo, v, list) { return list.map(q => [q, compute(r, mode, proc, geo, v, q).unit]); }
export function toCSV(r, res, title) {
  const q = s => { const t = String(s); return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; }, f = v => +v.toFixed(4), rows = [[title], ['合格品数量', res.Q], ['单只成本（元）', f(res.unit)], ['总成本（元）', f(res.total)], ['整包采购的现金支出（元，不含人工）', f(res.cash)], [], ['工序', '项目', '投入数量', '每只用量', '单位', '单价（元）', '金额（元）', '摊到每只合格品（元）', '需买几包', '每包价格', '每包数量'], ...res.lines.map(l => [l.stage, l.name, f(l.n), f(l.per), l.unit, f(l.price), f(l.cost), f(l.cost / res.Q), l.pack ? l.packs : '', l.pack?.price ?? '', l.pack?.size ?? ''])];
  return '\ufeff' + rows.map(a => a.map(q).join(',')).join('\r\n');
}
