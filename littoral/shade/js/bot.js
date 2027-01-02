// Somebody to play it: for ?auto, for the screenshots and for the tests.
// careful: gets off the marks; plain: only ever walks up and swings.
import { MIND, SKILLS, STREET } from './config.js';
import { MODE } from './rules.js';

const none = () => ({ mx: 0, mz: 0, ax: 0, az: 0, swing: false, open: false, beam: false, roll: false });
export function bot(f, how = 'careful') {
  const o = none(), y = f.you, s = f.shades, q = f.marks; if (how === 'still') return o;
  let to = -1, d0 = 1e9, close = 0; for (let i = 0; i < s.n; i++) { if (s.mode[i] === MODE.leave || s.mode[i] === MODE.arrive) continue; const d = Math.hypot(s.x[i] - y.x, s.z[i] - y.z) + (f.depth(s.z[i]) > 0.8 ? 6 : 0); if (d < 4.4) close++; if (d < d0) { d0 = d; to = i; } }
  if (how === 'careful') for (let i = 0; i < q.n; i++) {
    const dx = y.x - q.x[i], dz = y.z - q.z[i]; let out = null, soon = q.t[i] < 0.42;
    if (q.kind[i] === 1) { const sx = Math.sin(q.yaw[i]), sz = Math.cos(q.yaw[i]), a = dx * sx + dz * sz, b = dx * sz - dz * sx; if (a > -1 && a < q.len[i] + 1.5 && Math.abs(b) < q.half[i] + 1) { const k = b < 0 ? -1 : 1; out = [sz * k, -sx * k]; } } else { const d = Math.hypot(dx, dz); if (d < q.half[i] + 0.7) out = d > 0.1 ? [dx / d, dz / d] : [1, 0]; }
    if (out) { if (Math.abs(y.x + out[0] * 3) > STREET.x) out[0] *= -1; o.mx = out[0]; o.mz = out[1]; if (soon) o.roll = true; return o; }
  }
  if (to < 0 || d0 > 9) { let b = -1, e = 1e9; for (let i = 0; i < f.bits.n; i++) { const d = Math.hypot(f.bits.x[i] - y.x, f.bits.z[i] - y.z); if (d < e && f.depth(f.bits.z[i]) < MIND.wade) { e = d; b = i; } } if (b >= 0) { o.mx = (f.bits.x[b] - y.x) / (e || 1); o.mz = (f.bits.z[b] - y.z) / (e || 1); return o; } }
  if (to < 0) { o.mz = y.z > 146 ? -1 : 0; return o; }
  const dx = s.x[to] - y.x, dz = s.z[to] - y.z, d = Math.hypot(dx, dz) || 1; o.ax = dx; o.az = dz; if (d > 2.3) { o.mx = dx / d; o.mz = dz / d; } else o.swing = true;
  if (how === 'careful') { if (close >= 3 && !y.open) o.open = true; else if (d < SKILLS.beam.reach * 0.6 && d > 2.5 && !y.beam && f.left > 2) o.beam = true; }
  return o;
}
