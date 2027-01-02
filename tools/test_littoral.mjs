#!/usr/bin/env node
// Littoral V0.5: road data, handling, the whole drive at dream pace, what
// the minutes at the camp are worth, and how far north the legends start.
//   node tools/test_littoral.mjs                 road + tuning table
//   node tools/test_littoral.mjs --rapier <dir>  also drives the real van,
//     on a flat pad and then down all 10.4 km with the autopilot;
//     <dir> holds node_modules/@dimforge/rapier3d-compat 0.21
// Numbers are a regression fence, not proof that it feels right: that
// still takes hands on a keyboard.
import { readFileSync } from 'node:fs';
import { createRequire, register } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The geometry builder names three.js but only needs it to upload: an empty
// module in its place lets the camp be built here without a browser.
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (n, c, next) => (n.startsWith('three') ? { url: 'data:text/javascript,export{}', shortCircuit: true } : next(n, c));`));
const here = new URL('../littoral/', import.meta.url);
const { CALL, CAMP, DRIVE, LOOK, MEMORY, NORTH, PACE, ROAD, SAN, SCRAPE, SITES, STONE, TASK, VERSION } = await import(new URL('js/config.js', here));
const { Route, dreamAt } = await import(new URL('js/route.js', here));
const { autopilot, carry, stretchAt } = await import(new URL('js/pace.js', here));
const { ACTS, Life } = await import(new URL('js/life.js', here));
const { parse } = await import(new URL('js/dreamsound.js', here));
const { GROUND, HILL, HOLES, PLINTH, RAMP, SPACES, STELE, TOWER, WALLS, cornersFar, cornersNear, groundAt } = await import(new URL('js/corners.js', here));
const { Walker } = await import(new URL('js/walker.js', here));
const { ROOMS, Recall, liftOf, mythAt, mythOf, northAt } = await import(new URL('js/north.js', here));
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${got}`); };
const within = (name, v, lo, hi, unit = '') => check(name, v >= lo && v <= hi, `${v.toFixed(2)}${unit} (want ${lo}..${hi})`);

const data = JSON.parse(readFileSync(new URL('data/route.json', here)));
const road = new Route(data);
check('OSM credit travels with the data', /OpenStreetMap contributors/.test(data.attribution) && /ODbL/.test(data.attribution), data.attribution.slice(0, 32));
let len = 0, gap = 0, grade = 0, err = 0, tight = Infinity;
for (let i = 1; i < data.pts.length; i++) { const d = Math.hypot(data.pts[i][0] - data.pts[i - 1][0], data.pts[i][1] - data.pts[i - 1][1]); len += d; gap = Math.max(gap, Math.abs(d - data.step)); }
for (let s = 50; s < road.end - 50; s += 7) {
  grade = Math.max(grade, Math.abs(road.height(s + 1) - road.height(s)));
  tight = Math.min(tight, 1 / Math.max(1e-9, Math.abs(road.bend(s))));
  for (const u of [-5, 0, 4]) { const p = road.place(s, u), q = road.project(p.x, p.z, s + 3); err = Math.max(err, Math.abs(q.s - s), Math.abs(q.u - u)); }
}
within('length on the ground', len / 1000, 10.35, 10.45, ' km');
within('largest hole between points', gap, 0, 0.6, ' m');
within('steepest grade (mirror needs < 1)', grade * 100, 0, 1, ' %');
within('tightest bend', tight, 150, 5000, ' m');
within('place/project round trip', err, 0, 0.05, ' m');
check('seven live chunks', ROAD.ahead + ROAD.behind + 1 === 7, ROAD.ahead + ROAD.behind + 1);
check('puddle roughness in spec', Math.min(...LOOK.roughPuddle) >= 0.04 && Math.max(...LOOK.roughPuddle) <= 0.15, LOOK.roughPuddle);
check('wet stone darkens 30-50 %', LOOK.dampDarken >= 0.3 && LOOK.dampDarken <= 0.5, LOOK.dampDarken);
check('dream stays in 0..1', [...Array(104)].every((_, i) => { const d = dreamAt(i * 100, [{ s: 5000, dream: 1 }]); return d >= 0 && d <= 1; }), '');

// Every building stands on something: no corner of it above what is drawn
// there, and a quay under whatever reaches past the (pulled in) shore line.
const { SEA, Terrain } = await import(new URL('js/foot.js', here));
function hanging(route, rule = (T, b) => T.foot(b)) {
  const T = new Terrain(route), out = { n: route.blds.length, air: 0, wet: 0, quays: 0, worst: 0 };
  for (const b of route.blds) {
    const [i, x, z, w, d, , ang] = b, s = i * route.step, f = rule(T, b), c = Math.cos(ang), n = Math.sin(ang); let air = -Infinity, wet = false;
    for (let a = -1; a <= 1; a += 0.5) for (let e = -1; e <= 1; e += 0.5) { const q = route.project(x + a * w / 2 * c + e * d / 2 * n, z + a * w / 2 * n - e * d / 2 * c, s), g = T.at(q.s, q.u); if (g === SEA) wet = true; air = Math.max(air, route.height(s) + f.bottom - (route.height(q.s) + (f.quay ? Math.max(g, f.quay.top) : g))); }
    if (air > 0) { out.air++; out.worst = Math.max(out.worst, air); } if (wet && !f.quay) out.wet++; if (f.quay) { out.quays++; if (f.quay.foot > SEA || f.quay.top < SEA) out.wet++; }
  }
  return out;
}
const north = new Route(JSON.parse(readFileSync(new URL('north/data/route.json', here)))), old = (T, b) => { const f = T.foot(b); return { bottom: f.top - b[5] - 2, quay: null }; };
for (const [name, r] of [['first leg', road], ['north leg', north]]) { const now = hanging(r), was = hanging(r, old); check(`no building hangs in the air, ${name}`, !now.air && !now.wet, `${now.n} buildings, ${now.quays} on a quay`); check('and the rule before this one did', was.air > 20, `${was.air} of them, up to ${was.worst.toFixed(1)} m`); }

// Dream pace and what is laid out along it.
within('stretch on open road', stretchAt(5700), PACE.stretch[1] - 0.01, PACE.stretch[1] + 0.01, ' x');
within('stretch at the carousel', stretchAt(4335), PACE.stretch[0] - 0.01, PACE.stretch[0] + 0.01, ' x');
check('no stretch when parked', stretchAt(5700, 0) === 1, stretchAt(5700, 0));
check('ring opens 200 m ahead', TASK.warn === 200 && TASK.count === TASK.cols * TASK.rows, `${TASK.warn} m, ${TASK.count} pieces`);
check('events stay on the road', [CALL.at, ...SCRAPE.map((v) => v[0]), TASK.first + TASK.count * TASK.gap, ...Object.entries(SITES).filter(([k]) => k !== 'camp').map(([, v]) => v[1])].every((s) => s < 10330), '');
const spoken = [...readFileSync(new URL('js/events.js', here), 'utf8').matchAll(/'([a-z]+[1-6][^']*)'/g)].map((m) => m[1]);
let syllables = 0; try { for (const l of spoken) syllables += parse(l).filter((v) => !v.rest).length; } catch (e) { console.log(e.message); syllables = -1; }
check('every radio and phone line can be spoken', spoken.length === 16 && syllables > 0, `${spoken.length} lines, ${syllables} syllables`);
// What goes by, as it is heard.
{ const { BOGIES, CAR, CARS, LOOP, hear, loopBeats, passed } = await import(new URL('js/passing.js', here)), by = hear(0, -3.5, 0), far = hear(80, -3.5, 10), gone = hear(-80, -3.5, -10);
  check('a car is loudest beside you, and on its own side', by.gain > 0.7 && far.gain < 0.02 && by.pan < -0.8 && hear(0, 3.5, 0).pan > 0.8 && Math.abs(far.pan) < 0.05, `${by.gain.toFixed(2)} beside, ${far.gain.toFixed(3)} at 80 m`); check('higher coming, lower going', far.pitch > 1 && gone.pitch < 1 && by.pitch === 1 && hear(131, 0, 0).gain === 0, `${far.pitch.toFixed(3)} / ${gone.pitch.toFixed(3)}`);
  let n = 0, most = 0; for (let h = -50; h < 300; h += 0.5) { const k = passed(h, 0); most = Math.max(most, k - n); n = k; } check('every bogie of the train is heard once', n === CARS * BOGIES.length && most === 1 && passed(0, 0) === 0, `${n} over ${CARS * CAR} m`);
  check('the train in between fits its loop', loopBeats().every(([t, a, p]) => t >= 0 && t + 0.16 < LOOP && a <= 1 && p > 0 && p < 1), `${loopBeats().length} beats in ${LOOP} s`); }

// North, and the four bits of city the sign pieces are rooms of.
{ const S = Array.from({ length: Math.floor(road.end / 20) + 1 }, (_, i) => i * 20), M = S.map((s) => mythAt(road, s)); let slip = 0, top = 0; for (const m of M) { top = Math.max(top, m); slip = Math.max(slip, top - m); }
  check('myth stays in 0..1', M.every((m) => m >= 0 && m <= 1), `${Math.min(...M).toFixed(2)}..${Math.max(...M).toFixed(2)}`);
  check('a place at the start, a legend at the camp', M[0] === 0 && mythAt(road, 10316) > 0.97, mythAt(road, 10316).toFixed(3));
  within('the story never takes much back', slip, 0, 0.02);
  check('measured by latitude, not by odometer', Math.max(...S.map((s) => Math.abs(northAt(road, s) - s / road.end))) > 0.02, Math.max(...S.map((s) => Math.abs(northAt(road, s) - s / road.end))).toFixed(3)); }
check('legends come in order: pearls, then the eight', NORTH.pearls[0] < NORTH.lights[0] && mythOf(NORTH.from) === 0 && mythOf(NORTH.full) === 1, `${NORTH.pearls} / ${NORTH.lights}`);
{ const seen = ROOMS.map(([k, j]) => MEMORY[k].from + j); check('every piece is exactly one room', ROOMS.length === TASK.count && seen.every((v, i) => v === i) && MEMORY.every((m, k) => m.from === (k ? MEMORY[k - 1].to + 1 : 0)) && MEMORY.at(-1).to === TASK.count - 1, MEMORY.map((m) => m.to - m.from + 1).join('+')); }
check('each place stands after its own pieces, before the next', MEMORY.every((m, k) => m.s > TASK.first + m.to * TASK.gap + 20 && (!MEMORY[k + 1] || m.s < TASK.first + MEMORY[k + 1].to * TASK.gap)), MEMORY.map((m) => `${m.s - (TASK.first + m.to * TASK.gap)} m`).join(', '));
check('told before the van stops', MEMORY.at(-1).s + NORTH.after < 10330 && NORTH.walk[1] < 10330 && STONE.every(([s]) => s < 10330), MEMORY.at(-1).s + NORTH.after);
check('nothing grows in front of the stone, and it gets taller', STONE.every(([s, u, , k], i) => (!i || k > STONE[i - 1][3]) && Object.values(SITES).some(([a, b, c, d]) => a <= s - 350 && b > s && c < u && d > -10)), STONE.map((v) => v[3]).join(' < '));
{ const L = MEMORY.map((m) => liftOf(mythAt(road, m.s))); check('each one floats higher than the last', L.every((v, k) => !k || v > L[k - 1]) && L[0] < 1, L.map((v) => v.toFixed(1)).join(', ') + ' m'); }
{ const r = new Recall(); let said = []; for (let s = 0; s < 10330; s += 10) { const l = r.passing(s); if (l) said.push(l); }
  check('missing everything is allowed, and said once per place', said.length === 4 && said.every((l) => l.includes('想不起來')) && r.lost === 24 && /只剩下燈/.test(r.tally()), said.length);
  for (let i = 0; i < 24; i++) r.keep(i); r.keep(24); r.keep(-1); check('all 24 restores all four', r.lost === 0 && MEMORY.every((_, k) => r.share(k) === 1) && /全部記得/.test(r.seat()), r.tally());
  r.restart(); check('a second drive starts with nothing', r.lost === 24 && r.passing(2500) !== '', r.lost);
  for (const i of [0, 2, 5]) r.keep(i); check('the clearest one is named', r.got(0) === 2 && r.got(1) === 1 && r.tally().includes('天井') && r.tally().includes('二十一'), r.tally()); }
// Subtitles: two lines each, and the upper one is written for Taiwan.
{ const { english } = await import(new URL('js/lines.js', here)), { readdirSync } = await import('node:fs'), events = readFileSync(new URL('js/events.js', here), 'utf8'), main = readFileSync(new URL('js/main.js', here), 'utf8'), life = readFileSync(new URL('js/life.js', here), 'utf8'), lines = new Set();
  for (const m of events.matchAll(/^  \[[\d.]+, '([^']+)', '[a-z]/gm)) lines.add(m[1]); const heard = lines.size; for (const m of (events + main).matchAll(/show\('([^']+)'/g)) lines.add(m[1]); for (const a of Object.values(ACTS)) if (a.say) lines.add(a.say); for (const m of life.slice(life.indexOf('why(id)'), life.indexOf('begin(id)')).matchAll(/'([\u4e00-\u9fff]+)'/g)) lines.add(`${m[1]}。`);
  const r = new Recall(); for (let i = -1; i < TASK.count; i++) { if (i >= 0) r.keep(i); lines.add(r.seat()); MEMORY.forEach((_, k) => lines.add(r.line(k))); }
  const bare = [...lines].filter((l) => !/^["A-Z][ -~–]+$/.test(english(l)) || /undefined/.test(english(l))); check('every subtitle has its English line', heard === 15 && lines.size > 60 && !bare.length, bare.join(' ') || `${lines.size} lines`);
  const only = /[嘅咗唔喺嗰啲佢冇嚟揸瞓咁哋喇嘢攞俾乜咩]|而家|聽日|屋企|天光|去到邊|行緊/, root = new URL('../littoral/', import.meta.url), files = readdirSync(root, { recursive: true }).filter((f) => /\.(js|html|css)$/.test(f)), hit = files.filter((f) => only.test(readFileSync(new URL(f, root), 'utf8'))); check('nothing on screen is written in Cantonese', files.length > 50 && !hit.length, hit.join(' ') || `${files.length} files`); }
check('page asks for this version', readFileSync(new URL('index.html', here), 'utf8').includes(`main.js?v=${VERSION}'`), VERSION);

// Camp life, played by hand. Walking costs real time, so every step does too.
const night = (san, plan, walk = 3.5) => {
  const l = new Life(), log = []; l.san = san; l.arrive();
  const pass = (t) => { for (let i = 0; i < t * 30 && !l.over; i++) { const d = l.update(1 / 30); if (d) log.push(d); } };
  for (const id of plan) { pass(walk); if (l.begin(id) && !ACTS[id].rest) pass(ACTS[id].t + 0.1); }
  return { l, log, pass };
};
const road0 = (caught, answered, hits) => { const l = new Life(); for (let s = 0; s < 10316; s += 5) l.drive(5, dreamAt(s)); for (let i = 0; i < caught; i++) l.piece(); for (let i = 0; i < hits; i++) l.hit(); l.phone(answered); return l.san; };
const tidy = road0(24, true, 0), rough = road0(8, false, 4);
within('SAN after a clean drive', tidy, 30, 60); within('SAN after a rough one', rough, SAN.floor, 20);
const PLAN = ['lamp', 'awning', 'laundry', 'table', 'cook', 'eat', 'stand', 'sit'];
const good = night(tidy, PLAN); good.pass(200); within('a night well spent', good.l.san, 75, 97);
const idle = night(tidy, []); idle.pass(200); check('standing about mends nothing', idle.l.san === tidy && idle.l.over === 'road', idle.l.san.toFixed(1));
const lazy = night(tidy, ['bench']); lazy.pass(200); check('a bare bench is worth less than a home', lazy.l.san < good.l.san - 25, `${lazy.l.san.toFixed(1)} < ${good.l.san.toFixed(1)}`);
const all = Object.keys(ACTS).filter((k) => !ACTS[k].rest && k !== 'beer'), busy = night(tidy, all, 4.5); check('there is no time for everything', !!busy.l.over && busy.log.length < all.length, `${busy.log.length} of ${all.length} things done`);
{ const l = new Life(); check('nothing to drink on the road', !l.begin('beer') && !!l.why('beer') && !l.cans && l.canDrive, l.why('beer')); }
{ const { l } = night(tidy, ['beer', 'beer', 'beer']), was = l.san; l.leave(); const slept = l.over; l.next(); check('after a can the van stays until morning', l.cans === 0 && slept === 'sleep' && was - l.san === 2 * SAN.hangover, `${slept}, two at most, -${(was - l.san).toFixed(0)} tomorrow`); }
{ const a = night(40, ['door']), before = CAMP.hold; check('the door lends forty seconds and charges for them', a.l.held > before && ACTS.door.hold * SAN.sit < -ACTS.door.san && ACTS.door.hold * SAN.sit * (1 + SAN.cosy * 6) > -ACTS.door.san, `${(ACTS.door.hold * SAN.sit).toFixed(1)} bare, ${(ACTS.door.hold * SAN.sit * (1 + SAN.cosy * 6)).toFixed(1)} at home, costs ${-ACTS.door.san}`); }
const shaft = night(tidy, ['court']); shaft.pass(200); check('looking up: more than a bench, less than a home', shaft.l.san > lazy.l.san + 5 && shaft.l.san < good.l.san - 8, `${lazy.l.san.toFixed(1)} < ${shaft.l.san.toFixed(1)} < ${good.l.san.toFixed(1)}`);
{ const src = readFileSync(new URL('js/models.js', here), 'utf8') + readFileSync(new URL('js/camp.js', here), 'utf8'); check('two levels: boxes on the road, models once parked', CAMP.box > 0 && !('far' in CAMP) && !/_far\b/.test(src) && SITES.camp[0] > 10330, `${CAMP.box} m`); }

// The five corners: what they are made of, and whether a person can get there.
{
  const near = cornersNear(), far = cornersFar(), tris = (l) => l.reduce((n, c) => n + c.parts.reduce((k, p) => k + p.idx.length / 3, 0), 0), flat = near.concat(far).flatMap((c) => c.parts).reduce((n, { nor }) => { for (let i = 0; i < nor.length; i += 3) if (Math.hypot(nor[i], nor[i + 1], nor[i + 2]) < 0.9) n++; return n; }, 0);
  within('triangles in five corners, parked', tris(near), 5000, 30000); within('and as boxes', tris(far), 100, 1500);
  check('every corner has its lamps, two at most', SPACES.every((n) => { const c = near.find((v) => v.name === n); return c && c.lights.length > 0 && c.lights.length < 3; }), `${SPACES.length} pieces, ${near.reduce((n, c) => n + c.lights.length, 0)} lamps`);
  check('no face without a front', flat === 0, `${flat} bad normals`);

  const keys = new Set(['KeyW']), w = new Walker({ addEventListener() {} }, { codes: keys, gamepad: () => null }), CX = PLINTH[0], lost = [];
  const go = (...path) => { let t = 0; for (const [x, z] of path) for (let n = 0; Math.hypot(x - w.x, z - w.z) > 0.25; n++) { if (n > 1800) { lost.push(`${x},${z}`); break; } w.yaw = Math.atan2(x - w.x, z - w.z); w.update(1 / 60, { floors: GROUND, boxes: WALLS }); t += 1 / 60; } return t; };
  const from = (x, z) => w.place(x, z, 0, 0, 0), arrive = (name, y, t, limit) => check(name, !lost.length && Math.abs(w.y - y) < 0.02 && t < limit, lost.length ? `stuck on the way to ${lost.splice(0).join(' then ')}` : `${t.toFixed(0)} s on foot, ${w.y.toFixed(2)} m up`);
  from(-7, 16); let t = go([-17.6, 2.4], [-18.2, -0.6], [-25.5, -0.6]); arrive('up the slope to the mural', HILL.top * (RAMP.x[1] - w.x) / (RAMP.x[1] - RAMP.x[0]), t, 14);
  t += go([-32, -0.6], [-32.2, 3.2], [-39.3, 3.2]); arrive('along the terrace to the blue house', HILL.top, t, 20);
  t += go([-43.5, 3.6], [-43.5, 11.3]); arrive('down the steps to the village', 0, t, 30);
  t += go([-36.9, 11.4], [-36.9, 17.5], [STELE[0], STELE[1] + 1.2]); arrive('through the alley to the stone', 0, t, 42);
  from(HOLES.x, 8); t = go([HOLES.x, 22.4]); arrive('through all six holes', 0, t, 6);
  from(7, 16); t = go([22, 11.7], [CX - 7, 11.7], [CX, PLINTH[1]]); arrive('between two shops into the tower', PLINTH[3], t, 16);
  let off = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // and a very drunk walk
  for (const [x, z, y] of [[-25, -0.6, 0.95], [-38, 3, HILL.top], [-20, 12, 0], [CX, PLINTH[1], PLINTH[3]], [-36, 19, 0]]) { w.place(x, z, 0, 0, y); for (let i = 0; i < 12000; i++) { if (i % 40 === 0) w.yaw += (rnd() - 0.5) * 4; w.update(1 / 60, { floors: GROUND, boxes: WALLS }); const h = groundAt(GROUND, w.x, w.z, w.y); if (h === null || Math.abs(h - w.y) > 0.01) off++; } }
  check('nobody walks off the edge or through a floor', off === 0, `${off} of 60000 steps`);
}

const at = process.argv.indexOf('--rapier');
if (at < 0) console.log('skip handling (no --rapier <dir>)');
else {
  const entry = createRequire(resolve(process.argv[at + 1], 'x.js')).resolve('@dimforge/rapier3d-compat');
  const mod = await import(pathToFileURL(entry)), R = mod.default?.World ? mod.default : mod;
  await R.init();
  const { Vehicle, DT } = await import(new URL('js/vehicle.js', here));
  const fresh = (speed) => {
    const w = new R.World({ x: 0, y: -9.81, z: 0 }); w.timestep = DT;
    w.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0));
    const v = new Vehicle(R, w); v.reset({ x: 0, y: 0, z: 0 }, 0, 1, speed);
    const run = (n, f) => { for (let i = 0; i < n; i++) { f?.(i * DT); v.update(); w.step(); } };
    run(60); return { v, run };
  };
  const deg = 180 / Math.PI, roll = (v) => Math.asin(v.axes().left[1]) * deg, pitch = (v) => Math.asin(v.axes().fwd[1]) * deg;
  { const { v, run } = fresh(0); let t = 99; v.input.gas = 1; run(2400, (x) => { if (t === 99 && v.speed > 100 / 3.6) t = x; }); within('0-100 km/h', t, 11, 18, ' s'); within('top speed', v.speed * 3.6, 108, 125, ' km/h'); }
  { const { v, run } = fresh(25); let dive = 0; v.input.brake = 1; const z = v.body.translation().z; while (v.speed > 0.6) run(1, () => { dive = Math.min(dive, pitch(v)); }); within('90-0 km/h', v.body.translation().z - z, 34, 48, ' m'); within('nose dive', -dive, 2, 5, ' deg'); }
  { const { v, run } = fresh(20), log = []; v.input.gas = 0.3; v.input.steer = 1; let lean = 0; run(180, () => { log.push(v.yawRate); lean = Math.max(lean, roll(v)); });
    const end = log.at(-1); within('left input turns left (yaw)', end, 0.2, 0.6, ' rad/s'); within('half a beat to turn in', log.findIndex((r) => r > end * 0.9) * DT, 0.25, 0.7, ' s'); within('outward lean', lean, 2, 5, ' deg');
    v.input.steer = 0; let n = 0; while (Math.abs(v.yawRate) > 0.03 && n < 300) { run(1); n++; } within('straightens', n * DT, 0.1, 0.6, ' s'); }
  { const { v, run } = fresh(20); v.input.steer = 1; v.input.hand = 1; run(60); v.input.hand = 0; let worst = 0, n = 0, a = 1;
    while ((Math.abs(a) > 0.03 || Math.abs(v.yawRate) > 0.06) && n < 400) { a = Math.atan2(v.side, Math.abs(v.speed)); worst = Math.max(worst, Math.abs(a) * deg); v.input.steer = Math.abs(a) > 0.06 ? Math.sign(a) : 0; run(1); n++; }
    within('handbrake slide', worst, 12, 45, ' deg'); within('caught with opposite lock', n * DT, 0.5, 3, ' s'); }
  { // All of it, with the same carry step the page uses.
    const w = new R.World({ x: 0, y: -9.81, z: 0 }); w.timestep = DT;
    const P = [], I = []; for (let s = -20; s <= road.end + 60; s += 4) for (const u of [-9, 9]) { const q = road.place(s, u); P.push(q.x, q.y, q.z); }
    for (let i = 0; i < P.length / 3 - 2; i += 2) I.push(i, i + 1, i + 3, i, i + 3, i + 2);
    w.createCollider(R.ColliderDesc.trimesh(new Float32Array(P), new Uint32Array(I)).setFriction(0.3));
    const v = new Vehicle(R, w), o = { x: 0, y: 0, z: 0 }, q = road.place(14, 0); v.reset(q, q.fx, q.fz, 0);
    let s = 14, u = 0, t = 0, wide = 0, top = 0, air = 0, kink = 0, lean = 0;
    while (s < 10330 && t < 300) {
      autopilot(v, road, s, u, 0, v.input); v.update(dreamAt(s)); w.step(); t += DT;
      let p = v.body.translation(), a = road.project(p.x, p.z, s + v.speed * DT); const k = stretchAt(a.s, v.speed), ds = Math.max(0, v.speed) * (k - 1) * DT;
      carry(v.body, road, o, a.s, ds); p = v.body.translation(); const b = road.project(p.x, p.z, a.s + ds);
      kink = Math.max(kink, Math.abs(b.u - a.u)); s = b.s; u = b.u; wide = Math.max(wide, Math.abs(u)); top = Math.max(top, v.speed * k * 3.6); lean = Math.max(lean, Math.abs(roll(v)));
      if (t > 2 && v.grounded() < 3) air++;
    }
    within('10.4 km, standing start', t, 105, 135, ' s'); within('average', (s - 14) / t * 3.6, 280, 350, ' km/h'); within('fastest', top, 350, 500, ' km/h');
    within('carry keeps the lane (per step)', kink, 0, 0.02, ' m'); within('furthest from the lane', wide, 0, 1.2, ' m'); within('lean at pace', lean, 0, 5, ' deg'); within('wheels off the ground', air * DT, 0, 1, ' s'); }
  check('grip rises, then eases', DRIVE.gripFalloff > 0.6 && DRIVE.gripFalloff < 1, DRIVE.gripFalloff);
}
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
