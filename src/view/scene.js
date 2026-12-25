// 三维视图：外壳、舌板、鱼钩、配重、重心和浮心；也用来回放水中的姿态。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { lipMesh, section } from '../core/shape.js';
import { eyeAt, paintCanvas } from '../core/paint.js';

const geo = ({ P, T }, smooth = true) => { let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setIndex(T.flat()); if (!smooth) g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
export function createScene(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.NeutralToneMapping; host.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 1, 5000); camera.up.set(0, 0, 1);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(40, -60, 90); scene.add(sun);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enablePan = false;
  const lure = new THREE.Group(); scene.add(lure);
  const body = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1, clearcoat: 0.6, side: THREE.DoubleSide }), clear = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ea, roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const heavy = new THREE.MeshStandardMaterial({ color: 0x4b4f55, metalness: 0.9, roughness: 0.35 }), steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 1, roughness: 0.25 }), eyeM = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 }), eyeM2 = new THREE.MeshPhysicalMaterial({ color: 0xe8c531, roughness: 0.3, metalness: 0.4, clearcoat: 1 });
  const cgM = new THREE.MeshBasicMaterial({ color: 0xc3281c, depthTest: false, transparent: true, toneMapped: false }), cbM = new THREE.MeshBasicMaterial({ color: 0x257de0, depthTest: false, transparent: true, toneMapped: false });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x3d8fc4, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); scene.add(water); water.visible = false;
  let r = null, balls = [], cg = null, slideAt = 0, through = false, queued = false;
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; renderer.render(scene, camera); }); } };
  controls.addEventListener('change', draw);
  const resize = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w > h ? 28 : 2 * Math.atan(Math.tan(14 * Math.PI / 180) * h / w) * 180 / Math.PI; camera.updateProjectionMatrix(); draw(); };
  new ResizeObserver(resize).observe(host);
  const home = () => { const L = (r?.p.L || 90) * 2.5; camera.position.set(L * 0.42, L * 0.92, L * 0.32); controls.minDistance = L * 0.3; controls.maxDistance = L * 3; controls.target.set(0, 0, 0); controls.update(); draw(); };
  // 贴图按侧视图投影：两侧相同，背面取最上缘的颜色
  const skin = document.createElement('canvas'); let tex = null, painted = '';
  const paint = q => { const p = q.p, key = JSON.stringify([p.L, p.H, p.um, p.nose, p.tail, p.tailH, p.belly, p.pBack, p.pSide, p.pBelly, p.pMark, p.pPat, p.pSize, p.pNum, p.pHeadU, p.pHeadC]); if (key !== painted) { painted = key; skin.width = 2048; skin.height = Math.max(64, Math.min(1024, Math.round(2048 * p.H / p.L))); paintCanvas(p, skin.getContext('2d'), skin.width, skin.height); tex?.dispose(); tex = new THREE.CanvasTexture(skin); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; body.map = tex; }
    Object.assign(body, { gloss: { roughness: 0.25, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0 }, matte: { roughness: 0.8, metalness: 0, clearcoat: 0, iridescence: 0 }, pearl: { roughness: 0.35, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 0.8 }, foil: { roughness: 0.28, metalness: 0.75, clearcoat: 1, clearcoatRoughness: 0.06, iridescence: 0.15 } }[p.pFin]); body.needsUpdate = true; };
  const hook = h => { // 钩的示意图：长度按重量估算
    const g = new THREE.Group(), s = h.reach * 0.92, w = s * 0.024, n = h.kind === 'single' ? 1 : 3, drop = h.ring ? h.ring.od - h.ring.wire : 0;
    if (h.ring) { const o = new THREE.Mesh(new THREE.TorusGeometry((h.ring.od - h.ring.wire) / 2, h.ring.wire / 2, 8, 28), steel); o.rotation.x = Math.PI / 2; o.position.z = -drop / 2; g.add(o); }
    for (let k = 0; k < n; k++) { const c = new THREE.CatmullRomCurve3([[0, 0], [0, -s * 0.75], [s * 0.12, -s], [s * 0.35, -s * 0.98], [s * 0.45, -s * 0.78], [s * 0.42, -s * 0.55]].map(q => new THREE.Vector3(q[0], 0, q[1]))), m = new THREE.Mesh(new THREE.TubeGeometry(c, 28, w, 7), steel); m.rotation.z = n === 1 ? Math.PI : k * 2 * Math.PI / 3; m.position.z = -drop; g.add(m); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s * 0.07, w, 8, 20), steel); ring.position.z = s * 0.06 - drop; g.add(ring); g.position.set(...h.eye); if (h.eye[0] <= -r.p.L / 2 + 1e-6) g.rotation.y = 0.9; return g;
  };
  const place = () => { if (!r) return; if (r.slide) { const s = r.slide, x = s.x0 + (s.x1 - s.x0) * slideAt; balls.forEach((b, i) => b.position.set(x + (i - (s.N - 1) / 2) * s.D, 0, s.z)); } cg?.position.set(...r.state(slideAt).c); };
  return {
    home,
    update(q) {
      const first = !r || Math.abs(r.p.L - q.p.L) > 25; r = q; lure.traverse(o => o.geometry?.dispose()); lure.clear(); balls = [];
      const m = (g, mat) => { const o = new THREE.Mesh(g, mat); lure.add(o); return o; };
      paint(q); { const g = geo(q.outer), P = q.outer.P, uv = new Float32Array(2 * P.length), bot = q.p.H * q.p.belly; P.forEach((v, i) => { uv[2 * i] = v[0] / q.p.L + 0.5; uv[2 * i + 1] = (v[2] + bot) / q.p.H; }); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m(g, body).renderOrder = 2; } if (q.lip) m(geo(lipMesh(q.lip), false), clear).renderOrder = 3;
      for (const h of q.hooks) lure.add(hook(h));
      const e = m(new THREE.TorusGeometry(2, 0.45, 8, 24), steel); e.rotation.x = Math.PI / 2; e.position.set(...q.eye); if (!q.onLip) e.position.x += q.p.eyeZ > 0 && q.p.eyeX > 0 ? 0 : 1.5; if (q.p.eyeZ > 0 && q.p.eyeX > 0) e.position.z += 1.5;
      for (const w of q.weights) m(new THREE.SphereGeometry(w.D / 2, 28, 18), heavy).position.set(...w.r);
      if (q.slide) for (let i = 0; i < q.slide.N; i++) balls.push(m(new THREE.SphereGeometry(q.slide.D / 2, 28, 18), heavy));
      cg = m(new THREE.SphereGeometry(q.p.L / 70, 20, 12), cgM); cg.renderOrder = 9; const cb = m(new THREE.SphereGeometry(q.p.L / 70, 20, 12), cbM); cb.position.set(...q.cb); cb.renderOrder = 9;
      { const [x, z] = eyeAt(q.p), c = section(q.p, 0.1), w = c.half * Math.max(0, 1 - (Math.abs(z) / c.top) ** q.p.n) ** (1 / q.p.n), R = Math.min(q.p.eyeD / 2, c.top * 0.75); eyeM2.color.set(q.p.eyeC); for (const k of [1, -1]) { const a = m(new THREE.SphereGeometry(R, 28, 18), eyeM2), b = m(new THREE.SphereGeometry(R * 0.55, 20, 14), eyeM); a.position.set(x, k * w * 0.98, z); a.scale.y = 0.3; b.position.set(x, k * (w * 0.98 + R * 0.17), z); b.scale.y = 0.3; } }
      place(); if (first) home(); draw();
    },
    setSlide(s) { slideAt = s; place(); draw(); },
    setMarks(v) { cgM.visible = cbM.visible = v; draw(); }, // 重心和浮心的标记
    setThrough(v) { through = v; body.transparent = v; body.opacity = v ? 0.32 : 1; body.depthWrite = !v; body.side = v ? THREE.DoubleSide : THREE.FrontSide; body.needsUpdate = true; draw(); },
    /** q：体→地的四元数（w, x, y, z）；水线高度 d（体坐标原点离水面的距离，mm），没有时隐藏水面。 */
    pose(q, d = null) { lure.quaternion.set(q[1], q[2], q[3], q[0]); water.visible = d !== null; if (d !== null) { water.position.z = d; water.scale.setScalar(r.p.L * 2.2); } draw(); },
  };
}
