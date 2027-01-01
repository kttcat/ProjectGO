#!/usr/bin/env node
// Moving-traffic guard for the ten-tile city (tst/js/tile-traffic.js).
// Runs the shipped module on the shipped ground data, no browser, no GPU:
//   1. lanes stay on the carriageway and clear of walls,
//   2. some lanes close into loops, so traffic keeps circulating,
//   3. four simulated minutes: no car drives through the one in front,
//      none enters a crossing on red, and the city is not one long jam,
//   4. a person standing in a lane is never run over.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
globalThis.DecompressionStream ??= class { constructor() { throw new Error('needs Node 18+'); } };

const ground = readFileSync('tst/js/tile-ground.js', 'utf8').replace(/^import .*$/gm, '')
  .replace(/^/, `const model = { position: { y: 3.678867 } }, modelCenter = { x: -35.882, z: 279.256 }, DUAL_MAP_CENTER = modelCenter;\n`);
const gz = readFileSync('tst/tiles-ground.bin.gz');
globalThis.fetch = async () => new Response(gz);
const G = await import('data:text/javascript;base64,' + Buffer.from(ground).toString('base64'));
if (!await G.loadTileGround()) { console.error('FAIL load', G.tileGround.error); process.exit(1); }
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any()), apply: any, construct: any });
globalThis.__T = { G, THREE: any() };
const src = readFileSync('tst/js/tile-traffic.js', 'utf8').replace(/^import .*$/gm, '')
  .replace(/^/, `const { G: { groundData, rawGround, rawSolid, rawShade, rawOf, sceneOf, setMovers }, THREE } = globalThis.__T, params = new URLSearchParams(), isMobile = false, liteLevel = 0, lookUniforms = {}, charPos = {}, camera = {}, outdoor = {};\n`)
  + '\nexport { tiles as _tiles, populate as _populate, drive as _drive, pos as _pos, green as _green, KIND as _KIND, NAMES as _NAMES, sdf as _sdf };';
const T = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

const cfg = readFileSync('tst/js/tiles.js', 'utf8'), rects = [...cfg.matchAll(/'?(\w+)'?:\s*\{[^}]*rect:\s*\[([^\]]+)\]/g)].map((m) => [m[1], m[2].split(',').map(Number)]);
ok(rects.length === 10, `ten tile rectangles read from tiles.js (${rects.length})`);
let n = 0, off = 0, wall = 0, worst = 99, metres = 0, closed = 0; const all = [];
for (const [name, rect] of rects) { T.traceTraffic(name, rect); for (const P of T._tiles.get(name)) { all.push(P); metres += P.len; closed += P.closed; for (const [x, z] of P.pts) { const s = T._sdf(x, z); n++; if (s < 0.9) off++; if (G.rawSolid(x, z)) wall++; worst = Math.min(worst, s); } } }
console.log(`     ${all.length} lanes, ${closed} closed loops, ${(metres / 1000).toFixed(1)} km, ${n} points, nearest kerb ${worst.toFixed(2)} m`);
ok(metres > 5000, 'more than 5 km of lanes'); ok(closed >= 3, 'at least three closed loops');
ok(off === 0, `every lane point at least 0.9 m from the kerb (${off} off)`); ok(wall === 0, `no lane point inside a wall (${wall})`);

// --- drive ---
let cars = 0, overlap = 0, red = 0, still = 0, looks = 0, checks = 0; const DT = 1 / 20, far = 1e9, t0 = 100;
for (const P of all) { T._populate(P); for (let k = 0; k < 60; k++) T._drive(P, 0.25, t0 - 15 + k * 0.25, far, far); cars += P.cars.length; }
for (let f = 0; f < 4 * 60 / DT; f++) {
  const t = t0 + f * DT;
  for (const P of all) {
    const before = P.stops.length ? P.cars.map((c) => [c, c.s]) : null;
    T._drive(P, DT, t, far, far);
    if (before) for (const [c, s] of before) { if (c.hid || c.s < s) continue; for (const st of P.stops) { const a = st[0] - s - c.hl, b = st[0] - c.s - c.hl; if (a > 0.2 && b <= 0.2 - 1.2 + 0 && !T._green(st[1] ^ 1, st[2], t) && !T._green(st[1] ^ 1, st[2], t - 3)) red++; } }
    if (f % 40 === 0) { const v = P.cars.filter((c) => !c.hid).sort((a, b) => a.s - b.s); for (let i = 0; i + 1 < v.length; i++) { checks++; if (v[i + 1].s - v[i].s < v[i].hl + v[i + 1].hl + 0.2) overlap++; } for (const c of v) { looks++; if (c.v < 0.3) still++; } }
  }
}
console.log(`     ${cars} cars, 240 s: ${overlap}/${checks} overlapping pairs, ${red} red lights run, ${(100 * still / looks).toFixed(0)}% standing`);
ok(overlap / checks < 0.002, 'cars keep their distance'); ok(red === 0, 'nobody runs a red light'); ok(still / looks < 0.65, 'fewer than 65% of the cars stand still');

// --- somebody in the road ---
let hit = 0, tried = 0;
for (const P of all.filter((p) => p.len > 120)) {
  const A = [0, 0]; T._pos(P, P.len * 0.5, A); // step out only where a car still has room to brake
  if (P.cars.some((c) => { const d = P.len * 0.5 - c.s; return !c.hid && d > -c.hl - 1 && d < c.hl + 14; })) continue;
  tried++; for (let f = 0; f < 600; f++) { T._drive(P, DT, t0 + 240 + f * DT, A[0], A[1]); if (P.cars.some((c) => !c.hid && Math.abs(c.s - P.len * 0.5) < c.hl - 0.3)) { hit++; break; } }
}
ok(tried > 3 && hit === 0, `a pedestrian standing in the lane is not run over (${hit}/${tried})`);
process.exit(fail ? 1 : 0);
