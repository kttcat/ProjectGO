// Street sound for the ten-tile city: the ticking box at a crossing (slow
// on red, rapid on green, on the same clock the cars and walkers obey) and
// the roll of traffic, which swells as real vehicles in the scene go past.
// Synthesised on the fly, no recordings. Follows the game's sound switch
// and starts with it on the first touch or key.
import { audioBus } from './sound.js';
import { charPos } from './state.js';
import { camera } from './engine.js';
import { groundData, rawOf } from './tile-ground.js';
import { lookUniforms } from './tile-look.js';
import { CYCLE, axisOf, signalSlot, trafficLoud } from './tile-traffic.js';

let N = null, next = 0, scan = 0, post = null;
function build(ctx, master) {
  const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); let a = 0, b = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; a = a * 0.985 + w * 0.05; b = b * 0.86 + w * 0.12; d[i] = a * 0.9 + b * 0.5; }
  const src = (rate, type, f, q) => { const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(); return { g, fl }; };
  const click = ctx.createBuffer(1, ctx.sampleRate * 0.05 | 0, ctx.sampleRate), c = click.getChannelData(0); // contact snap, then a small plastic box ringing at two modes
  for (let i = 0; i < c.length; i++) { const t = i / ctx.sampleRate; c[i] = (Math.random() * 2 - 1) * Math.exp(-t / 0.0011) * 0.5 + Math.sin(6.2832 * 1180 * t) * Math.exp(-t / 0.007) * 0.55 + Math.sin(6.2832 * 2730 * t) * Math.exp(-t / 0.0035) * 0.35; }
  return { tyres: src(1, 'bandpass', 780, 0.5), engines: src(0.5, 'lowpass', 150, 0.7), click };
}
export function updateTileSound(dt) {
  const A = audioBus(); if (!A) return; const { ctx, master } = A; N = N || build(ctx, master);
  const t = ctx.currentTime, [px, pz] = rawOf(charPos.x, charPos.z); scan -= dt;
  if (scan <= 0) { scan = 0.25;
    const L = trafficLoud(); N.tyres.g.gain.setTargetAtTime(Math.min(0.075, L * 0.13), t, 0.25); N.engines.g.gain.setTargetAtTime(Math.min(0.10, 0.012 + L * 0.16), t, 0.4);
    const C = groundData().crossings; let best = 24; post = null;
    for (let i = 0; i < C.length; i += 7) { if (C[i + 6] !== 30) continue; for (const o of [0, 3]) { const d = Math.hypot(C[i + o] - px, C[i + o + 2] - pz); if (d < best) { best = d; post = { x: C[i + o], z: C[i + o + 2], d, grp: axisOf(C[i + 3] - C[i], C[i + 5] - C[i + 2]), slot: signalSlot((C[i] + C[i + 3]) / 2, (C[i + 2] + C[i + 5]) / 2) }; } } }
  }
  if (!post || t < next - 0.05) return;
  const u = (lookUniforms.uTime.value + post.slot * 11.5) % CYCLE, go = post.grp ? u > 23.5 && u < 41 : u > 0.5 && u < 18;
  if (next < t) next = t + 0.02;
  const s = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; s.buffer = N.click; g.gain.value = 0.11 / (1 + (post.d / 4) ** 1.5);
  s.connect(g); if (pan) { const e = camera.matrixWorld.elements, dx = post.x - px, dz = post.z - pz, l = Math.hypot(dx, dz) || 1; pan.pan.value = Math.max(-0.8, Math.min(0.8, (dx * e[0] + dz * e[2]) / l * Math.min(1, post.d / 5))); g.connect(pan); pan.connect(master); } else g.connect(master);
  s.start(next); next += go ? 0.105 : 1.05;
}
