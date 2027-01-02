// The fight, without a picture (tools/test_littoral_shade.mjs plays it).
//
//   The tide brings back whoever used to walk here. They are not after you;
//   they are still on their way somewhere, and you are standing in it. Nobody
//   is hurt: a swing of the umbrella breaks the picture of them, and the lights
//   that were inside go up. What they drop puts you back together.
//
//   One number. Being touched costs SAN, SAN is how high the sea stands, and
//   the sea takes the street from the low end. There is no life bar: look at
//   how much street there is. When there is none the sea carries you out.
//
//   Everything that can touch you is drawn on the ground first.
import { clamp, damp, hash, lerp } from '../../js/config.js';
import { ground } from '../../ebb/js/config.js';
import { levelAt } from '../../border/js/rules.js';
import { ARRIVE, BREATH, CHAIN, KIND, KINDS, LEAVE, MIND, QUICK, SKILLS, SPAWN, STREET, TURNS, WAVES, YOU } from './config.js';
import { Store } from './store.js';

export { ground, levelAt };
export const MODE = { arrive: 0, walk: 1, wind: 2, act: 3, rest: 4, stun: 5, leave: 6 };
const M = MODE, near = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), K = (i) => KIND[KINDS[i]];
const inX = (x, r = 0) => clamp(x, -STREET.x + r, STREET.x - r), inZ = (z, r = 0) => clamp(z, STREET.z[0] + r, STREET.z[1] - r);

// The SAN at which even the top of the street is too deep to stand in.
export const LOST = (() => { const top = ground(0, STREET.z[0]) + MIND.wade; for (let s = 100; s > 0; s -= 0.1) if (levelAt(s) > top) return s; return 0; })();

export class Fight {
  constructor({ seed = 1, san = MIND.start, wave = 0 } = {}) {
    this.seed = seed; this.dice = 0; this.id = 1;
    this.shades = new Store(64, ['x', 'z', 'yaw', 'vx', 'vz', 'kind', 'life', 'mode', 't', 'cool', 'flash', 'seed', 'id', 'walked', 'tx', 'tz', 'slow', 'count']);
    this.marks = new Store(48, ['x', 'z', 'yaw', 'len', 'half', 't', 'total', 'by', 'cost', 'kind']);   // kind 0 a circle (half = radius), 1 a strip, 2 rain
    this.bits = new Store(128, ['x', 'z', 'vx', 'vz', 't', 'seed']);
    this.boxes = new Store(12, ['x', 'z', 'yaw', 'kind']);
    this.you = { x: 0, z: 141, yaw: 0, vx: 0, vz: 0, act: '', t: 0, step: 0, link: 0, idle: 9, safe: 0, rollCool: 0, open: 0, beam: 0, rx: 0, rz: 1, pace: 0, depth: 0, ticks: 0, struck: new Set() };
    this.san = san; this.level = levelAt(san); this.stop = 0; this.time = 0; this.wave = wave - 1; this.wait = 2.2; this.over = ''; this.events = [];
    this.tally = { gone: 0, best: 0, touched: 0, high: this.level, pieces: 0 }; this.run = 0; this.runT = 0; this.queue = [];
    for (let i = 0; i < 9; i++) this.boxes.add({ x: (this.roll() < 0.5 ? -1 : 1) * lerp(4.6, 9.4, this.roll()), z: lerp(139, 183, (i + this.roll() * 0.7) / 9), yaw: this.roll() * 6.3, kind: i % 2 });
  }
  roll() { return hash(this.dice++, 1000 + this.seed); }
  say(k, o = {}) { this.events.push({ k, ...o }); }
  depth(z, x = 0) { return Math.max(0, this.level - ground(x, z)); }
  // How much of it is dry, and how far down one can still stand.
  get dry() { let z = STREET.z[0]; while (z < STREET.z[1] && !this.depth(z + 0.5)) z += 0.5; return z; }
  get edge() { let z = STREET.z[0]; while (z < STREET.z[1] && this.depth(z + 0.5) < MIND.wade) z += 0.5; return z; }
  get left() { let n = this.queue.length; for (let i = 0; i < this.shades.n; i++) if (this.shades.mode[i] !== M.leave) n++; return n; }

  // input: { mx, mz } to walk, { ax, az } to face, and swing, open, beam, roll.
  // Returns what happened, for whoever draws it or plays it.
  update(dt, input) {
    this.events = []; if (this.over) { this.drift(dt); return this.events; }
    if (this.stop > 0) { this.stop -= dt; this.note(input); return this.events; }            // the blow lands: everything holds still
    this.time += dt; this.level += (levelAt(this.san) - this.level) * (1 - Math.exp(-dt / 1.3)); this.tally.high = Math.max(this.tally.high, this.level);
    if (this.run && (this.runT -= dt) <= 0) this.run = 0;
    this.note(input); this.walk(dt, input); this.crowd(dt); this.land(dt); this.drift(dt); this.flow(dt);
    if (this.san <= LOST) this.finish('sea'); return this.events;
  }

  // A press that comes a little early still counts.
  note(input) { const y = this.you; if (input.swing) y.next = 0.22; if (input.roll) y.dodge = 0.14; if (input.open) y.soon = ['open', 0.3]; if (input.beam) y.soon = ['beam', 0.3]; }

  walk(dt, input) {
    const y = this.you, C = YOU.chain; let { mx, mz } = input; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    y.idle += dt; y.safe -= dt; y.rollCool -= dt; y.open = Math.max(0, y.open - dt); y.beam = Math.max(0, y.beam - dt); y.next = (y.next ?? 0) - dt; y.dodge = (y.dodge ?? 0) - dt; y.spare = (y.spare ?? 0) - dt;
    const aim = Math.hypot(input.ax, input.az) > 0.01 ? Math.atan2(input.ax, input.az) : l > 0.1 ? Math.atan2(mx, mz) : y.yaw, drag = 1 / (1 + this.depth(y.z, y.x) * MIND.slow); let speed = YOU.speed * drag, vx = mx * speed, vz = mz * speed;
    // Out of anything, at any time: that is what it is for.
    if (y.dodge > 0 && y.rollCool <= 0 && y.act !== 'roll') { const a = l > 0.1 ? Math.atan2(mx, mz) : aim; Object.assign(y, { act: 'roll', t: 0, rx: Math.sin(a), rz: Math.cos(a), safe: YOU.roll.safe, rollCool: YOU.roll.cool + YOU.roll.time, dodge: 0, link: 0 }); this.say('roll', { x: y.x, z: y.z }); }
    if (y.soon && (y.soon[1] -= dt) < 0) y.soon = null; const c0 = C[y.link], skill = y.soon?.[0]; if (y.act === 'swing' && y.t >= c0.wind + c0.live && skill && !y[skill]) y.act = '';         // the end of a swing gives way to it
    if (!y.act) {
      if (skill === 'open' && !y.open) { y.soon = null; Object.assign(y, { act: 'open', t: 0, open: SKILLS.open.cool, done: false }); this.say('open', { x: y.x, z: y.z }); }
      else if (skill === 'beam' && !y.beam) { y.soon = null; Object.assign(y, { act: 'beam', t: 0, beam: SKILLS.beam.cool, yaw: aim, ticks: 0 }); this.say('beam', { x: y.x, z: y.z }); }
      else if (y.next > 0) { y.link = y.idle < YOU.keep ? (y.link + 1) % C.length : 0; Object.assign(y, { act: 'swing', t: 0, next: 0, yaw: this.lean(aim) }); y.struck.clear(); this.say('swing', { link: y.link, x: y.x, z: y.z, yaw: y.yaw }); }
    }
    y.t += dt;
    if (y.act === 'roll') { const k = YOU.roll.speed * drag * (1 - 0.45 * y.t / YOU.roll.time); vx = y.rx * k; vz = y.rz * k; y.yaw = Math.atan2(y.rx, y.rz); if (y.t >= YOU.roll.time) y.act = ''; }
    else if (y.act === 'swing') {
      const c = C[y.link], k = y.t < c.wind + c.live ? c.step / (c.wind + c.live) : 0; vx = vx * 0.3 + Math.sin(y.yaw) * k; vz = vz * 0.3 + Math.cos(y.yaw) * k;
      if (y.t >= c.wind && y.t - dt < c.wind + c.live) this.sweep(c); if (y.t >= c.wind + c.live + c.rest) { y.act = ''; y.idle = 0; }
    } else if (y.act === 'open') { const s = SKILLS.open; vx *= 0.25; vz *= 0.25; if (!y.done && y.t >= s.at) { y.done = true; this.burst(s); } if (y.t >= s.time) y.act = ''; }
    else if (y.act === 'beam') { const s = SKILLS.beam; vx *= 0.35; vz *= 0.35; y.yaw += clamp(near(aim, y.yaw), -3.2 * dt, 3.2 * dt); if (y.t >= s.wind && y.t >= s.wind + y.ticks * s.every) { y.ticks++; this.shine(s); } if (y.t >= s.wind + s.time) y.act = ''; }
    else if (l > 0.1) y.yaw += near(Math.atan2(mx, mz), y.yaw) * (1 - Math.exp(-dt / 0.06));
    const g = y.act === 'roll' ? 0.01 : YOU.grip; y.vx = damp(y.vx, vx, g, dt); y.vz = damp(y.vz, vz, g, dt); const x0 = y.x, z0 = y.z; y.x = inX(y.x + y.vx * dt); y.z = inZ(y.z + y.vz * dt); const e = this.edge; if (y.z > e) y.z = Math.max(e, y.z - 7 * dt);        // too deep: it carries you back up
    y.pace = Math.hypot(y.x - x0, y.z - z0) / dt; y.depth = this.depth(y.z, y.x);
  }
  // Where a swing really goes.
  lean(aim) { const s = this.shades, y = this.you; let best = aim, d0 = YOU.help[0]; for (let i = 0; i < s.n; i++) { if (!this.solid(i)) continue; const dx = s.x[i] - y.x, dz = s.z[i] - y.z, d = Math.hypot(dx, dz) - K(s.kind[i]).r, a = Math.atan2(dx, dz); if (d < d0 && Math.abs(near(a, aim)) < YOU.help[1]) { d0 = d; best = a; } } return best; }
  solid(i) { const m = this.shades.mode[i]; return m !== M.arrive && m !== M.leave; }

  sweep(c) {
    const s = this.shades, y = this.you; let n = 0;
    for (let i = s.n; i--;) { if (!this.solid(i) || y.struck.has(s.id[i])) continue; const dx = s.x[i] - y.x, dz = s.z[i] - y.z, d = Math.hypot(dx, dz), r = K(s.kind[i]).r; if (d - r > c.reach || (d > r + 0.5 && Math.abs(near(Math.atan2(dx, dz), y.yaw)) > c.half + r / d)) continue; y.struck.add(s.id[i]); n++; this.hurt(i, c.hit, dx / (d || 1), dz / (d || 1), c.push, y.link === 2 ? 0.55 : 0.26, y.link === 2); }
    for (let i = this.boxes.n; i--;) { const b = this.boxes, dx = b.x[i] - y.x, dz = b.z[i] - y.z, d = Math.hypot(dx, dz); if (d < c.reach && Math.abs(near(Math.atan2(dx, dz), y.yaw)) < c.half + 0.3) this.smash(i, Math.sin(y.yaw), Math.cos(y.yaw)); }
    if (n) this.stop = Math.max(this.stop, c.stop);
  }
  burst(o) {
    const s = this.shades, y = this.you; let n = 0; for (let i = s.n; i--;) { if (!this.solid(i)) continue; const dx = s.x[i] - y.x, dz = s.z[i] - y.z, d = Math.hypot(dx, dz) || 1; if (d - K(s.kind[i]).r < o.reach) { n++; this.hurt(i, o.hit, dx / d, dz / d, o.push, o.stun, true); } }
    for (let i = this.marks.n; i--;) if (this.marks.kind[i] === 2 && Math.hypot(this.marks.x[i] - y.x, this.marks.z[i] - y.z) < o.reach) this.marks.drop(i);                       // an umbrella is for rain
    for (let i = this.boxes.n; i--;) { const dx = this.boxes.x[i] - y.x, dz = this.boxes.z[i] - y.z, d = Math.hypot(dx, dz) || 1; if (d < o.reach) this.smash(i, dx / d, dz / d); } y.safe = Math.max(y.safe, 0.3); if (n) this.stop = Math.max(this.stop, o.stop);
  }
  shine(o) { const s = this.shades, y = this.you, sx = Math.sin(y.yaw), sz = Math.cos(y.yaw); for (let i = s.n; i--;) { if (!this.solid(i)) continue; const dx = s.x[i] - y.x, dz = s.z[i] - y.z, f = dx * sx + dz * sz, r = K(s.kind[i]).r; if (f < -0.3 || f > o.reach + r || Math.abs(dx * sz - dz * sx) > o.half + r) continue; s.slow[i] = 0.35; this.hurt(i, o.rate * o.every, sx, sz, 0.5, 0, false); } }
  smash(i, x, z) { const b = this.boxes; this.say('box', { x: b.x[i], z: b.z[i], vx: x, vz: z, box: b.kind[i] }); if (this.roll() < 0.5) this.shed(b.x[i], b.z[i], 1); b.drop(i); }

  // One of them is hit. hard: even the firm ones feel it.
  hurt(i, hit, dx, dz, push, stun, hard) {
    const s = this.shades, k = K(s.kind[i]), bus = KINDS[s.kind[i]] === 'bus'; if (bus && s.mode[i] === M.rest) hit *= 1.5; s.life[i] -= hit; s.flash[i] = 1; this.run++; this.runT = CHAIN; this.tally.best = Math.max(this.tally.best, this.run);
    if (!bus) { const p = push * (k.firm ? 0.45 : 1); s.vx[i] += dx * p; s.vz[i] += dz * p; if (stun && (!k.firm || hard) && s.mode[i] !== M.act) { this.unmark(s.id[i]); s.mode[i] = M.stun; s.t[i] = stun * (k.firm ? 0.6 : 1); } }
    this.say('hit', { x: s.x[i], z: s.z[i], hard, kind: s.kind[i], dx, dz }); if (s.life[i] <= 0) this.free(i);
  }
  // Let go: it stays a moment as light, and is not in the way any more.
  free(i) {
    const s = this.shades, k = K(s.kind[i]); this.unmark(s.id[i]); s.mode[i] = M.leave; s.t[i] = LEAVE; this.tally.gone++; this.say('gone', { x: s.x[i], z: s.z[i], kind: s.kind[i] }); this.shed(s.x[i], s.z[i], k.drop); const y = this.you; y.open = Math.max(0, y.open - QUICK); y.beam = Math.max(0, y.beam - QUICK);
    if (KINDS[s.kind[i]] === 'bus') { this.stop = 0.16; for (let j = s.n; j--;) if (j !== i && s.mode[j] !== M.leave) { s.life[j] = 0; this.unmark(s.id[j]); s.mode[j] = M.leave; s.t[j] = LEAVE; this.tally.gone++; this.say('gone', { x: s.x[j], z: s.z[j], kind: s.kind[j] }); } this.queue = []; }      // everybody else was only waiting for it
  }
  unmark(id) { for (let i = this.marks.n; i--;) if (this.marks.by[i] === id && this.marks.kind[i] !== 2) this.marks.drop(i); }
  shed(x, z, n) { for (let k = 0; k < n; k++) { const a = this.roll() * 6.283, v = 1.5 + this.roll() * 2.5; this.bits.add({ x, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, seed: this.roll() }); } }

  crowd(dt) {
    const s = this.shades, y = this.you; let busy = 0; for (let i = 0; i < s.n; i++) if (s.mode[i] === M.wind) busy++;
    for (let i = s.n; i--;) {
      const kind = KINDS[s.kind[i]], k = KIND[kind], bus = kind === 'bus'; s.flash[i] = Math.max(0, s.flash[i] - dt / 0.14); s.cool[i] -= dt; s.slow[i] -= dt; s.t[i] -= dt; const dx = y.x - s.x[i], dz = y.z - s.z[i], d = Math.hypot(dx, dz) || 1, at = Math.atan2(dx, dz); let want = 0, way = s.yaw[i], turn = bus ? 1.15 : 5;
      switch (s.mode[i]) {
        case M.arrive: if (s.t[i] <= 0) { s.mode[i] = M.walk; s.cool[i] = 0.3 + this.roll() * 0.9; } break;
        case M.leave: if (s.t[i] <= 0) s.drop(i); continue;
        case M.stun: if (s.t[i] <= 0) { s.mode[i] = M.walk; s.cool[i] = Math.max(s.cool[i], 0.35); } break;
        case M.rest: if (s.t[i] <= 0) { s.mode[i] = M.walk; s.cool[i] = k.cool * (0.7 + this.roll() * 0.6); } break;
        case M.wind: way = s.yaw[i]; if (s.t[i] <= 0) this.strike(i, k, kind); break;
        case M.act: { // on its way, whoever is there
          const v = k.pace * dt; s.x[i] += Math.sin(s.yaw[i]) * v; s.z[i] += Math.cos(s.yaw[i]) * v; s.walked[i] += v; const out = Math.abs(s.x[i]) > STREET.x - k.r || s.z[i] < STREET.z[0] + k.r || s.z[i] > STREET.z[1] - k.r; if (out) { s.x[i] = inX(s.x[i], k.r); s.z[i] = inZ(s.z[i], k.r); }
          const q = this.marks; let m = -1; for (let j = 0; j < q.n; j++) if (q.by[j] === s.id[i]) m = j; if (d < k.r + k.half * 0.5 + YOU.r) this.touch(k.cost, Math.sin(s.yaw[i]), Math.cos(s.yaw[i])); for (let j = this.boxes.n; j--;) if (Math.hypot(this.boxes.x[j] - s.x[i], this.boxes.z[j] - s.z[i]) < k.r + 0.6) this.smash(j, Math.sin(s.yaw[i]), Math.cos(s.yaw[i]));
          if (out || s.t[i] <= 0) { if (m >= 0) q.drop(m); s.mode[i] = M.rest; s.t[i] = k.rest; if (bus && ++s.count[i] % 2 === 0) { this.say('door', { x: s.x[i], z: s.z[i] }); for (let n = 0; n < 3; n++) this.queue.push('walker'); } } continue; }
        default: {
          want = k.speed; way = at; if (kind === 'rainer') { if (d < k.keep - 1) way = at + Math.PI; else if (d < k.keep + 2) { way = at + (s.seed[i] < 0.5 ? 1.5 : -1.5); want *= 0.6; } } if (bus) want = d > 9 ? k.speed : 0;
          const ready = s.cool[i] <= 0 && d < k.near && (bus || busy < TURNS) && (!bus || Math.abs(near(at, s.yaw[i])) < 0.12) && !(kind === 'keeper' && d > k.near);
          if (ready) { busy++; s.mode[i] = M.wind; s.t[i] = k.wind; this.draw(i, k, kind, at, d); want = 0; }
        }
      }
      if (s.mode[i] === M.walk || (kind === 'rainer' && s.mode[i] === M.wind)) s.yaw[i] += clamp(near(kind === 'rainer' ? at : way, s.yaw[i]), -turn * dt, turn * dt);
      const q = s.mode[i] === M.walk ? want * (s.slow[i] > 0 ? SKILLS.beam.slow : 1) : 0; s.vx[i] = damp(s.vx[i], Math.sin(bus ? s.yaw[i] : way) * q, 0.16, dt); s.vz[i] = damp(s.vz[i], Math.cos(bus ? s.yaw[i] : way) * q, 0.16, dt); s.x[i] = inX(s.x[i] + s.vx[i] * dt, k.r); s.z[i] = inZ(s.z[i] + s.vz[i] * dt, k.r); s.walked[i] += Math.hypot(s.vx[i], s.vz[i]) * dt;
    }
    // Nobody stands inside anybody else.
    for (let i = 0; i < s.n; i++) { if (!this.solid(i)) continue; const a = K(s.kind[i]).r; for (let j = i + 1; j < s.n; j++) { if (!this.solid(j)) continue; const r = a + K(s.kind[j]).r, dx = s.x[j] - s.x[i], dz = s.z[j] - s.z[i], d = Math.hypot(dx, dz); if (d >= r || d < 1e-4) continue; const p = (r - d) / d * 0.5, bi = KINDS[s.kind[i]] === 'bus' ? 0 : KINDS[s.kind[j]] === 'bus' ? 2 : 1, bj = 2 - bi; s.x[i] = inX(s.x[i] - dx * p * bi, a); s.z[i] = inZ(s.z[i] - dz * p * bi, a); s.x[j] = inX(s.x[j] + dx * p * bj); s.z[j] = inZ(s.z[j] + dz * p * bj); } }
  }
  // The mark comes first. Always, and for as long as KIND says.
  draw(i, k, kind, at, d) {
    const s = this.shades, y = this.you, o = { by: s.id[i], t: k.wind, total: k.wind, cost: k.cost };
    if (k.dash) { s.yaw[i] = at; this.marks.add({ ...o, x: s.x[i], z: s.z[i], yaw: at, len: k.dash, half: k.half, kind: 1 }); } else if (kind === 'keeper') { s.yaw[i] = at; this.marks.add({ ...o, x: s.x[i] + Math.sin(at) * 1.2, z: s.z[i] + Math.cos(at) * 1.2, half: k.area, kind: 0 }); }
    else for (let n = 0; n < 3; n++) { const lead = 0.25 * n, a = this.roll() * 6.283, r = n ? 2.4 : 0; this.marks.add({ ...o, t: k.wind + lead, total: k.wind + lead, x: inX(y.x + y.vx * 0.35 + Math.sin(a) * r), z: inZ(y.z + y.vz * 0.35 + Math.cos(a) * r), half: k.area, kind: 2 }); }
    this.say('wind', { x: s.x[i], z: s.z[i], kind: s.kind[i], d });
  }
  strike(i, k, kind) { const s = this.shades; if (k.dash) { s.mode[i] = M.act; s.t[i] = k.dash / k.pace; this.say('dash', { x: s.x[i], z: s.z[i], kind: s.kind[i] }); } else { s.mode[i] = M.rest; s.t[i] = k.rest; if (kind === 'keeper') this.say('slam', { x: s.x[i] + Math.sin(s.yaw[i]) * 1.2, z: s.z[i] + Math.cos(s.yaw[i]) * 1.2 }); } }
  // Circles land by themselves; a strip is filled by whoever runs along it.
  land(dt) { const q = this.marks, y = this.you; for (let i = q.n; i--;) { q.t[i] -= dt; if (q.kind[i] === 1) { if (q.t[i] < -3) q.drop(i); continue; } if (q.t[i] > 0) continue; const dx = y.x - q.x[i], dz = y.z - q.z[i], d = Math.hypot(dx, dz) || 1; if (q.kind[i] === 2) this.say('drop', { x: q.x[i], z: q.z[i] }); if (d < q.half[i] + YOU.r * 0.4) this.touch(q.cost[i], dx / d, dz / d); q.drop(i); } }
  touch(cost, dx, dz) { const y = this.you; if (y.safe > 0 || y.spare > 0) return; y.spare = YOU.spare; this.san = Math.max(0, this.san - cost); y.vx += dx * 7; y.vz += dz * 7; if (y.act !== 'roll') { y.act = ''; y.idle = 9; } this.run = 0; this.tally.touched++; this.stop = Math.max(this.stop, 0.07); this.say('touch', { x: y.x, z: y.z, cost }); }

  // What they leave behind rolls downhill, and comes to you when you are near.
  drift(dt) {
    const b = this.bits, y = this.you; for (let i = b.n; i--;) { b.t[i] += dt; const dx = y.x - b.x[i], dz = y.z - b.z[i], d = Math.hypot(dx, dz) || 1, pull = b.t[i] > 0.35 ? clamp((this.over === 'clear' ? 60 : 4.2) - d, 0, 1) : 0; b.vx[i] = damp(b.vx[i], dx / d * 15 * pull, 0.16, dt); b.vz[i] = damp(b.vz[i], dz / d * 15 * pull + 0.22 * (1 - pull), 0.16, dt); b.x[i] = inX(b.x[i] + b.vx[i] * dt); b.z[i] += b.vz[i] * dt; if (b.t[i] > 0.35 && d < 0.75) { this.san = Math.min(MIND.top, this.san + MIND.piece); this.tally.pieces++; this.say('piece', { x: b.x[i], z: b.z[i] }); b.drop(i); } else if (b.z[i] > STREET.z[1] + 3) b.drop(i); } }

  // One lot, a breath, the next.
  flow(dt) {
    if (!this.left && this.wave >= 0 && !this.resting) { this.resting = true; this.wait = BREATH; if (this.wave === WAVES.length - 1) { this.finish('clear'); return; } this.say('breath', { wave: this.wave }); }
    if (this.wave < 0 || this.resting) { if ((this.wait -= dt) > 0) return; this.resting = false; this.wave++; this.queue = WAVES[this.wave].flatMap(([k, n]) => Array(n).fill(k)); this.lag = 0; this.say('wave', { wave: this.wave }); }
    if (this.queue.length && (this.lag -= dt) <= 0) { this.lag = 0.3; this.enter(this.queue.shift()); }
  }
  enter(kind) {
    const y = this.you, k = KIND[kind]; let x = 0, z = 0, best = -1; if (kind === 'bus') { x = 0; z = y.z < 160 ? STREET.z[1] - 4 : STREET.z[0] + 4; } else for (let n = 0; n < 14; n++) { const a = this.roll() * 6.283, r = lerp(SPAWN.near + 1, SPAWN.far, this.roll()), u = inX(y.x + Math.sin(a) * r, 0.6), v = inZ(y.z + Math.cos(a) * r, 0.6), d = Math.hypot(u - y.x, v - y.z); if (d > best && d < SPAWN.far) { best = d; x = u; z = v; if (d > SPAWN.near && n > 2) break; } }
    this.shades.add({ x, z, yaw: Math.atan2(y.x - x, y.z - z), kind: KINDS.indexOf(kind), life: k.life, mode: M.arrive, t: ARRIVE * (kind === 'bus' ? 1.7 : 1), seed: this.roll(), id: this.id++ }); this.say('arrive', { x, z, kind: KINDS.indexOf(kind) });
  }
  finish(how) { this.over = how; this.marks.clear(); this.queue = []; for (let i = this.shades.n; i--;) this.shades.drop(i); this.say('over', { how }); }
}
