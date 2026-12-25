#!/usr/bin/env node
// Fast-travel landing guard. Every check-in / fast-travel POI
// (tst/js/quest.js CHECKIN_POIS, mirrored in tst/manifest.yaml pois)
// must land on dry, walkable ground:
//   - not on a water cell (tst/water-mask.json) and >= MIN_WATER_M
//     from the nearest water cell (no teleport onto the sea edge)
//   - not inside a building footprint (tst/buildings-collision.json)
//     and >= MIN_WALL_M from the nearest wall cell (no wall clip)
//   - inside the road/terrain grid (tst/roads.json bounds)
//   - quest.js and manifest.yaml agree on raw coords per id
// Usage: node tools/check_fast_travel.mjs [repoRoot] [--extra id:x,z ...]
// --extra injects test points (negative controls); exit 1 on any fail.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIN_WATER_M = 5;
export const MIN_WALL_M = 2;

function grid(j, key) {
  return { cell: j.cell, originX: j.originX, originZ: j.originZ, nx: j.nx, nz: j.nz,
    bits: Buffer.from(j[key], 'base64') };
}
function bit(g, x, z) {
  const cx = Math.floor((x - g.originX) / g.cell), cz = Math.floor((z - g.originZ) / g.cell);
  if (cx < 0 || cz < 0 || cx >= g.nx || cz >= g.nz) return null;
  const i = cz * g.nx + cx;
  return !!(g.bits[i >> 3] & (1 << (i & 7)));
}
// Chebyshev ring search in 1 m steps; returns metres to nearest set cell.
function nearest(g, x, z, R = 40) {
  for (let d = 0; d <= R; d++)
    for (let a = -d; a <= d; a++)
      for (let c = -d; c <= d; c++)
        if (Math.max(Math.abs(a), Math.abs(c)) === d && bit(g, x + a, z + c)) return d;
  return Infinity;
}

export function parseQuestPois(src) {
  const block = src.match(/CHECKIN_POIS\s*=\s*\[([\s\S]*?)\n\];/);
  if (!block) throw new Error('CHECKIN_POIS not found in quest.js');
  const out = [];
  for (const m of block[1].matchAll(/id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*raw:\s*\[\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]/g))
    out.push({ id: m[1], name: m[2], raw: [+m[3], +m[4]] });
  return out;
}
export function parseManifestPois(src) {
  const sec = src.split(/\n(?=\S)/).find((s) => s.startsWith('pois:'));
  if (!sec) return [];
  const out = [];
  for (const m of sec.matchAll(/- id:\s*(\S+)[\s\S]*?raw:\s*\[\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]/g))
    out.push({ id: m[1], raw: [+m[2], +m[3]] });
  return out;
}

export function checkPoints(root, points) {
  const tst = join(root, 'tst');
  const roads = JSON.parse(readFileSync(join(tst, 'roads.json'), 'utf8'));
  const foot = grid(JSON.parse(readFileSync(join(tst, 'buildings-collision.json'), 'utf8')), 'footprint');
  const water = grid(JSON.parse(readFileSync(join(tst, 'water-mask.json'), 'utf8')), 'water');
  const road = grid(roads, 'coverage');
  const C = roads.modelCenter;
  return points.map((p) => {
    const x = p.raw[0] - C.x, z = p.raw[1] - C.z;
    const r = { ...p, scene: [+x.toFixed(2), +z.toFixed(2)], errors: [] };
    if (bit(road, x, z) === null) r.errors.push('outside map grid');
    r.water = bit(water, x, z);
    r.dWater = nearest(water, x, z);
    r.wall = bit(foot, x, z);
    r.dWall = nearest(foot, x, z);
    r.onRoad = bit(road, x, z);
    if (r.water) r.errors.push('on water (sea)');
    else if (r.dWater < MIN_WATER_M) r.errors.push(`only ${r.dWater}m from water (< ${MIN_WATER_M})`);
    if (r.wall) r.errors.push('inside building footprint');
    else if (r.dWall < MIN_WALL_M) r.errors.push(`only ${r.dWall}m from wall (< ${MIN_WALL_M})`);
    return r;
  });
}

const fmt = (d) => (Number.isFinite(d) ? d + "m" : ">40m");
function main() {
  const args = process.argv.slice(2);
  const root = args[0] && !args[0].startsWith('--') ? args.shift()
    : join(dirname(fileURLToPath(import.meta.url)), '..');
  const quest = parseQuestPois(readFileSync(join(root, 'tst/js/quest.js'), 'utf8'));
  const man = parseManifestPois(readFileSync(join(root, 'tst/manifest.yaml'), 'utf8'));
  let fail = 0;
  if (quest.length === 0) { console.error('FAIL no CHECKIN_POIS parsed'); fail++; }
  for (const q of quest) {
    const m = man.find((p) => p.id === q.id);
    if (!m) { console.error(`FAIL ${q.id}: missing in manifest.yaml pois`); fail++; continue; }
    if (m.raw[0] !== q.raw[0] || m.raw[1] !== q.raw[1]) {
      console.error(`FAIL ${q.id}: quest.js [${q.raw}] != manifest.yaml [${m.raw}]`); fail++;
    }
  }
  const pts = [...quest];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--extra') {
      const [id, xy] = args[++i].split(':');
      const [x, z] = xy.split(',').map(Number);
      pts.push({ id, name: id, raw: [x, z] });
    }
  }
  for (const r of checkPoints(root, pts)) {
    const tag = r.errors.length ? 'FAIL' : 'ok  ';
    console.log(`${tag} ${r.id.padEnd(12)} raw [${r.raw}] scene [${r.scene}] road=${r.onRoad} dWater=${fmt(r.dWater)} dWall=${fmt(r.dWall)}${r.errors.length ? ' :: ' + r.errors.join('; ') : ''}`);
    if (r.errors.length) fail++;
  }
  if (fail) { console.error(`fast-travel guard: ${fail} failure(s)`); process.exit(1); }
  console.log(`fast-travel guard: ${pts.length} POI(s) on dry walkable ground`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
