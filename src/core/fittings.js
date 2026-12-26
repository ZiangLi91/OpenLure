// 鱼钩和开口环的规格。重量 g，长度 mm。只收能查到出处的数字，出处见 SOURCES。
export const SOURCES = {
  cultiva: ['LureBank 整理的 Cultiva 重量表', 'https://lurebank.com/hook_lineup_cultiva.php'],
  hardbait: ['Hard Bait Lab 实测（重量、长、宽、线径）', 'https://hardbaitlab.com/%E3%80%90%E3%83%88%E3%83%AC%E3%83%96%E3%83%AB%E3%83%95%E3%83%83%E3%82%AF%E5%9B%B3%E9%91%91%E3%80%91/'],
  tsuritaro: ['tsuritaro 整理的厂家标准值', 'https://tsuritaro.com/spmh-sph-st46-stx58/'],
  owner: ['欧娜（Owner）单钩标准重量表', 'https://www.owner.co.jp/wp/wp-content/uploads/2023/07/09f9c5c7bb4f782e04cb6d9b696b53f0.pdf'],
  diary: ['钓友实测（简易秤）', 'http://fishingdiary.blog.jp/archives/69861777.html'],
  project: ['ProjectBig1 单钩重量表', 'https://www.project-big1.com/archives/28696930.html'],
  p03: ['欧娜官网 P-03B', 'https://www.owner.co.jp/search/1971/'],
  p12: ['欧娜官网 P-12', 'https://www.owner.co.jp/search/1980/'],
};
const row = s => s.split(' ').map(v => { const [n, m] = v.split(':'); return [`#${n}`, +m]; });
/** kind：treble 三本钩，single 单钩 */
export const HOOKS = {
  spm: { kind: 'treble', name: 'Gamakatsu Treble SP-M（中细）', src: 'hardbait', sizes: row('10:0.215 8:0.283 7:0.349 6:0.434 5:0.516 4:0.63 3:0.795 2:1.002') },
  spmh: { kind: 'treble', name: 'Gamakatsu Treble SP-MH（中粗）', src: 'tsuritaro', sizes: row('6:0.56 5:0.59 4:0.73 3:0.89 2:1.2 1:1.5 1/0:1.8 2/0:2.3') },
  st36: { kind: 'treble', name: 'Owner ST-36BC', src: 'cultiva', sizes: row('18:0.09 16:0.12 14:0.14 12:0.19 10:0.24 8:0.31 6:0.5 5:0.56 4:0.63 2:1 1:1.31 1/0:1.98 2/0:2.45') },
  st46: { kind: 'treble', name: 'Owner ST-46', src: 'cultiva', sizes: row('10:0.37 8:0.46 6:0.57 5:0.62 4:0.76 3:0.95 2:1.2 1:1.76 1/0:2.6 2/0:3.71') },
  st56: { kind: 'treble', name: 'Owner ST-56（粗）', src: 'cultiva', sizes: row('6:0.7 4:0.92 2:1.41 1:2.14 1/0:2.94 2/0:3.9 3/0:5.96') },
  st66: { kind: 'treble', name: 'Owner ST-66（特粗）', src: 'cultiva', sizes: row('4:1.27 2:1.68 1:2.22 1/0:3.18 2/0:4.56 3/0:6.67 4/0:8.9 5/0:11.4') },
  sbl55: { kind: 'single', name: 'Owner SBL-55M（小型米诺，无倒刺）', src: 'owner', sizes: row('12:0.036 10:0.046 8:0.059 6:0.086 4:0.117') },
  g53: { kind: 'single', name: 'Gamakatsu Single 53 Salt', src: 'diary', sizes: row('1:0.4 2/0:0.68') },
  lone: { kind: 'single', name: 'BKK Lone Diablo（海水）', src: 'project', sizes: row('1:0.71 1/0:0.93 2/0:1.33 3/0:2.13 4/0:2.6 5/0:3.76 7/0:4.85 9/0:6.6') },
};
/** 开口环：[号数, 内径, 外径, 线径, 重量, 强度 lb（单圈处）] */
const rings = (name, src, list) => ({ name, src, sizes: list.map(([n, id, od, wire, m, lb]) => [`#${n}`, { id, od, wire, m, lb }]) });
export const RINGS = {
  p03: rings('Owner P-03 普通线', 'p03', [[1, 3.3, 4.8, 0.6, 0.05, 16], [2, 3.9, 5.5, 0.7, 0.08, 19], [3, 4.5, 6.1, 0.8, 0.12, 37], [4, 5.1, 7.8, 1.1, 0.18, 53]]),
  p12: rings('Owner P-12 加强', 'p12', [[3, 4.5, 6.3, 0.9, 0.16, 46], [4, 5, 6.8, 0.9, 0.17, 50], [5, 5.5, 7.5, 1, 0.24, 61], [6, 6, 8.2, 1.1, 0.3, 70], [7, 7, 9.4, 1.2, 0.42, 83], [8, 8, 10.8, 1.4, 0.67, 115], [9, 9, 12.2, 1.6, 0.97, 156], [10, 10, 13.6, 1.8, 1.36, 190], [11, 11, 15, 2, 1.81, 247]]),
};
const find = (table, key) => { const [k, n] = String(key).split(':'), s = table[k], q = s?.sizes.find(v => v[0] === n); return q && [s, q, k]; };
export const hookKeys = Object.entries(HOOKS).flatMap(([k, s]) => s.sizes.map(q => `${k}:${q[0]}`)), ringKeys = Object.entries(RINGS).flatMap(([k, s]) => s.sizes.map(q => `${k}:${q[0]}`));
/** 三本钩的长和宽，由重量估算：长 25.4·∛m、宽 22·∛m，对 Hard Bait Lab 实测的 SP-M #10 到 #2 误差在 5% 以内；粗线钩会略短。
 *  单钩没有查到长度，按同长三本钩约重 2.2 倍估算。 */
export const hookLength = (m, kind) => 25.4 * Math.cbrt(kind === 'single' ? 2.2 * m : m);
export const hookWidth = m => 22 * Math.cbrt(m);
export function hookSpec(key, manual = 0) {
  if (key === 'none') return { hm: 0, kind: 'none', label: '不装', reach: 0 };
  const q = find(HOOKS, key); if (!q) return { hm: manual, kind: 'treble', key: 'manual', label: `自填 ${+manual.toFixed(2)} g`, reach: hookLength(manual, 'treble') };
  const [s, [n, m], k] = q; return { hm: m, kind: s.kind, key, series: k, label: `${s.name.split('（')[0]} ${n}`, reach: hookLength(m, s.kind) };
}
export function ringSpec(key) { const q = find(RINGS, key); return q ? { key, label: `${q[0].name.split(' ').slice(0, 2).join(' ')} ${q[1][0]}`, ...q[1][1] } : null; }
/** 换系列时，选重量最接近的号数。 */
export function nearestHook(series, m) { return `${series}:${HOOKS[series].sizes.reduce((a, b) => Math.abs(b[1] - m) < Math.abs(a[1] - m) ? b : a)[0]}`; }
export function nearestRing(series, m) { return `${series}:${RINGS[series].sizes.reduce((a, b) => Math.abs(b[1].m - m) < Math.abs(a[1].m - m) ? b : a)[0]}`; }
