// Everything heard is synthesised. With no speed on screen, engine, tyres,
// wind and the joints in the deck are how the driver knows the speed.
import { clamp, hash, smooth } from './config.js';

export class Sound {
  // `shared`: a function that returns a running AudioContext, when several
  // legs take turns on one page.
  constructor(shared = null) { this.muted = false; this.shared = shared; this.live = []; }

  start() {
    if (this.x) { this.x.resume(); return; }
    const A = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!A) return;
    const x = this.x = this.shared?.() ?? new A(), keep = this.keep = (n) => { this.live.push(n); return n; }, g = (v, to) => { const n = x.createGain(); n.gain.value = v; n.connect(to); return n; };
    const f = (type, hz, q, to) => { const n = x.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.Q.value = q; n.connect(to); return n; };
    const comp = this.last = x.createDynamicsCompressor(); comp.connect(x.destination);
    this.master = g(0, comp);
    this.tone = f('lowpass', 15000, 0.4, this.master);
    // Room: dry cabin normally, concrete under a bridge, endless in the dream.
    const len = x.sampleRate * 2.6, ir = x.createBuffer(2, len, x.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (hash(i, c) * 2 - 1) * (1 - i / len) ** 3.2; }
    const room = x.createConvolver(); room.buffer = ir; room.connect(this.tone);
    this.echo = g(0.03, room);
    this.bus = g(1, this.tone); this.bus.connect(this.echo);

    const nb = x.createBuffer(1, x.sampleRate * 3, x.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = hash(i, 77) * 2 - 1;
    this.noise = nb;
    const hiss = (to, rate = 1) => { const s = keep(x.createBufferSource()); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); };
    const layer = (type, hz, q, rate) => { const vol = g(0, this.bus), fl = f(type, hz, q, vol); hiss(fl, rate); return { vol, fl }; };
    this.tyre = layer('bandpass', 620, 0.5, 0.8);
    this.spray = layer('highpass', 2600, 0.3, 1.1);
    this.wind = layer('bandpass', 260, 0.7, 0.5);
    this.rain = layer('highpass', 4200, 0.2, 1);
    this.rain.vol.gain.value = 0.022;

    this.engVol = g(0, this.bus); this.engTone = f('lowpass', 300, 1.1, this.engVol);
    this.osc = [['sawtooth', 1, 0.5], ['sawtooth', 0.5, 0.55], ['square', 0.251, 0.3], ['triangle', 2.01, 0.2]].map(([type, k, v]) => {
      const o = keep(x.createOscillator()); o.type = type; o.connect(g(v, this.engTone)); o.start(); return { o, k };
    });
    this.padVol = g(0, this.bus);
    for (const hz of [55, 55.4, 82.1, 110.7, 164.2]) { const o = keep(x.createOscillator()); o.frequency.value = hz; o.connect(g(0.2, this.padVol)); o.start(); }
    this.g = g; this.f = f;
  }

  // Off for good. A shared context goes on without us.
  stop() { if (!this.x) return; for (const n of this.live.splice(0)) { try { n.stop(); } catch { /* never started */ } } this.last.disconnect(); if (!this.shared) this.x.close(); this.x = null; }

  burst(type, hz, q, vol, len, when = 0) {
    const x = this.x, t = x.currentTime + when, s = x.createBufferSource(), v = this.g(0, this.bus), fl = this.f(type, hz, q, v);
    s.buffer = this.noise; s.connect(fl);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.start(t, hash(Math.floor(t * 997)) * 2); s.stop(t + len + 0.02);
  }

  thud(vol, hz = 74, when = 0) {
    const x = this.x, t = x.currentTime + when, o = x.createOscillator(), v = this.g(0, this.bus);
    o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.5, t + 0.12); o.connect(v);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.005); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    o.start(t); o.stop(t + 0.2);
  }

  // ka-thump, one per axle
  joint(force, front) { if (this.x) { this.thud(force * (front ? 1.5 : 2), front ? 82 : 66); this.burst('bandpass', front ? 340 : 240, 0.8, force * 0.9, 0.09); } }
  wiper(dir) { if (this.x) { this.burst('bandpass', dir > 0 ? 900 : 620, 1.4, 0.045, 0.3); this.thud(0.07, dir > 0 ? 120 : 95, 0.02); } }
  crash(force) { if (this.x) { this.thud(clamp(force) * 0.9, 58); this.burst('lowpass', 1400, 0.5, clamp(force) * 0.7, 0.4); } }
  glitch() { if (this.x) { this.burst('highpass', 1800, 0.3, 0.13, 0.5); this.thud(0.3, 48); } }

  // `parked`: engine off, key out. What is left is the place.
  update(v, dream, under, outside, on, parked = false) {
    if (!this.x) return;
    const t = this.x.currentTime, set = (p, val, k = 0.06) => p.setTargetAtTime(val, t, k), sp = Math.abs(v.speed), hz = v.rpm / 60 * 2;
    for (const { o, k } of this.osc) set(o.frequency, hz * k * (1 - dream * 0.02), 0.03);
    set(this.engTone.frequency, 170 + v.load * 620 + v.rpm * 0.09);
    set(this.engVol.gain, parked ? 0 : 0.075 + v.load * 0.11, parked ? 0.4 : 0.06);
    set(this.tyre.vol.gain, 0.16 * smooth(0, 30, sp)); set(this.tyre.fl.frequency, 380 + sp * 16);
    set(this.spray.vol.gain, 0.05 * smooth(4, 30, sp) + 0.14 * smooth(0.12, 0.45, v.slip));
    set(this.wind.vol.gain, 0.2 * (sp / 32) ** 2); set(this.wind.fl.frequency, 180 + sp * 9);
    set(this.rain.vol.gain, parked ? 0 : outside ? 0.034 : 0.02);
    set(this.padVol.gain, 0.05 * smooth(0.3, 0.9, dream), 0.8);
    set(this.tone.frequency, (outside ? 15000 : 7600) * (1 - 0.72 * smooth(0.35, 0.95, dream)), 0.3);
    set(this.echo.gain, 0.03 + 0.5 * under + 0.24 * smooth(0.4, 1, dream), 0.08);
    set(this.master.gain, this.muted || !on ? 0 : 0.85, 0.12);
  }
}
