// What a night was worth, where it can be counted: a paper lantern on the
// flyover for every light there is. New ones come on one after the other, each
// with a note. What is spent gets up and goes out over the water, except the
// first, which goes to the shelf. Nothing here knows what anything costs.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, exp, float, length, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, step, uv, vec3 } from 'three/tsl';
import { Mesher } from '../js/geo.js';
import { CALM, clamp, hash, lerp, smooth } from '../js/config.js';
import { E } from '../ebb/js/air.js';
import { DECK } from '../ebb/js/config.js';

export const MOST = 48;      // more than this are not drawn; the number on the sheet is the one that counts
const TUNE = [0, 4, 7, 12, 9, 7, 4, 2, 5, 9, 12, 16, 14, 12, 7, 4], AFTER = 0.13, FLY = 17;

// Around the fire and down towards you, on the side the sheet leaves free, and
// never on top of what is already there.
export function places(n = MOST) {
  const out = [], taken = [[0, -100.6, 1.7], [1.35, -103.1, 0.8], [-1.3, -103.1, 0.8], [0, -102.3, 0.9], [-3.55, -108.5, 1.55], [-5.4, -101.6, 1.5], [-4.1, -104.5, 0.5]];
  for (let i = 0; out.length < n && i < n * 60; i++) { const u = hash(i, 951), x = lerp(2.4, -6.1, u), z = lerp(-110.4, -95.4, hash(i, 952)); if (taken.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + 0.3) || out.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.82)) continue; out.push([x, z]); }
  return out.sort((a, b) => Math.hypot(a[0] + 1.6, a[1] + 103.4) - Math.hypot(b[0] + 1.6, b[1] + 103.4)); // from beside the fire outwards
}

const many = (src, n, mat, order, scene) => { const g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const a of ['position', 'uv', 'color']) if (src.attributes[a]) g.setAttribute(a, src.attributes[a]); const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), lit = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); for (const v of [at, lit]) v.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', at); g.setAttribute('aLit', lit); g.instanceCount = 0; const o = new THREE.Mesh(g, mat); o.frustumCulled = false; o.renderOrder = order; o.layers.set(1); scene.add(o); return { g, at, lit, o }; };

export function makeLanterns(scene, { audio = () => null, shelf = [0, 0, 0] } = {}) {
  const at = attribute('aAt', 'vec4'), lit = attribute('aLit', 'vec4'), p = positionGeometry, q = new Mesher(), ring = (y, w, c) => [[-w, y, -w], [w, y, -w], [w, y, w], [-w, y, w]].map((v) => [v, c]);
  const R = [ring(0.02, 0.105, [1.9, 0.95, 0.3]), ring(0.17, 0.135, [1.25, 0.56, 0.17]), ring(0.32, 0.12, [0.8, 0.34, 0.12])]; for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q.quad(R[k][j][0], R[k][i][0], R[k + 1][i][0], R[k + 1][j][0], R[k][0][1]); } q.quad(R[2][3][0], R[2][2][0], R[2][1][0], R[2][0][0], [0.55, 0.24, 0.1]);
  const paper = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: true }), sway = sin(E.time.mul(1.3).add(lit.y.mul(40))).mul(lit.z); paper.positionNode = p.mul(at.w).add(vec3(p.y.mul(sway), 0, p.y.mul(sway).mul(0.6))).add(at.xyz); paper.colorNode = attribute('color', 'vec3').mul(mix(vec3(1, 0.96, 0.9), vec3(1, 0.72, 0.62), step(0.72, lit.y))).mul(lit.x.mul(0.94).add(0.06));
  // One plane is the light in the air, one is the light on the road.
  const air = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), flat = step(0.5, lit.w), pull = normalize(cameraPosition.sub(at.xyz)), side = normalize(cross(vec3(0, 1, 0), pull)), up = cross(pull, side), r = length(uv().sub(0.5)).mul(2);
  air.positionNode = at.xyz.add(mix(side.mul(p.x).add(up.mul(p.y)).add(pull.mul(0.14)), vec3(p.x, 0, p.y.negate()), flat).mul(at.w)); air.colorNode = mix(vec3(1, 0.5, 0.18).mul(exp(r.mul(-4.6)).mul(0.62)), vec3(1, 0.4, 0.16).mul(smoothstep(1, 0, r).pow(2)).mul(0.3), flat).mul(smoothstep(1, 0.7, r)).mul(lit.x);
  const box = new Mesher(); box.take(q); const A = many(box.build(), MOST, paper, 1, scene), B = many(new THREE.PlaneGeometry(1, 1), MOST * 2, air, 4, scene), spots = places(), list = []; let wait = 0, note = 0;
  const chime = (k, vol = 0.05) => { const a = audio(); if (!a) return; for (const [m, v, len] of [[1, 1, 1.9], [2.01, 0.3, 1.1], [3.9, 0.1, 0.5]]) { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime; o.frequency.value = 392 * 2 ** (k / 12) * m; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(a.destination); o.start(t); o.stop(t + len + 0.02); o.onended = () => g.disconnect(); } };
  const free = () => spots.find((s) => !list.some((l) => !l.go && l.s === s)), put = (t, loud) => { const s = free(); if (s) list.push({ s, t, loud, go: 0, x: s[0], y: DECK.top + 0.01, z: s[1], k: 0, seed: hash(Math.round(s[0] * 50), 957) }); };
  return {
    list,
    get standing() { return list.filter((l) => !l.go).length; },
    // There already, from other nights.
    hold(n) { for (let i = 0; i < n; i++) put(-i * 0.03, false); },
    // Tonight's.
    earn(n) { for (let i = 0; i < n; i++) put(-0.5 - i * AFTER, true); },
    // Gone, n of them, the ones nearest to you first. `left`: how many there should be.
    spend(n, left) { const here = list.filter((l) => !l.go), leave = Math.min(n, Math.max(0, here.length - Math.min(MOST, left))); here.sort((a, b) => a.z - b.z).slice(0, leave).forEach((l, i) => { Object.assign(l, { go: 1, t: -i * 0.16, home: i === 0, x0: l.x, z0: l.z, k: Math.max(l.k, 0.9) }); }); chime(12, 0.045); chime(16, 0.03); },
    clear() { for (const l of list) if (!l.go) Object.assign(l, { go: 1, t: -hash(Math.round(l.x * 9), 3) * 0.8, home: false, x0: l.x, z0: l.z }); },
    update(dt) {
      let n = 0, m = 0; for (let i = list.length; i--;) {
        const l = list[i], was = l.t; l.t += dt; let size = 1.25, sway = 0.02, glow = 1; if (!l.go) { if (was < 0 && l.t >= 0 && l.loud) chime(TUNE[note++ % TUNE.length]); l.k = l.t < 0 ? 0 : smooth(0, 0.5, l.t) * (1 + (CALM ? 0 : 0.7 * Math.exp(-l.t * 2.6))) * (CALM ? 1 : 0.93 + 0.07 * Math.sin(E.time.value * 7 + l.seed * 90)); if (l.t < 0) continue; size *= smooth(-0.1, 0.35, l.t); }
        else if (l.home) { const k = smooth(0, 1.1, l.t); l.x = lerp(l.x0, shelf[0], k); l.z = lerp(l.z0, shelf[2], k); l.y = lerp(DECK.top, shelf[1], k) + Math.sin(k * Math.PI) * 1.1; size *= 1 - 0.55 * k; l.k = l.t < 1.1 ? 1.2 : Math.max(0, 1.6 - (l.t - 1.1) * 0.8); if (l.k <= 0) { list.splice(i, 1); continue; } }
        else if (l.t > 0) { const t = l.t, lift = 0.16 * t * t / (1 + 0.16 * t); l.y = DECK.top + 0.01 + lift * 1.15; l.x = l.x0 + Math.sin(t * 0.6 + l.seed * 20) * 0.35 * smooth(0, 3, t) - t * 0.03; l.z = l.z0 + 0.075 * t * t; sway = 0.09; glow = smooth(FLY, FLY - 5, t); l.k = 1.15 * glow; if (t > FLY) { list.splice(i, 1); continue; } }
        A.at.setXYZW(n, l.x, l.y, l.z, size); A.lit.setXYZW(n++, l.k, l.seed, sway, 0); B.at.setXYZW(m, l.x, l.y + 0.17, l.z, 1.9 * size); B.lit.setXYZW(m++, l.k, 0, 0, 0); const h = l.y - DECK.top; if (h < 2.2) { B.at.setXYZW(m, l.x, DECK.top + 0.025, l.z, 2.7 + h); B.lit.setXYZW(m++, l.k * (1 - h / 2.2), 0, 0, 1); }
      }
      A.g.instanceCount = n; B.g.instanceCount = m; for (const o of [A, B]) { o.at.needsUpdate = o.lit.needsUpdate = true; o.o.visible = n > 0; }
    },
  };
}
