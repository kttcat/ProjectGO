#!/usr/bin/env node
// Littoral Ebb V0.1: the made-up city, the motorcycle and the rules of one
// low tide, played without a browser.
//   node tools/test_littoral_ebb.mjs
// Numbers are a regression fence, not proof that it feels right: that
// still takes hands on a keyboard.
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

// Doors, and the promise that nothing jumps out.
const sill = Math.max(...C.DOORS.map(([x, z]) => C.ground(x, z))); check('the two doors stand on different ground', Math.abs(C.ground(C.DOORS[0][0], C.DOORS[0][1]) - C.ground(C.DOORS[1][0], C.DOORS[1][1])) > 3, `${sill.toFixed(1)} m at the upper one`);
const words = [page, ...['main', 'rules', 'sites', 'config'].map((f) => readFileSync(new URL(`js/${f}.js`, here), 'utf8'))].join('\n'); check('dream, not horror: no such words on screen', !/[血屍死鬼怪獸殺]/.test(words), 'main, rules, sites, config, index.html');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
