// 由 src/cfd/lattice.js 的表达式生成 C，编译成带 SIMD 的 WebAssembly，写入 src/cfd/kernel.wasm.js。需要 clang 和 wasm-ld。
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { C, collision, feq, SPONGE } from '../src/cfd/lattice.js';
const f32 = s => s.replace(/(\d+\.\d+(?:e-?\d+)?)/g, '$1f');
const pull = C.map((c, i) => `const float f${i}=A[${i}*N+n-(${c[0]}+${c[1]}*nx+${c[2]}*nx*ny)];`).join(''), put = C.map((_, i) => `B[${i}*N+n]=g${i};`).join('');
const opt = { decl: 'const float', vars: 'float', sqrt: '__builtin_sqrtf' };
const src = `
#define TAU const float tau0=tauBase+(x<${SPONGE}?0.02f*(${SPONGE}-x):0.0f);
__attribute__((export_name("step"))) void step(const float* restrict A,float* restrict B,const float* restrict E,int nx,int ny,int nz,float tauBase,double* restrict F,const float* restrict P,const int* restrict b){
 const int N=nx*ny*nz; for(int i=0;i<6;i++)F[i]=0;
 for(int z=1;z<nz-1;z++)for(int y=1;y<ny-1;y++){ const int row=nx*(y+ny*z);
  _Pragma("clang loop vectorize(enable) interleave(disable)")
  for(int x=1;x<nx-1;x++){ const int n=x+row; ${pull} TAU
${f32(collision({ ...opt, solid: null }))}
${put} }
  if(y>=b[2]&&y<b[3]&&z>=b[4]&&z<b[5]) for(int x=b[0];x<b[1];x++){ const float e01=E[(x-b[0])+(b[1]-b[0])*((y-b[2])+(b[3]-b[2])*(z-b[4]))]; if(!(e01>0.0f))continue; const float eps=e01<1.0f?e01:1.0f,deep=e01-eps; const int n=x+row; ${pull} TAU
   const float rx=x-P[0],ry=y-P[1],rz=z-P[2],sx=P[3]+P[7]*rz-P[8]*ry,sy=P[4]+P[8]*rx-P[6]*rz,sz=P[5]+P[6]*ry-P[7]*rx;
${f32(collision({ ...opt, solid: '{' }))}
   F[0]+=Fx;F[1]+=Fy;F[2]+=Fz;F[3]+=ry*Fz-rz*Fy;F[4]+=rz*Fx-rx*Fz;F[5]+=rx*Fy-ry*Fx; ${put} }
  { const int n=row,m=row+1; float r=0,ux=0,uy=0,uz=0; const float rho=1.0f; ${C.map((c, i) => `{const float f=B[${i}*N+m];r+=f;${['x', 'y', 'z'].map((k, j) => c[j] ? `u${k}${c[j] > 0 ? '+' : '-'}=f;` : '').join('')}}`).join('')}
   ux/=r;uy/=r;uz/=r; const float uu=ux*ux+uy*uy+uz*uz; ${C.map((_, i) => `B[${i}*N+n]=${f32(feq(i, 'rho', ['ux', 'uy', 'uz'], 'uu'))};`).join('')} }
 }}`;
const dir = mkdtempSync(join(tmpdir(), 'lbm-')), c = join(dir, 'k.c'), w = join(dir, 'k.wasm');
writeFileSync(c, src);
execFileSync('clang', ['--target=wasm32', '-O3', '-ffast-math', '-msimd128', '-nostdlib', '-Wl,--no-entry', '-Wl,--import-memory', '-Wl,-z,stack-size=2048', '-Wl,--global-base=1024', '-o', w, c], { stdio: 'inherit' });
const b = readFileSync(w); writeFileSync(new URL('../src/cfd/kernel.wasm.js', import.meta.url), `// 由 scripts/kernel.mjs 生成，不要手改。\nexport const KERNEL = '${b.toString('base64')}';\n`);
console.log('kernel.wasm', b.length, '字节');
