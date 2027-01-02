// The van, lived in. Everything hangs off the same hard points as the shells
// in vanshell.js (x = left, y from the ground, z = forward), so it fits the
// modelled van and the procedural one alike. The right-hand side faces the
// water. Loads on the roof and curtains travel with the van; the rest only
// exists where it is parked.
import * as THREE from 'three/webgpu';
import { attribute, fract, length, mix, positionGeometry, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { TIER, hash } from './config.js';
import { Mesher, bar, block, loft } from './geo.js';
import { U } from './uniforms.js';

const RUST = [0.4, 0.1, 0.04], CREAM = [0.56, 0.47, 0.33], WOOD = [0.26, 0.145, 0.07], ALI = [0.4, 0.41, 0.42], IRON = [0.045, 0.045, 0.05], TEAL = [0.05, 0.19, 0.19], MOSS = [0.12, 0.16, 0.07], NAVY = [0.035, 0.055, 0.13], STRAW = [0.48, 0.34, 0.13], HIDE = [0.24, 0.11, 0.05], ROSE = [0.46, 0.15, 0.15], LEAF = [0.06, 0.15, 0.05];
const shade = (c, k) => c.map((v) => v * k);
const tub = (m, x, y, z, r, h, c, n = 12, top = r) => { loft(m, [[x, y + h, z, 0.001, 0.001], [x, y + h, z, top, top], [x, y, z, r, r], [x, y, z, 0.001, 0.001]], c, n, 'y'); };
const roll = (m, x, y, z0, z1, r, c, n = 12) => loft(m, [[x, y, z0, 0.001, 0.001], [x, y, z0, r, r], [x, y, z1, r, r], [x, y, z1, 0.001, 0.001]], c, n, 'z');

// Dials of the camp, 0..1 unless noted.
export const K = { lamp: uniform(0).setName('uCabinLamp'), hung: uniform(0).setName('uHung'), steam: uniform(0).setName('uSteam'), fire: uniform(0).setName('uFire'), bulbs: uniform(0).setName('uBulbs'), stand: uniform(0).setName('uFloorLamp'), hold: uniform(1).setName('uHold'), paint: uniform(0).setName('uRedLine'), home: uniform(0).setName('uBell') };

export function roofLoad() {
  const m = new Mesher();
  for (const s of [1, -1]) { bar(m, [s * 0.7, 2.13, -2.0], [s * 0.7, 2.13, 0.82], 0.035, IRON); for (const z of [-1.9, -0.6, 0.7]) block(m, s * 0.7, 2.085, z, 0.05, 0.08, 0.06, IRON); }
  for (let z = -1.9; z < 0.8; z += 0.44) bar(m, [-0.7, 2.14, z], [0.7, 2.14, z], 0.028, IRON);
  block(m, 0.33, 2.28, -1.42, 0.66, 0.24, 0.92, HIDE); block(m, 0.33, 2.28, -1.42, 0.68, 0.03, 0.94, shade(HIDE, 0.5)); for (const z of [-1.7, -1.14]) block(m, 0.33, 2.283, z, 0.69, 0.255, 0.05, STRAW);
  block(m, 0.3, 2.49, -1.5, 0.52, 0.17, 0.66, TEAL); block(m, 0.3, 2.49, -1.5, 0.535, 0.022, 0.675, shade(TEAL, 0.45)); block(m, -0.03, 2.5, -1.5, 0.03, 0.04, 0.16, IRON);
  roll(m, -0.4, 2.3, -1.98, -0.5, 0.145, MOSS, 12); roll(m, -0.4, 2.3, -1.99, -1.97, 0.1, shade(MOSS, 0.5), 10); for (const z of [-1.65, -0.85]) roll(m, -0.4, 2.3, z, z + 0.05, 0.152, shade(HIDE, 0.7), 12);
  // Crate: kettle, rope, somebody's basin.
  for (const y of [2.2, 2.3, 2.4]) { for (const s of [1, -1]) { block(m, 0.32, y, -0.42 + s * 0.3, 0.7, 0.06, 0.025, WOOD); block(m, 0.32 + s * 0.34, y, -0.42, 0.025, 0.06, 0.6, WOOD); } }
  block(m, 0.32, 2.17, -0.42, 0.68, 0.02, 0.58, shade(WOOD, 0.6)); tub(m, 0.44, 2.2, -0.5, 0.17, 0.24, ROSE, 12, 0.2); tub(m, 0.14, 2.2, -0.34, 0.1, 0.2, ALI, 10, 0.07);
  block(m, -0.42, 2.32, 0.1, 0.17, 0.34, 0.3, RUST); block(m, -0.42, 2.51, 0.02, 0.04, 0.05, 0.1, IRON);                       // jerry can
  for (const [x, c] of [[0.05, 0.9], [0.14, 0.6]]) bar(m, [x, 2.2, 0.05], [x, 2.2, 0.8], 0.03, shade(ALI, c));           // fishing rods, in bits
  roll(m, 0.42, 2.25, 0.02, 0.72, 0.08, STRAW, 10);                                                                         // beach mat
  for (const z of [-1.55, -0.75]) { bar(m, [-0.72, 2.15, z], [-0.4, 2.47, z], 0.016, IRON); bar(m, [-0.4, 2.47, z], [0.05, 2.18, z], 0.016, IRON); }
  return m;
}

// Pleated, half drawn, leaning in with the glass. uv.x runs across a pleat.
export function curtains() {
  const m = new Mesher(), lean = (y) => 0.825 - (y - 1.14) * 0.145;
  const drape = (s, z0, z1, c, y0 = 1.15, y1 = 1.79) => {
    const n = Math.max(3, Math.round(Math.abs(z1 - z0) / 0.045)), at = (i, y) => [s * (lean(y) - 0.022 + (i % 2) * 0.026), y, z0 + (z1 - z0) * i / n];
    for (let i = 0; i < n; i++) { const q = [at(i, y0), at(i + 1, y0), at(i + 1, y1), at(i, y1)]; m.quad(...(s * (z1 - z0) < 0 ? q : q.reverse()), i % 6 < 2 ? shade(c, 0.72) : c); }
  };
  for (const s of [1, -1]) {
    const c = [0.5, 0.3, 0.13];
    drape(s, -0.94, -0.68, c); drape(s, 0.08, -0.16, c); drape(s, -2.05, -1.82, c); drape(s, -1.07, -1.36, c);
    bar(m, [s * 0.715, 1.8, -2.06], [s * 0.715, 1.8, 0.1], 0.02, STRAW);
  }
  const back = (x0, x1) => { const n = 7; for (let i = 0; i < n; i++) { const X = (k) => x0 + (x1 - x0) * k / n, z = (k) => -2.1 + (k % 2) * 0.03; m.quad([X(i + 1), 1.23, z(i + 1)], [X(i), 1.23, z(i)], [X(i), 1.78, z(i) + 0.05], [X(i + 1), 1.78, z(i + 1) + 0.05], i % 3 ? [0.5, 0.3, 0.13] : [0.36, 0.21, 0.09]); } };
  back(-0.66, -0.28); back(0.3, 0.66);
  return m;
}

// Things that are out as soon as the van has stopped: boxes, a mat, slippers.
export function groundKit() {
  const m = new Mesher();
  for (let i = 0; i < 9; i++) block(m, -1.98, 0.012, -1.9 + i * 0.33, 1.9, 0.012, 0.33, i % 3 === 1 ? RUST : i % 3 ? shade(CREAM, 0.7) : TEAL, 'd');
  block(m, -2.05, 0.2, -2.72, 0.42, 0.36, 0.6, [0.07, 0.2, 0.3]); block(m, -2.05, 0.41, -2.72, 0.44, 0.06, 0.62, shade(CREAM, 1.1)); // cool box
  for (const [z, a] of [[0.36, 0.05], [0.52, -0.03]]) block(m, -1.12 + a, 0.035, z, 0.25, 0.035, 0.095, ROSE, 'd');       // slippers by the door
  tub(m, -1.1, 0, -1.75, 0.13, 0.2, [0.34, 0.13, 0.07], 10, 0.16); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.12 + hash(i, 301) * 0.14; bar(m, [-1.1, 0.18, -1.75], [-1.1 + Math.cos(a) * r, 0.46 + hash(i, 302) * 0.26, -1.75 + Math.sin(a) * r], 0.035, LEAF); }
  block(m, -1.02, 0.17, -1.2, 0.26, 0.34, 0.26, [0.18, 0.3, 0.36]); tub(m, -1.02, 0.34, -1.2, 0.05, 0.05, NAVY, 8);          // water
  for (const z of [1.25, -1.25]) { block(m, -0.9, 0.07, z + 0.4, 0.24, 0.14, 0.14, STRAW); }                                  // chocks: it is staying
  tub(m, -1.5, 0, -4.42, 0.24, 0.3, STRAW, 12, 0.3); block(m, -1.5, 0.3, -4.42, 0.36, 0.1, 0.34, [0.42, 0.42, 0.44]);        // washing basket
  const px = -1.35, pz = -5.75; bar(m, [px, 0, pz], [px, 2.2, pz], 0.05, WOOD); bar(m, [px - 0.4, 2.1, pz], [px + 0.4, 2.1, pz], 0.035, WOOD); tub(m, px, 0, pz, 0.19, 0.14, [0.2, 0.2, 0.19], 10, 0.15);
  return m;
}
export const LINE = { a: [-0.82, 1.98, -2.25], b: [-1.35, 2.1, -5.75] };

// Folds flat on its own floor: the group is scaled in y.
export function tableKit() {
  const m = new Mesher(), x = -2.05, z = -0.6, h = 0.66, W = 0.27, L = 0.48;
  for (let i = 0; i < 6; i++) block(m, x - W + (i + 0.5) * W / 3, h, z, W / 3 - 0.008, 0.022, L * 2, i % 2 ? shade(WOOD, 1.35) : shade(WOOD, 1.2));
  for (const s of [1, -1]) { bar(m, [x - W + 0.03, 0, z + s * 0.4], [x + W - 0.03, h - 0.02, z + s * 0.4], 0.022, ALI); bar(m, [x + W - 0.03, 0, z + s * 0.4], [x - W + 0.03, h - 0.02, z + s * 0.4], 0.022, ALI); }
  bar(m, [x, h / 2, z - 0.4], [x, h / 2, z + 0.4], 0.018, ALI);
  const T = h + 0.012;
  block(m, x + 0.04, T + 0.045, z - 0.24, 0.27, 0.07, 0.34, [0.1, 0.22, 0.2]); tub(m, x + 0.04, T + 0.08, z - 0.2, 0.075, 0.018, IRON, 10); block(m, x - 0.1, T + 0.05, z - 0.24, 0.012, 0.03, 0.05, CREAM); // stove
  tub(m, x + 0.04, T + 0.1, z - 0.2, 0.105, 0.11, ALI, 14, 0.115); for (const s of [1, -1]) block(m, x + 0.04 + s * 0.135, T + 0.17, z - 0.2, 0.05, 0.018, 0.035, IRON);  // pot
  for (const [dx, dz] of [[-0.12, 0.05], [0.13, 0.16]]) tub(m, x + dx, T, z + dz, 0.038, 0.055, CREAM, 12, 0.07);         // bowls
  tub(m, x - 0.15, T, z + 0.27, 0.036, 0.085, TEAL, 10); block(m, x + 0.16, T + 0.06, z + 0.37, 0.09, 0.12, 0.2, HIDE); bar(m, [x + 0.16, T + 0.12, z + 0.29], [x + 0.28, T + 0.42, z + 0.24], 0.006, ALI); // mug, radio
  block(m, x - 0.12, T + 0.012, z - 0.38, 0.13, 0.022, 0.18, NAVY); block(m, x - 0.11, T + 0.032, z - 0.37, 0.12, 0.016, 0.17, RUST);                                    // books
  tub(m, x - 0.02, T, z + 0.4, 0.05, 0.03, IRON, 10); tub(m, x - 0.02, T + 0.16, z + 0.4, 0.055, 0.035, IRON, 10, 0.02); for (const a of [0, 2.1, 4.2]) bar(m, [x - 0.02 + Math.cos(a) * 0.045, T + 0.03, z + 0.4 + Math.sin(a) * 0.045], [x - 0.02 + Math.cos(a) * 0.045, T + 0.17, z + 0.4 + Math.sin(a) * 0.045], 0.008, IRON); // lantern
  for (const [cz, c] of [[CHAIR[1], MOSS], [-2.0, RUST]]) { // two camp chairs, looking out
    const q = (X, Y, Z) => [x - 0.05 + X, Y, cz + Z];
    for (const s of [1, -1]) { bar(m, q(-0.24, 0, s * 0.27), q(0.2, 0.46, s * 0.27), 0.022, ALI); bar(m, q(0.24, 0, s * 0.27), q(-0.22, 0.44, s * 0.27), 0.022, ALI); bar(m, q(0.18, 0.42, s * 0.27), q(0.3, 0.92, s * 0.25), 0.022, ALI); bar(m, q(-0.2, 0.62, s * 0.29), q(0.24, 0.64, s * 0.29), 0.035, WOOD); }
    const sheet = (a, b, d, e, col) => { m.quad(a, b, d, e, col); m.quad(b, a, e, d, shade(col, 0.7)); };
    sheet(q(-0.23, 0.43, 0.26), q(-0.23, 0.43, -0.26), q(0.18, 0.4, -0.26), q(0.18, 0.4, 0.26), c); sheet(q(0.17, 0.42, 0.25), q(0.17, 0.42, -0.25), q(0.3, 0.92, -0.24), q(0.3, 0.92, 0.24), shade(c, 1.15));
  }
  return m;
}
export const POT = [-2.01, 0.9, -0.8], LANTERN = [-2.07, 0.77, -0.2], CHAIR = [-2.1, 0.3];

// Canvas on a roller. The group is scaled in x; poles are scaled in y.
export const AWN = { x: -0.88, y: 2.06, z0: -2.0, z1: 1.15, out: 2.35, drop: 0.12 };
export function awningKit() {
  const cloth = new Mesher(), poles = new Mesher(), bulbs = new Mesher(), n = 11, L = (AWN.z1 - AWN.z0) / n;
  for (let i = 0; i < n; i++) {
    const a = AWN.z0 + i * L, b = a + L, c = i % 2 ? CREAM : RUST, e = -AWN.drop;
    for (let j = 0; j < 4; j++) { const X = (k) => -AWN.out * k / 4, Y = (k) => e * k / 4 - Math.sin(k / 4 * Math.PI) * 0.035; cloth.quad([X(j), Y(j), b], [X(j), Y(j), a], [X(j + 1), Y(j + 1), a], [X(j + 1), Y(j + 1), b], c); cloth.quad([X(j), Y(j) - 0.006, a], [X(j), Y(j) - 0.006, b], [X(j + 1), Y(j + 1) - 0.006, b], [X(j + 1), Y(j + 1) - 0.006, a], shade(c, 0.9)); }
    const m = (a + b) / 2, hem = (z, d) => [-AWN.out, e - d, z]; for (const flip of [0, 1]) { const q = [hem(a, 0), hem(b, 0), hem(b, 0.07), hem(a, 0.07)], t = [hem(a, 0.07), hem(b, 0.07), hem(m, 0.13), hem(m, 0.13)]; cloth.quad(...(flip ? q.reverse() : q), c); cloth.quad(...(flip ? [t[1], t[0], t[2], t[3]] : t), c); }
  }
  for (const z of [AWN.z0 + 0.06, AWN.z1 - 0.06]) { bar(poles, [0, 0, z], [0, 1, z], 0.03, ALI); block(poles, 0, 0.005, z, 0.16, 0.01, 0.16, IRON); }
  for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12; block(bulbs, -AWN.out + 0.05, -AWN.drop - 0.05 - Math.abs(Math.sin(t * Math.PI * 3)) * 0.06, AWN.z0 + t * (AWN.z1 - AWN.z0), 0.04, 0.055, 0.04, [1, 0.52, 0.17]); }
  return { cloth, poles, bulbs };
}
export function casing() { const m = new Mesher(); roll(m, AWN.x - 0.05, AWN.y + 0.01, AWN.z0 - 0.04, AWN.z1 + 0.04, 0.062, CREAM, 10); bar(m, [AWN.x - 0.08, AWN.y, AWN.z0 - 0.06], [AWN.x - 0.2, AWN.y - 0.42, AWN.z0 - 0.1], 0.018, ALI); return m; }

// Shirts, a towel, one pair of socks. uv.y is how far below the line.
export function washing() {
  const m = new Mesher(), at = (t) => LINE.a.map((v, k) => v + (LINE.b[k] - v) * t - (k === 1 ? Math.sin(t * Math.PI) * 0.1 : 0)), dir = [LINE.b[0] - LINE.a[0], LINE.b[2] - LINE.a[2]], len = Math.hypot(...dir), ux = dir[0] / len, uz = dir[1] / len;
  for (let i = 0; i < 8; i++) bar(m, at(i / 8), at((i + 1) / 8), 0.012, [0.3, 0.3, 0.28]);
  const fixed = m.p.length / 3, idx = new Array(fixed).fill(-1);
  const cut = (n, t, shape, c) => { // shape: [x0, x1, y0, y1] rectangles in metres under the line
    const o = at(t), start = m.p.length / 3;
    for (const [x0, x1, y0, y1, k = 1] of shape) for (let a = 0; a < 3; a++) for (let b = 0; b < 5; b++) {
      const X = (v) => x0 + (x1 - x0) * v / 3, Y = (v) => y0 + (y1 - y0) * v / 5, P = (u, v) => [o[0] + ux * X(u), o[1] - 0.015 - Y(v), o[2] + uz * X(u)], T = [[X(a), Y(b + 1)], [X(a + 1), Y(b + 1)], [X(a + 1), Y(b)], [X(a), Y(b)]], col = shade(c, k * (0.9 + 0.2 * ((a + b) % 2)));
      m.quad(P(a, b + 1), P(a + 1, b + 1), P(a + 1, b), P(a, b), col, T);
    }
    for (let i = start; i < m.p.length / 3; i++) idx[i] = n;
  };
  const shirt = (w) => [[-w, w, 0, 0.66], [-w - 0.2, -w, 0.02, 0.24, 0.9], [w, w + 0.2, 0.02, 0.24, 0.9]];
  cut(0, 0.16, shirt(0.24), [0.55, 0.52, 0.46]); cut(1, 0.38, [[-0.26, 0.26, 0, 0.86], [-0.26, 0.26, 0.68, 0.74, 0.4]], [0.5, 0.2, 0.14]); cut(2, 0.58, shirt(0.22), [0.1, 0.2, 0.3]); cut(3, 0.75, [[-0.13, -0.03, 0, 0.34], [0.05, 0.15, 0, 0.36]], [0.5, 0.46, 0.38]); cut(4, 0.88, shirt(0.15), [0.52, 0.34, 0.12]);
  const g = m.build(); g.setAttribute('aPiece', new THREE.Float32BufferAttribute(idx, 1));
  return g;
}

export function camperMaterials(noise) {
  const M = {}, paint = attribute('color', 'vec3');
  // Cloth, wood, tin: one material, no gloss worth mentioning.
  M.kit = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  M.kit.colorNode = vec3(texture(noise, uv().mul(0.7)).g.mul(0.35).add(0.82));
  M.van = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.08 });
  M.van.emissiveNode = paint.mul(U.sky.mul(0.4).add(vec3(0.2, 0.11, 0.09).mul(U.parked.mul(-0.8).add(1)))); // red at night too, by its own tail lamps
  // Light comes through the curtains from behind.
  M.drape = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  M.drape.emissiveNode = paint.mul(vec3(1.5, 0.82, 0.36)).mul(K.lamp).mul(0.85);
  M.sail = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  M.sail.emissiveNode = paint.mul(vec3(1.3, 0.7, 0.3)).mul(K.bulbs).mul(0.06);
  // Washing appears piece by piece and never hangs quite still.
  M.cloth = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  const piece = attribute('aPiece', 'float'), out = step(piece.add(0.5), K.hung), low = uv().y, wave = sin(U.time.mul(1.25).add(piece.mul(1.9)).add(low.mul(2.2))).mul(0.085).add(sin(U.time.mul(2.7).add(piece)).mul(0.02)).mul(low).mul(step(0, piece));
  M.cloth.positionNode = mix(vec3(LINE.b[0], 0.3, LINE.b[2] + 1.3), positionGeometry.add(vec3(wave, 0, wave.mul(0.25))), out);
  M.bulb = new THREE.MeshBasicNodeMaterial(); M.bulb.colorNode = paint.mul(K.bulbs).mul(3).add(paint.mul(0.05));
  return M;
}

// Steam: a few soft quads that climb, widen and come apart. Lit by the pan's
// own flame from below and the lantern beside it.
export function makeSteam(noise, right) {
  const n = TIER.name === 'lite' ? 7 : 12, plane = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('uv', plane.attributes.uv); g.instanceCount = n;
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? hash(i, 311) : (i / 2) / n)), 2));
  const s = attribute('aSeed', 'vec2'), t = fract(U.time.mul(0.21).add(s.x)), size = t.mul(0.34).add(0.09), drift = sin(t.mul(5).add(s.y.mul(6.28))).mul(0.05).add(t.mul(t).mul(0.16));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  m.positionNode = right.mul(positionGeometry.x.mul(size).add(drift)).add(vec3(0, positionGeometry.y.mul(size.mul(1.5)).add(t.mul(0.95)), 0));
  const q = uv().sub(0.5), puff = texture(noise, uv().mul(0.16).add(vec2(s.y, s.x.add(U.time.mul(0.02))))).r;
  m.colorNode = mix(vec3(1, 0.62, 0.32), vec3(0.62, 0.6, 0.66), smoothstep(0, 0.7, t)).mul(smoothstep(0.5, 0.05, length(q))).mul(smoothstep(0.25, 0.85, puff)).mul(smoothstep(0, 0.12, t)).mul(smoothstep(1, 0.45, t)).mul(K.steam).mul(0.34);
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5;
  return o;
}
