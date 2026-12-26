// The yard. One scene, one truck, one trip: road, gate, yard, dock.
// Nothing renders unless the scroll position, pointer or size has changed.
import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Fog,
  Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildTractor, buildTrailer, materials, parkedGeometry, RED, WHEEL_R } from './truck.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- the trip, as distance along a path ---------- */
const DOCK_Z = -34, DOOR_X = 70, R = 12, START = -110;
const L_STRAIGHT = DOOR_X - R - START, L_ARC = (R * Math.PI) / 2, L_PULL = 28;
const L_FWD = L_STRAIGHT + L_ARC + L_PULL;
const DOCKED = DOCK_Z + 15.35;
const L_ALL = L_FWD + (R + L_PULL - DOCKED);

function tractorAt(u) {
  if (u <= L_STRAIGHT) return [START + u, 0, 0];
  if (u <= L_STRAIGHT + L_ARC) { const a = (u - L_STRAIGHT) / R; return [DOOR_X - R + Math.sin(a) * R, R - Math.cos(a) * R, a]; }
  if (u <= L_FWD) return [DOOR_X, R + (u - L_STRAIGHT - L_ARC), Math.PI / 2];
  return [DOOR_X, R + L_PULL - (u - L_FWD), Math.PI / 2];
}
// The trailer follows its kingpin the way a real one does: it cuts the corner, then straightens.
const STEP = 0.25;
const trailerHeading = (() => {
  const out = [0]; let phi = 0;
  for (let u = STEP; u <= L_ALL + STEP; u += STEP) {
    if (u <= L_FWD) phi += (Math.sin(tractorAt(u)[2] - phi) / 12.5) * STEP;
    out.push(phi);
  }
  const end = out[Math.floor(L_FWD / STEP)];
  return (u) => {
    if (u > L_FWD) return lerp(end, Math.PI / 2, smooth(L_FWD, L_FWD + 26, u));
    const i = u / STEP, k = Math.floor(i);
    return lerp(out[k], out[k + 1] ?? out[k], i - k);
  };
})();

const TRIP = [[0, 24], [0.12, 30], [0.27, 103], [0.43, 103], [0.6, 152], [0.7, 180], [0.79, L_FWD], [0.82, L_FWD], [0.96, L_ALL], [1, L_ALL]];
function distanceAt(p) {
  for (let i = 1; i < TRIP.length; i++) {
    const [p0, u0] = TRIP[i - 1], [p1, u1] = TRIP[i];
    if (p <= p1) { const t = (p - p0) / (p1 - p0); return lerp(u0, u1, i === 1 || i === 5 ? t : t * t * (3 - 2 * t)); }
  }
  return L_ALL;
}

/* ---------- cameras: position, target, field of view ---------- */
const SHOTS = {
  wide: [
    (x) => [x + 1.5, 1.7, 33, x - 3.6, 5.5, 0, 28],
    () => [9.5, 2.3, 10.5, -9.5, 2.9, -1, 42],
    () => [22, 58, 60, 56, 0, -2, 36],
    () => [87, 2.7, 6, 66.5, 4.3, -24, 40],
  ],
  tall: [
    (x) => [x + 22, 2.1, 15, x + 0.6, 4.1, -1, 40],
    () => [13, 2.8, 9.5, -8, 3.4, -0.6, 52],
    () => [40, 88, 52, 60, 0, 6, 46],
    () => [86, 3.2, 10, 68.2, 4.4, -22, 50],
  ],
};
const CUTS = [[0.11, 0.27], [0.43, 0.57], [0.68, 0.84]];

/* ---------- textures ---------- */
function asphalt() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), d = g.createImageData(S, S);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.data.length; i += 4) {
    const base = 224 + (rnd() - 0.5) * 34;
    const grit = rnd() > 0.985 ? -24 : rnd() < 0.012 ? 18 : 0;
    const v = Math.max(160, Math.min(255, base + grit));
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  // Subtle seamless tire-wear variation using soft wide horizontal bands (no oval blotches)
  for (let i = 0; i < 6; i++) {
    const y = (i / 6) * S;
    const grad = g.createLinearGradient(0, y, 0, y + 64);
    grad.addColorStop(0, 'rgba(20,26,30,0)');
    grad.addColorStop(0.5, `rgba(20,26,30,${0.012 + rnd() * 0.014})`);
    grad.addColorStop(1, 'rgba(20,26,30,0)');
    g.fillStyle = grad;
    g.fillRect(0, y, S, 64);
  }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(36, 36); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const SKY = { top: '#5f8fa9', mid: '#b9d0d6', low: '#ffdcb4', sun: '#fff1d4', fog: '#e9d8c3' };
const SUN = new Vector3(-0.72, 0.36, 0.62).normalize();
const GLOW = new Vector3(0.62, 0.06, -0.78).normalize();
function skyDome(r) {
  return new Mesh(new SphereGeometry(r, 48, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new Color(SKY.top) }, b: { value: new Color(SKY.mid) }, c: { value: new Color(SKY.low) }, s: { value: new Color(SKY.sun) }, d: { value: GLOW } },
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 a,b,c,s,d;
      float n(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){ float h = max(v.y,0.); vec3 k = mix(c,b,smoothstep(0.,.2,h)); k = mix(k,a,smoothstep(.14,.75,h));
      float g = max(dot(normalize(v),d),0.); k = mix(k,s,pow(g,14.)*.75); k += (n(gl_FragCoord.xy)-.5)/200.;
      gl_FragColor = vec4(k,1.);
      #include <colorspace_fragment>
      }`,
  }));
}

/* ---------- build ---------- */
export function createYard(canvas, { font, low = false, still = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: still });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.fog = new Fog(SKY.fog, 70, 330);
  const camera = new PerspectiveCamera(30, 1, 0.5, 900);
  const sky = skyDome(700); scene.add(sky);

  // Image-based light comes from the sky itself plus a dark ground.
  {
    const env = new Scene();
    const envSky = skyDome(50);
    const floor = new Mesh(new PlaneGeometry(100, 100).rotateX(-Math.PI / 2).translate(0, -2, 0), new MeshBasicMaterial({ color: '#4b5051' }));
    env.add(envSky, floor);
    const pm = new PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.02).texture; scene.environmentIntensity = 0.75; pm.dispose();
    envSky.geometry.dispose(); envSky.material.dispose();
    floor.geometry.dispose(); floor.material.dispose();
  }
  const sun = new DirectionalLight('#ffdfb8', 3.6);
  const S = low ? 1024 : 2048;
  sun.castShadow = true; sun.shadow.mapSize.set(S, S); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
  scene.add(sun, sun.target, new HemisphereLight('#bcd6e2', '#6d6a63', 0.55));

  const m = materials();
  const std = (color, roughness = 0.85, extra) => new MeshStandardMaterial({ color, roughness, ...extra });
  const solid = (list, mat, cast = true) => { const o = new Mesh(mergeGeometries(list), mat); o.castShadow = cast; o.receiveShadow = true; scene.add(o); return o; };
  const B = (w, h, d, x, y, z) => new BoxGeometry(w, h, d).translate(x, y, z);
  const flat = (w, d, x, z, y = 0.02) => new PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);

  const ground = new Mesh(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), std('#5d6263', 0.94, { map: asphalt() }));
  ground.receiveShadow = true; scene.add(ground);
  solid([flat(330, 260, -190, -146, 0.012), flat(175, 260, -110, 176, 0.012)], std('#878a62', 1), false); // verge outside the fence

  // paint
  const paint = [];
  for (let x = -240; x < -34; x += 9) paint.push(flat(4, 0.16, x, 5.2));
  paint.push(flat(210, 0.16, -135, -3.4), flat(210, 0.16, -135, 13.6));
  const rows = [];
  const row = (x0, x1, z, dir) => { for (let x = x0; x <= x1 + 0.01; x += 4.2) { paint.push(flat(0.14, 16.6, x - 2.1, z)); rows.push([x, z, dir]); } paint.push(flat(0.14, 16.6, x1 + 2.1, z)); };
  row(4, 54.4, 23, 1); row(4, 54.4, 41, -1); row(86, 157.4, 23, 1); row(86, 157.4, 41, -1); row(4, 54.4, 76, 1); row(86, 157.4, 76, 1);
  const doors = [];
  for (let x = 11.2; x <= 154.1; x += 4.2) { doors.push(x); paint.push(flat(0.14, 17, x - 2.1, DOCK_Z + 9)); }
  paint.push(flat(4, 0.3, -20.5, 0), flat(4, 0.3, -20.5, 9));
  solid(paint, std('#e9e6d8', 0.8), false);

  // building
  const bx = 82, bw = 156;
  solid([B(bw, 11, 60, bx, 5.5, DOCK_Z - 30)], std('#d9dddc', 0.7));
  solid(Array.from({ length: 78 }, (_, i) => B(0.06, 6, 0.06, bx - bw / 2 + 1 + i * 2, 8, DOCK_Z + 0.03)), std('#bfc5c5', 0.7), false);
  solid([B(bw + 0.4, 0.8, 60.4, bx, 11.2, DOCK_Z - 30)], std(RED, 0.5), false);
  solid(doors.map((x) => B(2.9, 3.3, 0.12, x, 2.85, DOCK_Z + 0.02)), std('#f4f4ef', 0.55), false);
  solid(doors.flatMap((x) => [B(0.36, 3.7, 0.5, x - 1.62, 2.95, DOCK_Z + 0.22), B(0.36, 3.7, 0.5, x + 1.62, 2.95, DOCK_Z + 0.22), B(3.6, 0.5, 0.5, x, 4.95, DOCK_Z + 0.22), B(3, 0.5, 0.35, x, 0.8, DOCK_Z + 0.15)]), m.dark, false);
  const lit = solid(doors.map((x) => B(0.5, 0.16, 0.16, x, 5.75, DOCK_Z + 0.4)), new MeshBasicMaterial({ color: '#fff0c8' }), false); lit.receiveShadow = false;
  { // door numbers
    const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#d9dddc'; g.fillRect(0, 0, 2048, 64); g.fillStyle = '#1a2023'; g.font = (font || '600 50px sans-serif').replace(/\d+px/, '50px'); g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = doors.length, w = 2048 / n;
    doors.forEach((_, i) => g.fillText(String(i + 1), (i + 0.5) * w, 34));
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
    solid(doors.map((x, i) => { const q = new PlaneGeometry(1.75, 1.95 * (64 / w) / 1.12).translate(x, 6.85, DOCK_Z + 0.08); const uv = q.attributes.uv; for (let k = 0; k < 4; k++) uv.setX(k, (i + uv.getX(k)) / n); return q; }), std('#ffffff', 0.7, { map: t }), false);
  }

  // gate: canopy, camera portal, booth, barriers, fence
  const gx = -12.5;
  solid([B(7, 0.5, 21, gx, 6.6, 4.6), B(0.4, 6.4, 0.4, gx - 2.6, 3.2, -4.6), B(0.4, 6.4, 0.4, gx + 2.6, 3.2, -4.6), B(0.4, 6.4, 0.4, gx - 2.6, 3.2, 13.8), B(0.4, 6.4, 0.4, gx + 2.6, 3.2, 13.8)], std('#eef0ee', 0.5));
  solid([B(7.06, 0.18, 21.06, gx, 6.42, 4.6)], std(RED, 0.5), false);
  solid([B(3.4, 0.22, 1.9, gx, 0.11, 4.6), B(2.4, 1.1, 1.4, gx, 0.76, 4.6), B(2.6, 0.18, 1.6, gx, 2.75, 4.6)], std('#c9cecd', 0.6));
  solid([B(2.3, 1.36, 1.3, gx, 1.98, 4.6)], m.glass);
  solid([[-2.6, 0.2], [2.6, 0.2]].flatMap(([dx]) => [B(0.34, 0.2, 0.2, gx + dx, 5.9, -3.9), B(0.34, 0.2, 0.2, gx + dx, 5.9, 3.2)]), m.dark, false);
  const strip = solid([B(5.6, 0.05, 0.22, gx, 6.31, -1.6), B(5.6, 0.05, 0.22, gx, 6.31, 1.6), B(5.6, 0.05, 0.22, gx, 6.31, 9)], new MeshBasicMaterial({ color: '#fffdf2' }), false); strip.receiveShadow = false;
  const arm = new Group(); arm.position.set(6.2, 1.05, 3.3);
  { const g = new BoxGeometry(0.09, 0.13, 6).translate(0, 0, -3); const a = new Mesh(g, m.white); a.castShadow = true; arm.add(a);
    for (let i = 0; i < 5; i++) { const r = new Mesh(new BoxGeometry(0.1, 0.14, 0.6), m.tail); r.position.z = -0.6 - i * 1.2; arm.add(r); } }
  scene.add(arm); solid([B(0.45, 1.2, 0.45, 6.2, 0.6, 3.5)], std('#e8b321', 0.5));
  const fence = [];
  for (let z = -60; z <= 110; z += 5) if (z < -5 || z > 15) fence.push(B(0.08, 2.6, 0.08, -24, 1.3, z));
  for (const [z, d] of [[-33, 55], [63, 95]]) for (const y of [0.5, 1.2, 1.9, 2.55]) fence.push(B(0.03, 0.03, d, -24, y, z));
  solid(fence, std('#8d9596', 0.5, { metalness: 0.6 }));

  // light masts and a far tree line that the fog softens
  const masts = [];
  for (const x of [70, 118]) for (const z of [58]) masts.push(B(0.3, 18, 0.3, x + 9, 9, z), B(3.6, 0.2, 0.9, x + 9, 18, z));
  for (let x = -230; x < -30; x += 38) masts.push(B(0.18, 9, 0.18, x, 4.5, -9), B(0.12, 0.12, 2.6, x, 9, -7.8), B(0.5, 0.1, 0.7, x, 8.95, -6.6));
  solid(masts, std('#7e8789', 0.5, { metalness: 0.5 }));
  { // three ridges of woodland, drawn once and hazed by hand
    const ridge = (z, h, seed0, color, w) => {
      let seed = seed0; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const c = document.createElement('canvas'); c.width = 4096; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff';
      const hill = (x) => 120 + Math.sin(x * 0.0023 + seed0) * 34 + Math.sin(x * 0.0071 + seed0 * 2) * 18;
      g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 4096; x += 8) g.lineTo(x, hill(x) + 22); g.lineTo(4096, 256); g.fill();
      for (let i = 0; i < 1500; i++) { const x = rnd() * 4096, y = hill(x) + 26, s = 10 + rnd() * 16;
        if (rnd() < 0.45) { g.beginPath(); g.moveTo(x - s * 0.5, y + 8); g.lineTo(x, y - s * 2.4); g.lineTo(x + s * 0.5, y + 8); g.fill(); }
        else for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * s * 1.7, y - s * 0.7 + (rnd() - 0.5) * s, s * (0.3 + rnd() * 0.3), 0, 7); g.fill(); } }
      const t = new CanvasTexture(c); t.anisotropy = 8;
      const o = new Mesh(new PlaneGeometry(w, h).translate(0, h / 2 - 1, z), new MeshBasicMaterial({ color, alphaMap: t, transparent: true, fog: false, toneMapped: false }));
      scene.add(o);
    };
    ridge(-300, 62, 3, '#c3c8bd', 1100); ridge(-235, 38, 9, '#9caa9f', 900); ridge(-180, 21, 5, '#6f8075', 760);
  }

  // parked trailers
  { const geo = parkedGeometry(), mx = new Matrix4(), rot = new Matrix4(), spots = [];
    let seed = 5; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    rows.forEach(([x, z, dir]) => { if (rnd() < 0.76) spots.push([x, z + dir * 7.1, dir > 0 ? -Math.PI / 2 : Math.PI / 2]); });
    doors.forEach((x) => { if ((x < DOOR_X - 2 || x > DOOR_X + 11) && rnd() < 0.72) spots.push([x, DOCKED, -Math.PI / 2]); });
    const body = std('#ffffff', 0.45, { metalness: 0.08 });
    const tones = ['#f1f2f0', '#f1f2f0', '#e4e8e8', '#f1f2f0', '#c9d4d8', '#9fb4bd', '#3f5a68', '#e9e2d2'];
    const mk = (g, mat, cast) => { const o = new InstancedMesh(g, mat, spots.length); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
    const parts = [mk(geo.body, body, true), mk(geo.dark, m.dark, true), mk(geo.trim, m.metal, false), mk(geo.tape, m.tape, false)];
    const col = new Color();
    spots.forEach(([x, z, a], i) => { mx.makeRotationY(a).premultiply(rot.makeTranslation(x, 0, z)); parts.forEach((q) => q.setMatrixAt(i, mx)); parts[0].setColorAt(i, col.set(tones[Math.floor(rnd() * tones.length)])); });
  }

  // our truck
  const tractor = buildTractor(m), trailer = buildTrailer(m, font);
  scene.add(tractor.root, trailer.root);
  const wheels = [...tractor.wheels, ...trailer.wheels];

  // what the system adds to the world: a reading plane, a route, a reserved door
  const basic = (color, opacity) => new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthWrite: false, toneMapped: false });
  const scan = new Mesh(new PlaneGeometry(3.5, 4.6).rotateY(Math.PI / 2).translate(0, 2.35, 0), basic('#ff3d2e', 0.26));
  const edge = new Mesh(mergeGeometries([B(0.05, 0.05, 3.5, 0, 4.65, 0), B(0.05, 4.6, 0.05, 0, 2.35, 1.75), B(0.05, 4.6, 0.05, 0, 2.35, -1.75)]), basic('#ff5a4c', 1));
  scan.add(edge); scene.add(scan);
  const route = new Group(); scene.add(route);
  const dash = basic('#ff3b2b', 1), dashes = [];
  for (let u = 122; u < L_FWD - 2; u += 2.6) { const [x, z, a] = tractorAt(u); const d = new Mesh(new PlaneGeometry(1.5, 0.55).rotateX(-Math.PI / 2), dash); d.position.set(x, 0.05, z); d.rotation.y = -a; d.userData.u = u; route.add(d); dashes.push(d); }
  // Reverse-in guide ticks connecting pull-ahead lane straight back into Door 15
  const revDash = basic('#ff8f85', 0.85);
  for (let z = DOCK_Z + 18; z <= R + L_PULL - 4; z += 3.2) {
    const t = new Mesh(new PlaneGeometry(0.45, 1.4).rotateX(-Math.PI / 2), revDash);
    t.position.set(DOOR_X, 0.055, z);
    route.add(t);
  }
  const slot = new Mesh(mergeGeometries([flat(0.35, 17, -1.95, 0), flat(0.35, 17, 1.95, 0), flat(4.2, 0.35, 0, 8.4)]).translate(DOOR_X, 0.04, DOCK_Z + 9), basic('#ff3b2b', 1)); scene.add(slot);

  /* ---------- per-frame state ---------- */
  const v = new Vector3(), pos = new Vector3(), look = new Vector3();
  let lastShadowU = -1, lastShadowHalf = -1;
  const anchors = { plate: [tractor.root, [6.2, 0.95, 0.5]], number: [trailer.root, [-3.2, 3.5, 1.3]], tyre: [trailer.root, [-12.2, 0.6, 1.3]], seal: [trailer.root, [-15.05, 1.95, 0.25]], door: [null, [DOOR_X, 6.4, DOCK_Z]], truck: [tractor.root, [3, 4.2, 0]] };
  let tall = false, W = 1, H = 1;

  function update(p, { intro = 1, px = 0, py = 0 } = {}) {
    const u = distanceAt(p) - (1 - intro) * 20;
    const [x, z, a] = tractorAt(clamp(u, 0, L_ALL)), b = trailerHeading(clamp(u, 0, L_ALL));
    tractor.root.position.set(x, 0, z); tractor.root.rotation.y = -a;
    trailer.root.position.set(x, 0, z); trailer.root.rotation.y = -b;
    const roll = -(u <= L_FWD ? u : L_FWD - (u - L_FWD)) / WHEEL_R;
    wheels.forEach((w) => { w.rotation.z = roll; });

    const set = tall ? SHOTS.tall : SHOTS.wide, cx = START + distanceAt(Math.min(p, 0.27));
    let s = set[0](cx);
    CUTS.forEach(([c0, c1], i) => { const t = smooth(c0, c1, p); if (t > 0) { const n = set[i + 1](cx); s = s.map((q, k) => lerp(q, n[k], t)); } });
    pos.set(s[0] + px * 0.7, s[1] - py * 0.25, s[2]); look.set(s[3], s[4], s[5]);
    // slow drift inside each hold, so a held shot still answers the scroll
    pos.x += (smooth(0.27, 0.43, p) - smooth(0.43, 0.57, p)) * -1.6;
    camera.position.copy(pos); camera.lookAt(look); camera.fov = s[6]; camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); sky.position.copy(camera.position);

    const sc = clamp((p - 0.28) / 0.12);
    scan.visible = p > 0.275 && p < 0.415; scan.position.set(lerp(x + 6.6, x - 15.4, sc), 0, 0);
    const lift = smooth(0.41, 0.45, p); arm.rotation.x = lift * 1.35;
    const ro = smooth(0.48, 0.54, p) * (1 - smooth(0.77, 0.81, p));
    dash.opacity = ro; revDash.opacity = ro * 0.78; route.visible = ro > 0; dashes.forEach((d) => { d.visible = d.userData.u > u + 7; });
    slot.material.opacity = smooth(0.5, 0.56, p) * (1 - smooth(0.93, 0.97, p)); slot.visible = slot.material.opacity > 0;

    // shadows are only as large as the shot needs
    const wide = smooth(0.45, 0.55, p) * (1 - smooth(0.72, 0.82, p)), end = smooth(0.7, 0.82, p);
    const half = lerp(lerp(24, 34, end), 78, wide);
    const tx = lerp(lerp(x - 2, 62, end), 62, wide), tz = lerp(lerp(0, -10, end), 8, wide);
    sun.target.position.set(tx, 0, tz); sun.position.copy(SUN).multiplyScalar(140).add(sun.target.position);
    const c = sun.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.near = 10; c.far = 300; c.updateProjectionMatrix();
    if (Math.abs(u - lastShadowU) > 0.05 || Math.abs(half - lastShadowHalf) > 0.1) {
      renderer.shadowMap.needsUpdate = true;
      lastShadowU = u;
      lastShadowHalf = half;
    }
  }

  return {
    renderer, scene, camera, update,
    render: () => renderer.render(scene, camera),
    resize(w, h, dpr) { W = w; H = h; tall = w / h < 0.9; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; },
    project(name, out) {
      const [o, l] = anchors[name]; v.fromArray(l); if (o) { o.updateMatrixWorld(); v.applyMatrix4(o.matrixWorld); }
      v.project(camera); out.x = (v.x * 0.5 + 0.5) * W; out.y = (-v.y * 0.5 + 0.5) * H; out.ok = v.z < 1; return out;
    },
    dispose() {
      const disposedMats = new Set();
      const disposedTextures = new Set();
      scene.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const mat of mats) {
          if (disposedMats.has(mat)) continue;
          disposedMats.add(mat);
          for (const key of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
            if (mat[key] && !disposedTextures.has(mat[key])) {
              disposedTextures.add(mat[key]);
              mat[key].dispose();
            }
          }
          mat.dispose();
        }
      });
      if (scene.environment) scene.environment.dispose();
      renderer.dispose();
    },
  };
}
