// 三维视图：外壳、舌板、鱼钩、配重、重心和浮心；也用来回放水中的姿态。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { lipMesh } from '../core/shape.js';

const geo = ({ P, T }, smooth = true) => { let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setIndex(T.flat()); if (!smooth) g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
export function createScene(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; host.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 1, 5000); camera.up.set(0, 0, 1);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(40, -60, 90); scene.add(sun);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enablePan = false;
  const lure = new THREE.Group(); scene.add(lure);
  const body = new THREE.MeshPhysicalMaterial({ color: 0x5f8f8a, roughness: 0.3, metalness: 0.1, clearcoat: 0.6, side: THREE.DoubleSide }), clear = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ea, roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const heavy = new THREE.MeshStandardMaterial({ color: 0x4b4f55, metalness: 0.9, roughness: 0.35 }), steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 1, roughness: 0.25 }), eyeM = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
  const cgM = new THREE.MeshBasicMaterial({ color: 0xc3281c, depthTest: false, transparent: true, toneMapped: false }), cbM = new THREE.MeshBasicMaterial({ color: 0x257de0, depthTest: false, transparent: true, toneMapped: false });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x3d8fc4, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); scene.add(water); water.visible = false;
  let r = null, balls = [], cg = null, slideAt = 0, through = false, queued = false;
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; renderer.render(scene, camera); }); } };
  controls.addEventListener('change', draw);
  const resize = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w > h ? 28 : 2 * Math.atan(Math.tan(14 * Math.PI / 180) * h / w) * 180 / Math.PI; camera.updateProjectionMatrix(); draw(); };
  new ResizeObserver(resize).observe(host);
  const home = () => { const L = (r?.p.L || 90) * 2.5; camera.position.set(L * 0.42, L * 0.92, L * 0.32); controls.minDistance = L * 0.3; controls.maxDistance = L * 3; controls.target.set(0, 0, 0); controls.update(); draw(); };
  const hook = h => { // 三本钩示意
    const g = new THREE.Group(), s = h.size, w = s * 0.055;
    for (let k = 0; k < 3; k++) { const c = new THREE.CatmullRomCurve3([[0, 0], [0, -s * 0.75], [s * 0.12, -s], [s * 0.35, -s * 0.98], [s * 0.45, -s * 0.78], [s * 0.42, -s * 0.55]].map(q => new THREE.Vector3(q[0], 0, q[1]))), m = new THREE.Mesh(new THREE.TubeGeometry(c, 28, w, 7), steel); m.rotation.z = k * 2 * Math.PI / 3; g.add(m); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s * 0.14, w, 8, 20), steel); ring.position.z = s * 0.1; g.add(ring); g.position.set(...h.eye); if (h.eye[0] <= -r.p.L / 2 + 1e-6) g.rotation.y = 0.9; return g;
  };
  const place = () => { if (!r) return; if (r.slide) { const s = r.slide, x = s.x0 + (s.x1 - s.x0) * slideAt; balls.forEach((b, i) => b.position.set(x + (i - (s.N - 1) / 2) * s.D, 0, s.z)); } cg?.position.set(...r.state(slideAt).c); };
  return {
    home,
    update(q) {
      const first = !r || Math.abs(r.p.L - q.p.L) > 25; r = q; lure.traverse(o => o.geometry?.dispose()); lure.clear(); balls = [];
      const m = (g, mat) => { const o = new THREE.Mesh(g, mat); lure.add(o); return o; };
      m(geo(q.outer), body).renderOrder = 2; if (q.lip) m(geo(lipMesh(q.lip), false), clear).renderOrder = 3;
      for (const h of q.hooks) lure.add(hook(h));
      const e = m(new THREE.TorusGeometry(2, 0.45, 8, 24), steel); e.rotation.x = Math.PI / 2; e.position.set(...q.eye); if (!q.onLip) e.position.x += q.p.eyeZ > 0 && q.p.eyeX > 0 ? 0 : 1.5; if (q.p.eyeZ > 0 && q.p.eyeX > 0) e.position.z += 1.5;
      for (const w of q.weights) m(new THREE.SphereGeometry(w.D / 2, 28, 18), heavy).position.set(...w.r);
      if (q.slide) for (let i = 0; i < q.slide.N; i++) balls.push(m(new THREE.SphereGeometry(q.slide.D / 2, 28, 18), heavy));
      cg = m(new THREE.SphereGeometry(q.p.L / 70, 20, 12), cgM); cg.renderOrder = 9; const cb = m(new THREE.SphereGeometry(q.p.L / 70, 20, 12), cbM); cb.position.set(...q.cb); cb.renderOrder = 9;
      { const s = 0.09, c = q.p.H; for (const k of [1, -1]) { const x = q.p.L * (0.5 - s), o = m(new THREE.SphereGeometry(c * 0.09, 20, 14), eyeM); const w = q.p.W / 2 * Math.sqrt(1 - ((q.p.um - s) / q.p.um) ** q.p.nose); o.position.set(x, k * w * 0.96, c * 0.08); o.scale.y = 0.35; } }
      place(); if (first) home(); draw();
    },
    setSlide(s) { slideAt = s; place(); draw(); },
    setThrough(v) { through = v; body.transparent = v; body.opacity = v ? 0.32 : 1; body.depthWrite = !v; body.needsUpdate = true; draw(); },
    /** q：体→地的四元数（w, x, y, z）；水线高度 d（体坐标原点离水面的距离，mm），没有时隐藏水面。 */
    pose(q, d = null) { lure.quaternion.set(q[1], q[2], q[3], q[0]); water.visible = d !== null; if (d !== null) { water.position.z = d; water.scale.setScalar(r.p.L * 2.2); } draw(); },
  };
}
