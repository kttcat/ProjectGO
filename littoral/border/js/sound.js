// What is added to the road's own sound: shoes on four kinds of floor, a
// loudspeaker, a gate, an oar nobody holds. All synthesised.
import { DreamSound } from '../../js/dreamsound.js';
import { Sound } from '../../js/audio.js';

// The Chinese line of each call, in Cantonese, for the loudspeaker.
export const SPOKEN = [
  ['loeng6 ceng1 dang1 dik1 , cing2 gwo3', 'loeng6 hung4 dang1 dik1 , cing2 gwo3'],
  ['am3 dik1 naa5 jat1 dou6 , mut6 jau5 jan4 hon3'],
  ['ming4 zi6 , zi6 gei2 daai3 zau2'],
];
const STILL = { speed: 0, rpm: 0, load: 0, slip: 0 };

export class Ears {
  constructor(shared = null) { this.base = new Sound(shared); this.dream = new DreamSound(); this.n = 0; this.creak = 0; }
  get muted() { return this.base.muted; }
  set muted(v) { this.base.muted = v; }
  get on() { return !!this.base.x; }
  start() { this.base.start(); this.dream.start(this.base); }
  stop() { this.base.stop(); this.dream.x = null; }
  step(floor, depth) {
    if (!this.on) return; const b = this.base, n = this.n++ % 2, k = n ? 1 : 0.86;
    if (depth > 0.03) { const d = Math.min(1, depth); b.burst('bandpass', 620 + 700 * (1 - d), 0.6, (0.07 + 0.1 * d) * k, 0.3 + 0.2 * d); b.burst('highpass', 2600, 0.3, 0.03 * k, 0.22, 0.05); return; }
    if (floor === 'sand') { b.burst('lowpass', 900, 0.4, 0.05 * k, 0.16); return; }
    b.thud(0.09 * k, floor === 'deck' ? 96 : 120); b.burst('bandpass', floor === 'deck' ? 1500 : 900, 1.1, (floor === 'deck' ? 0.045 : 0.028) * k, 0.05);
  }
  chime() { if (!this.on) return; [659, 523, 587, 392].forEach((hz, i) => this.dream.tone(hz, 1.5, 0.05, { when: i * 0.34, to: this.dream.far, attack: 0.01 })); }
  call(post, lamp = 0) { if (!this.on) return; this.chime(); setTimeout(() => this.on && this.dream.say(SPOKEN[post][lamp] ?? SPOKEN[post][0], 'radio'), 1500); }
  pass(as) { if (!this.on) return; this.base.thud(0.34, 70); this.base.burst('bandpass', 760, 1.6, 0.1, 0.12, 0.02); if (as === 'zh') this.dream.strike(392, 3, 0.06, 0.2); else { this.dream.tone(880, 0.12, 0.05, { when: 0.25 }); this.dream.tone(880, 0.12, 0.05, { when: 0.42 }); } }
  sea(up) { if (!this.on) return; this.base.burst('lowpass', up ? 420 : 760, 0.4, 0.28, 2.8, 0.5); this.dream.tone(up ? 46 : 62, 3, 0.12, { bend: up ? 1.3 : 0.75, attack: 0.8, when: 0.4 }); }
  found(id) { if (!this.on) return; if (id === 'phone') { this.dream.pickUp(); setTimeout(() => this.dream.hangUp(), 2600); } this.dream.strike({ phone: 330, board: 494, notice: 294, telly: 440 }[id], 2.6, 0.05, 0.1); }
  greet(id) { if (!this.on) return; if (id === 'earth') { this.dream.strike(523, 3.4, 0.06, 0.1); this.base.burst('highpass', 3000, 0.4, 0.03, 0.9, 0.2); } else { this.base.thud(0.4, 58, 0.25); this.base.burst('lowpass', 420, 0.6, 0.16, 0.7); this.dream.strike(196, 2.8, 0.06, 0.5); } }
  swept() { if (!this.on) return; this.base.burst('lowpass', 600, 0.4, 0.4, 2.2); this.base.thud(0.5, 52); }
  glitch() { if (this.on) this.base.glitch(); }
  board() { if (!this.on) return; this.base.thud(0.22, 110); this.base.burst('bandpass', 520, 2, 0.08, 0.3, 0.05); }
  horn() { if (!this.on) return; for (const hz of [73, 110, 146.5]) this.dream.tone(hz, 4.2, 0.07, { to: this.dream.far, attack: 0.6, type: 'triangle' }); }
  // s: { time, glitch, live, sea, tube, tv, ring, boat, under }
  update(dt, s) {
    if (!this.on) return; this.base.update(STILL, 0.15, s.under, true, s.live, true); this.dream.update(dt, { phase: s.live ? 'camp' : 'paused', time: s.time, glitch: s.glitch, sea: s.sea, tube: s.tube, stalk: s.tv });
    if (s.live && s.ring !== !!this.dream.ringing) this.dream.ring(s.ring);
    if (s.live && s.boat && (this.creak -= dt) < 0) { this.creak = 2.1; this.dream.tone(210, 0.35, 0.03, { type: 'sawtooth', bend: 1.25, attack: 0.1, to: this.dream.far }); this.base.burst('bandpass', 700, 0.5, 0.07, 0.6, 0.35); }
  }
}
