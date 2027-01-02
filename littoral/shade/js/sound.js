// The fight, heard. All synthesised on top of ../../js/audio.js, and kept low:
// nothing here is ever louder than your own umbrella. Something that is going
// to happen ticks first, as it is drawn first.
import { DreamSound } from '../../js/dreamsound.js';
import { Sound } from '../../js/audio.js';

const STILL = { speed: 0, rpm: 0, load: 0, slip: 0 }, SCALE = [392, 440, 523, 587, 659, 784, 880, 1047];
export class Ears {
  constructor(shared = null) { this.base = new Sound(shared); this.dream = new DreamSound(); this.n = 0; this.last = {}; this.t = 0; }
  get muted() { return this.base.muted; }
  set muted(v) { this.base.muted = v; }
  get on() { return !!this.base.x; }
  start() { this.base.start(); this.dream.start(this.base); }
  stop() { this.base.stop(); this.dream.x = null; }
  // No more than one of a kind within a moment, or a crowd becomes a roar.
  free(k, gap) { if (!this.on || this.t - (this.last[k] ?? -9) < gap) return false; this.last[k] = this.t; return true; }
  play(e, far = 0) {
    const b = this.base, d = this.dream, k = 1 / (1 + far * 0.08);
    if (e.k === 'swing' && this.free('swing', 0.05)) b.burst('bandpass', [900, 1100, 620][e.link], 0.8, e.link === 2 ? 0.16 : 0.1, e.link === 2 ? 0.26 : 0.15);
    if (e.k === 'hit' && this.free('hit', 0.045)) { b.thud(e.hard ? 0.3 : 0.17, e.hard ? 78 : 118); b.burst('highpass', 3200, 0.5, 0.05, 0.07); }
    if (e.k === 'gone' && this.free('gone', 0.05)) d.strike(SCALE[this.n++ % SCALE.length], 1.6, 0.045, 0.02);
    if (e.k === 'piece' && this.free('piece', 0.04)) d.tone(880 + (this.n++ % 4) * 110, 0.16, 0.025);
    if (e.k === 'wind' && this.free('wind', 0.09)) { d.tone(210, 0.09, 0.04 * k, { type: 'triangle' }); d.tone(210, 0.09, 0.04 * k, { type: 'triangle', when: 0.22 }); }
    if (e.k === 'dash' && this.free('dash', 0.08)) b.burst('bandpass', e.kind === 3 ? 240 : 520, 0.6, (e.kind === 3 ? 0.26 : 0.1) * k, e.kind === 3 ? 1.1 : 0.34);
    if (e.k === 'slam' && this.free('slam', 0.1)) { b.thud(0.34 * k, 62); b.burst('bandpass', 1500, 2.4, 0.11 * k, 0.4); }
    if (e.k === 'drop' && this.free('drop', 0.06)) b.burst('bandpass', 1300, 0.7, 0.07 * k, 0.16);
    if (e.k === 'box') { b.thud(0.2, 150); b.burst('bandpass', 1900, 1.2, 0.08, 0.12); }
    if (e.k === 'roll') b.burst('bandpass', 700, 0.6, 0.07, 0.2); if (e.k === 'open') { b.burst('lowpass', 900, 0.5, 0.26, 0.32); b.thud(0.3, 92); } if (e.k === 'beam') { b.burst('bandpass', 2400, 4, 0.05, 0.05); d.tone(294, 0.9, 0.035, { type: 'triangle', attack: 0.1 }); }
    if (e.k === 'touch') { b.burst('lowpass', 480, 0.5, 0.3, 0.7); b.thud(0.26, 56); } if (e.k === 'door') d.tone(660, 0.3, 0.03, { bend: 0.8 });
    if (e.k === 'wave') d.strike(196, 2.6, 0.05, 0.1); if (e.k === 'over') { b.burst('lowpass', e.how === 'sea' ? 420 : 760, 0.4, 0.26, 2.8); d.strike(e.how === 'sea' ? 196 : 523, 3, 0.05, 0.4); }
  }
  // One more lamp is on: a small bell, a step higher each time.
  lamp(n) { if (this.free('lamp', 0.06)) this.dream.strike(SCALE[n % SCALE.length] * 2, 1.9, 0.022, 0.02); }
  step(wet) { if (!this.on) return; const b = this.base; if (wet > 0.03) b.burst('bandpass', 1100 - 500 * Math.min(1, wet), 0.6, 0.045 + 0.05 * Math.min(1, wet), 0.22); else b.thud(0.05, 124); }
  update(dt, s) { this.t += dt; if (!this.on) return; this.base.update(STILL, 0.15, 0.12, true, s.live, true); this.dream.update(dt, { phase: s.live ? 'camp' : 'paused', time: s.time, glitch: 0, sea: s.sea, tube: 0.25, stalk: 0 }); }
}
