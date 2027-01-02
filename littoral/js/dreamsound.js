// The night's other sounds, all synthesised: a train closing its doors in an
// empty station, a television nobody switched off, a slow Cantonese radio,
// water, a bell, a telephone, hooves, a carousel. Nothing here is a recording
// and no railway's or broadcaster's own sound is copied.

// Jyutping -> formants. Rough on purpose: it has to sound like a voice heard
// through a wall, close enough to follow with the caption in front of you.
const VOWEL = { aa: [820, 1280, 2500], a: [680, 1330, 2500], e: [520, 1850, 2550], i: [290, 2250, 3000], o: [520, 860, 2450], u: [330, 760, 2350], oe: [500, 1450, 2350], eo: [460, 1380, 2350], yu: [280, 1950, 2300], m: [260, 1000, 2100], n: [270, 1450, 2300], ng: [280, 900, 2300] };
const PITCH = { 1: [168, 166], 2: [112, 160], 3: [138, 136], 4: [106, 82], 5: [106, 132], 6: [120, 116] };
const NOISY = { s: [5200, 0.14, 0.5], z: [4300, 0.06, 0.35], c: [4300, 0.13, 0.5], h: [1500, 0.09, 0.22], f: [3200, 0.1, 0.26], k: [1900, 0.05, 0.4], t: [3600, 0.04, 0.42], p: [900, 0.04, 0.36], g: [1700, 0.02, 0.24], d: [3000, 0.02, 0.24], b: [700, 0.02, 0.22], gw: [1200, 0.03, 0.24], kw: [1200, 0.06, 0.34] };
export function parse(text) {
  return text.trim().split(/\s+/).map((w) => {
    if (w === ',' || w === '.') return { rest: w === ',' ? 0.34 : 0.75 };
    const m = /^(ng(?=[aeiou])|gw|kw|[bpmfdtnlgkhzcsjw])?(aa|yu|oe|eo|[aeiou]|m|ng)(ng|[iumnptk])?([1-6])$/.exec(w);
    if (!m) throw new Error(`jyutping: ${w}`);
    return { on: m[1], v: m[2], end: m[3], tone: +m[4] };
  });
}

export class DreamSound {
  // `base` is the running Sound: same context, same bus, same echo.
  start(base) {
    if (this.x || !base.x) return;
    const x = this.x = base.x, { g, f } = base; this.b = base;
    this.out = g(1, base.bus); this.far = g(0.9, base.echo);          // dry, and only the room
    const hiss = (to, rate = 1) => { const s = base.keep(x.createBufferSource()); s.buffer = base.noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); return s; };
    const osc = (type, hz, to) => { const o = base.keep(x.createOscillator()); o.type = type; o.frequency.value = hz; o.connect(to); o.start(); return o; };

    // Voice: a buzz and some breath through three resonances...
    const set = x.createGain(); this.set = {};
    const make = (drive, lo, hi, level) => {
      const hp = f('highpass', lo, 0.7, x.createGain()), end = x.createGain(), lp = f('lowpass', hi, 0.8, end), sh = x.createWaveShaper(), c = new Float32Array(513);
      for (let i = 0; i < 513; i++) { const v = i / 256 - 1; c[i] = Math.tanh(v * drive) / Math.tanh(drive); }
      sh.curve = c; hp.disconnect(); hp.connect(sh); sh.connect(lp); end.gain.value = level; end.connect(this.out); end.connect(this.far); return { in: hp, end };
    };
    this.set.radio = make(5, 420, 2500, 0.3); this.set.phone = make(2.2, 300, 3300, 0.36);
    const mouth = this.mouth = g(0, set); set.gain.value = 1; this.line = set;
    this.buzz = x.createOscillator(); this.buzz.type = 'sawtooth'; this.buzz.frequency.value = 120;
    const vib = g(1.6, this.buzz.frequency); osc('sine', 4.6, vib); this.buzz.start();
    this.form = [[1, 7], [0.55, 11], [0.28, 13]].map(([v, q]) => { const fl = f('bandpass', 500, q, g(v * 2.6, mouth)); this.buzz.connect(fl); return fl; });
    this.breath = g(0, set); this.hissF = f('bandpass', 4000, 0.9, this.breath); hiss(this.hissF, 1);

    // ...and beds that fade in and out with the place.
    const bed = (v = 0) => g(v, this.out);
    this.carrier = bed(); hiss(f('bandpass', 1700, 0.5, this.carrier), 1.3);              // radio static
    this.whistle = g(0, this.out); this.wo = osc('sine', 1150, this.whistle);
    this.tv = bed(); hiss(f('highpass', 2300, 0.4, this.tv), 1.6); osc('square', 100, f('lowpass', 420, 0.8, g(0.12, this.tv))); osc('sine', 7867, g(0.05, this.tv));
    this.seaVol = bed(); this.seaTone = f('lowpass', 520, 0.3, this.seaVol); hiss(this.seaTone, 0.45);
    this.rail = bed(); hiss(f('bandpass', 190, 0.8, this.rail), 0.6); this.squeal = g(0, this.far); this.sq = osc('triangle', 1870, this.squeal);
    this.hum = bed(); for (const hz of [100, 200, 300.6]) osc('sawtooth', hz, f('lowpass', 700, 0.4, g(0.22, this.hum)));  // fluorescent ballast
    this.waltzBus = g(0, this.out); this.waltzBus.connect(g(0.8, this.far));
    this.beat = 0; this.note = 0; this.step = 0;
  }

  tone(hz, len, vol, { type = 'sine', to = this.out, when = 0, bend = 1, attack = 0.005 } = {}) {
    if (!this.x) return;
    const t = this.x.currentTime + when, o = this.x.createOscillator(), v = this.x.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, t); if (bend !== 1) o.frequency.exponentialRampToValueAtTime(hz * bend, t + len);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + attack); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(v); v.connect(to); o.start(t); o.stop(t + len + 0.03); o.onended = () => v.disconnect();
  }
  strike(hz, len, vol, when = 0) { if (!this.x) return; for (const [k, v, l] of [[1, 1, 1], [2.01, 0.5, 0.7], [2.76, 0.42, 0.55], [5.4, 0.2, 0.25]]) { this.tone(hz * k, len * l, vol * v, { when }); this.tone(hz * k, len * l, vol * v * 0.9, { when: when + 0.03, to: this.far }); } }

  // Doors closing, four platforms away: quick even beeps, mostly echo.
  doors() { if (!this.x) return; for (let i = 0; i < 9; i++) { this.tone(1046, 0.085, 0.045, { type: 'triangle', when: i * 0.17 }); this.tone(1046, 0.1, 0.16, { type: 'triangle', when: i * 0.17 + 0.05, to: this.far }); } this.tone(784, 0.5, 0.1, { type: 'triangle', when: 1.6, to: this.far }); }
  bell(k = 1) { this.strike(523, 5.5, 0.15 * k); this.strike(523 * 0.997, 5, 0.06 * k, 0.9); }
  ring(on) { this.ringing = on; this.ringT = 0; }
  pickUp() { this.tone(900, 0.04, 0.12, { type: 'square' }); this.tone(440, 0.2, 0.05, { when: 0.1 }); }
  hangUp() { for (let i = 0; i < 4; i++) this.tone(425, 0.3, 0.06, { when: i * 0.6, attack: 0.02 }); }
  warn(side, n) { const hz = 660 * 2 ** ((n % 5) / 12); this.tone(hz, 0.16, 0.06); this.tone(hz * 1.5, 0.3, 0.045, { when: 0.12 }); this.tone(hz * 1.5, 0.4, 0.06, { when: 0.16, to: this.far }); }
  catch(n) { const hz = 392 * 2 ** ([0, 2, 4, 7, 9, 12][n % 6] / 12); this.strike(hz, 1.6, 0.11); this.strike(hz * 1.5, 1.4, 0.07, 0.07); }
  // One of eight, setting off. Mostly heard from across the water.
  setOff(i) { const hz = 294 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][i % 8] / 12); this.tone(hz, 3.2, 0.035, { attack: 0.02 }); this.tone(hz * 2.005, 2.6, 0.05, { to: this.far, when: 0.12, attack: 0.02 }); this.tone(hz * 3.01, 1.4, 0.02, { to: this.far, when: 0.12 }); }
  miss() { this.tone(210, 0.5, 0.05, { type: 'triangle', bend: 0.7 }); }
  scrape() { if (!this.x) return; this.b.burst('bandpass', 1450, 3, 0.16, 0.55); this.tone(620, 0.5, 0.05, { type: 'sawtooth', bend: 1.7, attack: 0.05 }); this.strike(784, 4, 0.05, 0.45); }

  // Camp noises: a switch, canvas, a pan, a can. Small on purpose.
  click() { this.tone(1900, 0.03, 0.05, { type: 'square' }); this.tone(240, 0.05, 0.08, { when: 0.01 }); }
  cloth() { if (!this.x) return; this.b.burst('bandpass', 900, 0.6, 0.07, 0.5); this.b.burst('bandpass', 1500, 0.8, 0.05, 0.3, 0.35); }
  simmer() { if (!this.x) return; this.b.burst('bandpass', 2300, 0.5, 0.022, 0.5); this.tone(150 + Math.random() * 90, 0.06, 0.03, { bend: 1.6 }); }
  can() { if (!this.x) return; this.tone(2600, 0.03, 0.05, { type: 'square' }); this.b.burst('highpass', 3600, 0.4, 0.09, 0.5, 0.03); }
  done(n) { this.strike(330 * 2 ** ([0, 2, 4, 7, 9][n % 5] / 12), 2.4, 0.07); }

  say(text, where = 'radio') {
    if (!this.x) return;
    const set = this.set[where], slow = where === 'radio' ? 0.43 : 0.3, up = where === 'radio' ? 0.86 : 1.62;
    this.line.disconnect(); this.line.connect(set.in);
    const P = [this.buzz.frequency, this.mouth.gain, this.breath.gain, this.hissF.frequency, ...this.form.map((v) => v.frequency)], t0 = this.x.currentTime + 0.25;
    for (const p of P) p.cancelScheduledValues(0);
    this.mouth.gain.setValueAtTime(0, t0 - 0.1); this.breath.gain.setValueAtTime(0, t0 - 0.1);
    let t = t0;
    for (const y of parse(text)) {
      if (y.rest) { t += y.rest * (where === 'radio' ? 1.3 : 1); continue; }
      const on = NOISY[y.on], open = t + (on ? on[1] : y.on ? 0.05 : 0.01), stop = 'ptk'.includes(y.end || '-'), len = stop ? slow * 0.5 : slow, end = open + len, [a, b] = PITCH[y.tone], V = VOWEL[y.v], k = where === 'phone' ? 1.14 : 1;
      if (on) { this.hissF.frequency.setValueAtTime(on[0], t); this.breath.gain.setValueAtTime(0, t); this.breath.gain.linearRampToValueAtTime(on[2], t + 0.012); this.breath.gain.linearRampToValueAtTime(0, open + 0.03); }
      this.buzz.frequency.setValueAtTime(a * up, t); this.buzz.frequency.linearRampToValueAtTime((a * 0.7 + b * 0.3) * up, open + len * 0.45); this.buzz.frequency.linearRampToValueAtTime(b * up, end);
      const from = y.on === 'j' ? VOWEL.i : y.on === 'w' || y.on === 'gw' || y.on === 'kw' ? VOWEL.u : VOWEL[y.on] ?? V, to = { i: VOWEL.i, u: VOWEL.u, m: VOWEL.m, n: VOWEL.n, ng: VOWEL.ng }[y.end];
      this.form.forEach((fl, i) => { fl.frequency.setValueAtTime(from[i] * k, t); fl.frequency.linearRampToValueAtTime(V[i] * k, open + 0.07); fl.frequency.setValueAtTime(V[i] * k, open + len * 0.5); if (to) fl.frequency.linearRampToValueAtTime((V[i] * 0.3 + to[i] * 0.7) * k, end); });
      const m = this.mouth.gain; m.setValueAtTime(0.0001, on ? open - 0.01 : t); m.linearRampToValueAtTime(0.9, open + 0.04); m.setValueAtTime(0.75, end - 0.06); m.linearRampToValueAtTime(stop ? 0 : 0.12, end); m.linearRampToValueAtTime(0, end + 0.05);
      t = end + 0.035;
    }
    this.busyTo = where === 'radio' ? t : 0;
  }

  update(dt, S) {
    if (!this.x) return;
    const now = this.x.currentTime, set = (p, v, k = 0.12) => p.setTargetAtTime(v, now, k), live = ['drive', 'done', 'camp'].includes(S.phase) ? 1 : 0, hush = 1 - 0.85 * (S.hush ?? 0);
    const talk = now < (this.busyTo ?? 0) ? 1 : 0, tune = 0.5 + 0.5 * Math.sin(S.time * 0.37);
    set(this.carrier.gain, live * hush * (0.012 + talk * 0.03 + S.glitch * 0.12), 0.05); set(this.whistle.gain, live * hush * (0.0015 + talk * 0.004) * tune); set(this.wo.frequency, 900 + 700 * Math.sin(S.time * 0.21) + S.glitch * 900, 0.2);
    set(this.tv.gain, live * hush * (0.05 * (S.stalk ?? 0) + 0.1 * S.glitch), 0.07);
    // Waves: two slow swells that never quite line up.
    const swell = 0.45 + 0.35 * Math.sin(S.time * 0.72) + 0.2 * Math.sin(S.time * 0.43 + 1);
    set(this.seaVol.gain, live * (S.sea ?? 0) * (0.1 + 0.22 * swell) * (1 + 0.6 * (S.hush ?? 0)), 0.25); set(this.seaTone.frequency, 320 + 900 * swell, 0.3);
    set(this.rail.gain, live * 0.55 * (S.train ?? 0)); set(this.squeal.gain, live * 0.035 * (S.train ?? 0)); set(this.sq.frequency, 1870 + 90 * Math.sin(S.time * 3));
    set(this.hum.gain, live * (0.05 * (S.site ?? 0) + 0.035 * (S.tube ?? 0)));
    if (!live) return;
    if (this.ringing) { this.ringT -= dt; if (this.ringT <= 0) { this.ringT = 3; for (const w of [0, 0.6]) for (let i = 0; i < 9; i++) this.tone(i % 2 ? 1370 : 1120, 0.07, 0.085, { type: 'triangle', when: w + i * 0.045 }); } }
    if (S.hoof > 0.03) { // three beats and a breath
      this.beat += dt * 2.35; if (this.beat >= 1) this.beat -= 1;
      const k = this.beat < 0.16 ? 0 : this.beat < 0.34 ? 1 : this.beat < 0.52 ? 2 : 3;
      if (k !== this.step) { this.step = k; if (k < 3) { this.b.thud(0.34 * S.hoof, [92, 84, 70][k]); this.b.burst('bandpass', 900 + k * 180, 1.4, 0.12 * S.hoof, 0.07); } }
    }
    set(this.waltzBus.gain, (S.waltz ?? 0) * 0.9, 0.3);
    if (S.waltz > 0.02) { // an original tune in three, a little flat, running down
      this.note -= dt; if (this.note <= 0) {
        const M = [12, 0, 7, 11, 0, 7, 9, 5, 9, 7, 0, 4, 5, 2, 9, 4, 0, 7, 2, 7, 11, 0, 4, 7], i = this.tuneAt = ((this.tuneAt ?? -1) + 1) % M.length, hz = 587 * 2 ** (M[i] / 12) * (1 - 0.006 * (i % 5));
        this.tone(hz, 0.9, 0.06, { to: this.waltzBus }); this.tone(hz * 3.01, 0.25, 0.02, { to: this.waltzBus }); if (i % 3 === 0) this.tone(hz / 4, 0.7, 0.05, { type: 'triangle', to: this.waltzBus });
        this.note = 0.27 + 0.03 * (i % 3);
      }
    }
  }
}
