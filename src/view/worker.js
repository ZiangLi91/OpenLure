// 后台线程：附加质量、六自由度试验、流场计算、实体布尔运算。
import Module from 'manifold-3d/manifold.js';
import { evaluate } from '../core/lure.js';
import { lureAddedMass } from '../physics/panel.js';
import { cast, dive, sink, tow } from '../physics/scenarios.js';
import { makeSetup } from '../cfd/setup.js';
import { createRun, toSI } from '../cfd/run.js';
import { buildMold, buildParts, setManifold, stl } from '../cad/solid.js';
import { buildInjectionMold } from '../cad/mold.js';
import { capacity, meshOf, orient, overhang, pack, threeMF } from '../cad/print.js';

let key = '', lure, added, man = null, stop = false;
/** 附加质量只和外形有关，外形不变就不重算。 */
function prepare(params) {
  lure = evaluate(params); if (!lure.ok) throw new Error(lure.errors.join(' '));
  const { L, H, W, um, nose, tail, tailH, tailW, belly, n, lipL, lipW, lipA, lipU } = lure.p, k = JSON.stringify([L, H, W, um, nose, tail, tailH, tailW, belly, n, lipL, lipW, lipA, lipU]);
  if (k !== key) { added = lureAddedMass(lure); key = k; }
}
const jobs = {
  cast(d) { prepare(d.params); return cast(lure, added, d.opt); },
  sink(d) { prepare(d.params); return sink(lure, added, d.water, d.opt); },
  tow(d) { prepare(d.params); const r = tow(lure, added, d.water, d.opt); return { ...r, dive: dive(r, d.water, d.line) }; },
  sweep(d) { prepare(d.params); const out = []; for (const speed of d.speeds) { let r; try { r = tow(lure, added, d.water, { ...d.opt, speed, time: 5 }); } catch { continue; } out.push({ speed, freq: r.freq, yaw: r.yawAmp, roll: r.rollAmp, T: r.T, depth: dive(r, d.water, d.line).depth, rolled: r.rolled }); postMessage({ id: d.id, progress: out.length / d.speeds.length }); } return out; },
  async cfd(d) {
    prepare(d.params); stop = false;
    const s = makeSetup(lure, d.setup), run = await createRun(s, { gpu: d.gpu }), chunk = Math.max(20, Math.round(d.every / s.dt)); let t = 0;
    postMessage({ id: d.id, head: { kind: run.kind, nx: s.nx, ny: s.ny, nz: s.nz, dx: s.dx, dt: s.dt, Re: s.Re, tau: s.tau, U: s.U } });
    try {
      if (s.free) { await run.sim.run(Math.round(1.5 * lure.p.L / 1000 / s.speed / s.dt)); run.sim.release(); }
      while (t < d.time && !stop) { const o = toSI(s, await run.sim.run(chunk, true)); t += chunk * s.dt; if (o.F.some(v => !Number.isFinite(v))) throw new Error('流场计算发散，请降低速度或提高精细度。'); postMessage({ id: d.id, frame: { t, ...o } }, [o.side.buffer, o.top.buffer]); await new Promise(r => setTimeout(r)); }
    } finally { run.sim.destroy(); }
    return { t, stopped: stop };
  },
  async parts(d) { // 只称重，用来更新设计页的附加重量
    prepare(d.params); await kernel(d.wasm); const b = buildParts(lure); return { rib: b.rib, notes: b.notes };
  },
  /** 打印文件。mold 有值时打印浇注用的两半模，否则打印外壳和舌板。files 为假时只返回用量。 */
  async print(d) {
    prepare(d.params); await kernel(d.wasm); const b = d.mold ? null : buildParts(lure, { fit: d.fit, build: 'print' }), src = d.mold ? buildMold(lure, d.mold) : b.parts, names = Object.keys(src), solids = names.map(n => orient(n, src[n], lure)), box = solids.map(m => m.boundingBox().max), sizes = box.map(v => [v[0], v[1]]), cap = capacity(sizes, d.bed);
    const out = { rib: b?.rib, notes: b?.notes || [], capacity: cap, height: Math.max(...box.map(v => v[2])), volume: solids.reduce((s, m, i) => s + (names[i] === 'lip' ? 0 : m.volume()), 0), parts: names.map((n, i) => ({ name: n, size: box[i], volume: solids[i].volume(), overhang: overhang(solids[i]).ratio })) }; if (!d.files) return out;
    const n = Math.max(1, Math.min(d.copies, cap || 1)), fits = cap > 0, room = fits ? d.bed : [sizes.reduce((s, v) => s + v[0] + 5, 5), Math.max(...sizes.map(v => v[1])) + 10], at = pack(Array.from({ length: n }, () => sizes).flat(), room); if (!fits) out.notes.push('一套零件放不进这个打印平台。3MF 里按一排摆开，会超出平台，请换大平台或分开打印。');
    out.copies = n; out.stl = Object.fromEntries(names.map((k, i) => [k, stl(solids[i], `OpenLure ${k}`)])); out.threeMF = new Uint8Array(await threeMF(names.map((k, i) => ({ name: d.names[k], colour: d.colours[k] || '#c8ccd0', mesh: meshOf(solids[i]), at: at.filter((_, j) => j % names.length === i).map(v => [...v, 0]) })), d.title).arrayBuffer()); return out;
  },
  async mold(d) {
    prepare(d.params); await kernel(d.wasm); const m = buildInjectionMold(lure, d.opt), out = { data: m.data, views: m.views, inside: m.inside, notes: m.notes }; if (d.files) out.stl = Object.fromEntries(Object.entries(m.solids).map(([k, v]) => [k, stl(v, `OpenLure ${k}`)])); return out;
  },
};
async function kernel(wasm) {
  if (!man) { man = await Module({ instantiateWasm: (imports, done) => { WebAssembly.instantiate(wasm, imports).then(m => done(m.instance, m.module)); return {}; } }); man.setup(); setManifold(man); }
}
onmessage = async e => {
  if (e.data.type === 'stop') { stop = true; return; }
  try { postMessage({ id: e.data.id, result: await jobs[e.data.type](e.data) }); } catch (err) { postMessage({ id: e.data.id, error: String(err?.message || err) }); }
};
