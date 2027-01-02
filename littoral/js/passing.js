// What goes by: the cars in the slow lane, the train on the line beside the
// road, and, between two legs of the trip, a train nobody can see. All of it is
// synthesised from noise and a few oscillators. No railway's own sound, chime
// or announcement is copied, and nothing is a recording.
import { clamp } from './config.js';

export const SOUND = 343, CAR = 22.6, BOGIES = [3.2, 18.4], CARS = 6; // m/s; m; m behind the nose of a car; cars

// One source heard from the driver's seat. ahead, side: m (side positive to
// the right); closing: m/s, positive while it comes nearer.
export const hear = (ahead, side, closing, near = 7) => { const d = Math.hypot(ahead, side); return { gain: d > 130 ? 0 : 1 / (1 + (d / near) ** 2), pan: clamp(side / Math.max(d, 2), -1, 1) * 0.85, pitch: SOUND / (SOUND - clamp(closing, -80, 80)) }; };
// How many bogies of a train with its nose at `head` have gone past `s`.
export const passed = (head, s) => { let n = 0; for (let i = 0; i < CARS; i++) for (const b of BOGIES) if (head - i * CAR - b > s) n++; return n; };

export class Passing {
  constructor() { this.v = []; this.n = 0; }

  // `base` is the running Sound: same context, same cabin, same echo.
  start(base, cars) {
    if (this.x || !base.x) return; const x = this.x = base.x, { g, f } = base; this.b = base;
    const voice = (to) => { const p = x.createStereoPanner?.() ?? x.createGain(); p.connect(to); return { p, vol: g(0, p) }; }, hiss = (to, rate) => { const s = base.keep(x.createBufferSource()); s.buffer = base.noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * 2); return s; }, osc = (type, hz, to) => { const o = base.keep(x.createOscillator()); o.type = type; o.frequency.value = hz; o.connect(to); o.start(); return o; };
    // Wet tyres first, a little engine under them.
    this.v = Array.from({ length: cars }, (_, i) => { const v = voice(base.bus); v.tyre = f('bandpass', 760, 0.6, v.vol); hiss(v.tyre, 0.9 + i * 0.07); v.eng = osc('sawtooth', 62 + i * 5, f('lowpass', 240, 0.8, g(0.22, v.vol))); v.hz = 62 + i * 5; return v; });
    // The train: weight on the rails, air, and motors that are never quite in tune.
    const t = this.train = voice(base.bus); t.far = g(0, base.echo); hiss(t.low = f('lowpass', 150, 0.6, t.vol), 0.5); hiss(f('bandpass', 1250, 0.5, g(0.16, t.vol)), 1.1); t.motor = [[1, 0.05], [1.503, 0.035], [2.01, 0.018]].map(([k, v]) => [osc('triangle', 300 * k, g(v, t.vol)), k]); t.low.connect(t.far);
  }

  // cars: [{ s, v }], lane and u in m across the road; train: landmarks.js; on: 0..1.
  update(s, v, u, lane, cars, train, on) {
    if (!this.x) return; const now = this.x.currentTime, set = (p, to, k = 0.05) => p.setTargetAtTime(to, now, k);
    this.v.forEach((o, i) => { const c = cars[i], h = hear(c.s - s, lane - u, (c.s > s ? 1 : -1) * (v - c.v)); set(o.vol.gain, 0.5 * on * h.gain); if (o.p.pan) set(o.p.pan, h.pan); set(o.tyre.frequency, (560 + c.v * 14) * h.pitch); set(o.eng.frequency, o.hz * h.pitch); });
    const T = this.train, live = on > 0 && train?.t >= 0, nose = live ? train.s + CAR / 2 : 0, at = live ? clamp(s, nose - CARS * CAR, nose) : 0, h = live ? hear(at - s, train.u - u, (at > s ? -1 : at < s ? 1 : 0) * (train.v - v), 26) : { gain: 0, pan: 0, pitch: 1 };
    set(T.vol.gain, 1.9 * on * h.gain, 0.12); set(T.far.gain, 0.5 * on * h.gain, 0.2); if (T.p.pan) set(T.p.pan, h.pan, 0.1); for (const [o, k] of T.motor) set(o.frequency, (210 + (live ? train.v : 0) * 4.2) * k * h.pitch, 0.1);
    const n = live ? passed(nose, s) : 0; if (n > this.n && h.gain > 0.05) this.clack(h.gain * on); this.n = n;
  }
  // Two axles over one joint.
  clack(k) { for (const w of [0, 0.075]) { this.b.thud(0.22 * k, 104 - w * 200, w); this.b.burst('bandpass', 820, 1.6, 0.1 * k, 0.06, w); } }
}

// The train in between. Made ahead of time as one loop, because the page is
// busy building the next leg and only the audio thread is still running.
export function between(x) {
  const len = Math.round(x.sampleRate * LOOP), b = x.createBuffer(2, len, x.sampleRate), L = b.getChannelData(0), R = b.getChannelData(1), beats = loopBeats(), W = Math.round(x.sampleRate * 0.5); let lo = 0, mid = 0, seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1, raw = new Float32Array(len + W);
  for (let i = 0; i < raw.length; i++) { const w = rnd(); lo += (w - lo) * 0.012; mid += (w - mid) * 0.09; raw[i] = lo * 2.6 + (mid - lo) * 0.16; }
  for (let i = 0; i < len; i++) { const k = i < W ? i / W : 1, v = raw[i] * k + (i < W ? raw[len + i] * (1 - k) : 0); L[i] = v; R[i] = raw[(i + 4801) % len] * 0.6 + v * 0.8; } // the end runs into the beginning
  for (const [t, amp, pan] of beats) for (let i = 0, a = Math.round(t * x.sampleRate), n = Math.round(0.16 * x.sampleRate); i < n; i++) { const s = i / x.sampleRate, e = Math.exp(-s * 34) * amp, v = (Math.sin(6.283 * (88 - 150 * s) * s) * 0.5 + rnd() * 0.16 * Math.exp(-s * 60)) * e, j = (a + i) % len; L[j] += v * (1 - pan); R[j] += v * pan; }
  const src = x.createBufferSource(), tone = x.createBiquadFilter(), vol = x.createGain(); src.buffer = b; src.loop = true; tone.type = 'lowpass'; tone.frequency.value = 900; vol.gain.value = 0.0001; src.connect(tone); tone.connect(vol); vol.connect(x.destination); src.start();
  const to = (v, secs) => { const t = x.currentTime; vol.gain.cancelScheduledValues(t); vol.gain.setValueAtTime(Math.max(0.0001, vol.gain.value), t); vol.gain.linearRampToValueAtTime(Math.max(0.0001, v), t + secs); };
  return { to, end(secs = 1.6) { to(0, secs); src.stop(x.currentTime + secs + 0.1); src.onended = () => vol.disconnect(); } };
}
export const LOOP = 4.52;
// ka-dunk, ka-dunk, and a longer gap: two bogies close together across the gap
// between cars. [s, loudness, 0 left .. 1 right]
export const loopBeats = () => [0.1, 2.36].flatMap((t, k) => [[0, 1], [0.1, 0.8], [0.62, 0.9], [0.72, 0.7]].map(([d, a]) => [t + d, a * (k ? 0.85 : 1), 0.35 + 0.3 * k]));
