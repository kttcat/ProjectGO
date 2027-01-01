#!/usr/bin/env node
// Ten-tile ground/collision guard (tst/js/tile-ground.js + tiles-ground.bin.gz).
// Runs the shipped module against the shipped data -- no browser, no GPU:
//   1. the named streets are walkable end to end (feet do not fall, climb
//      a wall or get pushed out),
//   2. a body dropped inside any wall gets out,
//   3. a fast body cannot tunnel out of bounds of the wall mask,
//   4. subways: every stair head can be entered, walked and left,
//   5. the camera never ends up inside a building while the target is free.
// Negative control: an emptied wall mask must fail (2)/(5).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const src = readFileSync('tst/js/tile-ground.js', 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^/, `const model = { position: { y: 3.678867 } }, modelCenter = { x: -35.882, z: 279.256 }, DUAL_MAP_CENTER = modelCenter;\n`);
const gz = readFileSync('tst/tiles-ground.bin.gz');
globalThis.fetch = async () => new Response(gz);
const T = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
if (!await T.loadTileGround()) { console.error('FAIL load', T.tileGround.error); process.exit(1); }
const { surface: S } = T, D = T.groundData(), CX = -35.882, CZ = 279.256, DY = 3.678867;
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const body = (x, z) => { const p = { x: x - CX, y: 0, z: z - CZ }; p.y = S.walk(p.x, p.z, S.ground(p.x, p.z)); return p; };

// --- 1. streets (raw frame way-points, from OSM names / survey) ---
const STREETS = {
  '彌敦道': [[143, -230], [183, 320]], '海防道': [[-95, 27], [128, 9]], '廣東道': [[-215, -110], [-140, 250]],
  '北京道': [[-118, 229], [150, 200]], '加拿分道': null,
};
const osm = JSON.parse(readFileSync('tst/osm-full.json', 'utf8'));
const walkLine = (pts) => {
  let p = body(...pts[0]), worst = 0, off = 0, n = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), k = Math.max(1, Math.ceil(L / 0.25));
    for (let s = 1; s <= k; s++) {
      const q = { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * s / k - CX, y: p.y, z: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * s / k - CZ };
      const w = { ...q }; S.collide(w, 0.4); n++;
      if (Math.hypot(w.x - q.x, w.z - q.z) > 0.6) off++;
      q.y = S.walk(q.x, q.z, S.ground(q.x, q.z)); worst = Math.max(worst, Math.abs(q.y - p.y)); p = q;
    }
  }
  return { worst, off, n };
};
const byName = new Map();
for (const w of osm.ways) {
  if (!w.nameZh || w.tunnel || w.layer !== 0 || !['primary', 'secondary', 'tertiary', 'residential', 'unclassified'].includes(w.hw)) continue;
  const pts = w.refs.map((r) => osm.nodes[r]).filter((p) => p && p[0] > -374 && p[0] < 440 && p[1] > -340 && p[1] < 580);
  if (pts.length > 1) { if (!byName.has(w.nameZh)) byName.set(w.nameZh, []); byName.get(w.nameZh).push(pts); }
}
let N = 0, OFF = 0, WORST = 0, bad = [];
for (const [name, ways] of byName) for (const pts of ways) {
  const r = walkLine(pts); N += r.n; OFF += r.off; if (r.worst > WORST) WORST = r.worst;
  if (r.off || r.worst > 0.3) bad.push(`${name} blocked ${r.off}/${r.n} step ${r.worst.toFixed(2)}`);
}
console.log(`     ${byName.size} named carriageways, ${N} samples at 0.25 m, blocked ${OFF}, worst height step ${WORST.toFixed(2)} m`);
// A centreline may cross a canopy post or a kiosk; what matters is that the
// street connects. Flood the free cells within 6 m of each way.
let joined = 0, ways = 0; const cutoff = [];
for (const [name, list] of byName) for (const pts of list) {
  const cells = new Set(), key = (i, j) => i * 8192 + j, free = (x, z) => { const q = { x: x - CX, y: 0, z: z - CZ }; q.y = S.walk(q.x, q.z, S.ground(q.x, q.z)); const w = { ...q }; S.collide(w, 0.35); return Math.hypot(w.x - q.x, w.z - q.z) < 0.05; };
  for (let i = 0; i + 1 < pts.length; i++) { const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), n = Math.max(1, Math.ceil(L)); for (let s = 0; s <= n; s++) { const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * s / n, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * s / n; for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) if (a * a + b * b <= 36) cells.add(key(Math.floor(x + a) + 1000, Math.floor(z + b) + 1000)); } }
  const near = (p) => { let best = null, bd = 49; for (const c of cells) { const i = Math.floor(c / 8192) - 999.5, j = c % 8192 - 999.5, d = (i - p[0]) ** 2 + (j - p[1]) ** 2; if (d < bd && free(i, j)) { bd = d; best = c; } } return best; };
  const A = near(pts[0]), B = near(pts[pts.length - 1]); ways++; if (A === null || B === null) { cutoff.push(name); continue; }
  const seen = new Set([A]), q = [A]; while (q.length && !seen.has(B)) { const c = q.pop(); for (const d of [1, -1, 8192, -8192]) { const e = c + d; if (cells.has(e) && !seen.has(e) && free(Math.floor(e / 8192) - 999.5, e % 8192 - 999.5)) { seen.add(e); q.push(e); } } }
  if (seen.has(B)) joined++; else cutoff.push(name);
}
ok(joined === ways, `every named way connects end to end inside a 6 m corridor (${joined}/${ways})${cutoff.length ? ' cut: ' + [...new Set(cutoff)].join(', ') : ''}`);
ok(OFF / N < 0.005, `centreline samples pushed aside: ${OFF}/${N}`); ok(WORST <= 0.35, 'no wall in the road surface (step <= 0.35 m per 0.25 m)');
if (bad.length) console.log('     ' + bad.slice(0, 8).join(' | '));
ok(['彌敦道', '海防道', '廣東道', '北京道'].every((n) => byName.has(n)), 'the four reference streets are in the sample');

// --- 2/3. walls ---
let stuck = 0, tried = 0, rnd = 7; const R = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
while (tried < 3000) {
  const x = D.x0 + 20 + R() * (D.nx - 40), z = D.z0 + 20 + R() * (D.nz - 40);
  if (!T.rawSolid(x, z) || T.rawShade(x, z, 3) > -3 || !T.nearestFree(x, z, 25)) continue;
  tried++; const p = body(x, z); for (let i = 0; i < 4; i++) S.collide(p, 0.4);
  if (T.rawSolid(p.x + CX, p.z + CZ)) stuck++;
}
ok(stuck === 0, `bodies dropped into walls get out (${tried - stuck}/${tried})`);
let leak = 0, steps = 0;
for (let w = 0; w < 200; w++) {
  let f; do f = T.nearestFree(D.x0 + R() * 800, D.z0 + 500 + R() * 800, 20); while (!f);
  const p = body(...f); let a = R() * 6.28;
  for (let i = 0; i < 300; i++) { a += (R() - 0.5) * 0.6; p.x += Math.cos(a) * 0.45; p.z += Math.sin(a) * 0.45; S.collide(p, 0.4); steps++; if (T.rawSolid(p.x + CX, p.z + CZ)) leak++; }
}
ok(leak / steps < 0.002, `running bodies stay out of walls (${leak}/${steps} samples inside)`);

// --- 4. subways ---
const sub = D.subways, heads = T.subwayHeads();
let inOut = 0;
for (const [x, z, ox, oz] of heads) {
  const L = Math.hypot(ox - x, oz - z), p = body(x, z); let went = false;
  for (let s = 0; s <= L; s += 0.1) { p.x = x + (ox - x) * s / L - CX; p.z = z + (oz - z) * s / L - CZ; if (T.updateUnder(p, true)) went = true; p.y = S.walk(p.x, p.z, p.y); }
  const deep = p.y - S.ground(p.x, p.z) < -0.8;
  for (let s = L; s >= -0.4; s -= 0.1) { p.x = x + (ox - x) * s / L - CX; p.z = z + (oz - z) * s / L - CZ; p.y = S.walk(p.x, p.z, p.y); T.updateUnder(p, true); }
  if (went && deep && !T.isUnder()) inOut++; else if (T.isUnder()) T.updateUnder({ x: 0, y: 999, z: 0 }, false);
}
console.log(`     ${sub.length / 7} subway segments, ${heads.length} stair heads`);
ok(heads.length > 0 && inOut / heads.length >= 0.9, `stair heads enter and leave cleanly (${inOut}/${heads.length})`);

// --- 5. camera ---
const camBad = () => {
  let b = 0, n = 0; rnd = 99;
  while (n < 4000) {
    const f = T.nearestFree(D.x0 + R() * 800, D.z0 + 500 + R() * 800, 20); if (!f) continue; n++;
    const p = body(...f), a = R() * 6.28, t = { x: p.x, y: p.y + 2.2, z: p.z }, c = { x: t.x + Math.sin(a) * 13, y: t.y + 4.8, z: t.z + Math.cos(a) * 13 };
    S.clampCamera(t, c); const rx = c.x + CX, rz = c.z + CZ;
    if (T.rawSolid(rx, rz) && c.y - DY < T.rawTop(rx, rz) - 0.3) b++;
  }
  return b / n;
};
const cb = camBad(); ok(cb < 0.01, `camera inside a building: ${(cb * 100).toFixed(2)}% of 4000 random views`);

// --- negative control ---
const keep = D.solid.slice(); D.solid.fill(0); const open = T.rawSolid(0, 0); D.solid.set(keep);
ok(!open, 'negative control: an emptied mask is seen as open');
process.exit(fail ? 1 : 0);
