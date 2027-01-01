#!/usr/bin/env node
// Car smoke test: get in, drive off, hit a wall and stop, get out.
// Root cause it guards (2027-01-01): engine.js collideCar() read `car`
// without importing it from vehicles.js. Syntax and link checks stayed
// green; the first frame of driving threw "car is not defined".
// Runs the shipped vehicles.js, the shipped collideCar() with exactly the
// names engine.js imports, and the shipped ten-tile wall data. No browser,
// no GPU, no npm packages: three.js is replaced by the few maths it needs.
// Negative control: the same run with `car` taken out of the import list
// must fail with a ReferenceError.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const read = (f) => readFileSync(new URL('../tst/' + f, import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'vehicle-smoke-')); let files = 0;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const url = (src) => { const f = join(dir, `m${files++}.mjs`); writeFileSync(f, src); return pathToFileURL(f).href; };
const noImports = (src) => src.replace(/^import\s[\s\S]*?;[^\n]*$/gm, '');
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

class V3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(v) { return this.set(v, v, v); }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new V3(this.x, this.y, this.z); }
  add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
  addScaledVector(v, k) { return this.set(this.x + v.x * k, this.y + v.y * k, this.z + v.z * k); }
  multiplyScalar(k) { return this.set(this.x * k, this.y * k, this.z * k); }
  lerp(v, k) { return this.set(this.x + (v.x - this.x) * k, this.y + (v.y - this.y) * k, this.z + (v.z - this.z) * k); }
}
class Obj { constructor() { this.position = new V3(); this.rotation = new V3(); this.scale = new V3(1, 1, 1); } add() {} remove() {} traverse() {} lookAt() {} getObjectByName() {} }
const THREE = new Proxy({ Vector3: V3, MathUtils: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) } }, { get: (t, k) => t[k] || Obj });

// ground: the real walls and heights
const CENTER = { x: -35.882, y: 0, z: 279.256 };
globalThis.document = { getElementById: () => null };
globalThis.__S = { THREE, model: { position: { y: 3.678867 } }, CENTER };
globalThis.fetch = async () => new Response(readFileSync(new URL('../tst/tiles-ground.bin.gz', import.meta.url)));
const G = await import(url('const { model, CENTER: modelCenter } = globalThis.__S, DUAL_MAP_CENTER = modelCenter;\n' + noImports(read('js/tile-ground.js'))));
if (!await G.loadTileGround()) { console.error('FAIL ground data', G.tileGround.error); process.exit(1); }

const engine = read('js/engine.js');
const imported = (engine.match(/import\s*\{([^}]*)\}\s*from\s*'\.\/vehicles\.js'/) || [])[1];
const body = (engine.match(/export function collideCar\(\) \{[\s\S]*?\n\}/) || [])[0];
if (!imported || !body) { console.error('FAIL engine.js: vehicles import or collideCar() not found'); process.exit(1); }

async function drive(names, tag) { // a full ride; returns what happened
  const clips = Object.fromEntries(['Entering Car', 'Exiting Car', 'Driving', 'Idle'].map((k) => [k, {}]));
  const S = globalThis['__' + tag] = { THREE, charPos: new V3(), modelCenter: CENTER, state: { car: 'none', bike: 'none', yaw: 0 }, loco: '' };
  const vehicles = url(`const S = globalThis.__${tag}, { THREE, charPos, modelCenter } = S, model = {}, R2_BASE = '', moving = false, sfx = () => {}, disposeGroup = () => {};
let charYaw = 0, carState = 'none', bikeState = 'none';
const setCharYaw = (v) => { charYaw = v; }, setCarState = (v) => { S.state.car = carState = v; }, setBikeState = (v) => { S.state.bike = bikeState = v; };\n` + noImports(read('js/vehicles.js')));
  const V = await import(vehicles);
  const part = await import(url(`import { ${names} } from '${vehicles}';\nconst { surface } = globalThis.__ground, footGrid = {}, collideFootprint = (p, r) => surface.collide(p, r);\n${body}`));
  let after = null; const keys = {}, bryce = { clips, group: new Obj(), oneShot: null };
  const spawn = new V3(220, 0, 465), D = G.surface, view = new V3();
  V.initVehicles({ scene: new Obj(), camera: { position: view, lookAt() {} }, charGroup: new Obj(), SPAWN_RAW: spawn, clock: {}, keys, joy: { active: false }, _prevPos: new V3(),
    groundHeight: (x, z) => D.ground(x, z), roadHeight: () => null, collideFootprint: (p, r) => D.collide(p, r), collideCar: part.collideCar, clampCameraToBuildings() {}, showBoundaryToast() {}, showToast() {},
    playLoco: (n) => { S.loco = n; }, playOneShot: (n, done) => { bryce.oneShot = n; after = () => { bryce.oneShot = null; done(); }; return true; },
    getBryce: () => bryce, getFlying: () => false, getBounds: () => null, getCamYaw: () => 0, getCamPitch: () => 0, getCamDist: () => 7, getTouchRun: () => false });
  V.createCar();
  const car = V.car, out = { V, S, log: {} };
  S.charPos.copy(car.pos).add(new V3(1.6, 0, 0));
  V.toggleVehicle(); out.log.entering = S.state.car; after(); out.log.driving = S.state.car; out.log.loco = S.loco;
  const start = car.pos.clone(); keys.KeyW = true; for (let f = 0; f < 60; f++) V.updateDrive(1 / 30);
  out.log.moved = Math.hypot(car.pos.x - start.x, car.pos.z - start.z); out.log.speed = car.speed;
  // Nose at the podium wall, full throttle: it has to stop, and stay out.
  const wall = findWall(); car.pos.set(wall.x - CENTER.x, 0, wall.z - CENTER.z); car.yaw = wall.yaw; car.speed = 12; let min = 99, peak = 0, deep = 0;
  for (let f = 0; f < 150; f++) { V.updateDrive(1 / 30); peak = Math.max(peak, car.speed); if (f > 60) min = Math.min(min, car.speed); const r = G.rawOf(car.pos.x, car.pos.z); if (G.rawSolid(r[0], r[1])) deep++; }
  out.log.peak = peak; out.log.stopped = min; out.log.run = Math.hypot(car.pos.x + CENTER.x - wall.x, car.pos.z + CENTER.z - wall.z); out.log.gap = wall.gap; out.log.deep = deep;
  keys.KeyW = false; V.toggleVehicle(); out.log.exiting = S.state.car; after(); out.log.out = S.state.car;
  out.log.door = Math.hypot(S.charPos.x - car.pos.x, S.charPos.z - car.pos.z); return out.log;
}
globalThis.__ground = G;
function findWall() { // 14-22 m of clear road, then a solid wall, straight ahead
  for (let z = 380; z > -200; z -= 6) for (let x = 60; x < 260; x += 6) for (let k = 0; k < 8; k++) {
    const yaw = k * Math.PI / 4, ux = Math.sin(yaw), uz = Math.cos(yaw); let d = 0;
    while (d < 24 && !G.rawSolid(x + ux * d, z + uz * d) && !G.rawSolid(x + ux * d + uz * 1.6, z + uz * d - ux * 1.6) && !G.rawSolid(x + ux * d - uz * 1.6, z + uz * d + ux * 1.6)) d += 0.5;
    if (d < 14 || d > 22 || G.rawSolid(x - ux * 3, z - uz * 3)) continue;
    if ([-1.6, -0.8, 0, 0.8, 1.6].every((o) => G.rawSolid(x + ux * (d + 1) + uz * o, z + uz * (d + 1) - ux * o) && G.rawSolid(x + ux * (d + 2.5) + uz * o, z + uz * (d + 2.5) - ux * o))) return { x, z, yaw, gap: d };
  }
  throw new Error('no test wall found');
}

const r = await drive(imported, 'ship');
ok(r.entering === 'entering' && r.driving === 'driving' && r.loco === 'Driving', 'F next to the car gets in and the driving pose starts');
ok(r.moved > 5 && r.speed > 5, `full throttle for 2 s moves the car (${r.moved.toFixed(1)} m, ${r.speed.toFixed(1)} m/s)`);
ok(r.stopped < 1 && r.peak > 10 && r.run < r.gap && r.deep === 0, `a wall ${r.gap} m ahead stops it (ran ${r.run.toFixed(1)} m, from ${r.peak.toFixed(1)} m/s to ${r.stopped.toFixed(1)}, ${r.deep} frames inside)`);
ok(r.exiting === 'exiting' && r.out === 'none' && r.door < 2, `F again gets out beside the door (${r.door.toFixed(1)} m)`);

let threw = '';
try { await drive(imported.split(',').filter((n) => n.trim() !== 'car').join(','), 'broken'); } catch (e) { threw = e.name + ': ' + e.message; }
ok(threw === 'ReferenceError: car is not defined', `negative control: without the import the ride throws (${threw || 'nothing'})`);
process.exit(fail ? 1 : 0);
