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
// MTR boards mark the station areas on Salisbury Road; they are
// area markers, not surveyed exit positions.
import * as THREE from 'three';
import { model, modelCenter } from './state.js';

let scene, groundHeight;
export function initProps(deps) {
  ({ scene, groundHeight } = deps);
}

// Reusable sign-face generator: title (big), sub (small), optional
// top bar colour (MTR red / direction blue). Returns a CanvasTexture.
export function makeSignTexture({ title, sub, bar, bg = '#f4f6f8', fg = '#16202b' }) {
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
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// yaw: 0 faces south (+z, toward the harbour/plaza), PI north,
// PI/2 east, -PI/2 west.
const SIGNS = [
  // Ferry pier is southwest (Clock Tower / Harbour City side);
  // the arrow must say so. Back face drops the arrow: the same
  // glyph read from behind would point the wrong way.
  { title: '天星小輪碼頭 ↙', titleBack: '天星小輪碼頭', sub: '往西南 · 尖沙咀海濱', bar: '#14467c', bg: '#14467c', fg: '#ffffff', raw: [234, 452], yaw: Math.PI },
  { title: '海濱觀景點', sub: '星光大道 · Avenue of Stars', bar: '#1f6b3a', raw: [256, 502], yaw: Math.PI },
  { title: '梳士巴利道', sub: 'Salisbury Road', raw: [220, 426], yaw: 0 },
  { title: '廣東道', sub: 'Canton Road', raw: [-258, 190], yaw: Math.PI / 2 },
  { title: '海防道', sub: 'Haiphong Road', raw: [160, 162], yaw: 0 },
  { title: '尖沙咀站', sub: 'Tsim Sha Tsui Station · A 出口', bar: '#c8102e', raw: [14, 426], yaw: 0 },
  { title: '尖東站', sub: 'East Tsim Sha Tsui Station', bar: '#c8102e', raw: [300, 426], yaw: 0 },
  { title: '的士站', sub: 'TAXI STAND', bar: '#c8102e', raw: [180, 426], yaw: 0 },
];

let group = null;
export function createPlaceProps() {
  if (group) { scene.remove(group); group = null; }
  if (!model) return;
  const g = new THREE.Group();
  g.name = 'place-props';
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.07, 3.4, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.5, metalness: 0.6 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, SIGNS.length);
  poles.castShadow = true;
  const boardGeo = new THREE.PlaneGeometry(3.2, 1.6);
  const m4 = new THREE.Matrix4();
  SIGNS.forEach((s, i) => {
    const x = s.raw[0] - modelCenter.x;
    const z = s.raw[1] - modelCenter.z;
    const y = groundHeight(x, z, 50);
    m4.makeTranslation(x, y + 1.7, z);
    poles.setMatrixAt(i, m4);
    // two faces back to back so text is never mirrored; a sign may
    // carry a different back title (direction arrows are one-way)
    for (const flip of [0, Math.PI]) {
      const tex = makeSignTexture(flip && s.titleBack ? { ...s, title: s.titleBack } : s);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 });
      const face = new THREE.Mesh(boardGeo, mat);
      face.position.set(x, y + 2.7, z);
      face.rotation.y = s.yaw + flip;
      face.translateZ(0.03);
      face.castShadow = true;
      g.add(face);
    }
  });
  g.add(poles);
  scene.add(g);
  group = g;
}
