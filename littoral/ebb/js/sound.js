// All of it synthesised. Each room can be heard before it is seen, and no two
// sound alike: that is the map. Nothing here is meant to make anyone jump.
import { clamp, hash, smooth } from '../../js/config.js';

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export class Sound {
  constructor(shared = null) { this.shared = shared; this.live = []; this.muted = false; this.next = {}; this.beat = {}; this.note = 2; this.k = 0; }
  start() {
    if (this.x) { this.x.resume(); return; } const A = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!A) return; const x = this.x = this.shared?.() ?? new A(), keep = (n) => { this.live.push(n); return n; }, g = this.g = (v, to) => { const n = x.createGain(); n.gain.value = v; n.connect(to); return n; }, f = this.f = (t, hz, q, to) => { const n = x.createBiquadFilter(); n.type = t; n.frequency.value = hz; n.Q.value = q; n.connect(to); return n; };
    const comp = this.last = x.createDynamicsCompressor(); comp.connect(x.destination); this.master = g(0, comp); const len = x.sampleRate * 3.4, ir = x.createBuffer(2, len, x.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (hash(i, c) * 2 - 1) * (1 - i / len) ** 2.6; } const room = x.createConvolver(); room.buffer = ir; room.connect(g(0.5, this.master)); this.far = g(1, room); this.out = g(1, this.master);
    const nb = this.noise = x.createBuffer(1, x.sampleRate * 3, x.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = hash(i, 77) * 2 - 1; const hiss = (to, r = 1) => { const s = keep(x.createBufferSource()); s.buffer = nb; s.loop = true; s.playbackRate.value = r; s.connect(to); s.start(); }, bed = (t, hz, q, r) => { const v = g(0, this.out), n = f(t, hz, q, v); hiss(n, r); return { v: v.gain, n: n.frequency }; };
    this.wind = bed('bandpass', 300, 0.5, 0.6); this.tyre = bed('bandpass', 700, 0.4, 0.8); this.splash = bed('highpass', 1700, 0.3, 1); this.sea = bed('lowpass', 500, 0.3, 0.5); this.air = bed('bandpass', 900, 0.2, 0.3);
    this.eng = g(0, this.out); this.engTone = f('lowpass', 420, 0.9, this.eng); this.osc = [['sawtooth', 1, 0.4], ['square', 0.5, 0.35], ['triangle', 2, 0.25], ['sawtooth', 0.502, 0.3]].map(([t, k, v]) => { const o = keep(x.createOscillator()); o.type = t; o.connect(g(v, this.engTone)); o.start(); return { o, k }; });
    this.padV = g(0, this.far); this.pads = [146.8, 220, 293.7, 329.6, 440].map((hz, i) => { const o = keep(x.createOscillator()); o.frequency.value = hz; o.detune.value = (i % 2 ? 5 : -5); o.connect(g(0.16, this.padV)); o.start(); return o; });
  }
  stop() { if (!this.x) return; for (const n of this.live.splice(0)) n.stop(); this.last.disconnect(); if (!this.shared) this.x.close(); this.x = null; }
  tone(hz, len, vol, { type = 'sine', to = this.out, when = 0, bend = 1, attack = 0.006, pan = 0 } = {}) { if (!this.x || vol < 0.0004) return; const t = this.x.currentTime + when, o = this.x.createOscillator(), v = this.x.createGain(); o.type = type; o.frequency.setValueAtTime(hz, t); if (bend !== 1) o.frequency.exponentialRampToValueAtTime(hz * bend, t + len); v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + attack); v.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(v); let end = v; if (pan && this.x.createStereoPanner) { end = this.x.createStereoPanner(); end.pan.value = clamp(pan, -1, 1); v.connect(end); } end.connect(to); o.start(t); o.stop(t + len + 0.03); o.onended = () => end.disconnect(); }
  puff(type, hz, q, vol, len, { when = 0, pan = 0, to = this.out } = {}) { if (!this.x || vol < 0.0004) return; const x = this.x, t = x.currentTime + when, s = x.createBufferSource(), p = x.createStereoPanner?.() ?? this.g(1, to), v = this.g(0, p), n = this.f(type, hz, q, v); if (p.pan) { p.pan.value = clamp(pan, -1, 1); p.connect(to); } s.buffer = this.noise; s.connect(n); v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + len * 0.2); v.gain.exponentialRampToValueAtTime(0.0001, t + len); s.start(t, Math.random() * 2); s.stop(t + len + 0.02); s.onended = () => p.disconnect(); }
  bell(hz, vol, o = {}) { for (const [k, v, l] of [[1, 1, 1], [2.01, 0.34, 0.6], [3.9, 0.12, 0.3]]) { this.tone(hz * k, 1.9 * l, vol * v, o); this.tone(hz * k, 2.2 * l, vol * v * 0.9, { ...o, to: this.far }); } }

  take() { [0, 4, 7].forEach((n, i) => this.bell(440 * 2 ** (n / 12), 0.07, { when: i * 0.09 })); }
  home(n) { for (let i = 0; i < n; i++) [0, 4, 7, 12].forEach((k, j) => this.bell(349 * 2 ** ((k + i * 2) / 12), 0.065, { when: i * 0.5 + j * 0.11 })); }
  door() { [12, 7, 4, 0].forEach((n, i) => this.bell(523 * 2 ** (n / 12), 0.05, { when: i * 0.06 })); this.puff('bandpass', 700, 0.4, 0.07, 0.9); }
  click() { this.tone(1500, 0.03, 0.04, { type: 'triangle' }); this.tone(220, 0.07, 0.06, { when: 0.01 }); }
  kick() { this.puff('lowpass', 500, 0.6, 0.16, 0.18); for (let i = 0; i < 4; i++) this.tone(70 + i * 6, 0.1, 0.1, { type: 'triangle', when: 0.16 + i * 0.085 }); }
  bump(k) { this.tone(84, 0.14, clamp(k) * 0.3, { bend: 0.6 }); this.puff('lowpass', 900, 0.5, clamp(k) * 0.16, 0.2); }
  wave() { this.puff('lowpass', 700, 0.3, 0.22, 2.6); }
  step(wet) { this.puff(wet ? 'bandpass' : 'lowpass', wet ? 1300 : 520, 0.6, wet ? 0.05 : 0.035, wet ? 0.2 : 0.08); }

  // One room, `v` loud, `pan` to the side.
  room(id, v, pan, dt) {
    const due = (every, f) => { this.next[id] = (this.next[id] ?? hash(id.length, 5) * every) - dt; if (this.next[id] <= 0) { this.next[id] += every; if (this.next[id] < 0) this.next[id] = every; f(this.beat[id] = (this.beat[id] ?? -1) + 1); } }, o = { pan };
    ({
      stove: () => due(0.16, (n) => { this.tone(260 + hash(n, 1) * 320, 0.06, v * 0.06, { ...o, bend: 1.5 }); if (n % 46 === 0) this.tone(1900, 1.9, v * 0.035, { ...o, attack: 0.8, bend: 1.12 }); }),
      lights: () => due(0.31, (n) => { const M = [7, 4, 4, 9, 4, 4, 7, 4, 4, 5, 2, 2, 7, 4, 4, 12, 7, 7, 9, 5, 2, 0, 4, 7], k = M[n % 24]; this.bell(523 * 2 ** (k / 12) * (1 - 0.004 * (n % 3)), v * (n % 3 ? 0.04 : 0.075), o); }),                 // a tune in three, made up here
      canvas: () => due(0.085, (n) => this.puff('bandpass', n % 2 ? 2100 : 1700, 2, v * 0.07, 0.045, o)),
      peach: () => due(1.5, (n) => { this.tone(100, 1.7, v * 0.07, { ...o, type: 'triangle', attack: 0.3 }); if (n % 3 === 0) [0, 4].forEach((k, i) => this.bell(784 * 2 ** (-k / 12), v * 0.06, { ...o, when: i * 0.32 })); }),
      blanket: () => due(0.5, () => this.puff('highpass', 2400, 0.3, v * 0.055, 0.7, o)),
      cake: () => due(0.9, (n) => { if (n % 4 < 3) this.bell(659 * 2 ** (SCALE[(n * 3) % 5] / 12), v * 0.055, o); }),
      radio: () => due(0.5, (n) => { this.puff('bandpass', 1500, 0.8, v * 0.06, 0.6, o); if (n % 10 > 5 && n % 10 < 9) this.tone(n % 10 === 8 ? 1320 : 880, n % 10 === 8 ? 0.5 : 0.11, v * 0.05, o); }),
      boots: () => due(0.8, (n) => { const hz = 620 + hash(n, 9) * 700; this.tone(hz, 0.12, v * 0.1, { ...o, bend: 1.7 }); this.tone(hz, 0.16, v * 0.12, { ...o, bend: 1.7, to: this.far }); }),
      phone: () => due(3.2, () => { for (const w of [0, 0.55]) for (let i = 0; i < 8; i++) this.tone(i % 2 ? 1180 : 960, 0.06, v * 0.05, { ...o, type: 'triangle', when: w + i * 0.045 }); }),
    })[id]?.();
  }

  update(dt, s) { // s: { on, riding, v, load, depth, rough, sea, dusk, rooms: [id, v, pan][] }
    if (!this.x) return; const t = this.x.currentTime, set = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k), sp = Math.abs(s.v), gear = sp < 6 ? sp / 6 : sp < 12 ? 0.45 + (sp - 6) / 12 : 0.55 + (sp - 12) / 24, hz = 24 + gear * 62 + s.load * 7;
    set(this.master.gain, this.muted || !s.on ? 0 : 0.8, 0.15); for (const { o, k } of this.osc) set(o.frequency, hz * k, 0.04); set(this.engTone.frequency, 240 + s.load * 420 + sp * 16); set(this.eng.gain, s.riding ? 0.05 + s.load * 0.05 : 0, s.riding ? 0.06 : 0.3);
    set(this.wind.v, 0.012 + 0.11 * (sp / 24) ** 2); set(this.wind.n, 240 + sp * 26); set(this.tyre.v, s.riding ? 0.05 * smooth(1, 16, sp) * (1 + s.rough) : 0); set(this.tyre.n, 420 + sp * 24 - s.rough * 200); set(this.splash.v, s.riding ? 0.13 * smooth(1, 9, sp) * smooth(0.02, 0.25, s.depth) : 0);
    const swell = 0.5 + 0.3 * Math.sin(s.time * 0.7) + 0.2 * Math.sin(s.time * 0.41 + 1); set(this.sea.v, 0.02 + 0.2 * s.sea * swell, 0.3); set(this.sea.n, 300 + 700 * swell, 0.3); set(this.air.v, 0.008); set(this.padV.gain, 0.05 + 0.05 * s.dusk, 1.2); if (!s.on) return;
    for (const [id, v, pan] of s.rooms) if (v > 0.012) this.room(id, v, pan, dt); this.note -= dt; if (this.note <= 0) { const n = this.k++; this.note = 2.2 + hash(n, 3) * 4.5; const hz2 = 293.7 * 2 ** (SCALE[Math.floor(hash(n, 4) * 8)] / 12); this.tone(hz2, 3.4, 0.05, { to: this.far, attack: 0.05 }); this.tone(hz2 * 2, 2.2, 0.016, { to: this.far, attack: 0.03 }); }
  }
}
