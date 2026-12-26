// 后台线程：附加质量、六自由度试验、流场计算、实体布尔运算。
import Module from 'manifold-3d/manifold.js';
import { evaluate } from '../core/lure.js';
import { lureAddedMass } from '../physics/panel.js';
import { cast, dive, sink, tow } from '../physics/scenarios.js';
import { makeSetup } from '../cfd/setup.js';
import { createRun, toSI } from '../cfd/run.js';
import { buildMold, buildParts, setManifold, stl } from '../cad/solid.js';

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
  async parts(d) {
    prepare(d.params);
    if (!man) { man = await Module({ instantiateWasm: (imports, done) => { WebAssembly.instantiate(d.wasm, imports).then(m => done(m.instance, m.module)); return {}; } }); man.setup(); setManifold(man); }
    const b = buildParts(lure), out = {}; if (!d.measure) for (const k in b.parts) out[k] = stl(b.parts[k], `OpenLure ${k}`);
    if (d.measure) return { rib: b.rib, notes: b.notes };
    if (d.mold) { const m = buildMold(lure, d.mold); for (const k in m) out[k] = stl(m[k], `OpenLure ${k}`); }
    return { files: out, volume: b.volume, rib: b.rib, notes: b.notes, pins: b.pins.length };
  },
};
onmessage = async e => {
  if (e.data.type === 'stop') { stop = true; return; }
  try { postMessage({ id: e.data.id, result: await jobs[e.data.type](e.data) }); } catch (err) { postMessage({ id: e.data.id, error: String(err?.message || err) }); }
};
