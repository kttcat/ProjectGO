#!/usr/bin/env node
// Littoral V0.1: road data and handling.
//   node tools/test_littoral.mjs                 road + tuning table
//   node tools/test_littoral.mjs --rapier <dir>  also drives the real van;
//     <dir> holds node_modules/@dimforge/rapier3d-compat 0.21
// Numbers are a regression fence, not proof that it feels right: that
// still takes hands on a keyboard.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = new URL('../littoral/', import.meta.url);
const { DRIVE, LOOK, ROAD } = await import(new URL('js/config.js', here));
const { Route, dreamAt } = await import(new URL('js/route.js', here));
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
check('puddle roughness in spec', Math.min(...LOOK.roughPuddle) >= 0.05 && Math.max(...LOOK.roughPuddle) <= 0.15, LOOK.roughPuddle);
check('wet stone darkens 30-50 %', LOOK.dampDarken >= 0.3 && LOOK.dampDarken <= 0.5, LOOK.dampDarken);
check('dream stays in 0..1', [...Array(104)].every((_, i) => { const d = dreamAt(i * 100, [{ s: 5000, dream: 1 }]); return d >= 0 && d <= 1; }), '');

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
  check('grip rises, then eases', DRIVE.gripFalloff > 0.6 && DRIVE.gripFalloff < 1, DRIVE.gripFalloff);
}
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
