// 流场计算的驱动：优先显卡，没有时用 CPU。两种用法：固定姿态测力；拴线自由摆动。
import { CpuLattice } from './lattice.js';
import { Body, rot } from './setup.js';

class CpuRun {
  static async create(s, body) { const g = new CpuRun(); g.s = s; g.b = body; g.l = await CpuLattice.create(s.nx, s.ny, s.nz, s.tau, s.U); g.b.paint(g.l.S, s.nx, s.ny, s.nz); return g; }
  async run(n, slices) {
    const { s, b, l } = this, S = [0, 0, 0, 0, 0, 0]; let T = 0;
    for (let i = 0; i < n; i++) { l.step(); for (let k = 0; k < 6; k++) S[k] += l.F[k]; if (this.loose) { b.step(l.F); T += b.T; b.paint(l.S, s.nx, s.ny, s.nz); } }
    return { c: b.c.slice(), q: b.q.slice(), F: S.slice(0, 3).map(v => v / n), M: S.slice(3).map(v => v / n), T: T / n, dirz: b.dir?.[2] ?? 0, side: slices ? l.slice(true, s.ny >> 1) : null, top: slices ? l.slice(false, Math.round(b.c[2])) : null };
  }
  release() { this.loose = true; }
  destroy() {}
}
export async function createRun(s, { gpu = true } = {}) {
  const body = new Body(s);
  if (gpu && globalThis.navigator?.gpu) { const { GpuLattice } = await import('./gpu.js'), g = await GpuLattice.create(s, body); if (g) return { kind: 'gpu', sim: g }; }
  return { kind: 'cpu', sim: await CpuRun.create(s, body) };
}
/** 把一段结果换算成 SI。力矩关于重心，地面坐标。 */
export function toSI(s, o) {
  const R = rot(o.q), k = s.toN, lim = [s.nx, s.ny, s.nz];
  if (![...o.c, ...o.q, ...o.F, ...o.M].every(Number.isFinite)) throw new Error('流场计算发散，后面的结果不可用，所以停止。请换一档网格，或缩短模拟时间。');
  for (const t of s.tips) for (let i = 0; i < 3; i++) { const d = t.map((v, j) => v - s.body.c[j]), x = o.c[i] + R[3 * i] * d[0] + R[3 * i + 1] * d[1] + R[3 * i + 2] * d[2]; if (!(x > 2 && x < lim[i] - 3)) throw new Error('假饵碰到计算区域边界，后面的结果不可用，所以停止。请缩短模拟时间，或减小舌板。'); }
  return { F: o.F.map(v => v * k), M: o.M.map(v => v * s.toNm), T: o.T * k, yaw: Math.atan2(R[3], R[0]), pitch: Math.asin(Math.max(-1, Math.min(1, R[6]))), roll: Math.atan2(R[7], R[8]), q: o.q, c: o.c, side: o.side, top: o.top };
}
