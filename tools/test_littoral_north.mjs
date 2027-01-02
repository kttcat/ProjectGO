#!/usr/bin/env node
// Littoral, northern leg: road data, the three place names, and the whole
// drive at dream pace.
//   node tools/test_littoral_north.mjs                 road + rules
//   node tools/test_littoral_north.mjs --rapier <dir>  also drives the real
//     van down all 16.4 km with the autopilot of ?auto, once stopping at the
//     line and once not; <dir> holds node_modules/@dimforge/rapier3d-compat 0.21
// A regression fence, not proof that it feels right.
import { readFileSync } from 'node:fs';
import { createRequire, register } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// What the import map in littoral/north/index.html does, done for Node; and
// an empty module for three.js, which the rules never touch.
register('data:text/javascript,' + encodeURIComponent(`export const resolve = async (n, c, next) => {
  if (n.startsWith('three')) return { url: 'data:text/javascript,export{}', shortCircuit: true };
  const r = await next(n, c), m = /\\/littoral\\/js\\/(config|signs)\\.js$/.exec(r.url);
  return m ? { ...r, url: r.url.replace('/littoral/js/', '/littoral/north/js/') } : r;
};`));
const here = new URL('../littoral/', import.meta.url), north = new URL('north/', here);
const { DRAGON, DRUM, HORSE, LINE, PACE, ROAD, SAN, SITES, START, VERSION, clamp } = await import(new URL('js/config.js', north));
const first = await import(new URL('js/config.js?first', here));
const { PACK, Passage, SKINS, dragonAt, dreamAt, headAt, inRain, lampsAt, mythAt, northAt, onDragon, pathAt, pulse, underAt } = await import(new URL('js/legend.js', north));
const { Route } = await import(new URL('js/route.js', here));
const { autopilot, carry, stretchAt } = await import(new URL('js/pace.js', here));
const { Life } = await import(new URL('js/life.js', here));
let bad = 0;
const check = (name, ok, got = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${got}`); };
const within = (name, v, lo, hi, unit = '') => check(name, v >= lo && v <= hi, `${v.toFixed(2)}${unit} (want ${lo}..${hi})`);

// --- the road ---
const data = JSON.parse(readFileSync(new URL('data/route.json', north))), leg1 = JSON.parse(readFileSync(new URL('data/route.json', here))), road = new Route(data);
check('OSM credit travels with the data', /OpenStreetMap contributors/.test(data.attribution) && /ODbL/.test(data.attribution), data.attribution.slice(0, 32));
let len = 0, gap = 0, grade = 0, err = 0, tight = Infinity;
for (let i = 1; i < data.pts.length; i++) { const d = Math.hypot(data.pts[i][0] - data.pts[i - 1][0], data.pts[i][1] - data.pts[i - 1][1]); len += d; gap = Math.max(gap, Math.abs(d - data.step)); }
for (let s = 50; s < road.end - 50; s += 7) {
  grade = Math.max(grade, Math.abs(road.height(s + 1) - road.height(s)));
  tight = Math.min(tight, 1 / Math.max(1e-9, Math.abs(road.bend(s))));
  for (const u of [-5, 0, 4]) { const p = road.place(s, u), q = road.project(p.x, p.z, s + 3); err = Math.max(err, Math.abs(q.s - s), Math.abs(q.u - u)); }
}
within('length on the ground', len / 1000, 16.5, 16.6, ' km');
within('largest hole between points', gap, 0, 0.6, ' m');
within('steepest grade (mirror needs < 1)', grade * 100, 0, 1, ' %');
within('tightest bend', tight, 150, 5000, ' m');
within('place/project round trip', err, 0, 0.05, ' m');
const join = Math.min(...leg1.pts.slice(-80).map((p) => Math.hypot(p[0] - data.pts[0][0], p[1] - data.pts[0][1])));
within('starts on the highway beside the first camp', join, 0, 250, ' m');
check('ends north-west of everything', data.pts.every((p) => p[1] >= data.pts.at(-1)[1] - 1), data.pts.at(-1));
check('the line is on a chunk boundary', LINE % ROAD.chunk === 0 && LINE < road.end, LINE);
check('first leg keeps its own table', first.VERSION !== VERSION && first.PACE.stretch[1] !== PACE.stretch[1] && first.ROAD === ROAD, `${first.VERSION} / ${VERSION}`);

// This page swaps two files under everything it borrows. Follow every import
// from its main.js and see that each name asked for is really there.
const names = new Map(), seen = new Set(), lost = [], swap = (u) => u.replace(/\/littoral\/js\/(config|signs)\.js$/, '/littoral/north/js/$1.js');
const text = (u) => readFileSync(new URL(u.split('?')[0]), 'utf8'), find = (n, from) => swap(new URL(n, from).href);
const gives = (u) => { if (!names.has(u)) { const t = text(u), g = new Set([...t.matchAll(/^export (?:async )?(?:const|let|class|function\*?) (\w+)/gm)].map((m) => m[1])); names.set(u, g); for (const m of t.matchAll(/^export \* from '(\.[^']+)'/gm)) for (const n of gives(find(m[1], u))) g.add(n); } return names.get(u); };
const walk = (u) => { if (seen.has(u)) return; seen.add(u); for (const m of text(u).matchAll(/^(?:import (?:\{([^}]*)\} from )?|export \* from )'(\.[^']+)'/gm)) { const to = find(m[2], u); for (const n of (m[1] ?? '').split(',').map((v) => v.trim().split(' as ')[0]).filter(Boolean)) if (!gives(to).has(n)) lost.push(`${u.split('/').pop()} wants ${n}`); walk(to); } };
walk(new URL('js/main.js', north).href); check('every borrowed file finds what it imports', seen.size > 25 && !lost.length, lost.join(', ') || `${seen.size} files`);

// --- further north, more myth ---
check('north is latitude', northAt(road, 0) === 0 && northAt(road, road.end) === 1, '');
const M = [0, 4000, 8190, 9960, 16415].map((s) => mythAt(road, s)); check('myth only ever grows by name', M.every((v, i) => !i || v > M[i - 1]), M.map((v) => v.toFixed(2)).join(' '));
let jump = 0; for (let s = 0; s < 16500; s += 10) { const d = dreamAt(road, s); if (!(d >= 0 && d <= 1)) bad++; jump = Math.max(jump, Math.abs(d - dreamAt(road, s + 10))); }
within('dream has no step in it', jump, 0, 0.03);

// --- the dragon ---
let clear = Infinity, leap = 0, side = 0, back = 0;
for (let s = DRAGON.road[0] + 20; s < DRAGON.road[1]; s++) { const a = pathAt(s), b = pathAt(s + 1), h = dragonAt(s).h; clear = Math.min(clear, h); leap = Math.max(leap, h); side = Math.max(side, Math.abs(b.u - a.u) / 1); if (Math.abs(a.u) > 3.6) bad++; }
within('belly over the lanes', clear - 1.0, 2.05, 4, ' m'); within('top of a leap', leap, 9, 15, ' m'); within('sideways per metre of road', side, 0, 0.14);
for (let s = 5900; s < DRAGON.off; s += 1) back = Math.max(back, headAt(s) - headAt(s + 1));
within('its head never backs up', back, 0, 0, ' m');
const at6900 = [6893, 6896, 6900, 6904, 6907].map((s) => dragonAt(s)); check('goes over the overpass at 6900, not through it', at6900.every((q) => q.h > 9.6 || q.h < 5 || q.u > 30), at6900.map((q) => `${q.u.toFixed(0)}/${q.h.toFixed(1)}`).join(' '));
check('under its head when it arrives', headAt(DRAGON.road[0]) - DRAGON.road[0] > 20 && headAt(DRAGON.road[0]) - DRAGON.road[0] < 70, (headAt(DRAGON.road[0]) - DRAGON.road[0]).toFixed(0));

// --- the drums ---
check('eight skins in the rain, all in a lane', SKINS.length === 8 && SKINS.every((k) => inRain(k.s) === 1 && Math.abs(k.u) <= ROAD.lane), SKINS.map((k) => k.u).join(' '));
check('more than one lane is used', new Set(SKINS.map((k) => k.u)).size === 3);
within('beats per second (WCAG 2.3.1: three flashes at most)', 1 / DRUM.every, 0.5, 1.5, ' Hz');
check('dark between beats', pulse(0) === 1 && pulse(DRUM.every * 0.8) < 0.06 && lampsAt(10000, 0) < 0.01 && lampsAt(10000, 1) > 0.5);
check('lamps are whole on plain road', [3000, 8700, 13000].every((s) => lampsAt(s, 0) > 0.99));
check('no lamp under the dragon or before the line', lampsAt(7400, 0) < 0.01 && lampsAt(LINE - 300, 0) < 0.01);
check('horses stand off the centre of the lanes they share', PACK.length === HORSE.n && PACK.every((h) => h.s < LINE && Math.abs(h.u) >= 3 && Math.abs(h.u) < 5), '');

// --- what it is worth ---
const play = (u, v) => { const p = new Passage(); let san = 0; for (let s = 6000; s < 11400; s += 2) san += p.drive(s, u(s), 2, 28); return [p, san]; };
const [good, g] = play((s) => (onDragon(s) ? underAt(s) : SKINS.find((k) => k.s > s - 3)?.u ?? 0)), [none, n] = play(() => -5.2);
check('following everything scores everything', good.share > 0.999 && good.heard.size === DRUM.count, `${(good.share * 100).toFixed(0)} %, ${good.heard.size}/8`);
within('SAN for all of it', g, DRAGON.san + DRUM.count * DRUM.san - 0.3, DRAGON.san + DRUM.count * DRUM.san + 0.3); check('hard shoulder earns nothing', none.share < 0.1 && none.heard.size === 0 && n < 1.5, n.toFixed(2));
const [mid] = play(() => 0); check('staying in one lane is not enough', mid.share < 0.7 && mid.heard.size < 5, `${(mid.share * 100).toFixed(0)} %, ${mid.heard.size}/8`);
const p = new Passage(); check('too fast over the line: sent back', p.gate(LINE - 1, 20) === '' && p.gate(LINE + 0.2, 20) === 'loop' && p.loops === 1);
check('stopped before the line: out', p.gate(LINE - 9, 0.2) === 'down' && p.gate(LINE + 1, 20) === '' && p.down); check('walking pace over the line counts', new Passage().gate(LINE + 0.1, HORSE.stop - 0.5) === 'down'); check('stopping far away does not', new Passage().gate(LINE - 60, 0) === '');
check('the form has three lines', good.rows().length === 3 && p.rows()[2][1].includes('2'), p.rows()[2][1]);

// --- all of it, in the van ---
const k = process.argv.indexOf('--rapier');
if (k > 0) {
  const RAPIER = (await import(pathToFileURL(createRequire(pathToFileURL(resolve(process.argv[k + 1], 'x.js'))).resolve('@dimforge/rapier3d-compat')))).default; await RAPIER.init();
  const { DT, Vehicle } = await import(new URL('js/vehicle.js', here));
  for (const [name, stops] of [['stops at the line', true], ['never lets go of the pedal', false]]) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT; const from = stops ? START : 15000, O = road.place(from, 0), body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const V = [], I = []; for (let s = from - 40, i = 0; s < road.end + 200; s += 4, i += 2) { for (const u of [-9, 9]) { const q = road.place(s, u); V.push(q.x - O.x, q.y - O.y, q.z - O.z); } if (i) I.push(i - 2, i - 1, i, i - 1, i + 1, i); }
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I), RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES).setFriction(0.3), body);
    const van = new Vehicle(RAPIER, world); van.reset({ x: 0, y: 0.02, z: 0 }, O.fx, O.fz, stops ? 0 : 25);
    let s = from, u = 0, t = 0, wide = 0, out = ''; const life = new Life(), pass = new Passage(), low = [];
    while (t < 420 && !out) {
      const next = SKINS.find((v) => v.s > s - 2), want = s > DRAGON.road[0] - 60 && s < DRAGON.road[1] ? underAt(s + 8) : next && next.s - s < 190 ? next.u : 0; autopilot(van, road, s, u, want, van.input);
      if (stops) { const left = LINE - 7 - s, top = s > HORSE.from - 340 ? Math.min(9.5, Math.sqrt(Math.max(0, left) * 2 * 1.6)) : 99; if (van.speed > top) { van.input.gas = 0; van.input.brake = clamp((van.speed - top) * 0.3); } if (left < 1.5) { van.input.gas = 0; van.input.brake = 0.8; } }
      const s0 = s; van.update(dreamAt(road, s)); world.step(); t += DT; const b = van.body.translation(), at = road.project(b.x + O.x, b.z + O.z, s + van.speed * DT), more = Math.max(0, van.speed) * (stretchAt(at.s, van.speed) - 1) * DT; if (more > 1e-4) { carry(van.body, road, O, at.s, more); at.s += more; }
      s = at.s; u = at.u; wide = Math.max(wide, Math.abs(u)); life.drive(s - s0, dreamAt(road, s)); life.add(pass.drive(s, u, s - s0, van.speed)); if (Math.round(t * 60) % 1200 === 0) low.push(Math.round(life.san)); out = pass.gate(s, van.speed);
    }
    console.log(`     ${name}: ${out} at ${s.toFixed(0)} m after ${t.toFixed(0)} s, widest ${wide.toFixed(2)} m, dragon ${(pass.share * 100).toFixed(0)} %, drums ${pass.heard.size}/8, SAN ${life.san.toFixed(0)} (${low.join(' ')})`);
    if (stops) { check('gets there and gets out', out === 'down', out); within('time for 16.4 km', t, 165, 250, ' s'); within('stays in its lanes', wide, 0, 4.75, ' m'); check('the autopilot can do what it asks', pass.share > 0.8 && pass.heard.size >= 7, `${(pass.share * 100).toFixed(0)} %, ${pass.heard.size}/8`); within('SAN at the line, from 80', life.san, 35, 80); } else check('is sent back', out === 'loop', out);
  }
}
console.log(bad ? `${bad} failed` : 'all good');
process.exit(bad ? 1 : 0);
