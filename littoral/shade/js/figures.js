// The people the tide brought back. From outside a dark shape; inside it the
// city they remember, with its windows on. One draw to a kind, however many
// there are. They come apart window by window.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, cos, dot, float, floor, fract, max, mix, normalGeometry, normalize, positionGeometry, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl';
import { Mesher, bar, block, loft } from '../../js/geo.js';
import { U } from '../../js/uniforms.js';
import { E } from '../../ebb/js/air.js';
import { KIND, KINDS } from './config.js';

// uv.x of a vertex: which part of the body it belongs to. 0 trunk, 1 and 2
// legs, 3 the arm that does things, 4 the other one, 5 always lit.
const part = (m, id, f) => { const q = new Mesher(); f(q); for (let i = 0; i < q.t.length; i += 2) { q.t[i] = id; q.t[i + 1] = 0; } m.take(q); };
const W = [1, 1, 1], HIP = 0.84, ARM = 1.38;
function body(m, { wide = 1, hat = false } = {}) {
  part(m, 0, (q) => { loft(q, [[0, 1.5, 0, 0.06, 0.06], [0, 1.45, 0, 0.19 * wide, 0.12 * wide], [0, 1.2, 0, 0.21 * wide, 0.15 * wide], [0, 0.9, 0, 0.18 * wide, 0.14 * wide], [0, 0.66, 0, 0.23 * wide, 0.18 * wide], [0, 0.66, 0, 0.01, 0.01]], W, 12, 'y'); loft(q, [[0, 1.82, 0, 0.01, 0.01], [0, 1.79, 0, 0.08, 0.09], [0, 1.68, 0, 0.115, 0.13], [0, 1.57, 0, 0.09, 0.1], [0, 1.49, 0, 0.06, 0.06]], W, 12, 'y'); if (hat) loft(q, [[0, 1.86, 0, 0.09, 0.09], [0, 1.76, 0, 0.13, 0.14], [0, 1.74, 0.02, 0.21, 0.23], [0, 1.73, 0.02, 0.01, 0.01]], W, 14, 'y'); });
  for (const s of [1, -1]) { part(m, s > 0 ? 1 : 2, (q) => loft(q, [[s * 0.1, 0.88, 0, 0.1 * wide, 0.11 * wide], [s * 0.1, 0.45, 0, 0.075, 0.08], [s * 0.1, 0.08, 0, 0.055, 0.06], [s * 0.1, 0.04, 0.05, 0.06, 0.12], [s * 0.1, 0, 0.05, 0.06, 0.12], [s * 0.1, 0, 0.05, 0.01, 0.01]], W, 8, 'y')); part(m, s > 0 ? 4 : 3, (q) => loft(q, [[s * 0.25 * wide, 1.43, 0, 0.03, 0.03], [s * 0.26 * wide, 1.38, 0, 0.065, 0.065], [s * 0.28 * wide, 1.1, 0, 0.055, 0.055], [s * 0.29 * wide, 0.82, 0.03, 0.045, 0.045], [s * 0.29 * wide, 0.76, 0.03, 0.01, 0.01]], W, 8, 'y')); }
}
const SHAPE = {
  // On the way to a bus, with a bag.
  walker() { const m = new Mesher(); body(m); part(m, 4, (q) => { block(q, 0.33, 0.6, 0.03, 0.1, 0.3, 0.42, W); bar(q, [0.33, 0.75, -0.06], [0.3, 0.8, 0.03], 0.03, W); }); return m; },
  // Broad, an apron, and the length of shutter that always has to come down.
  keeper() { const m = new Mesher(); body(m, { wide: 1.5, hat: true }); part(m, 3, (q) => { for (let i = 0; i < 7; i++) block(q, -0.1, 0.4, 0.34 + i * 0.13, 1.9, 0.05, 0.11, W); for (const x of [-1, 0.8]) block(q, x, 0.4, 0.73, 0.08, 0.12, 1, W); }); return m; },
  // Under an umbrella it has never stopped raining on.
  rainer() { const m = new Mesher(); body(m); part(m, 0, (q) => { const N = 8, R = [[0.03, 2.42], [0.5, 2.3], [0.88, 2.06], [0.92, 1.99]], P = (r, k) => [Math.cos(k / N * Math.PI * 2) * r[0], r[1], Math.sin(k / N * Math.PI * 2) * r[0]]; for (let i = 0; i < 3; i++) for (let k = 0; k < N; k++) { q.quad(P(R[i + 1], k + 1), P(R[i + 1], k), P(R[i], k), P(R[i], k + 1), W); q.quad(P(R[i + 1], k), P(R[i + 1], k + 1), P(R[i], k + 1), P(R[i], k), W); } }); part(m, 5, (q) => bar(q, [0, 1, 0.1], [0, 2.5, 0.02], 0.025, W)); return m; },
  // The last one of the night. Nobody's livery; full.
  bus() {
    const m = new Mesher(), R = [[-3.1, 0.9], [-3, 1.02], [2.7, 1.02], [3.05, 0.86]]; part(m, 0, (q) => { for (let i = 0; i < 3; i++) { const [a, w] = R[i], [b, v] = R[i + 1], lo = 0.42, hi = 2.45; q.quad([w, lo, a], [w, hi, a], [v, hi, b], [v, lo, b], W); q.quad([-v, lo, b], [-v, hi, b], [-w, hi, a], [-w, lo, a], W); q.quad([w, hi, a], [-w, hi, a], [-v, hi, b], [v, hi, b], W); } q.quad([0.86, 0.42, 3.05], [0.86, 2.45, 3.05], [-0.86, 2.45, 3.05], [-0.86, 0.42, 3.05], W); q.quad([-0.9, 0.42, -3.1], [-0.9, 2.45, -3.1], [0.9, 2.45, -3.1], [0.9, 0.42, -3.1], W); block(q, 0, 2.55, 0.4, 1.3, 0.2, 2.6, W); for (const x of [0.8, -0.8]) for (const z of [1.9, -1.9]) loft(q, [[x - 0.14, 0.42, z, 0.01, 0.01]].concat([[x - 0.14, 0.42, z - 0.001, 0.36, 0.36], [x - 0.14, 0.42, z + 0.28, 0.36, 0.36]]), W, 12); });
    part(m, 5, (q) => { for (const x of [0.62, -0.62]) block(q, x, 0.78, 3.06, 0.3, 0.2, 0.06, W); block(q, 0, 2.3, 3.07, 1.1, 0.2, 0.06, W); for (const x of [1.03, -1.03]) block(q, x, 1.02, -0.1, 0.03, 0.08, 5.4, W); }); return m;
  },
};

export class Figures {
  constructor(scene, noise, cap = 40) {
    this.cap = cap; this.of = KINDS.map((id) => {
      const src = SHAPE[id]().build(), g = new THREE.InstancedBufferGeometry(), n = id === 'bus' ? 2 : cap, put = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }; g.index = src.index; for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, src.attributes[a]); const at = put('aAt'), go = put('aDo'), is = put('aIs'); g.instanceCount = 0;
      const o = new THREE.Mesh(g, this.paint(noise, id === 'bus')); o.frustumCulled = false; o.layers.set(1); scene.add(o); return { id, g, at, go, is, n, size: KIND[id].size };
    });
  }

  // aAt: x y z yaw. aDo: stride phase, how long the steps are, arm back, flash.
  // aIs: how much of it is missing, its own number, size, lean.
  paint(noise, bus) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }), at = attribute('aAt', 'vec4'), go = attribute('aDo', 'vec4'), is = attribute('aIs', 'vec4'), id = uv().x, sel = (k) => step(k - 0.5, id).mul(step(id, k + 0.5)), p0 = positionGeometry;
    const swing = sin(go.x).mul(go.y), leg = swing.mul(sel(1).sub(sel(2))), arm = swing.mul(0.8).mul(sel(3).sub(sel(4))).sub(go.z.mul(2.3).mul(sel(3))), a = leg.add(arm), py = sel(1).add(sel(2)).mul(HIP).add(sel(3).add(sel(4)).mul(ARM)), dy = p0.y.sub(py), c = cos(a), s = sin(a), y1 = py.add(dy.mul(c)).sub(p0.z.mul(s)), z1 = dy.mul(s).add(p0.z.mul(c)).add(y1.mul(is.w));
    const q = vec3(p0.x, y1, z1).mul(is.z), cy = cos(at.w), sy = sin(at.w), turn = (v) => vec3(v.x.mul(cy).add(v.z.mul(sy)), v.y, v.z.mul(cy).sub(v.x.mul(sy))); m.positionNode = turn(q).add(at.xyz);
    const n = normalize(turn(normalGeometry)), eye = normalize(cameraPosition.sub(positionWorld)), rim = float(1).sub(abs(dot(n, eye))).pow(1.6);
    // The windows: a city laid through the body, standing still while it moves.
    const f = bus ? mix(vec2(p0.z.add(p0.x.mul(0.6)).mul(3.1), p0.y.mul(4.6)), vec2(p0.z.mul(2.4), p0.x.mul(3.4)), step(0.5, abs(normalGeometry.y))) : vec2(p0.x.add(p0.z).mul(7.5), p0.y.mul(7)), cell = floor(f), d = fract(f).sub(0.5), dice = texture(noise, cell.mul(vec2(0.0371, 0.0713)).add(is.y)).level(0).b, pane = smoothstep(0.38, 0.28, abs(d.x)).mul(smoothstep(0.36, 0.26, abs(d.y))), blink = step(0.12, fract(dice.mul(9).add(U.time.mul(0.11)))), lit = step(0.46, dice).mul(pane).mul(mix(float(1), blink, E.calm));
    const warm = mix(vec3(1, 0.46, 0.12), vec3(0.3, 0.68, 0.9), step(0.74, dice)), dark = vec3(0.012, 0.022, 0.042), glow = go.z.mul(1.1).add(1), always = sel(5);
    const c0 = dark.add(warm.mul(lit).mul(glow).mul(1.35)).add(mix(vec3(0.05, 0.15, 0.23), vec3(0.75, 0.16, 0.06), go.z).mul(rim)).add(mix(vec3(0.9, 0.85, 0.7), vec3(1, 0.86, 0.6), go.z).mul(always).mul(glow));
    const gone = texture(noise, cell.mul(vec2(0.0917, 0.0531)).add(is.y.mul(3))).level(0).g.mul(0.72).add(p0.y.mul(bus ? 0.1 : 0.15)).sub(0.1), edge = smoothstep(0.16, 0, gone.sub(is.x.mul(1.12))).mul(step(0.01, is.x));
    m.maskNode = gone.greaterThan(is.x.mul(1.12).sub(0.12)); m.colorNode = mix(c0, vec3(0.95, 0.74, 0.46), max(go.w.mul(0.6), edge.mul(0.8))); return m;
  }

  // s: the columns of the store. feet(i): how high the i-th one stands.
  show(s, feet, { modes, arrive, leave }, wind) {
    for (const f of this.of) f.k = 0; const A = modes; for (let i = 0; i < s.n; i++) {
      const f = this.of[s.kind[i]], j = f.k; if (j >= f.n) continue; f.k++; const m = s.mode[i], k = KIND[f.id], back = m === A.wind ? Math.min(1, (k.wind - s.t[i]) / k.wind * 1.5) : m === A.rest && f.id === 'keeper' ? 0 : m === A.act ? 0.3 : 0, moving = Math.min(1, Math.hypot(s.vx[i], s.vz[i]) / 2.2), missing = m === A.arrive ? s.t[i] / arrive : m === A.leave ? 1 - s.t[i] / leave : 0; s.back ??= new Float32Array(s.cap); s.back[i] = back;
      f.at.array.set([s.x[i], feet(i), s.z[i], s.yaw[i]], j * 4); f.go.array.set([s.walked[i] * 2.5, f.id === 'bus' ? 0 : (m === A.act ? 1.1 : 0.75 * moving), back, s.flash[i]], j * 4); f.is.array.set([Math.min(1, Math.max(0, missing)), s.seed[i], f.size, f.id === 'bus' ? 0 : m === A.act ? 0.34 : m === A.stun ? -0.2 : 0.06 * moving], j * 4);
    }
    for (const f of this.of) { f.g.instanceCount = f.k; f.at.needsUpdate = f.go.needsUpdate = f.is.needsUpdate = true; }
  }
}
