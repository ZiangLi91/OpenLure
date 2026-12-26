// 折线图：细线、浅网格、十字光标和提示框。一张图只有一条纵轴。
const NS = 'http://www.w3.org/2000/svg', mk = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt !== undefined) e.textContent = txt; return e; };
const nice = (a, b, n = 4) => { const s = (b - a) / n || 1, p = 10 ** Math.floor(Math.log10(s)), k = [1, 2, 2.5, 5, 10].find(v => v * p >= s) * p, out = []; for (let v = Math.ceil(a / k - 1e-9) * k; v <= b + k * 1e-6; v += k) out.push(+v.toFixed(10)); return out; };
/** series：[{ name, slot, pts: [[x, y], …] }]；opt：title, x, y（轴名和单位）, digits, zero, down（y 向下为正）, dots */
export function lineChart(host, series, opt) {
  const W = 460, H = 190, m = { l: 46, r: 14, t: 8, b: 34 }, box = document.createElement('figure'); box.className = 'chart';
  const cap = document.createElement('figcaption'); cap.textContent = `${opt.title}（${opt.y}）`; box.append(cap);
  if (series.length > 1) { const lg = document.createElement('div'); lg.className = 'legend'; for (const s of series) { const i = document.createElement('span'), k = document.createElement('i'); k.style.background = `var(--s${s.slot})`; i.append(k, s.name); lg.append(i); } box.append(lg); }
  const all = series.flatMap(s => s.pts), xs = all.map(p => p[0]), ys = all.map(p => p[1]); let y0 = Math.min(...ys), y1 = Math.max(...ys); if (opt.zero) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); } const x0 = Math.min(...xs), x1 = Math.max(...xs); if (y1 - y0 < (opt.span || 1e-6)) { const c = (y0 + y1) / 2, h = (opt.span || 1) / 2; y0 = opt.zero && c - h < 0 && y0 >= 0 ? 0 : c - h; y1 = c + h; }
  const X = v => m.l + (v - x0) / (x1 - x0 || 1) * (W - m.l - m.r), Y = v => { const k = (v - y0) / (y1 - y0); return m.t + (opt.down ? k : 1 - k) * (H - m.t - m.b); };
  const s = mk('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opt.title });
  for (const v of nice(y0, y1)) { s.append(mk('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'grid' }), mk('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, String(v))); }
  for (const v of nice(x0, x1, 6)) s.append(mk('text', { x: X(v), y: H - m.b + 16, 'text-anchor': 'middle' }, String(v)));
  s.append(mk('text', { x: W - m.r, y: H - 3, 'text-anchor': 'end' }, opt.x));
  for (const q of series) { const st = Math.max(1, Math.floor(q.pts.length / 900)); s.append(mk('path', { d: q.pts.filter((_, i) => i % st === 0).map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(''), class: 'ln', stroke: `var(--s${q.slot})` })); if (opt.dots) for (const p of q.pts) s.append(mk('circle', { cx: X(p[0]), cy: Y(p[1]), r: 4, fill: `var(--s${q.slot})`, class: 'dot' })); }
  const cross = mk('line', { y1: m.t, y2: H - m.b, class: 'cross', visibility: 'hidden' }), now = mk('line', { y1: m.t, y2: H - m.b, class: 'now', visibility: 'hidden' }), tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; s.append(now, cross);
  s.onpointermove = e => { const b = s.getBoundingClientRect(), v = x0 + ((e.clientX - b.left) / b.width * W - m.l) / (W - m.l - m.r) * (x1 - x0); if (v < x0 || v > x1) return s.onpointerleave(); const near = q => q.pts.reduce((a, p) => Math.abs(p[0] - v) < Math.abs(a[0] - v) ? p : a), at = near(series[0]); cross.setAttribute('x1', X(at[0])); cross.setAttribute('x2', X(at[0])); cross.setAttribute('visibility', 'visible'); tip.hidden = false; tip.textContent = [`${opt.x.split('（')[0]} ${+at[0].toFixed(2)}`, ...series.map(q => `${series.length > 1 ? q.name + ' ' : ''}${near(q)[1].toFixed(opt.digits ?? 1)}`)].join('\n'); tip.style.left = `${Math.min(72, X(at[0]) / W * 100)}%`; };
  s.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  const wrap = document.createElement('div'); wrap.className = 'plot'; wrap.append(s, tip); box.append(wrap); host.append(box);
  return { now(v) { now.setAttribute('visibility', v >= x0 && v <= x1 ? 'visible' : 'hidden'); now.setAttribute('x1', X(v)); now.setAttribute('x2', X(v)); } };
}
