// Every vehicle on the page is modelled here from primitives, in metres.
// Tractor and trailer both use the kingpin as their origin and face +x.
import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry,
  Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, PlaneGeometry,
  RepeatWrapping, Shape, SRGBColorSpace, Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const RED = '#c9231a';
const WHEEL_R = 0.52;

const box = (w, h, d, x, y, z) => new BoxGeometry(w, h, d).translate(x, y, z);
const rbox = (w, h, d, r, x, y, z) => new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z);
const cyl = (r, len, axis, x, y, z, seg = 20) => {
  const g = new CylinderGeometry(r, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g.translate(x, y, z);
};
const merge = (list) => mergeGeometries(list.map((g) => {
  const n = g.index ? g.toNonIndexed() : g;
  return n;
}));
const both = (fn) => [fn(1), fn(-1)];

export function materials() {
  return {
    paint: new MeshPhysicalMaterial({ color: RED, roughness: 0.34, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 }),
    glass: new MeshPhysicalMaterial({ color: '#0b1216', roughness: 0.06, metalness: 0.2, clearcoat: 1 }),
    dark: new MeshStandardMaterial({ color: '#15191b', roughness: 0.72 }),
    rubber: new MeshStandardMaterial({ color: '#101213', roughness: 0.92 }),
    metal: new MeshStandardMaterial({ color: '#e3e6e6', roughness: 0.28, metalness: 0.72 }),
    white: new MeshStandardMaterial({ color: '#eceeed', roughness: 0.42, metalness: 0.08 }),
    lamp: new MeshBasicMaterial({ color: new Color('#fff3d6').multiplyScalar(1.6) }),
    amber: new MeshBasicMaterial({ color: new Color('#ff9a2a').multiplyScalar(1.5) }),
    tail: new MeshBasicMaterial({ color: new Color('#ff2a1c').multiplyScalar(1.2) }),
    tape: new MeshStandardMaterial({ map: tapeTexture(), roughness: 0.4 }),
  };
}

// Conspicuity tape: 11 inches of red, 7 of white, on every US trailer.
function tapeTexture() {
  const c = document.createElement('canvas');
  c.width = 72; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 72, 8);
  g.fillStyle = '#d0221a'; g.fillRect(0, 0, 44, 8);
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function tapeStrip(len, z, x, y, side) {
  const g = new PlaneGeometry(len, 0.075);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 0.457));
  if (side < 0) g.rotateY(Math.PI);
  return g.translate(x, y, z * side);
}
function rearTape(y, x) {
  const g = new PlaneGeometry(2.5, 0.075);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 5.5);
  return g.rotateY(-Math.PI / 2).translate(x, y, 0);
}

/* ---------- wheels ---------- */
const tyreGeo = (w) => new LatheGeometry([
  [0.3, -w / 2 + 0.02], [0.44, -w / 2], [0.495, -w / 2 + 0.03], [WHEEL_R, -w / 2 + 0.07],
  [WHEEL_R, w / 2 - 0.07], [0.495, w / 2 - 0.03], [0.44, w / 2], [0.3, w / 2 - 0.02],
].map(([x, y]) => new Vector2(x, y)), 36).rotateX(Math.PI / 2);
function rimGeo(w) {
  const o = w / 2;
  const dish = new LatheGeometry([
    [0.001, o + 0.02], [0.09, o + 0.02], [0.11, o - 0.03], [0.2, o - 0.05], [0.26, o - 0.02], [0.3, o + 0.005], [0.315, o - 0.02], [0.3, -o],
  ].map(([x, y]) => new Vector2(x, y)), 30).rotateX(Math.PI / 2);
  const nuts = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    return cyl(0.017, 0.05, 'z', Math.cos(a) * 0.155, Math.sin(a) * 0.155, o - 0.015, 6);
  });
  return merge([dish, ...nuts]);
}

function addWheels(group, m, axles, wheels, dual = true) {
  const w = dual ? 0.56 : 0.3;
  const tyre = tyreGeo(w), rim = rimGeo(w);
  for (const x of axles) {
    for (const s of [1, -1]) {
      const g = new Group();
      const t = new Mesh(tyre, m.rubber), r = new Mesh(rim, m.metal);
      t.castShadow = true;
      if (s < 0) r.rotation.y = Math.PI;
      g.add(t, r);
      g.position.set(x, WHEEL_R, s * (1.27 - w / 2));
      group.add(g);
      wheels.push(g);
    }
  }
}

/* ---------- tractor ---------- */
// Cab parts lean inwards with height; the bonnet narrows to the nose. Both are linear, so panels stay flat.
const lean = (g) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - 0.034 * (p.getY(i) - 1)));
  g.computeVertexNormals();
  return g;
};
const taper = (g) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - 0.13 * Math.max(0, p.getX(i) - 6)));
  g.computeVertexNormals();
  return g;
};
const extrude = (shape, width, bevel = 0.07) =>
  new ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 18 })
    .translate(0, 0, -(width - bevel * 2) / 2);
const poly = (pts) => { const s = new Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };

export function buildTractor(m) {
  const root = new Group(), g = new Group(), wheels = [];
  g.position.x = -1.6; // kingpin sits over the drive axles
  root.add(g);
  const add = (geo, mat, shadow = true) => { const o = new Mesh(geo, mat); o.castShadow = shadow; o.receiveShadow = shadow; g.add(o); return o; };

  const cab = new Shape();
  cab.moveTo(3.1, 0.95); cab.lineTo(3.1, 3.72); cab.quadraticCurveTo(3.1, 3.98, 3.4, 3.98);
  cab.lineTo(4.1, 3.96); cab.bezierCurveTo(4.75, 3.92, 5.1, 3.62, 5.42, 3.22);
  cab.lineTo(6.2, 2.16); cab.lineTo(6.2, 1.3); cab.lineTo(6.02, 0.95); cab.closePath();
  const hood = new Shape();
  hood.moveTo(6.0, 1.0); hood.lineTo(6.0, 2.2); hood.bezierCurveTo(6.7, 2.14, 7.25, 2.0, 7.52, 1.78);
  hood.quadraticCurveTo(7.74, 1.58, 7.78, 1.2); hood.lineTo(7.8, 0.78); hood.lineTo(7.42, 0.78);
  hood.absarc(6.75, 0.54, 0.7, 0.35, Math.PI - 0.72, false); hood.closePath();
  add(lean(extrude(cab, 2.46, 0.1)), m.paint);
  add(taper(extrude(hood, 2.36, 0.12)), m.paint);

  // glass: windscreen slab laid over the slope, side windows just proud of the doors
  const slope = Math.atan2(2.16 - 3.22, 6.2 - 5.42);
  const screen = new RoundedBoxGeometry(1.2, 0.05, 2.1, 3, 0.024).rotateZ(slope).translate(5.83, 2.735, 0);
  const side = poly([[4.98, 2.25], [4.98, 3.02], [5.32, 3.02], [5.86, 2.3], [5.82, 2.25]]);
  const sleeper = poly([[3.75, 2.5], [3.75, 2.92], [4.35, 2.92], [4.35, 2.5]]);
  const sideGlass = both((s) => {
    const a = new ExtrudeGeometry(side, { depth: 0.012, bevelEnabled: false });
    const b = new ExtrudeGeometry(sleeper, { depth: 0.012, bevelEnabled: false });
    return merge([a, b]).translate(0, 0, s > 0 ? 1.226 : -1.238);
  });
  add(lean(merge([screen, ...sideGlass])), m.glass, false);

  // panel gaps, grille, steps, chassis
  const gaps = both((s) => merge([
    box(0.014, 2.15, 0.01, 4.86, 2.1, s * 1.232), box(0.014, 1.25, 0.01, 6.0, 1.63, s * 1.232),
    box(1.14, 0.014, 0.01, 5.43, 1.03, s * 1.232), box(0.17, 0.035, 0.03, 5.06, 1.98, s * 1.24),
  ]));
  add(lean(merge(gaps)), m.dark, false);
  const grille = [rbox(0.08, 0.72, 1.16, 0.035, 7.765, 1.28, 0)];
  add(merge([
    ...grille,
    box(7.2, 0.24, 0.9, 3.7, 0.86, 0),                       // frame rails
    cyl(0.5, 0.12, 'y', 1.6, 1.12, 0, 28),                   // fifth wheel
    box(0.9, 0.1, 0.9, 1.5, 1.05, 0),
    box(1.5, 0.75, 1.3, 6.85, 0.98, 0),                      // engine bay, so nothing shows through
    rbox(0.2, 0.2, 2.0, 0.05, 7.74, 0.34, 0),
    ...both((s) => rbox(0.05, 2.5, 0.5, 0.02, 3.0, 2.4, s * 0.72)),
    new RoundedBoxGeometry(0.34, 0.05, 2.2, 2, 0.02).rotateZ(-0.32).translate(5.5, 3.3, 0), // sun visor
    ...both((s) => rbox(2.7, 0.62, 0.12, 0.05, 4.55, 0.66, s * 1.12)),
    ...both((s) => box(2.9, 0.05, 0.6, 1.65, 1.16, s * 0.96)),  // mudguards
    ...both((s) => box(0.03, 0.62, 0.6, 0.18, 0.62, s * 0.96)),
    ...both((s) => rbox(0.16, 0.62, 0.26, 0.05, 6.02, 2.55, s * 1.5)), // mirrors
    ...both((s) => box(0.05, 0.05, 0.34, 5.92, 2.4, s * 1.3)),
  ]), m.dark);
  add(merge([
    rbox(0.42, 0.42, 2.34, 0.1, 7.72, 0.64, 0),              // bumper
    ...Array.from({ length: 6 }, (_, i) => box(0.02, 0.02, 1.08, 7.81, 1.02 + i * 0.105, 0)),
    ...both((s) => cyl(0.085, 3.0, 'y', 2.93, 2.75, s * 1.06, 18)), // exhaust stacks
    ...both((s) => cyl(0.3, 1.25, 'x', 4.0, 0.72, s * 1.0, 28)),
    ...both((s) => box(0.9, 0.035, 0.1, 5.4, 0.5, s * 1.19)),
  ]), m.metal);

  add(merge(both((s) => rbox(0.3, 0.2, 0.36, 0.06, 7.6, 1.33, s * 0.79))), m.lamp, false);
  add(merge([
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((z) => rbox(0.1, 0.05, 0.13, 0.02, 4.55, 3.93, z)),
    ...both((s) => box(0.12, 0.05, 0.03, 6.35, 1.62, s * 1.14)),
  ]), m.amber, false);

  addWheels(g, m, [0.95, 2.28], wheels);
  addWheels(g, m, [6.75], wheels, false);
  return { root, wheels };
}

/* ---------- trailer ---------- */
const FRONT = 0.75, REAR = -15.05, LEN = FRONT - REAR, MID = (FRONT + REAR) / 2;
const FLOOR = 1.16, TOP = 4.1;

function livery(font) {
  const W = 2048, H = 384, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#f0f1ef'; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 64) { g.fillStyle = 'rgba(30,40,45,.13)'; g.fillRect(x, 0, 2, H); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + 2, 0, 2, H); }
  if (font) {
    g.fillStyle = RED; g.font = font; g.textBaseline = 'middle';
    try { g.letterSpacing = '-6px'; } catch { /* older browsers keep default spacing */ }
    g.fillText('Hostler', 150, H * 0.5);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function trailerParts() {
  const body = rbox(LEN, TOP - FLOOR, 2.58, 0.05, MID, (TOP + FLOOR) / 2, 0);
  const dark = merge([
    box(LEN - 0.4, 0.16, 1.0, MID, 1.06, 0),
    ...both((s) => box(0.14, 0.95, 0.14, -2.3, 0.62, s * 0.8)),
    box(0.1, 0.1, 1.6, -2.3, 0.75, 0),
    ...both((s) => box(0.3, 0.04, 0.3, -2.3, 0.14, s * 0.8)),
    box(2.7, 0.22, 1.1, -12.85, 0.85, 0),
    ...both((s) => box(0.03, 0.66, 0.6, -14.55, 0.66, s * 0.97)),
    box(0.1, 0.1, 2.4, -14.98, 0.55, 0),
    ...both((s) => box(0.08, 0.6, 0.08, -14.98, 0.82, s * 0.5)),
  ]);
  const skirt = merge(both((s) => box(7.6, 0.72, 0.03, -6.9, 0.8, s * 1.24)));
  const trim = merge([
    ...both((s) => box(LEN - 0.04, 0.13, 0.03, MID, FLOOR + 0.06, s * 1.295)),
    ...both((s) => box(LEN - 0.04, 0.09, 0.03, MID, TOP - 0.06, s * 1.295)),
    ...[-0.95, -0.32, 0.32, 0.95].map((z) => cyl(0.022, TOP - FLOOR - 0.1, 'y', REAR - 0.03, (TOP + FLOOR) / 2, z, 8)),
    ...[-0.95, -0.32, 0.32, 0.95].map((z) => box(0.03, 0.05, 0.3, REAR - 0.05, 2.05, z + 0.12)),
    box(0.02, TOP - FLOOR - 0.1, 0.03, REAR - 0.012, (TOP + FLOOR) / 2, 0),
  ]);
  const tape = merge([
    tapeStrip(LEN - 0.3, 1.313, MID, FLOOR + 0.06, 1), tapeStrip(LEN - 0.3, 1.313, MID, FLOOR + 0.06, -1),
    rearTape(FLOOR + 0.1, REAR - 0.062), rearTape(0.55, -15.04),
  ]);
  return { body, dark, skirt, trim, tape };
}

export function buildTrailer(m, font) {
  const root = new Group(), wheels = [], p = trailerParts();
  const add = (geo, mat, shadow = true) => { const o = new Mesh(geo, mat); o.castShadow = shadow; o.receiveShadow = shadow; root.add(o); };
  add(p.body, m.white); add(p.dark, m.dark); add(p.skirt, m.white); add(p.trim, m.metal, false); add(p.tape, m.tape, false);
  const skin = new MeshStandardMaterial({ map: livery(font), roughness: 0.4, metalness: 0.08 });
  for (const s of [1, -1]) {
    const pl = new PlaneGeometry(LEN - 0.1, TOP - FLOOR - 0.24);
    if (s < 0) pl.rotateY(Math.PI);
    pl.translate(MID, (TOP + FLOOR) / 2 + 0.02, s * 1.293);
    const o = new Mesh(pl, skin); o.receiveShadow = true; root.add(o);
  }
  add(merge([
    ...both((s) => box(0.03, 0.1, 0.24, REAR - 0.02, 1.02, s * 1.05)),
    ...[-0.2, 0, 0.2].map((z) => box(0.03, 0.05, 0.1, REAR - 0.02, TOP - 0.05, z)),
  ]), m.tail, false);
  add(merge([-14.8, -7, 0.4].flatMap((x) => both((s) => box(0.1, 0.05, 0.02, x, TOP - 0.06, s * 1.315)))), m.amber, false);
  addWheels(root, m, [-12.2, -13.5], wheels);
  return { root, wheels };
}

// Parked trailers are drawn as instances: four draw calls however full the yard is.
export function parkedGeometry() {
  const p = trailerParts();
  const wheel = [-12.2, -13.5].flatMap((x) => both((s) => cyl(WHEEL_R, 0.56, 'z', x, WHEEL_R, s * 0.99, 18)));
  return { body: merge([p.body, p.skirt]), dark: merge([p.dark, ...wheel]), trim: p.trim, tape: p.tape };
}
export { WHEEL_R };
