// 图纸输出：SVG、DXF、PDF。取自 OpenSpool（MIT，同一作者）。图元坐标为图纸毫米，原点在左下角，y 向上。
export const SHEET = { w: 420, h: 297 };
export const LAYERS = { OUTLINE: 0.5, THIN: 0.25, HIDDEN: 0.25, CENTER: 0.18, DIM: 0.18, FRAME: 0.5, TEXT: 0.18 };
const DASH = { CENTER: [6, 1, 1, 1], HIDDEN: [2, 1] };
export const textWidth = (s, h) => [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.58), 0) * h;

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n3 = v => +v.toFixed(3);

export function sheetToSVG({ items }) {
  const H = SHEET.h, out = [];
  for (const i of items) {
    const st = `stroke="#000" stroke-width="${LAYERS[i.layer]}" fill="none"${DASH[i.layer] ? ` stroke-dasharray="${DASH[i.layer].join(' ')}"` : ''}`;
    if (i.t === 'line') out.push(`<path d="M${n3(i.x1)} ${n3(H - i.y1)}L${n3(i.x2)} ${n3(H - i.y2)}" ${st}/>`);
    else if (i.t === 'circle') out.push(`<circle cx="${n3(i.x)}" cy="${n3(H - i.y)}" r="${n3(i.R)}" ${st}/>`);
    else if (i.t === 'arc') { const q = a => `${n3(i.x + i.R * Math.cos(a))} ${n3(H - i.y - i.R * Math.sin(a))}`; out.push(`<path d="M${q(i.a0)}A${n3(i.R)} ${n3(i.R)} 0 ${i.a1 - i.a0 > Math.PI ? 1 : 0} 0 ${q(i.a1)}" ${st}/>`); }
    else if (i.t === 'fill') out.push(`<path d="M${i.pts.map(q => `${n3(q[0])} ${n3(H - q[1])}`).join('L')}Z" fill="${i.rgb || '#000'}"/>`);
    else out.push(`<text x="${n3(i.x)}" y="${n3(H - i.y)}" font-size="${i.h}" text-anchor="${i.align === 'center' ? 'middle' : 'start'}"${i.rot ? ` transform="rotate(${-i.rot} ${n3(i.x)} ${n3(H - i.y)})"` : ''} fill="#000">${esc(i.s)}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET.w} ${H}" width="${SHEET.w}mm" height="${H}mm" font-family="'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif"><rect width="100%" height="100%" fill="#fff"/>${out.join('')}</svg>`;
}

/** DXF R12，按 1:1 输出（图纸坐标除以比例），可以直接量取和用于编程。 */
export function sheetToDXF({ items, scale }) {
  const o = [], put = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], typeof a[i + 1] === 'number' ? (Number.isInteger(a[i + 1]) && a[i] >= 60 && a[i] < 80 ? a[i + 1] : a[i + 1].toFixed(5)) : a[i + 1]); };
  const uni = s => [...s].map(c => c.charCodeAt(0) > 126 ? `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}` : c).join('');
  const k = 1 / scale, deg = a => ((a * 180 / Math.PI) % 360 + 360) % 360;
  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 9, '$EXTMIN', 10, 0, 20, 0, 9, '$EXTMAX', 10, SHEET.w * k, 20, SHEET.h * k, 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 3, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid', 72, 65, 73, 0, 40, 0,
    0, 'LTYPE', 2, 'CENTER', 70, 0, 3, 'Center', 72, 65, 73, 4, 40, 9 * k, 49, 6 * k, 49, -k, 49, k, 49, -k,
    0, 'LTYPE', 2, 'HIDDEN', 70, 0, 3, 'Hidden', 72, 65, 73, 2, 40, 3 * k, 49, 2 * k, 49, -k, 0, 'ENDTAB');
  put(0, 'TABLE', 2, 'LAYER', 70, Object.keys(LAYERS).length);
  Object.keys(LAYERS).forEach((n, i) => put(0, 'LAYER', 2, n, 70, 0, 62, [7, 8, 5, 1, 3, 7, 3][i], 6, DASH[n] ? n : 'CONTINUOUS'));
  put(0, 'ENDTAB', 0, 'TABLE', 2, 'STYLE', 70, 1, 0, 'STYLE', 2, 'CN', 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, 'simhei.ttf', 4, '', 0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const i of items) {
    if (i.t === 'line') { if (i.x1 !== i.x2 || i.y1 !== i.y2) put(0, 'LINE', 8, i.layer, 10, i.x1 * k, 20, i.y1 * k, 11, i.x2 * k, 21, i.y2 * k); }
    else if (i.t === 'circle') put(0, 'CIRCLE', 8, i.layer, 10, i.x * k, 20, i.y * k, 40, i.R * k);
    else if (i.t === 'arc') put(0, 'ARC', 8, i.layer, 10, i.x * k, 20, i.y * k, 40, i.R * k, 50, deg(i.a0), 51, deg(i.a1));
    else if (i.t === 'fill') { if (i.rgb) continue; const [a, b, c] = i.pts; put(0, 'SOLID', 8, i.layer, 10, a[0] * k, 20, a[1] * k, 11, b[0] * k, 21, b[1] * k, 12, c[0] * k, 22, c[1] * k, 13, c[0] * k, 23, c[1] * k); }
    else { put(0, 'TEXT', 8, i.layer, 10, i.x * k, 20, i.y * k, 40, i.h * k, 1, uni(i.s), 50, i.rot, 7, 'CN'); if (i.align === 'center') put(72, 1, 11, i.x * k, 21, i.y * k); }
  }
  put(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}

/** PDF：几何为矢量；文字由浏览器字体栅格化成高分辨率透明图，任何阅读器都能正常显示中文。 */
export async function sheetToPDF({ items }) {
  const enc = new TextEncoder(), k = 72 / 25.4, objects = [], n = v => (v * k).toFixed(3);
  const deflate = async d => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const add = (dict, data) => { objects.push({ dict, data }); return objects.length; };
  add('<</Type/Catalog/Pages 2 0 R>>'); add(''); add('');
  const c = ['0 G 0 g 1 J 1 j'], images = [], cache = new Map(), DPM = 24;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  for (const i of items) {
    if (i.t !== 'text' && i.t !== 'fill') c.push(`${n(LAYERS[i.layer])} w ${DASH[i.layer] ? `[${DASH[i.layer].map(n).join(' ')}] 0 d` : '[] 0 d'}`);
    if (i.t === 'line') c.push(`${n(i.x1)} ${n(i.y1)} m ${n(i.x2)} ${n(i.y2)} l S`);
    else if (i.t === 'arc' || i.t === 'circle') {
      const a0 = i.a0 ?? 0, a1 = i.a1 ?? 2 * Math.PI, m = Math.max(1, Math.ceil((a1 - a0) / (Math.PI / 4))), d = (a1 - a0) / m, h = 4 / 3 * Math.tan(d / 4) * i.R;
      const q = a => [i.x + i.R * Math.cos(a), i.y + i.R * Math.sin(a)];
      c.push(`${q(a0).map(n).join(' ')} m`);
      for (let j = 0; j < m; j++) { const a = a0 + d * j, b = a + d, [x0, y0] = q(a), [x1, y1] = q(b); c.push([x0 - h * Math.sin(a), y0 + h * Math.cos(a), x1 + h * Math.sin(b), y1 - h * Math.cos(b), x1, y1].map(n).join(' ') + ' c'); }
      c.push('S');
    } else if (i.t === 'fill') { const rgb = i.rgb ? [1, 3, 5].map(j => (parseInt(i.rgb.slice(j, j + 2), 16) / 255).toFixed(3)).join(' ') : null; c.push(`${rgb ? `${rgb} rg ` : ''}${i.pts.map((q, j) => `${n(q[0])} ${n(q[1])} ${j ? 'l' : 'm'}`).join(' ')} f${rgb ? ' 0 g' : ''}`); }
    else {
      const key = `${i.h}|${i.s}`;
      if (!cache.has(key)) {
        const font = `${i.h * DPM}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`;
        cx.font = font; const w = Math.ceil(cx.measureText(i.s).width) + 4, h = Math.ceil(i.h * DPM * 1.5);
        cv.width = w; cv.height = h; cx.font = font; cx.fillText(i.s, 2, i.h * DPM * 1.1);
        const px = cx.getImageData(0, 0, w, h).data, al = new Uint8Array(w * h);
        for (let j = 0; j < al.length; j++) al[j] = px[4 * j + 3];
        const data = await deflate(al);
        const mask = add(`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/Length ${data.length}>>`, data);
        const black = await deflate(new Uint8Array(1));
        // 1×1 的黑色图配透明蒙版
        const id = add(`<</Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8/SMask ${mask} 0 R/Filter/FlateDecode/Length ${black.length}>>`, black);
        images.push(id); cache.set(key, { id, w: w / DPM, h: h / DPM });
      }
      const q = cache.get(key), a = i.rot * Math.PI / 180, C = Math.cos(a), s = Math.sin(a), ox = (i.align === 'center' ? -q.w / 2 : 0), oy = -i.h * 0.4;
      c.push(`q ${n(q.w * C)} ${n(q.w * s)} ${n(-q.h * s)} ${n(q.h * C)} ${n(i.x + ox * C - oy * s)} ${n(i.y + ox * s + oy * C)} cm /T${q.id} Do Q`);
    }
  }
  const body = await deflate(enc.encode(c.join('\n'))), content = add(`<</Filter/FlateDecode/Length ${body.length}>>`, body);
  objects[1].dict = '<</Type/Pages/Kids[3 0 R]/Count 1>>';
  objects[2].dict = `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n(SHEET.w)} ${n(SHEET.h)}]/Contents ${content} 0 R/Resources<</XObject<<${images.map(i => `/T${i} ${i} 0 R`).join('')}>>>>>>`;
  const parts = [], offs = []; let at = 0;
  const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); at += b.length; };
  push('%PDF-1.5\n%\u00e2\u00e3\n');
  objects.forEach((o, i) => { offs.push(at); push(`${i + 1} 0 obj\n${o.dict}\n`); if (o.data) { push('stream\n'); push(o.data); push('\nendstream\n'); } push('endobj\n'); });
  const xref = at;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offs.map(v => `${String(v).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
