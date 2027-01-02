#!/usr/bin/env node
// Littoral Ebb V0.1: the made-up city, the motorcycle and the rules of one
// low tide, played without a browser.
//   node tools/test_littoral_ebb.mjs
// Numbers are a regression fence, not proof that it feels right: that
// still takes hands on a keyboard.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const here = new URL('../littoral/ebb/', import.meta.url);
const C = await import(new URL('js/config.js', here)), { City, homeward, outward, turned } = await import(new URL('js/city.js', here));
const { Bike, Hands } = await import(new URL('js/bike.js', here)), { Day, IDS, levelAt } = await import(new URL('js/rules.js', here));
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${got}`); };
const within = (name, v, lo, hi, unit = '') => check(name, v >= lo && v <= hi, `${v.toFixed(1)}${unit} (want ${lo}..${hi})`);

// The city.
const data = JSON.parse(readFileSync(new URL('data/city.json', here))), city = new City(data), page = readFileSync(new URL('index.html', here), 'utf8'), DT = 1 / 60;
check('OSM credit travels with the data', /OpenStreetMap contributors/.test(data.attribution) && /ODbL/.test(data.attribution), data.attribution.slice(0, 32));
check('and is shown on the title and on pause', (page.match(/openstreetmap\.org\/copyright/g) ?? []).length >= 2, 'index.html');
check('every crop is turned and mirrored', Object.values(data.crops).length === 4 && Object.values(data.crops).every((c) => c.mirrored && Math.abs(c.turn) > 10), Object.values(data.crops).map((c) => c.turn).join(' '));
check('no place or person is named in the data', !/"(name|addr|phone|brand)/.test(JSON.stringify(data)), 'no name, addr, phone, brand');
check('eight rooms, eight things, one each', IDS.length === 8 && new Set(IDS.map((k) => C.ITEMS[k].site)).size === 8 && IDS.every((k) => city.sites[C.ITEMS[k].site]), IDS.join(' '));
let wall = 0; for (const s of data.sites) { const [x, z] = turned(s, 0, s[5] / 2 + 3), o = { x, z }; if (city.push(o, C.BIKE.radius ?? 0.45, false)) wall++; } check('there is room to park at every door', wall === 0, `${wall} blocked`);
check('the camp stays dry at the night high water', C.DECK.top > C.TIDE.last + 2, `${C.DECK.top} over ${C.TIDE.last}`);

// The two cranes: the files that came with the page, and what is solid about them.
{
  const SHA = { tower_crane: '8eda20a4705d3dae546c44dbf22f62884b27b174', crawler_crane: '6c24ee41a902a7dd72350fe5e5039b02902ad6dc' }, TRIS = { tower_crane: 3664, crawler_crane: 2299 };
  const glb = (id) => { const b = readFileSync(new URL(`models/${id}.glb`, here)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), q = j.meshes[0].primitives[0], a = j.accessors[q.attributes.POSITION], v = j.bufferViews[a.bufferView], o = 28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? 12; return { sha: createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'), tris: j.accessors[q.indices].count / 3, out: [...(j.images ?? []), ...j.buffers].filter((x) => x.uri).length, p: Array.from({ length: a.count }, (_, i) => [0, 4, 8].map((k) => b.readFloatLE(o + i * step + k))) }; };
  const ids = Object.keys(C.CRANES), file = Object.fromEntries(ids.map((id) => [id, glb(id)])), low = (id) => { const { at, foot: [a, b, c, d] } = C.CRANES[id]; return Math.min(...[[a, c], [b, c], [b, d], [a, d]].map(([u, v]) => C.ground(...turned(['', ...at], u, v)))); };
  check('both files are the ones meshmoor made', ids.every((id) => file[id].sha === SHA[id] && file[id].tris === TRIS[id] && !file[id].out), ids.map((id) => `${id} ${file[id].tris}`).join(', '));
  check('and come from here, not from a CDN', !/https?:/.test(readFileSync(new URL('js/cranes.js', here), 'utf8')), 'cranes.js');
  check('what stops a wheel is what can be seen', ids.every((id) => { const [a, b, c, d] = C.CRANES[id].foot, feet = file[id].p.filter((q) => q[1] < 1.4), e = [0, 2].flatMap((k) => [Math.min(...feet.map((q) => q[k])), Math.max(...feet.map((q) => q[k]))]); return feet.every((q) => q[0] > a - 0.02 && q[0] < b + 0.02 && q[2] > c - 0.02 && q[2] < d + 0.02) && e[0] - a < 0.3 && b - e[1] < 0.3 && d - e[3] < 0.3; }), 'feet inside foot, and no more than they need');
  const edge = ids.flatMap((id) => { const { at, foot: [a, b, c, d] } = C.CRANES[id]; return Array.from({ length: 81 }, (_, i) => turned(['', ...at], a + (b - a) * (i % 9) / 8, c + (d - c) * Math.floor(i / 9) / 8)); }); within('this far from any carriageway', Math.min(...edge.map(([x, z]) => city.street(x, z))), 5, 9, ' m'); check('and not in anybody\'s house', city.houses.every(({ p }) => { for (let i = 0; i < p.length; i += 2) if (edge.some(([x, z]) => Math.hypot(p[i] - x, p[i + 1] - z) < 5)) return false; return true; }), `${city.houses.length} houses`);
  const T = C.CRANES.tower_crane, hook = file.tower_crane.p.filter((q) => q[2] > 20 && q[2] < 28).reduce((m, q) => (q[1] < m[1] ? q : m)), [hx, hz] = turned(['', ...T.at], hook[0], hook[2]); check('the hook hangs over the avenue', Math.abs(hx) < 10, `x ${hx.toFixed(1)}`); within('and this far above it', low('tower_crane') + hook[1] - C.ground(hx, hz), 20, 30, ' m');
  within('higher than the highest roof by', low('tower_crane') + Math.max(...file.tower_crane.p.map((q) => q[1])) - Math.max(...city.houses.map((b) => b.lo + b.h)), 10, 25, ' m');
  let through = 0; for (const id of ids) { const [x, z] = C.CRANES[id].at; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, b = new Bike(city); b.reset(x - Math.sin(a) * 12, z - Math.cos(a) * 12, a); for (let t = 0; t < 4; t += DT) { Object.assign(b.input, { steer: 0, gas: 1, brake: 0, hand: 0 }); b.update(DT, -9); const dx = b.x - x, dz = b.z - z, c = Math.cos(C.CRANES[id].at[2]), s = Math.sin(C.CRANES[id].at[2]), u = dx * c - dz * s, v = dx * s + dz * c, [x0, x1, z0, z1] = C.CRANES[id].foot; if (u > x0 && u < x1 && v > z0 && v < z1) { through++; break; } } } } check('and nobody rides through one', through === 0, `${through} of 16 tries`);
}

// Every door and back, on the real bike, before the sea is in the way.
const bike = new Bike(city), hands = new Hands(), door = (id) => { const s = city.sites[C.ITEMS[id].site]; return turned(s, 0, s[5] / 2 + 3); };
let hits = 0, slow = 0, quick = Infinity, miss = 0, top = 0, lost = 0;
for (const id of IDS) {
  bike.reset(2.5, -122, Math.PI); const e = door(id), out = [...outward(city, ...e), e];
  for (const line of [out, null]) { hands.go(line ?? homeward(city, bike.x, bike.z)); let t = 0; while (!hands.done && t < 200) { hands.drive(bike, DT, bike.input); bike.update(DT, -9); t += DT; if (bike.hit > 2) hits++; top = Math.max(top, bike.v * 3.6); } if (!hands.done) lost++; slow = Math.max(slow, t); quick = Math.min(quick, t); if (line) miss = Math.max(miss, Math.hypot(bike.x - e[0], bike.z - e[1])); }
}
check('all eight rooms, there and back', lost === 0, `${16 - lost}/16 rides`); check('without touching a wall', hits === 0, `${hits} hits`); within('shortest ride', quick, 15, 60, ' s'); within('longest ride', slow, 40, 100, ' s'); within('stops this close to the door', miss, 0, 3, ' m'); within('fastest', top, 50, 95, ' km/h');

// The sea.
let drop = 0; for (let t = 1; t <= C.TIDE.time; t++) if (levelAt(t) <= levelAt(t - 1)) drop++; check('the tide only comes in', drop === 0, `${C.TIDE.low} to ${C.TIDE.mark} m`);
const day0 = new Day(city), cut = (id, deep) => { let t = 0; while (t < C.TIDE.time && levelAt(t) - day0.sill(id) < deep) t++; return t; };
check('things near the sea go first', cut('peach', C.TIDE.wade) < cut('canvas', C.TIDE.wade) && cut('canvas', C.TIDE.wade) < cut('radio', C.TIDE.wade) && cut('stove', C.TIDE.wade) === C.TIDE.time, IDS.map((k) => `${k} ${cut(k, C.TIDE.wade)}`).join(', ')); check('boots buy time', cut('canvas', C.TIDE.boots) > cut('canvas', C.TIDE.wade) + 15, `${cut('canvas', C.TIDE.boots) - cut('canvas', C.TIDE.wade)} s at the cinema`);

// The rules.
{ const d = new Day(city); d.take('peach'); d.take('cake'); check('the rack holds two', !d.take('stove') && d.rack.length === 2 && d.why('stove'), d.why('stove')); check('only the radio tells the time', !d.knows && (d.unload(), d.take('radio'), d.knows), 'no clock without it'); const gone = d.sweep(); check('the sea keeps the rack, not the camp', gone.join() === 'radio' && d.at('camp').length === 2, `lost ${gone.join()}`); const s = d.san; d.rest(); const a = d.san; check('a night is never worse than no night', a > s, `${s} to ${a}`); }
{ const d = new Day(city, 100); for (const id of IDS) { d.take(id); d.unload(); } const r = d.rest(); check('SAN stays within 0..100', r.san <= 100 && new Day(city, 0).rest().san >= 0, r.san); }
{ const d = new Day(city); const r = d.rest(); check('coming home with nothing still has an ending', r.n === 0 && r.lines.length > 0 && r.san > C.SAN0, r.title); }

// Whole days, with the time it takes to get off, pick up and get on.
function play(plan) {
  const d = new Day(city), shut = (x, z) => d.level + 0.25 - C.ground(x, z) > d.wade, b = new Bike(city), h = new Hands(), step = () => { b.update(DT, d.level, d.wade); d.update(DT); }, wait = (s) => { for (let i = 0; i < s * 60 && !d.over; i++) step(); }, ride = (line) => { h.go(line); let n = 0; while (!h.done && n++ < 7200 && !d.over) { h.drive(b, DT, b.input); step(); } return h.done; }; b.reset(2.5, -122, Math.PI);
  for (const trip of plan) { for (const [i, id] of trip.entries()) { const e = door(id), w = i ? city.way(b.x, b.z, ...e, shut)?.line : outward(city, ...e, shut); if (!w || !ride([...w, e])) continue; wait(11); d.take(id); } if (!ride(homeward(city, b.x, b.z, shut) ?? homeward(city, b.x, b.z))) break; wait(5); d.unload(); } if (d.rack.length) d.sweep(); return d.rest();
}
const tools = play([['peach', 'boots'], ['canvas', 'radio'], ['cake', 'stove'], ['lights', 'blanket']]), near = play([['stove', 'lights'], ['cake', 'blanket'], ['peach', 'canvas'], ['boots', 'radio']]);
check('the order matters', tools.n > near.n, `low ground first ${tools.n}, nearest first ${near.n}`); within('a good day', tools.n, 5, 7, ' things'); check('not everything fits in one day', tools.n < IDS.length, `${tools.sea} left to the sea`); within('SAN after a good day', tools.san, 80, 97);

// The first ten seconds, and whether somebody who only follows the arrow gets there.
const { Guide, LEARNT, OPENING } = await import(new URL('js/guide.js', here)), two = (l) => /[\u4e00-\u9fff]/.test(l[0]) && /^[A-Z][^\u4e00-\u9fff]+[.]$/.test(l[1]);
check('goal and direction are both out before ten seconds', Object.values(OPENING).every((o) => o.length >= 2 && o.every((l, i) => l[0] < 10 && (!i || l[0] >= o[i - 1][0] + o[i - 1][2] - 0.001))), Object.entries(OPENING).map(([k, o]) => `${k} ${o.at(-1)[0]} s`).join(', '));
check('each in two languages', IDS.every((id) => Object.values(OPENING).every((o) => o.every((l) => !l[1] || two(l[1](id))))) && two(LEARNT), `${IDS.length} first stops`);
for (const [name, x, z, y] of [['camp', 2.4, -119, undefined], ['jetty', 3.9, 313, C.ground(3.9, 313)]]) {
  const d = new Day(city), b = new Bike(city), g = new Guide(city, Object.fromEntries(IDS.map((id) => [id, door(id)]))); b.reset(x, z, Math.PI, y); g.start(true); g.update(1, b, d); const first = g.to, far = g.left; let t = 0, cost = 0, looks = 0;
  const follow = (done) => { const t0 = t; while (!done() && t - t0 < 150) { const q = performance.now(); g.update(DT, b, d); cost = Math.max(cost, performance.now() - q); looks++; const a = Math.atan2(Math.sin(g.bearing - b.yaw), Math.cos(g.bearing - b.yaw)), want = Math.abs(a) > 0.5 ? 4 : Math.min(11, 3 + g.left * 0.3); Object.assign(b.input, { steer: Math.max(-1, Math.min(1, a * 2.2)), gas: b.v < want ? 0.8 : 0, brake: b.v > want + 1.5 ? 0.6 : 0, hand: 0 }); b.update(DT, -9); t += DT; } return done(); };
  const e = door(first), there = follow(() => Math.hypot(b.x - e[0], b.z - e[1]) < 5), out = t; b.v = 0; d.take(first); g.update(1, b, d); const back = there && g.to === 'camp' && follow(() => b.deck && b.z > C.DECK.camp - 8); if (back) d.unload(); g.update(1, b, d);
  check(`following the arrow from the ${name}: there and back`, there && back, `${first}, ${far.toFixed(0)} m, ${out.toFixed(0)} s out, ${(t - out).toFixed(0)} s home`); check('and then it is gone', !g.on && g.to === '', `slowest look ${cost.toFixed(1)} ms`);
}

// Doors, and the promise that nothing jumps out.
const sill = Math.max(...C.DOORS.map(([x, z]) => C.ground(x, z))); check('the two doors stand on different ground', Math.abs(C.ground(C.DOORS[0][0], C.DOORS[0][1]) - C.ground(C.DOORS[1][0], C.DOORS[1][1])) > 3, `${sill.toFixed(1)} m at the upper one`);
const words = [page, ...['main', 'rules', 'sites', 'config', 'guide'].map((f) => readFileSync(new URL(`js/${f}.js`, here), 'utf8'))].join('\n'); check('dream, not horror: no such words on screen', !/[血屍死鬼怪獸殺]/.test(words), 'main, rules, sites, config, guide, index.html');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
