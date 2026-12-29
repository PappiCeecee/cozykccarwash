/* Cozy K.C Car Wash — 3D hero: a procedural white compact hatchback (original design) on a lit showroom turntable.
   Procedural geometry (extrusions, arch cut-outs, lathe tyres), PBR materials with generated normal / roughness maps,
   GPU-instanced spokes, dust and turntable ticks, a shadow-mapped key light, fog for depth, camera views.
   Bundled with three.js into js/hero3d.bundle.js by `npm run build:3d`; js/home.js loads it lazily.
   Swap `buildCar()` for a GLTFLoader model if you license a photoreal car. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const SKY = 0x2c99d6, NAVY = 0x0b2545, SUN = 0xffc933, SNOW = 0xf8fafc;
const ease = t => 1 - Math.pow(1 - t, 3);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)); // shortest signed angle
const VIEWS = { three: .62, front: 0, side: Math.PI / 2, rear: Math.PI }; // camera azimuth around the car (nose is +X)

// ---------- procedural textures ----------
/** Tileable-ish value noise -> normal map (orange-peel clearcoat). */
function peelNormal(size = 256) {
  const grid = 32, v = Float32Array.from({ length: grid * grid }, Math.random), h = new Float32Array(size * size);
  const at = (x, y) => v[(y % grid) * grid + (x % grid)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const gx = x / size * grid, gy = y / size * grid, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    h[y * size + x] = (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
  }
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), H = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (H(x - 1, y) - H(x + 1, y)) * 6, ny = (H(x, y - 1) - H(x, y + 1)) * 6, l = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
    img.data.set([(nx / l * .5 + .5) * 255, (ny / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); return t;
}
/** Concentric brushed rings -> roughness map for the turntable. */
function brushedRings(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  g.fillStyle = '#888'; g.fillRect(0, 0, size, size); g.lineWidth = 2;
  for (let r = 4; r < size / 2; r += 2) { const k = 90 + Math.random() * 110 | 0; g.strokeStyle = `rgb(${k},${k},${k})`; g.beginPath(); g.arc(size / 2, size / 2, r, 0, 7); g.stroke(); }
  const t = new THREE.CanvasTexture(c); return t;
}
/** Soft radial alpha so the platform fades out instead of ending in a hard edge. */
function fadeMap() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, '#fff'); r.addColorStop(.5, '#b0b0b0'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
function label(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const BOLD = 'italic 900 1em "Arial Black", Impact, system-ui, sans-serif';
/** Door decal: the brand and what the company is for. */
function decalTexture() {
  return label(1024, 320, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = BOLD.replace('1em', '150px'); g.strokeStyle = '#0b2545'; g.lineWidth = 18; g.strokeText('COZY KC', w / 2, h * .34);
    g.fillStyle = '#2c99d6'; g.fillText('COZY KC', w / 2, h * .34);
    g.fillStyle = '#ffc933'; g.fillRect(w * .08, h * .62, w * .84, 8);
    g.fillStyle = '#0b2545'; g.font = '800 50px system-ui, sans-serif'; g.fillText('We make clean cars feel brand new.', w / 2, h * .8);
  });
}
function plateTexture() {
  return label(512, 128, (g, w, h) => {
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h); g.strokeStyle = '#0b2545'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#0b2545'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = BOLD.replace('1em', '78px'); g.fillText('COZY KC', w / 2, h / 2 + 4);
  });
}

/** Coupe, nose pointing +X. Side profile extruded across the width; wheels are separate. */
function buildCar() {
  const car = new THREE.Group();
  const peel = peelNormal();
  const paint = new THREE.MeshPhysicalMaterial({ color: SNOW, metalness: .2, roughness: .28, clearcoat: 1, clearcoatRoughness: .05, normalMap: peel, normalScale: new THREE.Vector2(.18, .18), envMapIntensity: 1.1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x050b16, metalness: .2, roughness: .04, clearcoat: 1, envMapIntensity: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x070b12, roughness: .65, metalness: .3 });

  // lower body: profile with two wheel arches cut out
  const WX = 1.25, WY = .38, AR = .48, FLOOR = .27, th = Math.PI + Math.asin((FLOOR - WY) / AR), te = Math.asin((FLOOR - WY) / AR);
  const archX = Math.cos(te) * AR;
  const s = new THREE.Shape();
  s.moveTo(-2.1, FLOOR); s.lineTo(-WX - archX, FLOOR); s.absarc(-WX, WY, AR, th, te, true);
  s.lineTo(WX - archX, FLOOR); s.absarc(WX, WY, AR, th, te, true);
  s.lineTo(2.1, FLOOR); s.quadraticCurveTo(2.22, .36, 2.2, .6);
  s.quadraticCurveTo(2.18, .78, 1.95, .82); s.bezierCurveTo(1.55, .88, 1.2, .94, .85, .97);
  s.lineTo(-1.9, .97); s.quadraticCurveTo(-2.18, .96, -2.17, .7); s.lineTo(-2.14, .36);
  const BT = .12, BS = .1;
  const body = new THREE.ExtrudeGeometry(s, { depth: 1.9 - 2 * BT, bevelEnabled: true, bevelThickness: BT, bevelSize: BS, bevelOffset: -BS, bevelSegments: 8, curveSegments: 40 });
  body.translate(0, 0, -(1.9 - 2 * BT) / 2);
  car.add(new THREE.Mesh(body, paint));

  // cabin: narrower, with glass on its sides, windscreen and rear window
  const c = new THREE.Shape();
  c.moveTo(-2.02, .94); c.lineTo(-1.5, 1.38); c.quadraticCurveTo(-1.42, 1.43, -1.25, 1.43); c.lineTo(.05, 1.43);
  c.quadraticCurveTo(.18, 1.43, .28, 1.39); c.lineTo(.85, .94);
  const CB = .1, CD = 1.56 - 2 * CB;
  const cab = new THREE.ExtrudeGeometry(c, { depth: CD, bevelEnabled: true, bevelThickness: CB, bevelSize: .09, bevelOffset: -.09, bevelSegments: 8, curveSegments: 40 });
  cab.translate(0, 0, -CD / 2);
  car.add(new THREE.Mesh(cab, paint));
  const zc = CD / 2 + CB + .003;
  const sw = new THREE.Shape();
  sw.moveTo(-1.9, 1.02); sw.lineTo(-1.56, 1.33); sw.quadraticCurveTo(-1.5, 1.38, -1.38, 1.38); sw.lineTo(.04, 1.38);
  sw.quadraticCurveTo(.14, 1.38, .2, 1.35); sw.lineTo(.7, 1.02); sw.closePath();
  for (const z of [zc, -zc]) { const m = new THREE.Mesh(new THREE.ShapeGeometry(sw, 24), glass); m.position.z = z; if (z < 0) m.rotation.y = Math.PI; car.add(m); }
  const slope = (a, b, w) => { // glass quad lying on a sloped face of the cabin
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0), len = d.length(); d.normalize();
    const n = new THREE.Vector3(d.y, -d.x, 0), y = new THREE.Vector3(0, 0, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len * .9, w), glass);
    m.setRotationFromMatrix(new THREE.Matrix4().makeBasis(d, y, n));
    m.position.set((a[0] + b[0]) / 2 + n.x * .006, (a[1] + b[1]) / 2 + n.y * .006, 0);
    return m;
  };
  car.add(slope([.85, .94], [.28, 1.39], CD - .08), slope([-1.5, 1.38], [-2.02, .94], CD - .08));
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(.1, .36, .014), paint); // B-pillar between the door glasses
  for (const z of [zc + .006, -zc - .006]) { const m = pillar.clone(); m.position.set(-.45, 1.2, z); car.add(m); }
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(.3, .045, 1.34), dark); spoiler.position.set(-1.56, 1.4, 0); spoiler.rotation.z = .3; car.add(spoiler); // roof-end spoiler

  // mirrors, splitter, grille, lights, plates, door decal
  for (const z of [.96, -.96]) { const m = new THREE.Mesh(new THREE.SphereGeometry(.09, 16, 12), paint); m.scale.set(1.3, .6, .8); m.position.set(.62, 1.08, z); car.add(m); }
  const split = new THREE.Mesh(new THREE.BoxGeometry(.2, .04, 1.7), dark); split.position.set(2.1, .3, 0); car.add(split);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(.06, .15, 1.0), dark); grille.position.set(2.17, .5, 0); car.add(grille);
  const lamp = (color, intensity) => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity });
  const head = lamp(0xe8f4ff, 2.6), tail = lamp(0xff2a2a, 2.2);
  for (const z of [.62, -.62]) { const h = new THREE.Mesh(new THREE.BoxGeometry(.1, .08, .42), head); h.position.set(2.13, .68, z); h.rotation.z = -.3; car.add(h); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(.06, .06, 1.5), tail); bar.position.set(-2.16, .82, 0); car.add(bar);
  for (const z of [.7, -.7]) { const t = new THREE.Mesh(new THREE.BoxGeometry(.08, .1, .3), tail); t.position.set(-2.15, .76, z); car.add(t); }
  const plate = plateTexture();
  for (const [x, ry] of [[2.2, Math.PI / 2], [-2.19, -Math.PI / 2]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(.52, .13), new THREE.MeshStandardMaterial({ map: plate, roughness: .4 }));
    p.position.set(x, x > 0 ? .38 : .5, 0); p.rotation.y = ry; car.add(p);
  }
  const decal = new THREE.MeshStandardMaterial({ map: decalTexture(), transparent: true, roughness: .35, metalness: .1, depthWrite: false });
  for (const z of [.953, -.953]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(1.3, .406), decal); d.position.set(0, .64, z); if (z < 0) d.rotation.y = Math.PI; car.add(d); }

  // wheels: lathe tyre, chrome rim, gold hub, ten GPU-instanced spokes per wheel. The `spin` group turns slowly.
  const tyre = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: .85 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe8f1, metalness: 1, roughness: .16, envMapIntensity: 1.4 });
  const gold = new THREE.MeshStandardMaterial({ color: SUN, metalness: .9, roughness: .25 });
  const profile = [[.27, -.15], [.35, -.15], [.385, -.1], [.395, -.04], [.395, .04], [.385, .1], [.35, .15], [.27, .15]].map(([r, y]) => new THREE.Vector2(r, y));
  const tyreGeo = new THREE.LatheGeometry(profile, 48), rimGeo = new THREE.CylinderGeometry(.28, .28, .31, 32), hubGeo = new THREE.CylinderGeometry(.05, .05, .33, 16);
  const spokeGeo = new THREE.BoxGeometry(.045, .02, .27), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const x of [WX, -WX]) for (const z of [.8, -.8]) {
    const w = new THREE.Group(), spin = new THREE.Group(); spin.name = 'spin';
    const spokes = new THREE.InstancedMesh(spokeGeo, dark, 10);
    for (let i = 0; i < 10; i++) { // 5 spokes on each face of the rim
      const a = (i % 5) / 5 * Math.PI * 2, side = i < 5 ? 1 : -1;
      m4.compose(new THREE.Vector3(Math.sin(a) * .14, side * .16, Math.cos(a) * .14), q.setFromAxisAngle(up, a), new THREE.Vector3(1, 1, 1)); spokes.setMatrixAt(i, m4);
    }
    spin.add(new THREE.Mesh(tyreGeo, tyre), new THREE.Mesh(rimGeo, chrome), new THREE.Mesh(hubGeo, gold), spokes);
    w.add(spin); w.rotation.x = Math.PI / 2; w.position.set(x, WY, z); car.add(w);
  }
  // wheel-well liners so you never see through the arches
  const liner = new THREE.CylinderGeometry(AR - .03, AR - .03, 1.5, 28, 1, true, Math.PI * .1, Math.PI * .8);
  for (const x of [WX, -WX]) { const l = new THREE.Mesh(liner, new THREE.MeshBasicMaterial({ color: 0x03060a, side: THREE.DoubleSide })); l.rotation.x = Math.PI / 2; l.rotation.z = Math.PI / 2; l.position.set(x, WY, 0); car.add(l); }
  car.traverse(o => { if (o.isMesh && o.material !== decal) o.castShadow = true; });
  return car;
}

function buildStage() {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.6, 96), new THREE.MeshStandardMaterial({ color: NAVY, metalness: .5, roughness: 1, roughnessMap: brushedRings(), transparent: true, opacity: .6, alphaMap: fadeMap() }));
  disc.rotation.x = -Math.PI / 2; g.add(disc);
  const catcher = new THREE.Mesh(new THREE.CircleGeometry(5, 64), new THREE.ShadowMaterial({ opacity: .4 }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.y = .006; catcher.receiveShadow = true; catcher.renderOrder = 2; g.add(catcher);
  const ring = (r0, r1, color, opacity = 1, arc = Math.PI * 2) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 128, 1, 0, arc), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = .004; m.renderOrder = 1; return m;
  };
  g.add(ring(2.85, 2.9, SNOW), ring(3.4, 3.42, SNOW, .35));
  const scan = ring(2.94, 3.12, SUN, 1, Math.PI * .45); scan.name = 'scan'; g.add(scan);
  // 72 instanced ticks round the platform: one draw call
  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(.03, .012, .16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85 }), 72), d = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2; d.position.set(Math.cos(a) * 3.75, .01, Math.sin(a) * 3.75); d.rotation.y = -a; d.updateMatrix();
    ticks.setMatrixAt(i, d.matrix); ticks.setColorAt(i, col.set(i % 6 ? SNOW : SUN));
  }
  g.add(ticks);
  return g;
}

const DUST = 160;
function buildDust() {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.022, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 }), DUST);
  mesh.name = 'dust'; mesh.frustumCulled = false;
  mesh.userData.p = Float32Array.from({ length: DUST * 3 }, (_, i) => { const k = i % 3, a = Math.random() * 6.283, r = 1.5 + Math.random() * 5; return k === 0 ? Math.cos(a) * r : k === 1 ? Math.random() * 4 : Math.sin(a) * r; });
  return mesh;
}

/** Starts the scene inside `stage` drawing to `canvas`. Returns a controller ({ view }) or false if WebGL is unavailable. */
function start(stage, canvas, { reduced = false } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch { return false; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY, 13, 26); // distant dust fades into the sky colour: depth
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .7; pm.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(3, 6, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 }); key.shadow.bias = -.0004; key.shadow.normalBias = .02;
  const rim = new THREE.DirectionalLight(SKY, 2.4); rim.position.set(-5, 3, -4);
  const glow = new THREE.PointLight(SUN, 14, 7, 2); glow.position.set(0, .25, 0); // the yellow glow from below
  scene.add(key, rim, glow);

  const car = buildCar(), mirror = car.clone();
  mirror.scale.y = -1; mirror.traverse(o => { o.castShadow = false; }); // reflection in the glossy floor
  const dust = buildDust();
  scene.add(mirror, buildStage(), car, dust);

  const cam = new THREE.PerspectiveCamera(30, 1, .1, 80);
  const look = new THREE.Vector3(0, .62, 0);
  const view = { w: 0, h: 0, r0: 9 };
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    view.w = w; view.h = h; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    view.r0 = Math.max(8.8, 2.9 / (Math.tan(cam.fov * Math.PI / 360) * cam.aspect)); // keeps the whole car in frame on narrow screens
  }
  new ResizeObserver(() => { resize(); if (reduced) frame(performance.now()); }).observe(stage); resize();

  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  if (!reduced) addEventListener('pointermove', e => { const b = stage.getBoundingClientRect(); ptr.tx = clamp((e.clientX - b.left) / b.width - .5, -.6, .6); ptr.ty = clamp((e.clientY - b.top) / b.height - .5, -.6, .6); }, { passive: true });

  const spinners = [], scan = scene.getObjectByName('scan'), dummy = new THREE.Object3D(), dp = dust.userData.p;
  scene.traverse(o => { if (o.name === 'spin') spinners.push(o); });
  const st = { name: 'three', az: VIEWS.three };
  let t0 = performance.now(), last = t0, visible = true, raf = 0;
  function frame(now) {
    const t = (now - t0) / 1000, dt = Math.min((now - last) / 1000, .05); last = now;
    ptr.x += (ptr.tx - ptr.x) * .06; ptr.y += (ptr.ty - ptr.y) * .06;
    const intro = reduced ? 1 : ease(clamp(t / 2.2, 0, 1));
    const scroll = clamp(scrollY / Math.max(view.h, 1), 0, 1.4);
    const goal = VIEWS[st.name] + scroll * .9;
    st.az += reduced ? wrap(goal - st.az) : wrap(goal - st.az) * .08;
    const az = st.az + ptr.x * .35 + (st.name === 'three' && !reduced ? Math.sin(t * .35) * .06 : 0) - (1 - intro) * .9;
    const R = view.r0 * (1 + (1 - intro) * .55 + scroll * .12);
    cam.position.set(Math.cos(az) * R, 1.75 + ptr.y * -.5 + (1 - intro) * .9, Math.sin(az) * R);
    cam.lookAt(look);
    glow.intensity = 12 + (reduced ? 0 : Math.sin(t * 1.6) * 3);
    if (!reduced) {
      spinners.forEach(s => { s.rotation.y -= dt * 1.1; });
      scan.rotation.z += dt * .9;
      for (let i = 0; i < DUST; i++) { let y = dp[i * 3 + 1] + dt * .16; if (y > 4) y = 0; dp[i * 3 + 1] = y; dummy.position.set(dp[i * 3], y, dp[i * 3 + 2]); dummy.updateMatrix(); dust.setMatrixAt(i, dummy.matrix); }
      dust.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, cam);
    canvas.dataset.frames = (+canvas.dataset.frames || 0) + 1;
  }
  const loop = now => { raf = requestAnimationFrame(loop); frame(now); };
  const run = () => { if (!raf && visible && !document.hidden && !reduced) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? run() : halt(); }).observe(stage);
  document.addEventListener('visibilitychange', () => document.hidden ? halt() : run());
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); halt(); stage.classList.remove('is-3d'); });
  frame(performance.now()); run();
  return { view(name) { if (name in VIEWS) { st.name = name; if (reduced) frame(performance.now()); } } };
}
window.CozyHero3D = { start };
