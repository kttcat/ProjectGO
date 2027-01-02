// 74-crew-figure: the net mender as a 3D figure, the net he comes up in,
// and a plain .glb of him for other tools. The body, bones and poses are
// the ship's own (83), so he is the same person on deck; this file only
// adds clothes and hair. Units are metres, +z is forward, feet at y 0.
import * as THREE from 'three';
import { Build, at, ring } from './82-ship-paint.js';
import { person, pose } from './83-ship-models.js';
import { SIX } from './73-crew-portrait.js';

const hex = (s) => parseInt(s.slice(1), 16), TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
const CREAM = 0xf6e8c8, TEAL = 0x3f8d8c, TWINE = 0xfff3d6, HAIR = 0x4a2b22, CORK = 0xe8793a, WOOD = 0x8a5a35, GLASS = 0x7fd6d2;
const CLOTH = SIX.map((c) => hex(c.color));

// Measured off the sheet, used by the model page, the GLB and the docs.
export const SHEET = { height: 1.44, hair: 1.55, neck: 1.152, shoulder: 1.1, hip: 0.69, knee: 0.35, width: 0.36, heads: 4.6 };

// A clump of hair: a leaf of four sides, bent once, pale at the tip (`pale` of it).
export function tuft(b, from, mid, to, w, flat = 0.5, color = HAIR, pale = 1) {
  const A = new THREE.Vector3(...from), M = new THREE.Vector3(...mid), C = new THREE.Vector3(...to), p = (t) => A.clone().multiplyScalar((1 - t) ** 2).addScaledVector(M, 2 * t * (1 - t)).addScaledVector(C, t * t);
  const len = A.distanceTo(C) + 0.01, rings = [0, 0.35, 0.72, 1].map((t, i) => { const c = p(t), d = p(Math.min(1, t + 0.05)).sub(p(Math.max(0, t - 0.05))).normalize(), out = new THREE.Vector3(c.x, (c.y - A.y) * 0.4 + 0.02, c.z + 0.02).normalize(), side = new THREE.Vector3().crossVectors(d, out).normalize(), up = new THREE.Vector3().crossVectors(side, d).normalize(), s = w * [0.8, 1.15, 0.8, 0.06][i];
    return [[1, 0], [0, -flat], [-1, 0], [0, flat]].map(([x, y]) => c.clone().addScaledVector(side, x * s).addScaledVector(up, y * s).toArray()); });
  b.loft(rings, color, { cap0: true, cap1: true, lo: 0.95, hi: 1.05, tint: 0.1, ink: 0.7, gloss: 0.15, paint: (x, y, z) => { const t = Math.min(1, Math.hypot(x - A.x, y - A.y, z - A.z) / len), k = Math.max(0, t - 0.25) * 1.25 * pale; return [1 + k * 1.35, 1 + k * 1.15, 1 + k * 0.5]; } });
}

// skin: 'oil' the yellow oilskin he works in, 'six' the patched coat.
export function netDress(skin = 'oil', sewn = true) {
  const six = skin === 'six';
  return { look: { style: 'none', hair: HAIR, coat: six ? 0xe3d3ba : 0xe8b03a, top: six ? 0xe3d3ba : 0xe8b03a, low: 0x54736e }, sew({ b, on, oval, r, y, W, D, k, Y, up, lo }) {
    // The coat's surface, so cloth can lie on it. a: 0 is the front.
    const hang = [[y.hip - 0.25, 1.22, 1.35, 1.45], [y.hip - 0.02, 0.98, 1.12, 1.15], [y.hip + 0.14, 0.94, 1.1, 1.06], [y.arm - 0.04, 0.99, 1.08, 1.03]];
    const skinAt = (a, yy, out) => { let i = 0; while (i < 2 && yy > hang[i + 1][0]) i++; const p = hang[i], q = hang[i + 1], t = (yy - p[0]) / (q[0] - p[0]), s = Math.sin(a), c = Math.cos(a), w = lerp(p[1], q[1], t) * W + out, f = lerp(p[2], q[2], t) * D + out, g = lerp(p[3], q[3], t) * D + out; return [Math.sign(s) * Math.abs(s) ** 0.75 * w, yy, c > 0 ? c * f : c * g]; };
    const patch = (a0, a1, y0, y1, color, out = 0.007, opt = {}) => b.loft([0, 0.5, 1].map((v) => [0, 0.34, 0.67, 1].map((u) => skinAt(lerp(a0, a1, u), lerp(y0, y1, v), out))), color, { closed: false, ink: 0.5, lo: 0.94, hi: 1.06, tint: 0.05, ...opt });
    on(1);
    // shirt front with stripes, then the toggles
    patch(-0.36, 0.36, y.hip - 0.2, y.arm - 0.01, CREAM, 0.006, { lo: 0.95, ink: 0.7 }); for (let i = 0; i < 6; i++) patch(-0.3, 0.3, y.hip - 0.16 + i * 0.07, y.hip - 0.135 + i * 0.07, six ? 0x8fb0d8 : 0x58a79f, 0.01, { ink: 0 });
    for (let i = 0; i < 3; i++) { const p = skinAt(-0.52, y.hip - 0.02 + i * 0.12, 0.014); b.ball(0.019, ...p, six ? 0xecc65a : WOOD, { detail: 0, sz: 0.6, ink: 0.6 }); b.bar(p, skinAt(0.42, p[1] + 0.006, 0.014), 0.005, TWINE, { ink: 0, seg: 4 }); }
    if (six) { // one cloth from each of them, the last from you
      const P = [[0, 0.4, 1.3, y.hip + 0.1, y.hip + 0.29], [1, -1.35, -0.4, y.hip + 0.0, y.hip + 0.16], [2, 0.38, 1.1, y.hip - 0.235, y.hip - 0.05], [3, -1.15, -0.38, y.hip - 0.24, y.hip - 0.05], [4, 1.35, 2.3, y.hip - 0.14, y.hip + 0.12], [1, 2.7, 3.7, y.hip - 0.24, y.hip - 0.04], [3, 2.5, 3.5, y.hip + 0.04, y.hip + 0.27], [0, -2.5, -1.55, y.hip - 0.2, y.hip + 0.04], ...(sewn ? [[5, -1.3, -0.45, y.hip + 0.19, y.hip + 0.33]] : [])];
      for (const [c, a0, a1, y0, y1] of P) { patch(a0, a1, y0, y1, CLOTH[c]); for (let i = 0; i < 5; i++) for (const e of [0, 1]) { const p = skinAt(lerp(a0, a1, (i + 0.5) / 5), e ? y1 : y0, 0.011); b.box(0.006, 0.026, 0.006, ...p, 0x6b4258, { ink: 0, ry: lerp(a0, a1, (i + 0.5) / 5) }); } }
    }
    // the wide collar
    const col = six ? 0xefa2b2 : TEAL, flap = (w, f, h, dip) => ring(12, (a) => { const s = Math.sin(a), c = Math.cos(a); return [Math.sign(s) * Math.abs(s) ** 0.8 * W * w, h - dip * Math.max(0, c) ** 3, c * D * f]; });
    b.loft([flap(0.98, 1.3, y.arm + 0.005, 0.085), flap(1, 1.34, y.arm + 0.02, 0.08), flap(0.7, 1.0, y.arm + 0.066, 0.05), flap(0.42, 0.78, y.neck + 0.03, 0.06)], col, { lo: 0.82, hi: 1.12 });
    // The net he is mending, worn like a cape so both hands are free.
    const N = 16, knot = (i, j) => { const a = (i + j * 0.5) / N * TAU, c = Math.cos(a), s = Math.sin(a), w = [0.99, 1.24, 1.38, 1.46][j], h = y.arm + [0.028, -0.035, -0.105, -0.17][j] - (c > 0 ? 0.028 * j * c : 0) - 0.02 * Math.abs(s) * (j === 3 ? 1 : 0); return [s * W * w, h, c * D * (w * 1.24 + 0.12)]; };
    for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) { const p = knot(i, j); b.bar(p, knot(i, j + 1), 0.0042, TWINE, { seg: 3, ink: 0, lo: 1 }); b.bar(p, knot(i - 1, j + 1), 0.0042, TWINE, { seg: 3, ink: 0, lo: 1 }); }
    for (let i = 0; i < N; i++) { b.bar(knot(i, 0), knot(i + 1, 0), 0.008, TWINE, { seg: 4, ink: 0.5, lo: 1 }); if (i % 2 === 0) b.ball(0.0085, ...knot(i, 1), TWINE, { detail: 0, ink: 0 }); } for (const i of [-2, 0, 2, 7]) { const p = knot(i, 3); b.ball(0.024, ...p, CORK, { detail: 1, sx: 1.25, sz: 0.85, ink: 0.7 }); }
    // the glass float in its sling: the small light he carries
    const g = [0, y.arm - 0.135, D * 1.72]; b.ball(0.05, ...g, GLASS, { detail: 2, glow: 1, gloss: 0.8, ink: 0.9, lo: 0.85, hi: 1.15 }); for (const q of [0, 1.05, 2.1]) b.add(new THREE.TorusGeometry(0.0515, 0.0035, 3, 14), at(...g, 0, q, 0), TWINE, { ink: 0 }); b.add(new THREE.TorusGeometry(0.0515, 0.0035, 3, 14).rotateX(Math.PI / 2), at(...g), TWINE, { ink: 0 }); for (const s of [1, -1]) b.bar([g[0], g[1] + 0.05, g[2]], [s * W * 0.42, y.arm + 0.02, D * 1.2], 0.005, TWINE, { seg: 4, ink: 0.4 });
    // five lines on the left wrist, one for each of the others; the needle in the right
    const e = W + 0.05, yw = y.arm - up - lo; on(4); [0, 1, 3, 4, 5].forEach((c, i) => { b.add(new THREE.TorusGeometry(0.039, 0.0062, 4, 10).rotateX(Math.PI / 2), at(e, yw + 0.008 + i * 0.0125, 0), CLOTH[c], { ink: 0.35 }); const q = [[e - 0.012 + i * 0.006, yw - 0.085, 0.02], [e - 0.04 + i * 0.022, yw - 0.16, 0.0 - 0.01 * i], [e - 0.06 + i * 0.034, yw - 0.15, -0.09 - 0.012 * i], [e - 0.066 + i * 0.038, yw - 0.07, -0.16 - 0.02 * (i % 3)]]; for (let j = 0; j < 3; j++) b.bar(q[j], q[j + 1], 0.0055, CLOTH[c], { ink: 0.3, seg: 4 }); });
    on(6).loft([[-0.11, 0.006, 0.004], [-0.06, 0.016, 0.006], [0.08, 0.015, 0.006], [0.17, 0.002, 0.002]].map(([z, w, h]) => [[-e - w, yw - 0.06, z], [-e, yw - 0.06 + h, z], [-e + w, yw - 0.06, z], [-e, yw - 0.06 - h, z]]), WOOD, { cap0: true, cap1: true, ink: 0.7 }); b.loft([0, 0.02].map((q) => ring(7, (a) => [-e + Math.sin(a) * 0.056, yw + 0.09 + q, Math.cos(a) * 0.056])), col, { ink: 0.5 }); on(4).loft([0, 0.02].map((q) => ring(7, (a) => [e + Math.sin(a) * 0.056, yw + 0.09 + q, Math.cos(a) * 0.056])), col, { ink: 0.5 });
    for (const [s, i] of [[1, 8], [-1, 10]]) { const x = s * W * 0.42; on(i).loft([0.185, 0.235].map((h) => ring(7, (a) => [x + Math.sin(a) * 0.068, h, Math.cos(a) * 0.068])), 0x6f928a, { cap0: true, cap1: true, lo: 0.9 }); for (let q = 0; q < 4; q++) b.ball(0.015 - q * 0.0015, x - s * 0.034 + s * q * 0.024, 0.016, 0.142 - q * 0.007, 0xe0a87c, { detail: 0, ink: 0.5 }); }
    // slept on one side, been in salt water, never met a comb
    on(2); const P = (x, yy, z) => [x * k, Y + yy * k, z * k], T = (a, m, c, w, f) => tuft(b, P(...a), P(...m), P(...c), w * k, f);
    for (const [x, dx, len] of [[-0.078, -0.034, 0.1], [-0.05, -0.016, 0.084], [-0.02, -0.01, 0.078], [0.012, 0.004, 0.066], [0.042, 0.014, 0.082], [0.072, 0.032, 0.092]]) T([x * 0.45, 0.285, 0.035], [x * 1.05, 0.27, 0.13], [x + dx * 0.55, 0.285 - len, 0.114 - Math.abs(x) * 0.34], 0.021);
    for (const s of [1, -1]) { T([s * 0.06, 0.26, 0.03], [s * 0.126, 0.2, 0.05], [s * 0.108, 0.07, 0.03], 0.026); T([s * 0.06, 0.26, -0.03], [s * 0.14, 0.2, -0.04], [s * 0.12, 0.045, -0.05], 0.034); T([s * 0.03, 0.27, -0.07], [s * 0.09, 0.2, -0.15], [s * 0.062, 0.02, -0.108], 0.036); } T([0, 0.27, -0.08], [0, 0.18, -0.175], [0.006, 0.0, -0.11], 0.04);
    for (const [a, m, c, w] of [[[0.03, 0.275, 0.0], [0.13, 0.335, 0.02], [0.165, 0.235, 0.0], 0.05], [[-0.03, 0.275, 0.0], [-0.12, 0.335, 0.02], [-0.158, 0.24, 0.01], 0.046], [[0.0, 0.275, 0.02], [0.05, 0.37, 0.07], [0.12, 0.315, 0.085], 0.044], [[-0.01, 0.275, 0.02], [-0.05, 0.36, 0.08], [-0.104, 0.305, 0.09], 0.04], [[0.03, 0.27, -0.06], [0.12, 0.33, -0.11], [0.15, 0.2, -0.125], 0.05], [[-0.03, 0.27, -0.05], [-0.12, 0.33, -0.1], [-0.15, 0.21, -0.115], 0.05], [[0, 0.28, -0.04], [0.02, 0.36, -0.13], [0.0, 0.22, -0.185], 0.056], [[0.01, 0.29, 0.0], [0.05, 0.4, -0.02], [0.11, 0.385, -0.05], 0.034], [[-0.01, 0.29, -0.01], [-0.03, 0.39, -0.03], [-0.085, 0.37, -0.07], 0.03]]) T(a, m, c, w, 0.55);
    b.loft([r(0.2, 0.113, 0.112, 0.132), r(0.216, 0.114, 0.112, 0.131)], TWINE, { ink: 0.5, lo: 0.95 }); b.ball(0.015 * k, ...P(-0.094, 0.208, 0.075), TWINE, { detail: 0, ink: 0.6 }); for (const q of [0.03, 0.046]) b.bar(P(-0.094, 0.205, 0.075), P(-0.094 - q * 0.6, 0.205 - q * 1.2, 0.082), 0.0045, TWINE, { ink: 0.3, seg: 4 });
    for (const s of [1, -1]) { const e = (w, h, d, x, yy, z, c, o = {}) => b.box(w * k, h * k, d * k, ...P(x, yy, z), c, { ink: 0, tint: 0, lo: 1, hi: 1, edge: false, ...o }); e(0.056, 0.036, 0.008, s * 0.044, 0.146, 0.0865, 0xfbf3e2); e(0.029, 0.035, 0.005, s * 0.042, 0.145, 0.0915, 0x3f9a9c); e(0.014, 0.018, 0.004, s * 0.042, 0.145, 0.0945, 0x17202c); e(0.009, 0.009, 0.004, s * 0.035, 0.154, 0.096, 0xffffff, { glow: 1 }); e(0.064, 0.011, 0.012, s * 0.045, 0.1645, 0.089, 0x17141a, { rz: -s * 0.2 }); e(0.05, 0.007, 0.006, s * 0.044, 0.1235, 0.089, 0xa0625e, { rz: s * 0.08 }); }
    for (const s of [1, -1]) for (const [x, q] of [[0.05, 0.114], [0.064, 0.106], [0.036, 0.104]]) b.box(0.007 * k, 0.006 * k, 0.004, ...P(s * x, q, 0.096 - x * 0.24), 0xb0604a, { ink: 0, ry: s * 0.6 });
    on(11); for (const s of [1, -1]) b.box(0.06 * k, 0.037 * k, 0.005, ...P(s * 0.044, 0.146, 0.0985), 0xc98a62, { ink: 0, tint: 0, lo: 1, hi: 1 });
  } };
}
export const netFigure = (skin, sewn) => person('net', netDress(skin, sewn));

// Poses of his own, over the ship's.
export function poseNet(p, kind, t) {
  const B = p.bones, s = Math.sin; pose(p, kind === 'mend' ? 'mend' : 'stand', t, 0.4);
  if (kind === 'sheet') { for (const j in B) B[j].rotation?.set(0, 0, 0); B.armL.rotation.z = 0.24; B.armR.rotation.z = -0.24; B.legL.rotation.z = 0.05; B.legR.rotation.z = -0.05; } else if (kind === 'show') {
    B.armL.rotation.set(-0.5 + s(t * 0.9) * 0.04, 0, 0.42); B.foreL.rotation.set(-1.75 + s(t * 1.3) * 0.05, 0.1, 0.1); B.armR.rotation.set(-0.35, 0, -0.12); B.foreR.rotation.set(-1.15 + s(t * 1.9) * 0.06, 0, 0.5); B.hips.rotation.y = 0.12; B.chest.rotation.y = -0.1; B.head.rotation.set(0.04 + Math.max(0, s(t * 0.6)) ** 6 * 0.34, s(t * 0.4) * 0.2 - 0.04, 0.05); B.legR.rotation.set(-0.06, 0, -0.1);
  } else if (kind === 'asleep') { // curled up in the belly of the net
    B.hips.position.y -= 0.3; B.hips.rotation.set(-0.5, 0.2, 0.35); for (const [q, d] of [['L', 0], ['R', 0.16]]) { B['leg' + q].rotation.set(-1.75 + d, 0, 0); B['shin' + q].rotation.x = 2.05 - d; } B.chest.rotation.set(0.62 + s(t * 1.1) * 0.03, 0, 0.1); B.armL.rotation.set(-0.95, 0, 0.1); B.foreL.rotation.set(-1.5, 0, -0.75); B.armR.rotation.set(-0.75, 0, -0.1); B.foreR.rotation.set(-1.45, 0, 0.8); B.head.rotation.set(0.42 + s(t * 1.1) * 0.03, 0.15, 0.3);
  } else if (kind === 'hello') { B.armR.rotation.set(-0.3, 0, -2.5); B.foreR.rotation.set(-0.2, 0, 0.4 + s(t * 7) * 0.28); B.head.rotation.set(-0.06, 0.1, -0.12); }
  B.lids.visible = true; B.lids.scale.y = 1; B.lids.position.copy(B.lids.userData.rest); B.lids.position.y += kind === 'asleep' ? 0 : kind === 'hello' ? 0.034 : 0.022; // half shut when awake
}

// A purse of net. mouth at y 0, belly below.
export function haulNet() {
  const b = new Build(72), N = 18, R = [[0, 0.06], [-0.22, 0.2], [-0.46, 0.46], [-0.74, 0.66], [-1.04, 0.72], [-1.32, 0.6], [-1.54, 0.32], [-1.62, 0.04]], p = (i, j) => { const a = (i + j * 0.5) / N * TAU, q = R[j], w = q[1] * (1 + 0.07 * Math.sin(a * 3 + j)); return [Math.sin(a) * w, q[0], Math.cos(a) * w]; };
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < N; i++) for (const d of [0, 1]) b.bar(p(i, j), p(i - d, j + 1), 0.011, d ? 0xfff3d2 : 0xf0dfb0, { seg: 3, ink: 0.3, lo: 1, hi: 1.25 });
  for (let i = 0; i < 9; i++) { const q = p(i * 2, 2); b.ball(0.06, ...q, i % 3 ? CORK : CREAM, { sy: 1.3, ink: 0.8 }); } b.bar([0, 0, 0], [0, 7, 0], 0.03, 0xc9a86c, { seg: 6 }); b.loft([0.02, 0.12].map((h) => ring(8, (a) => [Math.sin(a) * 0.085, h, Math.cos(a) * 0.085])), 0xb8452a);
  for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.5, x = Math.sin(a) * 0.42, z = Math.cos(a) * 0.42; b.ball(0.1, x, -1.32 + 0.05 * (i % 2), z, [0xb9ccd6, 0xe6a7a0, 0x9fcfc0][i % 3], { sx: 1.8, sy: 0.6, ry: a * 2, rz: 0.3 }); b.add(new THREE.ConeGeometry(0.07, 0.1, 4), at(x - Math.cos(a * 2) * 0.2, -1.3, z + Math.sin(a * 2) * 0.2, 0, a * 2, -1.57), 0xe6a7a0, { ink: 0.6 }); }
  for (let i = 0; i < 6; i++) { const q = p(i * 3 + 1, 5); b.bar(q, [q[0] * 1.1, q[1] - 0.34 - 0.1 * (i % 3), q[2] * 1.1], 0.022, i % 2 ? 0x4f8a6a : 0x3c6f63, { r1: 0.006, seg: 4, ink: 0.4 }); }
  return b.done();
}
// Floats on the water in a ring; they draw together as you pull.
export function corks() { const b = new Build(73); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.ball(0.13, Math.sin(a) * 1.7, 0.03, Math.cos(a) * 1.7, i % 3 ? CORK : CREAM, { sy: 0.8, ink: 1 }); b.bar([Math.sin(a) * 1.7, 0.02, Math.cos(a) * 1.7], [Math.sin(a + TAU / 12) * 1.7, 0.02, Math.cos(a + TAU / 12) * 1.7], 0.018, 0xe9dcb8, { seg: 4, ink: 0.4 }); } return b.done(); }

// A standard .glb: same bones, one vertex-coloured material, two clips.
// The brush and the ink line are shaders and stay behind; see docs/crew-net.md.
export async function exportGLB(skin) {
  const { GLTFExporter } = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/exporters/GLTFExporter.js');
  const made = netFigure(skin), src = made.paint, geo = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) geo.setAttribute(n, src.attributes[n]);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), col = new Float32Array(src.attributes.aCol.array.length); for (let i = 0; i < col.length; i++) col[i] = lin(Math.max(0, Math.min(1, src.attributes.aCol.array[i]))); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const root = new THREE.Group(), mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, name: 'net_vertex_paint' })); root.name = 'townplace_net'; mesh.name = 'net_' + skin; for (const n in made.bones) made.bones[n].name = n; mesh.add(made.list[0]); made.list[0].updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(made.list)); root.add(mesh);
  const clip = (name, kind, sec) => { const n = Math.round(sec * 12), times = [...Array(n + 1)].map((_, i) => i / 12), tracks = [], rec = Object.fromEntries(made.list.map((b) => [b.name, { q: [], p: [] }])); for (const t of times) { poseNet(made, kind, t); for (const b of made.list) { rec[b.name].q.push(...b.quaternion.toArray()); rec[b.name].p.push(...b.position.toArray()); } } for (const b of made.list) tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, rec[b.name].q)); tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, rec.hips.p), new THREE.VectorKeyframeTrack('lids.position', times, rec.lids.p)); return new THREE.AnimationClip(name, -1, tracks); };
  const clips = [clip('idle', 'show', 4), clip('asleep', 'asleep', 4)]; poseNet(made, 'sheet', 0); root.updateMatrixWorld(true);
  return new GLTFExporter().parseAsync(root, { binary: true, animations: clips });
}
