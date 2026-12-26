// 涂装：配色方案和图案的几何。坐标是侧视图的 mm（x 向前，z 向上），左右两侧对称；画面、涂装图和 1:1 DXF 共用同一份数据。
import { section } from './shape.js';

export const PATTERNS = { none: '无', scale: '鳞纹（网布遮喷）', bars: '竖条', dots: '圆点', line: '侧线' }, FINISH = { gloss: '亮光', matte: '哑光', pearl: '珠光', foil: '镀膜或烫金' };
export const SCHEMES = {
  sardine: { name: '沙丁鱼', p: { pBack: '#1f4e79', pSide: '#c9d3da', pBelly: '#f4f6f7', pMark: '#22303c', pPat: 'dots', pSize: 3, pNum: 6, pHeadU: 0, pHeadC: '#c0392b', pFin: 'foil' } },
  ayu: { name: '香鱼', p: { pBack: '#5a6b2f', pSide: '#d8cf8a', pBelly: '#f3f1e6', pMark: '#e2b93b', pPat: 'scale', pSize: 2.4, pNum: 6, pHeadU: 0, pHeadC: '#c0392b', pFin: 'pearl' } },
  redhead: { name: '红头白身', p: { pBack: '#f5f3ee', pSide: '#f8f7f3', pBelly: '#ffffff', pMark: '#d9d4c8', pPat: 'none', pSize: 3, pNum: 6, pHeadU: 0.24, pHeadC: '#c4161c', pFin: 'gloss' } },
  tiger: { name: '火虎', p: { pBack: '#2f8f2f', pSide: '#f2d21b', pBelly: '#f0701a', pMark: '#16240f', pPat: 'bars', pSize: 4, pNum: 8, pHeadU: 0, pHeadC: '#c0392b', pFin: 'gloss' } },
  blackgold: { name: '黑金', p: { pBack: '#17181a', pSide: '#c9a24a', pBelly: '#e4792b', pMark: '#17181a', pPat: 'scale', pSize: 2.6, pNum: 6, pHeadU: 0, pHeadC: '#c0392b', pFin: 'foil' } },
  shrimp: { name: '透明虾色', p: { pBack: '#8a5a3c', pSide: '#d9b28f', pBelly: '#f1dccb', pMark: '#6b3a24', pPat: 'bars', pSize: 2, pNum: 12, pHeadU: 0, pHeadC: '#c0392b', pFin: 'pearl' } },
};
export const PAINT = { ...SCHEMES.sardine.p, eyeD: 4, eyeC: '#e8c531' };
const at = (p, x) => section(p, Math.min(1, Math.max(0, 0.5 - x / p.L)));
/** 背色和腹色的分界高度。 */
export const backLine = (p, x) => at(p, x).top * 0.42, bellyLine = (p, x) => -at(p, x).bot * 0.42;
/** 眼睛中心：离饵头 10% 全长，略高于轴线。 */
export const eyeAt = p => { const x = p.L * 0.4, q = at(p, x); return [x, q.top * 0.18]; };
/** 图案图元：{ t: 'poly', pts, close } 或 { t: 'circle', x, z, R }，已经裁在外形以内。 */
export function marks(p) {
  const out = [], X = s => p.L * (0.5 - s), size = Math.max(1, p.pSize), N = Math.max(1, Math.round(p.pNum)), from = Math.max(0.16, p.pHeadU + 0.04), inside = (x, z, m = 0.3) => { const q = at(p, x); return Math.abs(x) < p.L / 2 && z < q.top - m && z > -q.bot + m; };
  if (p.pPat === 'dots') for (let i = 0; i < N; i++) { const x = X(from + (i + 0.5) * (0.88 - from) / N), z = backLine(p, x) * 0.35, R = Math.min(size / 2, at(p, x).top * 0.4); if (R > 0.3) out.push({ t: 'circle', x, z, R }); }
  if (p.pPat === 'bars') for (let i = 0; i < N; i++) { const x = X(from + (i + 0.5) * (0.92 - from) / N), q = at(p, x), a = q.top * 0.97, b = -q.bot * 0.3, w = Math.min(size, 0.8 * p.L * (0.92 - from) / N) / 2; out.push({ t: 'poly', close: true, fill: true, pts: [[x - w, at(p, x - w).top * 0.97], [x, a], [x + w, at(p, x + w).top * 0.97], [x + w * 0.5, (a + b) / 2], [x, b], [x - w * 0.5, (a + b) / 2]] }); }
  if (p.pPat === 'line') { const a = [], b = [], M = 40; for (let i = 0; i <= M; i++) { const x = X(from + (0.95 - from) * i / M), h = size / 2 * Math.min(1, at(p, x).top / (p.H * 0.35)); a.push([x, at(p, x).top * 0.12 + h]); b.unshift([x, at(p, x).top * 0.12 - h]); } out.push({ t: 'poly', close: true, fill: true, pts: [...a, ...b] }); }
  if (p.pPat === 'scale') { const seg = (a, b) => { const n = 6; let run = []; for (let i = 0; i <= n; i++) { const q = a.map((v, k) => v + (b[k] - v) * i / n), ok = inside(q[0], q[1]) && q[1] < at(p, q[0]).top * 0.75 && q[1] > -at(p, q[0]).bot * 0.6 && q[0] < X(from); if (ok) run.push(q); if ((!ok || i === n) && run.length > 1) { out.push({ t: 'poly', pts: [run[0], run.at(-1)] }); } if (!ok) run = []; } }; const d = size; for (let x = -p.L / 2; x < p.L / 2; x += d) for (let z = -p.H / 2 - d; z < p.H; z += d) { seg([x, z], [x + d / 2, z + d / 2]); seg([x + d / 2, z + d / 2], [x + d, z]); } }
  return out;
}
/** 头部色块的边界（鳃盖弧线），没有头色时为 null。 */
export function headLine(p) { if (!(p.pHeadU > 0)) return null; const x = p.L * (0.5 - p.pHeadU), q = at(p, x), R = q.top + q.bot, out = []; for (let i = 0; i <= 16; i++) { const z = -q.bot * 1.1 + (R * 1.2) * i / 16, k = (z - (q.top - q.bot) / 2) / (R * 0.6); out.push([x - 0.12 * R * (1 - k * k), z]); } return out; }
/** 画到二维画布：画布左边是饵尾、右边是饵头，上边是饵背最高处。 */
export function paintCanvas(p, g, w, h) {
  const top = p.H * (1 - p.belly), kx = w / p.L, kz = h / p.H, X = x => (x + p.L / 2) * kx, Z = z => (top - z) * kz;
  for (let i = 0; i < w; i += 4) { const x = (i + 2) / kx - p.L / 2, q = at(p, x), gr = g.createLinearGradient(0, Z(q.top), 0, Z(-q.bot)), H = q.top + q.bot, u = z => Math.min(1, Math.max(0, (q.top - z) / H)); const a = u(backLine(p, x)), b = u(bellyLine(p, x)); gr.addColorStop(0, p.pBack); gr.addColorStop(Math.max(0, a - 0.1), p.pBack); gr.addColorStop(Math.min(1, a + 0.12), p.pSide); gr.addColorStop(Math.max(a + 0.12, b - 0.08), p.pSide); gr.addColorStop(Math.min(1, b + 0.12), p.pBelly); gr.addColorStop(1, p.pBelly); g.fillStyle = gr; g.fillRect(i, 0, 4, h); }
  g.fillStyle = g.strokeStyle = p.pMark; g.lineWidth = Math.max(1.5, 0.28 * kx); g.globalAlpha = p.pPat === 'scale' ? 0.55 : 0.88;
  for (const m of marks(p)) { g.beginPath(); if (m.t === 'circle') { g.ellipse(X(m.x), Z(m.z), m.R * kx, m.R * kz, 0, 0, 7); g.fill(); } else { m.pts.forEach((q, i) => i ? g.lineTo(X(q[0]), Z(q[1])) : g.moveTo(X(q[0]), Z(q[1]))); if (m.close) g.closePath(); m.fill ? g.fill() : g.stroke(); } }
  g.globalAlpha = 1; const hl = headLine(p); if (hl) { g.fillStyle = p.pHeadC; g.beginPath(); hl.forEach((q, i) => i ? g.lineTo(X(q[0]), Z(q[1])) : g.moveTo(X(q[0]), Z(q[1]))); g.lineTo(w, 0); g.lineTo(w, h); g.closePath(); g.fill(); }
}
