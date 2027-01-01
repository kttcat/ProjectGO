// Place-identity props, pack 1: procedural signboards so a stranger
// reads "this is Tsim Sha Tsui" at first glance. Zero external
// assets: every board face is a canvas texture drawn at load.
//
// Positions are raw-frame coords (same frame as SPAWN_RAW / pier
// deck: scene = raw - modelCenter), picked from the baked road grid
// (roads.json coverage) and existing code anchors, not invented:
// - Salisbury Road band raw z 375-420, signs on its south edge
// - Canton Road raw x -266 (nav-HUD area check), road cells z~200
// - Haiphong Road band raw z 130-140, sign on its south edge
// - pier centreline raw x 270 (pier deck), spawn raw (220, 465)
// Station boards removed 2026-12-16 (uyu: no meaning on the road
// surface; real-time train board in the menu stays).
import * as THREE from 'three';
import { tilesActive } from './engine.js';
import { model, modelCenter } from './state.js';
import { Baker, BAKER_ENABLED } from './baker.js';
import { disposeGroup } from './dispose.js';

let scene, groundHeight;
export function initProps(deps) {
  ({ scene, groundHeight } = deps);
}

// Reusable sign-face generator: title (big), sub (small), optional
// top bar colour (taxi red / direction blue). Returns a CanvasTexture.
export function makeSignCanvas({ title, sub, bar, bg = '#f4f6f8', fg = '#16202b' }) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 256);
  if (bar) { x.fillStyle = bar; x.fillRect(0, 0, 512, 44); }
  x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(6, 6, 500, 244);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '700 84px "Noto Sans TC", "PingFang TC", sans-serif';
  x.fillText(title, 256, bar ? 128 : 104, 480);
  if (sub) {
    x.font = '500 44px "Noto Sans TC", "PingFang TC", sans-serif';
    x.fillText(sub, 256, bar ? 200 : 188, 480);
  }
  return c;
}

export function makeSignTexture(opts) {
  const t = new THREE.CanvasTexture(makeSignCanvas(opts));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// yaw: 0 faces south (+z, toward the harbour/plaza), PI north,
// PI/2 east, -PI/2 west.
let SIGNS = [
  // Ferry pier is southwest (Clock Tower / Harbour City side);
  // the arrow must say so. Back face drops the arrow: the same
  // glyph read from behind would point the wrong way.
  { title: '天星小輪碼頭 ↙', titleBack: '天星小輪碼頭', sub: '往西南 · 尖沙咀海濱', bar: '#14467c', bg: '#14467c', fg: '#ffffff', raw: [234, 452], yaw: Math.PI },
  { title: '海濱觀景點', sub: '星光大道 · Avenue of Stars', bar: '#1f6b3a', raw: [256, 502], yaw: Math.PI },
  { title: '梳士巴利道', sub: 'Salisbury Road', raw: [220, 426], yaw: 0 },
  { title: '廣東道', sub: 'Canton Road', raw: [-258, 190], yaw: Math.PI / 2 },
  { title: '海防道', sub: 'Haiphong Road', raw: [160, 162], yaw: 0 },
  { title: '的士站', sub: 'TAXI STAND', bar: '#c8102e', raw: [180, 426], yaw: 0 },
];

// Ticket B: manifest signs replace the built-in list (same titles,
// positions, yaw). Board colours are engine styling, not manifest
// data, so they carry over by title from the defaults above.
export function applyManifestSigns(m) {
  if (!m || !Array.isArray(m.signs) || !m.signs.length) return;
  const styleByTitle = new Map(SIGNS.map((s) => [s.title, s]));
  SIGNS = m.signs.map((s) => {
    const d = styleByTitle.get(s.title) || {};
    return {
      title: s.title, titleBack: s.titleBack, sub: s.sub,
      bar: d.bar, bg: d.bg, fg: d.fg,
      raw: s.raw, yaw: (s.yawDeg ?? 0) * Math.PI / 180,
    };
  });
}

// ---------- waterfront navigation band (floor-041 wave-tile trial) ----------
// Ground pattern band from the Space Museum plaza spawn to the
// waterfront viewpoint, so guidance lives in the world, not only in
// the HUD arrow (which stays). Route anchors are existing verified
// points, not invented: spawn raw (220,465), viewpoint sign/check-in
// raw (256,502), pier deck gap start raw (270,520). Spec, fixed:
// band width 0.9m, one pattern tile every 2m, opacity 0.72
// (conservative against the real cityscape: paving inlay, not a
// billboard on the ground),
// y = ground + 0.035m (anti z-fight), subdivided every 2m so the
// ribbon follows groundHeight. Hong Kong harbour motif drawn from
// scratch (teal band, cream wave arcs, gold chevron pointing along
// the route) — not the SAO tile artwork.
const NAV_ROUTE_RAW = [[220, 465], [256, 502], [270, 522]];
const NAV_WIDTH = 0.9, NAV_TILE_M = 2, NAV_OPACITY = 0.72, NAV_Y_OFF = 0.035;

function makeNavBandTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#0f5e63'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#c9a227';
  x.fillRect(0, 0, 10, 256); x.fillRect(246, 0, 10, 256);
  // cream wave arcs (harbour water), two rows per tile
  x.strokeStyle = '#f2ead8'; x.lineWidth = 9; x.lineCap = 'round';
  for (const cy of [70, 150]) {
    for (let i = 0; i < 3; i++) {
      x.beginPath();
      x.arc(48 + i * 80, cy, 30, Math.PI * 1.08, Math.PI * 1.92);
      x.stroke();
    }
  }
  // gold chevron pointing along +v (route direction)
  x.strokeStyle = '#e8c766'; x.lineWidth = 16; x.lineJoin = 'round';
  x.beginPath();
  x.moveTo(78, 238); x.lineTo(128, 196); x.lineTo(178, 238);
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function createNavBand() {
  const pts = [];
  for (let s = 0; s < NAV_ROUTE_RAW.length - 1; s++) {
    const [ax, az] = NAV_ROUTE_RAW[s];
    const [bx, bz] = NAV_ROUTE_RAW[s + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.round(len / NAV_TILE_M));
    for (let i = s === 0 ? 0 : 1; i <= steps; i++) {
      pts.push([ax + (bx - ax) * i / steps, az + (bz - az) * i / steps]);
    }
  }
  const pos = [], uv = [], idx = [];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  pts.forEach(([rx, rz], i) => {
    const [px, pz] = pts[Math.max(0, i - 1)];
    const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
    let dx = nx - px, dz = nz - pz;
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const cx = rx - modelCenter.x, cz = rz - modelCenter.z;
    const y = groundHeight(cx, cz, 50) + NAV_Y_OFF;
    const hw = NAV_WIDTH / 2;
    pos.push(cx - dz * hw, y, cz + dx * hw, cx + dz * hw, y, cz - dx * hw);
    uv.push(0, cum[i] / NAV_TILE_M, 1, cum[i] / NAV_TILE_M);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: makeNavBandTexture(), transparent: true, opacity: NAV_OPACITY,
    roughness: 0.85, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'nav-band';
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

let group = null;
export function createPlaceProps() {
  if (group) { scene.remove(group); disposeGroup(group); group = null; } // sign textures + pole InstancedMesh
  if (!model) return;
  const g = new THREE.Group();
  g.name = 'place-props';
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.07, 3.4, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.5, metalness: 0.6 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, SIGNS.length);
  poles.castShadow = true;
  const boardGeo = new THREE.PlaneGeometry(3.2, 1.6);
  const m4 = new THREE.Matrix4();
  // Baker block 1 coverage, block-cell granularity: signs in the
  // spawn-plaza / Salisbury Road block (raw x 160..310, z 420..515)
  // bake both faces into per-60m-cell atlas panel batches (frustum
  // culling per cell); signs outside keep per-face meshes. Poles are
  // already one InstancedMesh.
  const baker = BAKER_ENABLED ? new Baker() : null;
  const inBlock = (s) => s.raw[0] >= 160 && s.raw[0] <= 310 && s.raw[1] >= 420 && s.raw[1] <= 515;
  SIGNS.forEach((s, i) => {
    const x = s.raw[0] - modelCenter.x;
    const z = s.raw[1] - modelCenter.z;
    const y = groundHeight(x, z, 50);
    m4.makeTranslation(x, y + 1.7, z);
    poles.setMatrixAt(i, m4);
    // two faces back to back so text is never mirrored; a sign may
    // carry a different back title (direction arrows are one-way)
    for (const flip of [0, Math.PI]) {
      const opts = flip && s.titleBack ? { ...s, title: s.titleBack } : s;
      if (baker && inBlock(s)) {
        const yaw = s.yaw + flip;
        const pos = new THREE.Vector3(
          x + Math.sin(yaw) * 0.03, y + 2.7, z + Math.cos(yaw) * 0.03);
        const mat4 = new THREE.Matrix4().compose(pos,
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
          new THREE.Vector3(1, 1, 1));
        baker.addPanel(3.2, 1.6, mat4, makeSignCanvas(opts));
      } else {
        const mat = new THREE.MeshStandardMaterial({ map: makeSignTexture(opts), roughness: 0.65 });
        const face = new THREE.Mesh(boardGeo, mat);
        face.position.set(x, y + 2.7, z);
        face.rotation.y = s.yaw + flip;
        face.translateZ(0.03);
        face.castShadow = true;
        g.add(face);
      }
    }
  });
  if (baker) g.add(baker.build({ panel: { roughness: 0.65 } }));
  g.add(poles);
  if (!tilesActive()) g.add(createNavBand()); // painted wave band: too playful for the realistic city
  scene.add(g);
  group = g;
}
