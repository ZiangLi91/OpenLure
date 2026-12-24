// 三维格子 Boltzmann 求解器（D3Q19）。正则化碰撞 + Smagorinsky 亚格子涡黏（大涡模拟），
// 物体用部分饱和单元法（Noble & Torczynski 1998，非平衡反弹）处理，可以运动。
// CPU 版（WebAssembly，由 scripts/kernel.mjs 编译）和显卡版（gpu.js）由这里的同一套表达式生成。单位均为格子单位。
export const C = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0], [1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 1], [0, 1, 1], [0, -1, -1], [0, 1, -1], [0, -1, 1]];
export const OPP = C.map(c => C.findIndex(d => c.every((v, i) => v === -d[i])));
export const WT = C.map(c => [1 / 3, 1 / 18, 1 / 36][c[0] ** 2 + c[1] ** 2 + c[2] ** 2]);
export const CS2 = 0.01; // Smagorinsky 常数 0.1 的平方

const lin = (c, v) => c.map((k, i) => k ? (k > 0 ? '+' : '-') + v[i] : '').join('') || '0.0';
const num = v => { const s = String(v); return /[.e]/.test(s) ? s : s + '.0'; };
export const feq = (i, r, u, uu) => `${num(WT[i])}*${r}*(1.0+3.0*(${lin(C[i], u)})+4.5*(${lin(C[i], u)})*(${lin(C[i], u)})-1.5*${uu})`;
/** 碰撞步的公共表达式。输入 f0..f18、eps、sx,sy,sz（固体速度）、tau0；输出 g0..g18 和 Fx,Fy,Fz（物体受力）。 */
export function collision({ decl, vars = decl, sqrt, solid = 'if(eps>0.0){' }) {
  const o = [], U = ['ux', 'uy', 'uz'], S = ['sx', 'sy', 'sz'];
  o.push(`${decl} rho=${C.map((_, i) => 'f' + i).join('+')}; ${decl} ir=1.0/rho;`);
  for (let k = 0; k < 3; k++) o.push(`${vars} ${U[k]}=(${C.map((c, i) => c[k] ? (c[k] > 0 ? '+' : '-') + 'f' + i : '').join('')})*ir;`);
  // 稳定性限制：流速超过约 0.3（来流的 5 倍）或非平衡应力超过约 0.1 时平滑压低，正常流动中的系数与 1 相差不到千分之几
  o.push(`${vars} uu=(ux*ux+uy*uy+uz*uz)/0.09; ${decl} lu=1.0/${sqrt}(${sqrt}(1.0+uu*uu*uu*uu));`);
  for (const u of U) o.push(`${u}=${u}*lu;`);
  o.push('uu=ux*ux+uy*uy+uz*uz;');
  for (let i = 0; i < 19; i++) o.push(`${decl} e${i}=${feq(i, 'rho', U, 'uu')};`);
  const pairs = [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2]], nm = ['pxx', 'pyy', 'pzz', 'pxy', 'pxz', 'pyz'];
  pairs.forEach(([a, b], k) => o.push(`${decl} ${nm[k]}=${C.map((c, i) => c[a] * c[b] ? (c[a] * c[b] > 0 ? '+' : '-') + `(f${i}-e${i})` : '').join('')};`));
  o.push(`${decl} pn=${sqrt}(2.0*(pxx*pxx+pyy*pyy+pzz*pzz+2.0*(pxy*pxy+pxz*pxz+pyz*pyz)));`);
  o.push(`${decl} tau=0.5*(tau0+${sqrt}(tau0*tau0+${num(18 * CS2)}*pn*ir)); ${decl} ps=pn*ir*pn*ir*100.0; ${decl} kp=(1.0-1.0/tau)/${sqrt}(${sqrt}(1.0+ps*ps)); ${decl} tr=(pxx+pyy+pzz)/3.0;`);
  for (let i = 0; i < 19; i++) {
    const c = C[i], t = pairs.map(([a, b], k) => { const v = c[a] * c[b] * (a === b ? 1 : 2); return v ? `${v > 0 ? '+' : '-'}${Math.abs(v) === 1 ? '' : '2.0*'}${nm[k]}` : ''; }).join('');
    o.push(`${vars} g${i}=e${i}+kp*${num(WT[i] * 4.5)}*(${t || '0.0'}-tr);`);
  }
  if (!solid) return o.join('\n');
  o.push(`${vars} Fx=0.0; ${vars} Fy=0.0; ${vars} Fz=0.0;`);
  // 非平衡反弹本身没有耗散，饵身深处（deep = 1）的密度振荡会一直留着并慢慢增大，所以那里把非平衡部分减半。动量交换仍如实计入受力
  o.push(solid, `${decl} ss=sx*sx+sy*sy+sz*sz;`);
  for (let i = 1; i < 19; i++) o.push(`${decl} o${i}=(1.0-0.5*deep)*(f${OPP[i]}-e${OPP[i]})+${feq(i, 'rho', S, 'ss')}-f${i};`);
  for (let i = 0; i < 19; i++) o.push(i ? `g${i}=(1.0-eps)*g${i}+eps*(f${i}+o${i});` : `g0=(1.0-eps)*g0+eps*((1.0-0.5*deep)*(f0-e0)+${feq(0, 'rho', S, 'ss')});`);
  ['Fx', 'Fy', 'Fz'].forEach((n, k) => o.push(`${n}=-eps*(${C.map((c, i) => c[k] ? (c[k] > 0 ? '+' : '-') + 'o' + i : '').join('')});`));
  o.push('}');
  return o.join('\n');
}
const eqAt = (r, u) => { const uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2; return C.map((c, i) => { const cu = c[0] * u[0] + c[1] * u[1] + c[2] * u[2]; return WT[i] * r * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * uu); }); };
export const equilibrium = eqAt;
export const SPONGE = 8; // 出流端的黏性缓冲层厚度

/** CPU 求解器。来流沿 −x；来流面和四周给定来流的平衡分布，出流面取内侧一格的速度、密度 1。 */
export class CpuLattice {
  static async create(nx, ny, nz, tau, U) {
    const { KERNEL } = await import('./kernel.wasm.js'), bytes = Uint8Array.from(atob(KERNEL), c => c.charCodeAt(0));
    return new CpuLattice(nx, ny, nz, tau, U, new WebAssembly.Module(bytes));
  }
  constructor(nx, ny, nz, tau, U, module) {
    const N = nx * ny * nz, sum = 4096, base = 65536, solid = base + 2 * 76 * N; // 字节
    const memory = new WebAssembly.Memory({ initial: Math.ceil((solid + 4 * N) / 65536) + 1 });
    this.x = new WebAssembly.Instance(module, { env: { memory } }).exports;
    Object.assign(this, { nx, ny, nz, N, tau, U, memory, a: base, b: base + 76 * N, solid, sum });
    this.A = new Float32Array(memory.buffer, this.a, 19 * N); this.B = new Float32Array(memory.buffer, this.b, 19 * N);
    this.F = new Float64Array(memory.buffer, sum, 6); this.body = new Float32Array(memory.buffer, sum + 64, 9); this.box = new Int32Array(memory.buffer, sum + 128, 6);
    this.S = { buf: new Float32Array(memory.buffer, solid, N), eps: null };
    const e = eqAt(1, [-U, 0, 0]); for (let i = 0; i < 19; i++) for (const f of [this.A, this.B]) f.fill(e[i], i * N, (i + 1) * N);
  }
  step() {
    const { S } = this; if (S.eps) { this.box.set([S.bx0, S.bx1, S.by0, S.by1, S.bz0, S.bz1]); this.body.set(S.c); this.body.set(S.vel, 3); } else this.box.fill(0);
    this.x.step(this.a, this.b, this.solid, this.nx, this.ny, this.nz, this.tau, this.sum, this.sum + 64, this.sum + 128);
    [this.a, this.b] = [this.b, this.a]; [this.A, this.B] = [this.B, this.A];
  }
  velocity(n) { const u = [0, 0, 0], A = this.A; let r = 0; for (let i = 0; i < 19; i++) { const f = A[i * this.N + n]; r += f; for (let k = 0; k < 3; k++) u[k] += C[i][k] * f; } return u.map(v => v / r); }
  /** 切面上的速度。side：竖直面（x–z）；否则水平面（x–y）。 */
  slice(side, at) { const { nx, ny } = this, m = side ? this.nz : ny, out = new Float32Array(3 * nx * m); for (let k = 0; k < m; k++) for (let x = 0; x < nx; x++) out.set(this.velocity(side ? x + nx * (at + ny * k) : x + nx * (k + ny * at)), 3 * (x + nx * k)); return out; }
}
