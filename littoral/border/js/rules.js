// What the crossing does with what you believe. No three.js and no DOM in
// here, so that every way through can be played in Node
// (tools/test_littoral_border.mjs).
//
//   Each subtitle has two lines. The Chinese is what was said to you. The
//   English is what was written down for whoever checks. At a line they ask
//   for different lanes, and both lanes are open.
//     as you heard it   -> you are still yourself, and the sea draws back
//     as it is written  -> the papers are in order, and the sea comes up
//   Neither is wrong. Low water leaves a street, high water floats a boat.
//
// The water answers back, and two old neighbours stand in between: see
// ../../trip/tie.js.
import { AUTO, DECK, FINDS, KERB, LANE, PIER, POSTS, SAN, SEA, STAIR, STREETS, SWING, clamp, hash, lerp } from './config.js';
import { ground } from '../../ebb/js/config.js';
import { GUARDS, TIE, pull } from '../../trip/tie.js';

export { ground };
export const levelAt = (san) => lerp(SEA.line, SEA.calm, clamp(san / 100));
export const sanAt = (level) => clamp((SEA.line - level) / (SEA.line - SEA.calm)) * 100;

// A stair as [z top, z bottom]; its height at z, on the way to the ground.
const stairY = ([a, b], z) => lerp(DECK, ground(0, b), clamp((z - a) / (b - a)));
const inStair = (s, z) => s && z >= Math.min(...s) && z <= Math.max(...s);
export const stairZ = ([a, b], y) => lerp(a, b, clamp((DECK - y) / (DECK - ground(0, b))));
export const STAIRS = STREETS.flatMap((s) => [s.down, s.up].filter(Boolean));

// The jetty: its top at z, and how far x is outside its sides.
export const pierY = (z) => lerp(ground(3.9, PIER.z[0]), PIER.top, clamp((z - PIER.z[0]) / (PIER.z[1] - PIER.z[0])));
const beside = (x) => Math.max(PIER.x[0] - x, x - PIER.x[1]);

// The floor at a place, or null where nobody can stand.
export function floorAt(x, z) {
  for (const p of POSTS) if (z >= p.z[0] && z <= p.z[1]) return Math.abs(x) < p.half - 0.4 ? DECK : null;
  for (const s of STAIRS) if (inStair(s, z)) { if (Math.abs(x) < STAIR - 0.3) return stairY(s, z); if (Math.abs(x) < STAIR + 0.3) return null; }
  if (z < POSTS[0].z[0] || z > 332) return null;
  if (z > PIER.z[0] && z < PIER.z[2] + 0.3) { const o = beside(x); if (o < -0.3) return z < PIER.z[2] - 0.3 ? pierY(z) : null; if (o < 0.3 && pierY(z) - ground(x, z) > 0.12) return null; }
  if (z > 279) return Math.abs(x) < 26 && z > 281 ? ground(x, z) : null;                      // outside the dike: sand
  return Math.abs(x) < KERB ? ground(x, z) : null;
}
// Which stretch of street a z belongs to; -1 on a deck.
export const streetAt = (z) => STREETS.findIndex((s, i) => z > s.down[0] && z < (STREETS[i].up?.[0] ?? 1e3));
export const postAt = (z) => POSTS.findIndex((p) => z >= p.z[0] && z <= p.z[1]);

// Too deep to walk through at its lowest spot: then, and only then, the boat
// is afloat. One of the two is always open, never neither.
export const afloat = (i, level) => level - ground(0, STREETS[i].deep) > SEA.wade;
// As high as the sea comes with the stone standing: the shore stays walkable.
export const KEPT = ground(0, STREETS[2].deep) + SEA.wade - 0.15;
// Where the boat waits and where it lets you off: at the water's edge on the stairs.
export function berths(i, level) {
  const { down, up } = STREETS[i], y = level + 0.15;
  return [stairZ(down, y) + 2.3, up ? stairZ(up, y) - 2.3 : 352];
}

// --- what is said at the lines -------------------------------------------
// side: the lane (-1 or 1, as x) the Chinese line means, new for every run.
const LAMPS = [['青', 'green'], ['紅', 'red']];
export function callAt(post, run) {
  const side = hash(run * 7 + post, 41) < 0.5 ? -1 : 1, c = hash(run, 43) < 0.5 ? 0 : 1;
  if (post === 0) return { side, lamp: c, zh: `亮${LAMPS[c][0]}燈的，請過。`, en: `${c ? 'Green' : 'Red'} light, please proceed.` };
  if (post === 1) return { side, zh: '暗的那一道，沒有人看。', en: 'Use the lighted lane, where you can be seen.' };
  return { side, zh: '名字，自己帶走。', en: 'Please leave your name at the counter.' };
}

export class Crossing {
  constructor(san) { this.arrive = san; this.run = 0; this.restart(); }
  restart(run = this.run) {
    const [a, b] = SAN.from; this.run = run; this.san = this.start = this.arrive === undefined || this.arrive === null ? SAN.start : clamp(this.arrive, a, b);
    this.level = levelAt(this.san); this.believed = []; this.way = []; this.found = []; this.swept = 0; this.earth = this.stone = false; this.felt = 0; this.calls = POSTS.map((_, i) => callAt(i, run));
  }
  add(v) { this.san = clamp(this.san + v, SAN.floor, 100); }
  // Where the water is going. With the stone upright it goes no further than
  // his feet on the last stretch, which leaves the shore to walk on.
  get want() { const l = levelAt(this.san); return this.stone ? Math.min(l, KEPT) : l; }

  // What the water does to you, every second. Never so much that a street that
  // was open when you came to it closes, or the other way round.
  feel(dt) {
    const v = pull(this.level, this.earth) * dt, i = this.way.length, next = clamp(this.san + v, SAN.floor, 100);
    if (i < this.believed.length && !(this.stone && i === 2) && afloat(i, levelAt(next)) !== afloat(i, levelAt(this.san))) return;
    this.felt += next - this.san; this.san = next;
  }
  // Is there a boat on this stretch? Not behind the stone: the water that is
  // still there is already leaving.
  boat(i) { return afloat(i, this.level) && !(this.stone && i === 2); }
  // Tudigong and Shigandang, each once.
  greet(id) { if (this[id]) return false; this[id] = true; if (id === 'earth') this.add(TIE.earth); return true; }
  guard(x, z) { return Object.keys(GUARDS).find((k) => !this[k] && Math.hypot(GUARDS[k].stand[0] - x, GUARDS[k].stand[1] - z) < GUARDS[k].r && !(k === 'stone' && this.believed.length < 3)) ?? ''; }

  // The water takes its time. Returns the depth at a place.
  sea(dt) { this.level += (this.want - this.level) * (1 - Math.exp(-dt / SEA.tau)); }
  depth(x, z) { const f = floorAt(x, z); return f === null ? 0 : Math.max(0, this.level - f); }

  // Through a lane. Returns 'zh' or 'en', or '' if this line is behind you.
  pass(post, x) {
    if (this.believed.length !== post) return '';
    const as = Math.sign(x) === this.calls[post].side ? 'zh' : 'en';
    this.believed.push(as); this.add(as === 'zh' ? SWING[post] : -SWING[post]); return as;
  }

  // In the water on foot: '' fine, 'cold' it costs you, 'swept' too deep.
  // 'wait': too deep, but on its way out, so it only keeps you where you are.
  wade(x, z, dt) {
    const d = this.depth(x, z); if (d > SEA.wade) { if (this.level - this.want > 0.05 && d - (this.level - this.want) < SEA.wade) return 'wait'; this.swept++; return 'swept'; }
    if (d <= SEA.ankle) return ''; this.add(-SEA.drain * (d - SEA.ankle) * dt); return 'cold';
  }
  took(street, way) { if (this.way.length === street) this.way.push(way); }
  find(id) { if (this.found.includes(id)) return false; this.found.push(id); this.add(SAN.found); return true; }

  // What is in reach, from the street or from the boat.
  near(x, z, boat) { return Object.keys(FINDS).find((k) => { const f = FINDS[k]; return f.high === boat && !this.found.includes(k) && Math.hypot(f.at[0] - x, f.at[1] - z) < f.r; }) ?? ''; }

  get end() { return this.way[2] === 'boat' ? 'sea' : 'sand'; }
  rows() {
    const b = this.believed.map((v) => (v === 'zh' ? '聽見的' : '寫下的')), w = this.way.map((v) => (v === 'boat' ? '坐船' : '走路'));
    return [['離境大堂', b[0] ?? '', w[0] ?? ''], ['海防哨', b[1] ?? '', w[1] ?? ''], ['海堤', b[2] ?? '', w[2] ?? '']];
  }
}

// --- somebody to walk it for you (?auto, and the tests) ------------------
// Where to head next from (x, z); `plan` says which line to believe at each.
export function guide(c, plan, x, z) {
  const i = c.believed.length, p = POSTS[i];
  if (p && z > p.z[0] - 0.5 && z < p.line + 1) { const lane = c.calls[i].side * (plan[i % plan.length] === 'e' ? -1 : 1) * LANE.x; return z < p.line - 5 ? { x: lane, z: p.line - 4 } : { x: lane, z: p.line + 2 }; }
  const s = STAIRS.find((q) => z < Math.max(...q) + 0.5); // keep to the middle for the stairs
  if (s && z > Math.min(...s) - 7) return { x: 0, z: z + (Math.abs(x) > STAIR - 1 && z < Math.min(...s) ? Math.max(0, Math.min(...s) - z - 2) * 0.5 : 3) };
  return { x: 0, z: z + 4 };
}
export const PLAN = AUTO;
