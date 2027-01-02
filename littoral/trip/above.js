// The ruins once the sea is at your feet: when the camera goes up, and what
// swims underneath. Nothing in here draws or listens, so that all of it can be
// played in Node (tools/test_littoral_above.mjs). The picture is below.js.
//
//   The morning is for looking around. Until the sea has turned and come some
//   way in, nothing in this file happens at all. After that the height of the
//   water under you decides: close to it you see the street from above, uphill
//   you are back on the ground. The less is left of you, the sooner it goes up.
//
//   Something long came in with the water. It cannot be fought and it does not
//   hunt: it turns towards noise, and noise only carries where there is water.
//   Let go of the throttle, or go uphill. Every step of it can be seen coming.
import { clamp, hash, lerp } from '../js/config.js';
import { ground } from '../ebb/js/config.js';

export const VIEW = {
  gate: 0.1,                 // m: the sea has to stand this high before any of it starts
  near: [0.95, 0.35],        // m of dry ground left under you when the camera goes up, at SAN 0 and 100
  leave: 0.7,                // m more than that before it comes down again
  stay: 4,                   // s it keeps to a decision
  rise: 1.7,                 // s from one view to the other
  pitch: 0.84,               // rad below the horizon
  ride: [18, 27], foot: 12.5, // m away: on the bike, slow and fast; on foot
  fov: 42, fovTall: 58,      // deg, on a wide and on an upright screen
  tail: 11,                  // m more once it has turned over: there is a tail to come
  heed: 44, back: 8, lean: 1.6, // m: with it this near the camera steps back, and a little towards it;
                             // not further, or you end up behind the subtitles
};

// Which of the two views. k: 0 on the ground .. 1 above.
export class Above {
  constructor() { this.reset(); }
  reset() { this.on = false; this.k = 0; this.since = VIEW.stay; this.times = 0; }
  // spare: m of dry ground between your feet and the sea, negative in the water.
  update(dt, { level, spare, san, deck = false }, cut = false) {
    this.since += dt; const at = lerp(...VIEW.near, clamp(san / 100)), want = !deck && level > VIEW.gate && spare < at + (this.on ? VIEW.leave : 0);
    if (want !== this.on && (deck || this.since >= VIEW.stay)) { this.on = want; this.since = 0; if (want) this.times++; }
    this.k = cut ? +this.on : clamp(this.k + (this.on ? dt : -dt) / VIEW.rise); return this.k;
  }
}

export const DEEP = {
  gate: 0.2,                 // m: the sea level it comes in with
  need: 0.35,                // m of water it can swim in. The rest of it is shadow
  drift: 3.4, come: 5.4,     // m/s, by itself and towards a noise. A wet bike does 7
  ear: [80, 50],             // m it hears an engine over, at SAN 0 and 100
  step: 15,                  // m it hears somebody wading over
  hear: 1.5, forget: 0.4,    // s of full noise until it turns; share of that lost per quiet second
  rise: 2.6,                 // s between the water going round and the back coming up
  reach: 7,                  // m around that point
  rest: 12,                  // s it hears nothing afterwards
  wake: 3.5,                 // s before the end of that its shadow is back
  cost: 12, push: 9,         // SAN, and m the wave carries you, always towards higher ground
  long: 24,                  // m
  hush: 30,                  // m: with it this near the arrow to the next room is put away
  turn: 6.5,                 // m, the circle it needs to turn round in
  about: 70,                 // m from you that it keeps within, where the water allows
};
const wet = (x, z, level) => level - ground(x, z);

export class Deep {
  constructor(city) {
    this.city = city; this.nodes = [...city.nodes.values()];
    // Places to swim to: along every street, not only where two of them meet.
    this.spots = city.segs.flatMap(({ a, b }) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 18)); return Array.from({ length: n }, (_, i) => ({ x: a[0] + (b[0] - a[0]) * (i + 0.5) / n, z: a[1] + (b[1] - a[1]) * (i + 0.5) / n })); });
    this.reset();
  }
  reset() { Object.assign(this, { mode: 'away', x: 0, z: 0, yaw: Math.PI, line: null, i: 0, heard: 0, aim: null, t: 0, n: 0, turned: 0, hits: 0, trail: [], seen: false }); }
  get out() { return this.mode !== 'away'; }

  // By street, and only where it is deep enough to swim. null: no way.
  way(x, z, level) {
    const w = this.city.way(this.x, this.z, x, z, (a, b) => wet(a, b, level) < DEEP.need); if (!w) return null;
    const line = w.line.filter(([a, b]) => wet(a, b, level) >= DEEP.need); return line.length ? line : null;
  }
  // Somewhere else that is under water: not on top of whoever is about, and
  // not at the other end of town either, or nobody would ever see it.
  wander(level, from) {
    const seen = this.spots.filter((q) => wet(q.x, q.z, level) > DEEP.need + 0.25 && Math.hypot(q.x - this.x, q.z - this.z) > 20), far = (q) => Math.hypot(q.x - from.x, q.z - from.z), near = seen.filter((q) => far(q) > 22 && far(q) < DEEP.about), list = near.length ? near : seen.sort((a, b) => far(a) - far(b)).slice(0, 4);
    for (let k = 0; k < 6 && list.length; k++) { const q = list[Math.floor(hash(this.n++, 611) * list.length)]; const l = this.way(q.x, q.z, level); if (l) { this.go(l); return; } }
    this.line = null;
  }
  go(line) { this.line = line; this.i = 0; }
  // In from the harbour, by the widest street that is deep enough.
  enter(level) { const q = this.nodes.filter((n) => wet(n.x, n.z, level) > DEEP.need).sort((a, b) => b.z - a.z || Math.abs(a.x) - Math.abs(b.x))[0]; if (!q) return false; Object.assign(this, { mode: 'drift', x: q.x, z: q.z, trail: [] }); for (let d = 0; d <= DEEP.long + 2; d += 0.8) this.trail.push([q.x, q.z + d]); return true; }

  swim(dt, v) {
    // Too long to turn on the spot: it goes round, tighter only when what it
    // wants is close by, so that it never circles around it for ever.
    let left = v * dt; while (this.line && left > 0) {
      const [x, z] = this.line[this.i], dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz), last = this.i === this.line.length - 1; if (d < (last ? 2.5 : 4)) { if (last) this.line = null; else this.i++; continue; }
      const s = Math.min(left, 0.25), r = clamp(d / 2, 1.25, DEEP.turn), a = Math.atan2(dx, dz) - this.yaw; this.yaw += clamp(Math.atan2(Math.sin(a), Math.cos(a)), -s / r, s / r); this.x += Math.sin(this.yaw) * s; this.z += Math.cos(this.yaw) * s; left -= s;
    }
    const h = this.trail[0]; if (!h || Math.hypot(h[0] - this.x, h[1] - this.z) > 0.8) { this.trail.unshift([this.x, this.z]); if (this.trail.length > DEEP.long / 0.8 + 3) this.trail.pop(); }
  }

  // o: { level, san, x, z, depth, noise 0..1, wading }. Returns what happened:
  // 'seen', 'heard', 'rise', 'turn' (the back comes up), 'hit' (under you), 'gone'.
  update(dt, o) {
    const said = [], { level } = o; if (this.mode === 'away') { if (level > DEEP.gate) this.enter(level); return said; }
    const d = Math.hypot(o.x - this.x, o.z - this.z), ear = o.wading ? DEEP.step : lerp(...DEEP.ear, clamp(o.san / 100)), loud = o.depth > 0.05 && d < ear ? o.noise * (1 - 0.5 * d / ear) : 0;
    if (!this.seen && d < 48 && o.near) { this.seen = true; said.push('seen'); }
    if (this.mode === 'rest') { if ((this.t -= dt) <= 0) { this.mode = 'drift'; this.line = null; said.push('gone'); } return said; }
    if (this.mode === 'rise') { if ((this.t -= dt) <= 0) { this.mode = 'rest'; this.t = DEEP.rest; this.turned++; this.heard = 0; said.push('turn'); if (o.depth > 0.05 && Math.hypot(o.x - this.aim[0], o.z - this.aim[1]) < DEEP.reach) { this.hits++; said.push('hit'); } } return said; }

    this.heard = clamp(this.heard + (loud > 0.08 ? loud / DEEP.hear : -DEEP.forget) * dt);
    if (this.heard >= 1 && (this.mode === 'drift' || Math.hypot(this.aim[0] - o.x, this.aim[1] - o.z) > 5)) { const l = this.way(o.x, o.z, level); if (l) { if (wet(o.x, o.z, level) >= DEEP.need && Math.hypot(l.at(-1)[0] - o.x, l.at(-1)[1] - o.z) < 14) l.push([o.x, o.z]); this.go(l); this.aim = [...l.at(-1)]; if (this.mode === 'drift') said.push('heard'); this.mode = 'come'; } else this.heard = 0.6; }
    if (this.mode === 'come') {
      if (!this.heard) { this.mode = 'drift'; this.line = null; said.push('gone'); return said; }                    // it was quiet for long enough
      this.swim(dt, DEEP.come); if (!this.line || Math.hypot(this.aim[0] - this.x, this.aim[1] - this.z) < 2.5) { this.aim = [this.x, this.z]; this.mode = 'rise'; this.t = DEEP.rise; said.push('rise'); } return said;
    }
    if (!this.line) this.wander(level, o); this.swim(dt, DEEP.drift); return said;
  }

  // Where the wave puts you: of eight ways out, the one that ends highest.
  // `free(x, z)` says where there is room to stand.
  shove(x, z, free = () => true) { let best = [x, z], top = ground(x, z); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; let p = null; for (let r = 1; r <= DEEP.push; r++) { const q = [x + Math.sin(a) * r, z + Math.cos(a) * r]; if (!free(...q)) break; p = q; } if (p && ground(...p) > top) { top = ground(...p); best = p; } } return best; }
}
