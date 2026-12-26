// 显卡版（WebGPU）。碰撞表达式与 CPU 版相同；受力用定点原子加法汇总，刚体运动也在显卡上推进，
// 这样每步都不必把数据读回来。
import { C, collision, CS2, equilibrium, feq, SPONGE } from './lattice.js';
import { rot } from './setup.js';

const SCALE = 1e6; // 力的定点放大倍数：总和上限约 2147 格子单位
const PARAMS = `struct P { n: vec4<i32>, mn: vec4<i32>, mo: vec4<f32>, a: vec4<f32>, // a: tau, U, 水平切面的高度, 自由运动标志
 c: vec4<f32>, eye: vec4<f32>, cb: vec4<f32>, anchor: vec4<f32>, // c.w 质量, eye.w 线刚度, cb.w 体积, anchor.w 线长
 k: vec4<f32>, // 线阻尼、重力、虚拟质量、固体格内的流体体积
 Iw: array<vec4<f32>, 3>, Minv: array<vec4<f32>, 3>, If: vec4<f32>, hk: array<vec4<f32>, 2>, Ii: vec4<f32> };`;
const BODY = 'struct B { pos: vec4<f32>, q: vec4<f32>, v: vec4<f32>, w: vec4<f32>, a: vec4<f32>, al: vec4<f32>, f: vec4<f32>, t: vec4<f32>, fs: vec4<f32>, ts: vec4<f32> };'; // fs、ts：累计的力和力矩，用来取平均
const ROT = `fn rotm(q: vec4<f32>) -> mat3x3<f32> { let w=q.x; let x=q.y; let y=q.z; let z=q.w;
 return mat3x3<f32>(vec3(1.0-2.0*(y*y+z*z),2.0*(x*y+w*z),2.0*(x*z-w*y)),vec3(2.0*(x*y-w*z),1.0-2.0*(x*x+z*z),2.0*(y*z+w*x)),vec3(2.0*(x*z+w*y),2.0*(y*z-w*x),1.0-2.0*(x*x+y*y))); }`;

const FLOW = `${PARAMS}${BODY}${ROT}
@group(0) @binding(0) var<storage, read> A: array<f32>;
@group(0) @binding(1) var<storage, read_write> D: array<f32>;
@group(0) @binding(2) var<storage, read> E: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
@group(0) @binding(4) var<storage, read> b: B;
@group(0) @binding(5) var<storage, read_write> S: array<atomic<i32>, 6>;
fn e(i: i32, j: i32, k: i32) -> f32 { return E[i + p.mn.x*(j + p.mn.y*k)]; }
@compute @workgroup_size(8,8,4) fn main(@builtin(global_invocation_id) g: vec3<u32>) {
 let x=i32(g.x); let y=i32(g.y); let z=i32(g.z); let nx=p.n.x; let ny=p.n.y; let nz=p.n.z; let N=p.n.w;
 if (x>=nx || y<1 || z<1 || y>=ny-1 || z>=nz-1 || x>=nx-1) { return; }
 let n=x+nx*(y+ny*z);
 if (x==0) { // 出流面：取内侧一格的速度
  ${C.map((c, i) => `let f${i}=A[${i}*N+n+1];`).join('')}
  let r=${C.map((_, i) => 'f' + i).join('+')}; let ux=(${C.map((c, i) => c[0] ? (c[0] > 0 ? '+' : '-') + 'f' + i : '').join('')})/r; let uy=(${C.map((c, i) => c[1] ? (c[1] > 0 ? '+' : '-') + 'f' + i : '').join('')})/r; let uz=(${C.map((c, i) => c[2] ? (c[2] > 0 ? '+' : '-') + 'f' + i : '').join('')})/r; let uu=ux*ux+uy*uy+uz*uz; let rho=1.0;
  ${C.map((_, i) => `D[${i}*N+n]=${feq(i, 'rho', ['ux', 'uy', 'uz'], 'uu')};`).join('')} return; }
 ${C.map((c, i) => `let f${i}=A[${i}*N+n-(${c[0]}+${c[1]}*nx+${c[2]}*nx*ny)];`).join('')}
 let tau0=p.a.x+select(0.0,0.02*f32(${SPONGE}-x),x<${SPONGE});
 var eps=0.0; var deep=0.0; var sx=0.0; var sy=0.0; var sz=0.0; let R=rotm(b.q); let r=vec3<f32>(f32(x),f32(y),f32(z))-b.pos.xyz;
 let m=(transpose(R)*r+p.c.xyz-p.mo.xyz)/p.mo.w; // 固体占比图中的位置
 if (all(m>=vec3<f32>(0.0)) && all(m<vec3<f32>(p.mn.xyz)-1.0)) { let i=vec3<i32>(floor(m)); let q=m-floor(m);
  eps=mix(mix(mix(e(i.x,i.y,i.z),e(i.x+1,i.y,i.z),q.x),mix(e(i.x,i.y+1,i.z),e(i.x+1,i.y+1,i.z),q.x),q.y),mix(mix(e(i.x,i.y,i.z+1),e(i.x+1,i.y,i.z+1),q.x),mix(e(i.x,i.y+1,i.z+1),e(i.x+1,i.y+1,i.z+1),q.x),q.y),q.z);
  deep=clamp(eps-1.0,0.0,1.0); eps=clamp(2.0*eps-1.0,0.0,1.0);
  if (eps>0.0) { let s=b.v.xyz+cross(R*b.w.xyz,r); sx=s.x; sy=s.y; sz=s.z; } }
 ${collision({ decl: 'let', vars: 'var', sqrt: 'sqrt', solid: 'if(eps>0.0){' })}
 if (eps>0.0) { let t=cross(r,vec3<f32>(Fx,Fy,Fz)); atomicAdd(&S[0],i32(round(Fx*${SCALE}.0)));atomicAdd(&S[1],i32(round(Fy*${SCALE}.0)));atomicAdd(&S[2],i32(round(Fz*${SCALE}.0)));
  atomicAdd(&S[3],i32(round(t.x*${SCALE}.0)));atomicAdd(&S[4],i32(round(t.y*${SCALE}.0)));atomicAdd(&S[5],i32(round(t.z*${SCALE}.0))); }
 ${C.map((_, i) => `D[${i}*N+n]=g${i};`).join('')}
}`;
// 与 setup.js 的 Body.step 相同的算法
const MOVE = `${PARAMS}${BODY}${ROT}
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read_write> b: B;
@group(0) @binding(2) var<storage, read_write> S: array<atomic<i32>, 6>;
@compute @workgroup_size(1) fn main() {
 var F=vec3<f32>(f32(atomicExchange(&S[0],0)),f32(atomicExchange(&S[1],0)),f32(atomicExchange(&S[2],0)))/${SCALE}.0;
 var M=vec3<f32>(f32(atomicExchange(&S[3],0)),f32(atomicExchange(&S[4],0)),f32(atomicExchange(&S[5],0)))/${SCALE}.0;
 b.f=vec4(F,0.0); b.t=vec4(M,b.t.w); b.fs+=vec4(F,1.0); b.ts+=vec4(M,0.0);
 if (p.a.w<0.5) { return; }
 let R=rotm(b.q); let RT=transpose(R); let e=R*(p.eye.xyz-p.c.xyz); let ww=R*b.w.xyz; let ve=b.v.xyz+cross(ww,e);
 for (var i=0; i<2; i++) { let o=R*(p.hk[i].xyz-p.c.xyz); let vr=b.v.xyz+cross(ww,o)+vec3<f32>(p.a.y,0.0,0.0); let D=-p.hk[i].w*length(vr)*vr; F+=D; M+=cross(o,D); }
 let d=p.anchor.xyz-b.pos.xyz-e; let len=length(d); let u=d/len; var T=0.0;
 if (len>p.anchor.w) { T=max(0.0,p.eye.w*(len-p.anchor.w)-p.k.x*dot(u,ve)); } b.f.w=T; b.t.w=u.z*T; b.ts.w+=T;
 let m=p.c.w; let V=p.cb.w; let mv=p.k.z; let gB=V*p.k.y; let Tq=cross(e,u*T)+cross(R*(p.cb.xyz-p.c.xyz),vec3<f32>(0.0,0.0,gB));
 let d0=vec3<f32>(p.Iw[0].w,p.Iw[1].w,p.Iw[2].w); let wb=b.w.xyz; let In=vec3<f32>(p.Ii[0],p.Ii[1],p.Ii[2]); // 内部流体的惯性补偿，见 setup.js
 let off=R*(cross(b.al.xyz,d0)+cross(wb,cross(wb,d0))); let tc=p.k.w*cross(d0,RT*b.a.xyz)+cross(wb,In*wb);
 let f=F+p.k.w*off+u*T+vec3<f32>(0.0,0.0,gB-m*p.k.y); let a=(f+(p.k.w+mv)*b.a.xyz)/(m+mv);
 let w=b.w.xyz; let I=mat3x3<f32>(p.Iw[0].xyz,p.Iw[1].xyz,p.Iw[2].xyz); let Mi=mat3x3<f32>(p.Minv[0].xyz,p.Minv[1].xyz,p.Minv[2].xyz);
 let al=Mi*(RT*(M+Tq)-cross(w,I*w)+tc+p.If.xyz*b.al.xyz);
 let w1=w+al; b.a=vec4(a,0.0); b.al=vec4(al,0.0); b.v=vec4(b.v.xyz+a,0.0); b.w=vec4(w1,0.0); b.pos=vec4(b.pos.xyz+b.v.xyz,0.0);
 let q=b.q; let h=0.5*w1; b.q=normalize(vec4(q.x-q.y*h.x-q.z*h.y-q.w*h.z, q.y+q.x*h.x+q.z*h.z-q.w*h.y, q.z+q.x*h.y-q.y*h.z+q.w*h.x, q.w+q.x*h.z+q.y*h.y-q.z*h.x));
}`;
const VIEW = `${PARAMS}
@group(0) @binding(0) var<storage, read> A: array<f32>;
@group(0) @binding(1) var<uniform> p: P;
@group(0) @binding(2) var<storage, read_write> O: array<f32>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g: vec3<u32>) { // 第 0 层：竖直中面；第 1 层：水平中面
 let nx=p.n.x; let ny=p.n.y; let nz=p.n.z; let N=p.n.w; let x=i32(g.x); let k=i32(g.y); let l=i32(g.z); let m=select(nz,ny,l==1); if (x>=nx||k>=m) { return; }
 let n=select(x+nx*(ny/2+ny*k), x+nx*(k+ny*i32(round(p.a.z))), l==1); let o=3*(x+nx*k)+select(0,3*nx*nz,l==1);
 ${C.map((_, i) => `let f${i}=A[${i}*N+n];`).join('')} let r=${C.map((_, i) => 'f' + i).join('+')};
 ${[0, 1, 2].map(k => `O[o+${k}]=(${C.map((c, i) => c[k] ? (c[k] > 0 ? '+' : '-') + 'f' + i : '').join('')})/r;`).join('')}
}`;

export class GpuLattice {
  static async create(s, body) {
    const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) return null;
    const N = s.nx * s.ny * s.nz, need = 76 * N, lim = ad.limits;
    if (lim.maxStorageBufferBindingSize < need || lim.maxBufferSize < need) throw new Error('显卡允许的缓冲区放不下这么多网格，请降低精细度。');
    const dev = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: need > 134217728 ? need : 134217728, maxBufferSize: Math.max(need, 268435456) } });
    const g = new GpuLattice(); Object.assign(g, { dev, s, body, N, flip: 0 }); dev.lost.then(i => { g.lost = i.message || '显卡设备丢失'; });
    const U = GPUBufferUsage, buf = (size, usage) => dev.createBuffer({ size, usage }), st = U.STORAGE | U.COPY_DST | U.COPY_SRC;
    g.f = [buf(need, st), buf(need, st)]; const e = equilibrium(1, [-s.U, 0, 0]), one = new Float32Array(N); for (let i = 0; i < 19; i++) { one.fill(e[i]); for (const b of g.f) dev.queue.writeBuffer(b, 4 * i * N, one); }
    g.E = buf(4 * s.map.eps.length, st); dev.queue.writeBuffer(g.E, 0, s.map.eps);
    const P = new ArrayBuffer(19 * 16), i32 = new Int32Array(P), f32 = new Float32Array(P), b = s.body, m = body;
    i32.set([s.nx, s.ny, s.nz, N, ...s.map.n, 0]); f32.set([...s.map.o, s.map.h, s.tau, s.U, m.c[2], 0, ...b.c, b.m, ...b.eye, m.k, ...b.cb, b.V, ...m.anchor, m.Lead, m.kc, b.g, m.mv, m.Vi], 8);
    const inv = invert(m.M); for (let j = 0; j < 3; j++) { f32.set([...b.I.map(r => r[j]), m.d[j]], 36 + 4 * j); f32.set(inv.map(r => r[j]), 48 + 4 * j); } f32.set(m.If.map((v, i) => v + m.Iv[i]), 60);
    f32.set(m.If, 72);
    s.hooks.slice(0, 2).forEach((h, i) => f32.set([...h.r, h.k], 64 + 4 * i));
    g.P = buf(P.byteLength, U.UNIFORM | U.COPY_DST); dev.queue.writeBuffer(g.P, 0, P);
    g.B = buf(160, st); const B = new Float32Array(40); B.set(m.c, 0); B.set(m.q, 4); dev.queue.writeBuffer(g.B, 0, B); g.S = buf(24, st); g.O = buf(12 * s.nx * (s.nz + s.ny), st);
    const pipe = async code => { const module = dev.createShaderModule({ code }), info = await module.getCompilationInfo(), bad = info.messages.find(x => x.type === 'error'); if (bad) throw new Error(`着色器第 ${bad.lineNum} 行：${bad.message}`); return dev.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } }); };
    [g.flow, g.move, g.view] = await Promise.all([FLOW, MOVE, VIEW].map(c => pipe(c.replace(/([=(])\+/g, '$1'))));
    const bind = (p, ...r) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: r.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    g.gFlow = [0, 1].map(i => bind(g.flow, g.f[i], g.f[1 - i], g.E, g.P, g.B, g.S)); g.gMove = bind(g.move, g.P, g.B, g.S); g.gView = [0, 1].map(i => bind(g.view, g.f[i], g.P, g.O));
    return g;
  }
  /** 推进 n 步，返回当前刚体状态、这段时间内的平均受力，以及需要时的切面。 */
  async run(n, slices) {
    const { dev, s } = this; dev.queue.writeBuffer(this.B, 128, new Float32Array(8));
    for (let k = 0; k < n; k += 20) { const enc = dev.createCommandEncoder(), c = enc.beginComputePass(); for (let i = k; i < Math.min(n, k + 20); i++) { c.setPipeline(this.flow); c.setBindGroup(0, this.gFlow[this.flip]); c.dispatchWorkgroups(Math.ceil(s.nx / 8), Math.ceil(s.ny / 8), Math.ceil(s.nz / 4)); c.setPipeline(this.move); c.setBindGroup(0, this.gMove); c.dispatchWorkgroups(1); this.flip ^= 1; } c.end(); dev.queue.submit([enc.finish()]); }
    const size = 160 + (slices ? this.O.size : 0), read = dev.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), enc = dev.createCommandEncoder();
    if (slices) { const c = enc.beginComputePass(); c.setPipeline(this.view); c.setBindGroup(0, this.gView[this.flip]); c.dispatchWorkgroups(Math.ceil(s.nx / 8), Math.ceil(Math.max(s.ny, s.nz) / 8), 2); c.end(); enc.copyBufferToBuffer(this.O, 0, read, 160, this.O.size); }
    enc.copyBufferToBuffer(this.B, 0, read, 0, 160); dev.queue.submit([enc.finish()]); await read.mapAsync(GPUMapMode.READ);
    if (this.lost) throw new Error(this.lost);
    const all = new Float32Array(read.getMappedRange().slice(0)); read.destroy(); const b = all.subarray(0, 40), k = b[35] || 1; dev.queue.writeBuffer(this.P, 56, new Float32Array([b[2]])); // 下次切面跟着重心走
    return { c: [...b.subarray(0, 3)], q: [...b.subarray(4, 8)], F: [b[32] / k, b[33] / k, b[34] / k], M: [b[36] / k, b[37] / k, b[38] / k], T: b[39] / k, dirz: b[27] ? b[31] / b[27] : 0, side: slices ? all.slice(40, 40 + 3 * s.nx * s.nz) : null, top: slices ? all.slice(40 + 3 * s.nx * s.nz) : null };
  }
  /** 松开物体，让它在线的牵引下自由运动。 */
  release() { this.dev.queue.writeBuffer(this.P, 60, new Float32Array([1])); }
  destroy() { this.dev.destroy(); }
}
function invert(m) { const [a, b, c] = m, d = (x, y, z, w) => x * w - y * z, D = a[0] * d(b[1], b[2], c[1], c[2]) - a[1] * d(b[0], b[2], c[0], c[2]) + a[2] * d(b[0], b[1], c[0], c[1]); return [[d(b[1], b[2], c[1], c[2]), -d(a[1], a[2], c[1], c[2]), d(a[1], a[2], b[1], b[2])], [-d(b[0], b[2], c[0], c[2]), d(a[0], a[2], c[0], c[2]), -d(a[0], a[2], b[0], b[2])], [d(b[0], b[1], c[0], c[1]), -d(a[0], a[1], c[0], c[1]), d(a[0], a[1], b[0], b[1])]].map(r => r.map(v => v / D)); }
