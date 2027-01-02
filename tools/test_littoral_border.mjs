#!/usr/bin/env node
// Littoral, the crossing: every way through, walked in Node.
//   node tools/test_littoral_border.mjs
// 8 ways to believe the three lines x 21 states of mind x 2 habits about what
// is found on the way x 4 about the two who keep the border, at walking pace,
// with the sea answering both ways. A regression fence, not proof that it
// feels right.
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// What the import map in littoral/north/index.html does, done for Node.
register('data:text/javascript,' + encodeURIComponent(`export const resolve = async (n, c, next) => {
  if (n.startsWith('three')) return { url: 'data:text/javascript,export{}', shortCircuit: true };
  const r = await next(n, c);
  return /\\/littoral\\/js\\/config\\.js$/.test(r.url) ? { ...r, url: r.url.replace('/littoral/js/', '/littoral/north/js/') } : r;
};`));
const here = new URL('../littoral/', import.meta.url), page = new URL('border/', here);
const C = await import(new URL('js/config.js', page)), R = await import(new URL('js/rules.js', page)), ebb = await import(new URL('ebb/js/config.js', here));
const { BOAT, CAMP, DECK, FINDS, LANE, POSTS, SAN, SEA, STREETS, SWING } = C, { Crossing, afloat, berths, callAt, floorAt, ground, guide, levelAt, sanAt, streetAt } = R;
let bad = 0; const check = (name, ok, got = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${got}`); };

// --- the sea is the mind ---
check('SAN 100 is the low water of Ebb, SAN 0 its line on the walls', Math.abs(levelAt(100) - ebb.TIDE.low) < 1e-9 && levelAt(0) === ebb.TIDE.mark, `${levelAt(100).toFixed(1)} / ${levelAt(0).toFixed(1)} m`);
check('level and SAN read back', [5, 40, 77].every((v) => Math.abs(sanAt(levelAt(v)) - v) < 1e-9));
check('every deck stays dry', levelAt(0) < DECK - 0.5, `${(DECK - levelAt(0)).toFixed(1)} m clear at SAN 0`);
check('same ground as the Ebb page', ground === ebb.ground);

// --- a floor all the way ---
let gap = 0, step = 0, last = DECK; for (let z = 97; z < 331; z += 0.05) { const f = floorAt(0, z); if (f === null) gap++; else { step = Math.max(step, Math.abs(f - last)); last = f; } }
check('no hole down the middle', gap === 0, gap); check('no step higher than a stair', step < 0.06, `${step.toFixed(3)} m per 5 cm`);
{ let worst = 0, hole = 0, y = null; for (let z = 290; z < 318; z += 0.05) { const f = floorAt(3.9, z); if (f === null) hole++; else { if (y !== null) worst = Math.max(worst, Math.abs(f - y)); y = f; } } check('the motorcycle can be walked to and never stands in water', !hole && worst < 0.06 && floorAt(...C.ENDS.bike) > ebb.ground(0, 314) + SEA.wade + 0.16 && floorAt(C.PIER.x[0], 310) === null, `${hole} holes, ${worst.toFixed(3)} m`); }
check('the sides of decks and stairs are closed', floorAt(9.9, 110) === null && floorAt(4, 130) === null && floorAt(-4, 265) === null);
for (const [id, f] of Object.entries(FINDS)) { const s = STREETS[f.street]; check(`${id} is on its own street`, streetAt(f.at[1]) === f.street && f.at[1] > s.down[1] && f.at[1] < s.up[1] && (f.high || floorAt(...f.at) !== null)); }

// --- street or boat, never neither ---
let neither = 0, both = 0; for (let san = 0; san <= 100; san += 0.5) for (let i = 0; i < 3; i++) { const l = levelAt(san), dry = l - Math.min(...Array.from({ length: 60 }, (_, k) => { const z = STREETS[i].down[1] + k / 59 * ((STREETS[i].up?.[1] ?? 314) - STREETS[i].down[1]); return ground(0, z); })); if (!afloat(i, l) && dry > SEA.wade + 0.16) neither++; if (afloat(i, l)) { const [a, b] = berths(i, l); if (!(b - a > 20)) both++; } }
check('where no boat floats, the street can be waded', neither === 0, neither); check('the boat has somewhere to go', both === 0, both);

check('no lamp flashes three times a second', C.FLICK / 2 < 3, `${C.FLICK / 2} at most`);

// --- what is said ---
const runs = Array.from({ length: 64 }, (_, k) => k), sides = [0, 1, 2].map((p) => runs.filter((k) => callAt(p, k).side > 0).length);
check('the lane changes from run to run', sides.every((n) => n > 16 && n < 48), sides.join(' ')); check('so does the lamp', runs.some((k) => callAt(0, k).lamp) && runs.some((k) => !callAt(0, k).lamp));
check('at the first line the two lines name different lamps', runs.every((k) => { const c = callAt(0, k); return c.zh.includes('紅') ? /^Green/.test(c.en) : /^Red/.test(c.en); }));
{ const c = new Crossing(50); check('heard: up by the swing, sea down', c.pass(0, c.calls[0].side * LANE.x) === 'zh' && c.san === 50 + SWING[0] && c.want < c.level); check('a line is passed once', c.pass(0, 3) === ''); const d = new Crossing(50); check('written: down by the same, sea up', d.pass(0, -d.calls[0].side * LANE.x) === 'en' && d.san === 50 - SWING[0] && d.want > d.level); }
{ const c = new Crossing(); check('nothing brought along: starts in the middle', c.san === SAN.start); check('what the road left is brought along, within reason', new Crossing(3).san === SAN.from[0] && new Crossing(99).san === SAN.from[1] && new Crossing(60).san === 60); }

// --- every way through ---
const { GUARDS } = await import(new URL('trip/tie.js', here));
function walk(plan, san, greedy, run, met = '') {
  const c = new Crossing(san); c.restart(run); let x = 0, z = 99, t = 0, boat = null, low = 100; const dt = 1 / 30, log = [];
  while (t < 600) {
    t += dt; c.sea(dt); c.feel(dt); for (const k of met ? met.split(' ') : []) if (!c[k] && !boat && z > GUARDS[k].stand[1] && c.believed.length > (k === 'stone' ? 2 : 0)) c.greet(k); low = Math.min(low, c.san); const i = streetAt(z);
    if (boat) { z += BOAT.speed * dt; const f = greedy && c.near(x, z, true); if (f) c.find(f); if (z >= boat[1]) { if (boat[2] === 2) return { c, t, low, log }; z = boat[1] + 2.3 + 0.4; boat = null; } continue; }
    if (i >= 0 && c.way.length === i && c.boat(i) && Math.abs(z - berths(i, c.level)[0]) < BOAT.near) { boat = [...berths(i, c.level), i]; c.took(i, 'boat'); z = boat[0]; x = 0; continue; }
    const g = greedy && i >= 0 && Object.entries(FINDS).find(([k, f]) => f.street === i && !f.high && !c.found.includes(k) && f.at[1] > z - 1), to = g ? { x: g[1].at[0], z: Math.max(z, g[1].at[1]) } : guide(c, plan, x, z), d = Math.hypot(to.x - x, to.z - z) || 1, slow = 1 / (1 + c.depth(x, z) * 0.7), v = CAMP.walk * slow * dt, nx = x + (to.x - x) / d * v, nz = z + (to.z - z) / d * v;
    const p = c.believed.length, line = POSTS[p]?.line; if (line && z < line && nz >= line) { if (Math.abs(Math.abs(nx) - LANE.x) > LANE.half) return { c, t, low, stuck: `missed lane ${p}` }; log.push(c.pass(p, nx)); }
    if (floorAt(nx, nz) === null) return { c, t, low, stuck: `wall ${nx.toFixed(1)}, ${nz.toFixed(1)}` }; const x0 = x, z0 = z; x = nx; z = nz;
    if (i >= 0 && z > STREETS[i].down[1] + 3) { const f = greedy && c.near(x, z, false); if (f) c.find(f); }
    const wet = i >= 0 ? c.wade(x, z, dt) : ''; if (wet === 'wait') { x = x0; z = z0; continue; }
    if (wet === 'swept') { if (!c.boat(i) && !afloat(i, c.want)) return { c, t, low, stuck: 'swept, and no boat' }; z = STREETS[i].down[0] + 0.6; x = 0; if (c.swept > 3) return { c, t, low, stuck: 'swept again and again' }; continue; }
    if (i >= 0 && STREETS[i].up && z > STREETS[i].up[1] + 1) c.took(i, 'walk'); if (i === 2 && z > 312) { c.took(2, 'walk'); return { c, t, low, log }; }
  }
  return { c, t, low, stuck: 'time' };
}
const plans = Array.from({ length: 8 }, (_, k) => [0, 1, 2].map((b) => (k >> b & 1 ? 'e' : 'z')).join('')), all = []; let run = 0;
for (const plan of plans) for (let san = 0; san <= 100; san += 5) for (const greedy of [false, true]) for (const met of ['', 'earth', 'stone', 'earth stone']) all.push({ plan, san, greedy, met, ...walk(plan, san, greedy, run++, met) });
const stuck = all.filter((r) => r.stuck); check(`${all.length} crossings, nobody stuck`, !stuck.length, stuck.slice(0, 3).map((r) => `${r.plan} ${r.san} ${r.met}: ${r.stuck}`).join('; '));
const secs = all.map((r) => r.t); check('a crossing takes two to three minutes at walking pace', Math.min(...secs) > 75 && Math.max(...secs) < 200, `${Math.min(...secs).toFixed(0)}..${Math.max(...secs).toFixed(0)} s`);
check('the guide goes where it is told', all.every((r) => r.stuck || r.log.every((v, i) => v[0] === r.plan[i])));
const fresh = plans.map((plan) => ({ plan, ...walk(plan, undefined, false, 3) })); for (const r of fresh) console.log(`     ${r.plan}: ${r.c.way.join(', ').padEnd(18)} SAN ${r.c.san.toFixed(0).padStart(3)}, swept ${r.c.swept}, ${r.t.toFixed(0)} s -> ${r.c.end}`);
check('both endings are reached from a fresh start', new Set(fresh.map((r) => r.c.end)).size === 2); check('the first line decides the first street', fresh.every((r) => r.c.way[0] === (r.plan[0] === 'z' ? 'walk' : 'boat')));
check('believing what you hear ends on the sand, what is written ends at sea', fresh.find((r) => r.plan === 'zzz').c.end === 'sand' && fresh.find((r) => r.plan === 'eee').c.end === 'sea');
const kinds = new Set(fresh.map((r) => r.c.way.join())); check('the eight ways are not one way', kinds.size >= 4, `${kinds.size} different`); const most = Math.max(...all.filter((r) => r.greedy).map((r) => r.c.found.length)); check('nobody can find all four', most === 2, most);
check('with the stone upright the shore can always be walked', all.filter((r) => r.met.includes('stone')).every((r) => r.c.end === 'sand')); check('the stone is a choice: without it some nights still end at sea', all.some((r) => !r.met && r.c.end === 'sea'));
const drift = all.map((r) => r.c.felt); check('what the sea takes or gives is smaller than one line', Math.max(...drift.map(Math.abs)) < SWING[2], `${Math.min(...drift).toFixed(1)}..${Math.max(...drift).toFixed(1)}`); { const mean = (f) => { const v = all.filter(f).map((r) => r.c.felt); return v.reduce((a, b) => a + b, 0) / v.length; }, wet = (r) => r.plan === 'eee' && r.san < 50 && !r.met.includes('stone'), a = mean((r) => wet(r) && !r.met), b = mean((r) => wet(r) && r.met === 'earth'); check('high water wears you down, and less so after the shrine', a < -2 && b > a * 0.75, `${a.toFixed(1)} -> ${b.toFixed(1)}`); }
check('SAN stays in range', all.every((r) => r.low >= SAN.floor && r.c.san <= 100));

// --- files: every import on this page is there, and no outside names leak in ---
{ const { parse } = await import(new URL('js/dreamsound.js', here)), src = readFileSync(new URL('js/sound.js', page), 'utf8'), said = [...src.slice(src.indexOf('SPOKEN = ['), src.indexOf('];')).matchAll(/'([a-z0-9 ,]+)'/g)].map((m) => m[1]); let n = 0; for (const t of said) { try { parse(t); n++; } catch { /* counted */ } } check('the loudspeaker can pronounce every call', said.length === 4 && n === 4, `${n}/${said.length}`); }
{ const old = readFileSync(new URL('index.html', page), 'utf8'); check('its old page only leads into the trip', old.includes('../north/index.html?') && old.includes("'at', 'border'") && !old.includes('importmap')); }
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
