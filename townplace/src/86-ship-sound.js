// 86-ship-sound: everything heard on the ocean line, made in code.
// No audio files. Shares the village's mute key, so one choice holds in
// both places. Starts on the first touch or key, sleeps when hidden.
const KEY = 'townplace-sea-muted';
export class ShipSound {
  constructor() {
    try { this.muted = localStorage.getItem(KEY) === '1'; } catch { this.muted = false; }
    this.off = new URLSearchParams(location.search).has('nosea'); this.fry = 0; this.speed = 0;
    const wake = () => this.wake(); addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    document.addEventListener('visibilitychange', () => { if (this.c) document.hidden || this.muted ? this.c.suspend() : this.c.resume(); });
  }
  toggle() { this.muted = !this.muted; try { localStorage.setItem(KEY, this.muted ? '1' : '0'); } catch { /* private mode */ } this.wake(); if (this.c) this.muted ? this.c.suspend() : this.c.resume(); return this.muted; }
  wake() {
    if (this.c || this.muted || this.off) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.c = new AC(); this.out = c.createDynamicsCompressor(); this.out.connect(c.destination);
    const n = c.sampleRate * 3, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let p = 0, q = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; p = 0.985 * p + w * 0.06; q = 0.8 * q + w * 0.2; d[i] = p * 1.4 + q * 0.35; } const f = c.sampleRate * 0.06 | 0; for (let i = 0; i < f; i++) { const t = i / f; d[n - f + i] = d[n - f + i] * (1 - t) + d[i] * t; }
    const loop = (type, freq, Q, gain, rate = 1) => { const s = c.createBufferSource(), k = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; k.type = type; k.frequency.value = freq; k.Q.value = Q; g.gain.value = gain; s.connect(k); k.connect(g); g.connect(this.out); s.start(); return { k, g }; };
    this.sea = loop('lowpass', 620, 0.3, 0.16); this.wash = loop('bandpass', 1500, 0.5, 0.02, 1.3); this.pan = loop('highpass', 3200, 0.6, 0, 1.9);
    for (const [hz, depth, at] of [[0.09, 0.06, this.sea.g.gain], [0.13, 0.016, this.wash.g.gain], [0.09, 200, this.sea.k.frequency]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g); g.connect(at); o.start(); }
  }
  tone(freq, len, gain, { type = 'sine', to = freq, at = 0, attack = 0.005 } = {}) { const c = this.c; if (!c || this.muted) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + len + 0.05); }
  puff(freq, len, gain, { Q = 0.8, to = freq, at = 0, type = 'bandpass', rate = 1 } = {}) { const c = this.c; if (!c || this.muted) return; const s = c.createBufferSource(), k = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at; s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; k.type = type; k.Q.value = Q; k.frequency.setValueAtTime(freq, t); k.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(k); k.connect(g); g.connect(this.out); s.start(t, Math.random() * 2); s.stop(t + len + 0.05); }
  play(name, k = 0) {
    const T = (...a) => this.tone(...a), P = (...a) => this.puff(...a);
    switch (name) {
      case 'bell': for (const [m, g, l] of [[1, 0.2, 2.6], [2.02, 0.11, 1.9], [2.74, 0.08, 1.3], [4.1, 0.05, 0.8], [5.43, 0.03, 0.5]]) T(620 * m, l, g, { at: k }); P(3800, 0.05, 0.25, { at: k }); break;
      case 'count': T(430 + k * 46, 0.3, 0.12, { type: 'triangle' }); T(215 + k * 23, 0.2, 0.08); P(1800, 0.04, 0.16); break;
      case 'splash': P(1700, 0.5, 0.5, { to: 420 }); P(4200, 0.25, 0.14, { at: 0.04 }); T(160, 0.18, 0.12, { to: 70 }); break;
      case 'cast': P(900, 0.3, 0.2, { to: 3200, Q: 2 }); break;
      case 'bite': T(190, 0.14, 0.24, { to: 90 }); P(900, 0.2, 0.3); T(520, 0.1, 0.07, { type: 'square', at: 0.05 }); break;
      case 'reel': P(5200, 0.03, 0.12, { Q: 5 }); break;
      case 'land': T(392, 0.16, 0.12, { type: 'triangle' }); T(523, 0.18, 0.12, { type: 'triangle', at: 0.1 }); T(659, 0.34, 0.12, { type: 'triangle', at: 0.2 }); P(700, 0.2, 0.3, { at: 0.02 }); break;
      case 'snap': P(3200, 0.07, 0.4, { Q: 3 }); T(300, 0.25, 0.1, { to: 110, type: 'sawtooth' }); break;
      case 'stamp': T(110, 0.16, 0.5, { to: 52 }); P(600, 0.08, 0.5); break;
      case 'page': P(2600, 0.16, 0.16, { to: 5200, Q: 1.2 }); break;
      case 'knock': T(210, 0.07, 0.32, { to: 130 }); T(210, 0.07, 0.32, { to: 130, at: 0.19 }); P(900, 0.03, 0.3); P(900, 0.03, 0.3, { at: 0.19 }); break;
      case 'talk': for (let i = 0; i < 4; i++) T(150 + k * 42 + Math.random() * 40, 0.07, 0.06, { type: 'triangle', at: i * 0.085, to: 130 + k * 40 }); break;
      case 'call': T(330, 0.5, 0.12, { to: 440, type: 'triangle', attack: 0.06 }); T(300, 0.6, 0.035, { to: 410, type: 'triangle', at: 0.85, attack: 0.1 }); break;
      case 'tap': T(k ? 236 : 198, 0.08, 0.34, { to: k ? 150 : 124 }); P(950, 0.03, 0.3); break;
      case 'write': P(2100, 0.14, 0.05, { to: 3000, Q: 1.4 }); P(2600, 0.1, 0.04, { at: 0.17, Q: 1.4 }); break;
      case 'static': P(2600, 0.2, 0.13 * (1 - k * 0.8), { to: 1900, Q: 0.5 }); if (k > 0.3) T(300 + k * 120, 0.1, 0.03 * k, { type: 'triangle' }); break;
      case 'match': P(5200, 0.12, 0.3, { to: 2600, Q: 1.4 }); P(1500, 0.7, 0.13, { to: 700, at: 0.1 }); break;
      case 'bowl': T(1650, 0.14, 0.07); T(2470, 0.1, 0.04, { at: 0.01 }); break;
      case 'guest': for (const f of [98, 103.8, 146.8]) T(f, 3.2, 0.12, { attack: 0.5, type: 'triangle' }); P(300, 2.4, 0.1, { to: 2400, Q: 6 }); break;
      case 'right': [262, 330, 392, 523].forEach((f, i) => T(f, 0.7, 0.09, { at: i * 0.11, type: 'triangle' })); break;
      case 'wrong': T(174.6, 1.4, 0.13, { to: 155, type: 'triangle' }); T(184.9, 1.4, 0.1, { to: 146, type: 'triangle' }); break;
      case 'step': P(260, 0.07, 0.11, { Q: 1.4 }); break;
      case 'creak': T(92 + k * 30, 0.5, 0.025, { to: 118 + k * 30, type: 'sawtooth', attack: 0.18 }); break;
      case 'tie': [392, 494, 587].forEach((f, i) => T(f * 2 ** (Math.min(k, 10) / 24), 0.5, 0.075, { at: i * 0.07, type: 'triangle' })); break;
      case 'dawn': [392, 494, 587].forEach((f, i) => T(f, 1.4, 0.05, { at: i * 0.22, attack: 0.1 })); break;
      default:
    }
  }
  update() { if (!this.c) return; const t = this.c.currentTime; this.pan.g.gain.setTargetAtTime(this.fry * 0.11, t, 0.12); this.wash.g.gain.setTargetAtTime(0.02 + this.speed * 0.09, t, 0.4); }
}
