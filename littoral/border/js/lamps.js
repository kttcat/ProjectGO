// A hundred lamps, and a handful of lights that go to whichever are near.
// A light leaves its lamp slowly, so that nothing is seen switching over.
import * as THREE from 'three/webgpu';
import { CALM, FLICK, TIER, damp, hash } from './config.js';

export class Lamps {
  constructor(scene, n = TIER.lamps) { this.all = []; this.pool = Array.from({ length: n }, () => { const l = new THREE.PointLight(0xffffff, 0, 12, 1.7); l.position.set(0, -50, 0); scene.add(l); return { l, of: null, k: 0 }; }); }
  add(list) { this.all.push(...list); }
  flick(o, time) { if (!o.flick || CALM) return 1; const t = Math.floor(time * FLICK), h = hash(t % 997, Math.round(o.p[2] * 10)); return o.flick === 2 ? 0.55 + 0.45 * h : hash(Math.floor(time * 0.9), Math.round(o.p[2])) > 0.55 && h < 0.5 ? 0.25 : 1; }
  // eye: where from; level: drowned lamps are out. Returns how light it is here.
  update(dt, eye, level, time, halos, cut = false) {
    for (const o of this.all) { const d = Math.hypot(o.p[0] - eye.x, o.p[1] - eye.y, o.p[2] - eye.z); o.d = d; o.score = o.i > 0 && o.p[1] > level + 0.1 ? o.i * o.r / (d * d + 20) : 0; }
    const want = this.all.filter((o) => o.score > 0 && o.d < 70).sort((a, b) => b.score - a.score).slice(0, this.pool.length), held = new Set(this.pool.map((s) => s.of)), next = want.filter((o) => !held.has(o)); let here = 0;
    for (const s of this.pool) {
      const stay = s.of && want.includes(s.of); s.k = damp(s.k, stay ? 1 : 0, 0.16, dt); if (!stay && (s.k < 0.04 || cut)) { s.of = next.shift() ?? null; s.k = cut && s.of ? 1 : 0; }
      if (!s.of) { s.l.intensity = 0; continue; } const o = s.of, f = this.flick(o, time); s.l.position.set(...o.p); s.l.color.setRGB(...o.c); s.l.distance = o.r; s.l.intensity = o.i * s.k * f * 1.35;
    }
    for (const o of this.all) { if (o.d < 11) here += Math.min(o.i, 11) * (o.score > 0 ? 1 : 0) * Math.exp(-o.d * 0.28) * 0.11; if (o.halo && o.score > 0 && o.d < 130) { const f = this.flick(o, time), z = 1.1 + Math.min(o.i, 20) * 0.05, g = o.halo * 0.5 * f; halos.add(...o.p, z, o.c[0] * g, o.c[1] * g, o.c[2] * g, 0.2); } }
    return here;
  }
}
