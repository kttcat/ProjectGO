// Littoral V0.5: one van, one road, the hour before dawn, and somewhere to
// stop at the end of it. Wires the parts together: surface, lens and road
// from V0.1; fog, places, pieces and events from V0.2; the camp from V0.3
// and its five corners from V0.4; what is remembered and what is told,
// further north, from V0.5.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { CALM, CAMP, DEBUG, DRIVE, LOOK, MEMORY, PACE, ROAD, SCRAPE, SITES, TASK, TIER, VERSION, clamp, damp, hash, lerp, smooth } from './config.js';
import { Sound } from './audio.js';
import { Rig } from './camera.js';
import { Camp, PLAN, SOLID, SPOTS } from './camp.js';
import { BRIDGES, Chunks, LampLights } from './chunks.js';
import { DreamSound } from './dreamsound.js';
import { BOOTH, Events, Ghost } from './events.js';
import { Air, SkyLight, corners, loadScans, stand, stats as scanStats } from './finish.js';
import { Halos, Mist, makeFog } from './fog.js';
import { Input } from './input.js';
import { Landmarks } from './landmarks.js';
import { ACTS, Life } from './life.js';
import { Fragments } from './memory.js';
import { Eight } from './myth.js';
import { Recall, mythAt } from './north.js';
import { english } from './lines.js';
import { autopilot, carry, stretchAt } from './pace.js';
import { makePost } from './post.js';
import { makeRain } from './rain.js';
import { Route, dreamAt } from './route.js';
import { SIGNS, homeSign, loadSignFont, signText } from './signs.js';
import { makeSky } from './sky.js';
import { makeGround, makeRoad } from './surface.js';
import { makeAggregate, makeDrops, makeNoise, makeTrees } from './textures.js';
import { Task } from './task.js';
import { Traffic } from './traffic.js';
import { Passing } from './passing.js';
import { U } from './uniforms.js';
import { makeVan } from './van.js';
import { BODY, DT, Vehicle } from './vehicle.js';
import { Walker } from './walker.js';

const $ = (id) => document.getElementById(id);
const START = 14, FINISH = 10330;

export async function boot() {
  const renderer = new THREE.WebGPURenderer({ antialias: TIER.msaa, forceWebGL: DEBUG.webgl, powerPreference: 'high-performance' });
  const [data] = await Promise.all([
    fetch(new URL('../data/route.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`route.json ${r.status}`); return r.json(); }),
    RAPIER.init(), loadSignFont(), renderer.init(),
  ]);
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  let dpr = Math.min(devicePixelRatio || 1, TIER.dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  $('view').append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.06, 1300);
  scene.background = new THREE.Color(0x020306);
  const noise = makeNoise(), stone = makeAggregate(), drops = makeDrops(), trees = makeTrees();
  scene.fogNode = makeFog(noise);
  const sky = makeSky(noise), rain = makeRain(), hemi = new THREE.HemisphereLight(0x8f93b8, 0x15120f, 0.1);
  scene.add(sky, rain, hemi);

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const route = new Route(data), road = makeRoad(noise, stone);
  scene.add(road.mirror.target);
  road.mirror.reflector.getVirtualCamera(camera).layers.set(0);
  const chunks = new Chunks(scene, route, { road: road.material, ground: makeGround(noise, stone) }, RAPIER, world, noise, trees);
  const lamps = new LampLights(scene, route), van = new Vehicle(RAPIER, world), body = makeVan(scene, noise, drops);
  const traffic = new Traffic(scene, route, RAPIER, world), rig = new Rig(camera), sound = new Sound(), passing = new Passing();
  const sign = homeSign(TASK.cols, TASK.rows), halos = new Halos(scene), mist = new Mist(scene, route, noise);
  const places = new Landmarks(scene, route, chunks, noise, sign), task = new Task(scene, route, chunks.mats.sheet, sign), ghost = new Ghost(scene, route), dream = new DreamSound();
  const air = DEBUG.finish ? new Air(camera) : null, light = DEBUG.finish ? new SkyLight(renderer, scene, sky) : null, bulbs = lamps.lights.map((v) => v.l);
  const post = makePost(renderer, scene, camera, noise, drops, LOOK, air && ((shot) => corners(shot, camera, air)));
  loadScans(renderer);
  const camp = new Camp(scene, route, chunks.mats, noise, [...lamps.lights.map((v) => v.l), places.light]), life = new Life();
  camp.mirrored(camera, sky, places.ridge, halos.mesh); body.pack(camp.luggage());

  const recall = new Recall(), lost = new Fragments(scene, route, noise), eight = new Eight(scene), chime = (i) => dream.setOff(i);

  const S = { phase: 'ready', s: START, u: 0, time: 0, dream: 0, glitch: 0, slipDate: 0, acc: 0, stuck: 0, hits: 0, far: START, under: 0, joints: 0, frames: 0, ms: 16, flow: 0, stretch: 1, clock: 0, tube: 0 };
  let origin = { x: 0, y: 0, z: 0 };
  try { const v = sessionStorage.getItem('littoral.san'); if (v !== null && Number.isFinite(+v)) life.san = clamp(+v, 5, 100); } catch { /* private window */ } // what the other page (ebb/) left
  const now = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, old = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, shown = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  const tmp = {}, lampColor = new THREE.Color(), fogA = new THREE.Color(LOOK.fog[0]), fogB = new THREE.Color(LOOK.fog[1]), fogC = new THREE.Color(LOOK.fogDawn), skyA = new THREE.Color(0x0f1220), skyB = new THREE.Color(0x5a5275), skyC = new THREE.Color(0xd9b6ae), dir = {}, axisX = new THREE.Vector3(), axisY = new THREE.Vector3(), axisZ = new THREE.Vector3();

  const pull = (o) => { const t = van.body.translation(), r = van.body.rotation(); o.p.set(t.x, t.y, t.z); o.q.set(r.x, r.y, r.z, r.w); };

  // Put the van at s and make the world around it exist.
  function spawn(s, u = 0, speed = 0) {
    const p = route.place(s, u, 0, {});
    origin = { x: p.x, y: p.y, z: p.z };
    chunks.rebase(origin); chunks.update(s, true);
    van.reset({ x: 0, y: 0.02, z: 0 }, p.fx, p.fz, speed);
    U.shift.value.set(origin.x, origin.z);
    traffic.place(origin, true); places.place(origin); camp.place(origin);
    pull(now);
    for (const o of [old, shown]) { o.p.copy(now.p); o.q.copy(now.q); }
    S.s = S.far = s; S.u = u; S.stuck = 0; S.acc = 0; rig.cut();
  }

  // Floating origin: the van never strays far from (0, 0, 0).
  function rebase() {
    const t = van.body.translation();
    if (Math.hypot(t.x, t.z) < ROAD.rebase) return;
    const d = { x: -t.x, y: -t.y + BODY.ride, z: -t.z };
    origin = { x: origin.x - d.x, y: origin.y - d.y, z: origin.z - d.z };
    van.shiftBy(d.x, d.y, d.z); chunks.rebase(origin); traffic.place(origin, true); places.place(origin); camp.place(origin); rig.shift(d.x, d.y, d.z);
    for (const o of [now, old]) { o.p.x += d.x; o.p.y += d.y; o.p.z += d.z; }
    U.shift.value.set(origin.x, origin.z);
    S.rebased = (S.rebased ?? 0) + 1;
  }

  function step() {
    input.read(van.input);
    if (S.phase === 'drive' && DEBUG.auto) { const c = task.next(S.s); autopilot(van, route, S.s, S.u, c && c.s - S.s < 330 ? c.u : 0, van.input); }
    if (S.phase !== 'drive') Object.assign(van.input, { steer: 0, gas: 0, brake: S.phase === 'park' ? 0.45 : 0, hand: S.phase === 'ready' ? 1 : 0 });
    const was = van.body.linvel(), s0 = S.s;
    van.update(S.dream);
    if (S.phase === 'drive' || S.phase === 'park') traffic.step(S.s, DT, S.stretch);
    traffic.place(origin);
    world.step();
    old.p.copy(now.p); old.q.copy(now.q); pull(now);
    const at = route.project(now.p.x + origin.x, now.p.z + origin.z, S.s + van.speed * DT);
    // The dream's share of the distance, along the road.
    let k = S.phase === 'drive' ? stretchAt(at.s, van.speed) : 1 + (S.stretch - 1) * 0.985;
    if (DEBUG.pace) k = DEBUG.pace; else if (S.hush) k = lerp(k, Math.max(1, k * PACE.call), S.hush);
    S.stretch = k; S.flow = van.speed * k;
    const more = Math.max(0, van.speed) * (k - 1) * DT;
    if (more > 1e-4) { carry(van.body, route, origin, at.s, more); pull(now); at.s += more; }
    if (S.phase === 'drive') life.drive(at.s - s0, S.dream);
    S.s = at.s; S.u = at.u; S.far = Math.max(S.far, S.s);

    // Axles over the joints: front first, then rear (fades out in dream > 0.5).
    for (const axle of [1, -1]) {
      const a = s0 + axle * BODY.axle, b = S.s + axle * BODY.axle;
      if (Math.floor((a + 16) / DRIVE.jointSpacing) !== Math.floor((b + 16) / DRIVE.jointSpacing) && Math.abs(b - a) < 2) {
        const f = van.joint(axle, S.dream) / Math.sqrt(S.stretch);
        if (f > 0.005) { rig.kick(f); sound.joint(f, axle > 0); S.joints++; }
      }
    }
    // Cat's eyes at x = +/-1.8 m every 18 m: subtle pulse (0.25) when tyres cross.
    if (Math.abs(Math.abs(S.u) - 1.8) < 0.25 && Math.floor((s0 + 4) / 18) !== Math.floor((S.s + 4) / 18) && Math.abs(S.s - s0) < 2) {
      const sf = van.stud(Math.sign(S.u) || 1, S.dream);
      if (sf > 0.005) { rig.kick(sf * 0.6); sound.joint(sf * 0.5, true); }
    }
    const v = van.body.linvel(), jolt = Math.hypot(v.x - was.x, v.z - was.z);
    if (jolt > 1.1) { S.hits++; if (S.phase === 'drive') life.hit(); sound.crash(jolt / 7); rig.vel.x += (hash(S.hits) - 0.5) * jolt * 0.2; rig.kick(jolt * 0.1); S.glitch = Math.max(S.glitch, clamp(jolt / 9)); }
    // Rolled over or out of the corridor: back to the lane.
    const lost = van.axes().up[1] < 0.35 || Math.abs(S.u) > ROAD.width / 2 + 1.5 || now.p.y + origin.y < route.height(S.s) - 3;
    S.stuck = lost ? S.stuck + DT : 0;
    if (S.stuck > 1.2) recover();
  }

  function recover() { if (S.phase === 'ready') return; const s = clamp(S.s, START, FINISH - 5); spawn(s, 0, 0); S.glitch = 1; sound.glitch(); }

  // Everything that hangs off the camera, also needed when the view changes
  // while the night is paused.
  function aim(dt) {
    rig.update(dt, shown.p, shown.q, van, route.bend(S.s + clamp(van.speed, 0, 40) * 1.1 + 6), S.time);
    sky.position.copy(camera.position); rain.position.copy(camera.position);
    road.mirror.target.position.set(camera.position.x, route.height(Math.min(S.s + 9, route.end)) - origin.y, camera.position.z);
    road.mirror.target.updateMatrixWorld();
  }

  // What the hour does to the sky, the fog and the fill light.
  function weather(dawn, D) {
    U.time.value = S.time % 3600; U.dream.value = D; U.dawn.value = dawn; U.fx.value = CALM ? 0.25 : 1;
    U.fogColor.value.copy(fogA).lerp(fogB, D).lerp(fogC, smooth(0.45, 1, dawn) * 0.62);
    U.sky.value.copy(skyA).lerp(skyB, smooth(0, 0.62, dawn)).lerp(skyC, smooth(0.55, 1, dawn)).lerp(fogB, D * 0.3);
    hemi.intensity = (0.09 + dawn * 0.5 + smooth(0.55, 1, dawn) * 1.3 + D * 0.08) * (light ? 0.5 : 1); // the baked sky brings the other half, from the right side
  }

  function simulate(dt) {
    if (S.phase === 'paused') return;
    if (camp.on) { rest(dt); return; }
    S.time += dt; S.acc = Math.min(S.acc + dt, DT * 5);
    while (S.acc >= DT) { S.acc -= DT; step(); }
    if (S.phase === 'drive') S.clock += dt;
    rebase(); chunks.update(S.s); camp.approach(S.s);
    const k = S.acc / DT;
    shown.p.lerpVectors(old.p, now.p, k); shown.q.slerpQuaternions(old.q, now.q, k);

    // Night, dream and dawn all follow the distance driven.
    const want = DEBUG.dream ?? dreamAt(S.s, SIGNS);
    S.dream = damp(S.dream, want, 0.9, dt);
    for (const g of SIGNS) if (g.dream && S.prevS < g.s - 5 && S.s >= g.s - 5) { S.glitch = 1; S.slipDate = 1.7; sound.glitch(); }
    const beat = Math.floor(S.time / 9);
    if (beat !== S.beat) { S.beat = beat; if (S.dream > 0.5 && hash(beat, 8) < 0.3 + 0.6 * (1 - life.san / 100) && S.phase === 'drive') { S.glitch = 0.8; S.slipDate = 0.5; sound.glitch(); } }
    S.prevS = S.s;
    S.glitch = S.glitch < 0.01 ? 0 : S.glitch * Math.exp(-dt / 0.24);
    S.slipDate = Math.max(0, S.slipDate - dt);
    const dawn = smooth(2600, 10400, S.s), D = S.dream;
    halos.clear(); S.glitch = CALM ? Math.min(S.glitch, 0.35) : S.glitch;
    U.glitch.value = S.glitch;
    const morning = smooth(0.45, 1, dawn), wet = S.s > SITES.river[0] - 30 && S.s < SITES.river[1] ? 40 : route.shore(S.s + 30);
    S.sea = damp(S.sea ?? 0, 1 - smooth(150, 330, wet), 0.5, dt); S.rush = damp(S.rush ?? 0, smooth(25, 105, S.flow), 0.3, dt);
    weather(dawn, D); U.myth.value = mythAt(route, S.s);
    U.fogGround.value = lerp(...LOOK.fogGround, D) * (1 - 0.35 * morning) * (1 - 0.3 * (S.hush ?? 0)); U.fogBanks.value = lerp(...LOOK.fogBanks, D) * (1 - 0.3 * morning);
    U.open.value = S.sea; U.rush.value = S.rush;
    route.at(S.s, dir); U.right.value.set(-dir.fz, dir.fx); U.ground.value = dir.y - origin.y;
    S.tube = smooth(8230, 8300, S.s); U.tube.value = S.tube; U.tubeOn.value = S.tube <= 0 || S.tube >= 1 ? 1 : hash(Math.floor(S.time * 14), 77) > 0.55 ? 1 : 0.12;
    lamps.update(S.s, origin, D, S.glitch, S.time);

    const post0 = Math.round(S.s / ROAD.lampGap), d = S.s + 2 - post0 * ROAD.lampGap;
    lamps.color(post0, D, lampColor).multiplyScalar(0.34 * Math.exp(-((d / 11) ** 2)) * (1 - S.glitch * 0.6));
    const fl = U.flash.value, tb = S.tube * U.tubeOn.value * 0.05, lid = 1 - 0.75 * U.film.value.x;
    U.cabin.value.setRGB(0.035 + lampColor.r + fl.r * 0.9 + tb * 0.7, 0.032 + lampColor.g + fl.g * 0.9 + tb, 0.03 + lampColor.b + fl.b * 0.9 + tb * 0.92).lerp(U.sky.value, 0.15 + dawn * 0.25 * lid);

    body.rig.position.copy(shown.p); body.rig.quaternion.copy(shown.q);
    axisZ.set(0, 0, 1).applyQuaternion(shown.q).setY(0).normalize(); stand(0, shown.p.x, shown.p.z, axisZ.x, axisZ.z);
    for (const g of [body.shell, body.cabin]) g.position.y = -BODY.ride;
    body.update(van, dt, S.time, S.flow, S.s > SCRAPE[0][0] - 60 && S.s < SCRAPE.at(-1)[0] + 300);
    if (body.wiperHit) sound.wiper(body.wiperHit);
    aim(dt);
    camera.matrixWorld.extractBasis(axisX, axisY, axisZ); U.camRight.value.copy(axisX); U.camUp.value.copy(axisY);
    light?.update(dt, 0.9); air?.update(bulbs, dawn);
    places.update(dt, S, camera.position, halos); camp.beacon(S.s, halos); ghost.update(dt, S, van, origin, halos);
    lost.drive(dt, S.s, origin, recall, halos); eight.drive(S.s, S.time, U.myth.value, origin, camera.position, camp, dawn, S.phase === 'drive' ? chime : null);
    lamps.halos(S.s, origin, D, S.glitch, dawn, halos);
    if (S.phase === 'drive') task.update(dt, S, origin, halos, dream);
    events.update(dt, S, DEBUG.auto); if (S.phase === 'drive' && events.idle) { const line = recall.passing(S.s); if (line) events.note(line); } events.glass(dt, S.s, body.wiperStart);
    halos.flush(); mist.update(S.s, origin);
    const v = van.body.linvel();
    U.wind.value.set(-v.x * S.stretch + 0.8, -8.5, -v.z * S.stretch);
    U.rain.value.addScaledVector(U.wind.value, dt);
    for (const a of 'xyz') U.rain.value[a] %= 1e4 * (a === 'y' ? 9 : 22) / 10;

    S.under = Math.max(...BRIDGES.map((b) => 1 - smooth(5, 24, Math.abs(S.s - b + 2))));
    sound.update(van, D, S.under, rig.mode === 'chase', S.phase === 'drive' || S.phase === 'park');
    dream.update(dt, S); passing.update(S.s, van.speed, S.u, -ROAD.lane, traffic.cars, places.train, S.phase === 'drive' ? 1 - 0.6 * (S.hush ?? 0) : 0);
    post.update(D, morning * -0.25 + S.rush * 0.12);
    U.astig.value = damp(U.astig.value, life.astig, 0.6, dt) * (CALM ? 0.6 : 1); U.parked.value = 0;
    if (S.phase === 'drive' && S.s > FINISH) { setPhase('park'); show(''); S.lid = 0; }
    if (S.phase === 'park' && (S.lid += dt) > 1.15) pitch();
  }

  // Off the road. The van is put down at the camp while the eyes are shut, and
  // the night is wound back a little: it is always 3:59 here.
  const walker = new Walker($('view'), { codes: new Set(), gamepad: () => null }), idle = { steer: 0, gas: 0, brake: 0, hand: 0 };
  function pitch() {
    spawn(FINISH, 0, 0); S.dream = Math.min(S.dream, 0.3); S.glitch = 0; S.slipDate = 0; S.flow = 0; S.stretch = 1; S.hush = 0;
    life.arrive(); camp.enter(); S.moored = S.time; body.shell.visible = body.cabin.visible = rain.visible = ghost.g.visible = false; for (const o of traffic.meshes) o.visible = false;
    flats(false); body.beam.intensity = body.fill.intensity = 0; U.film.value.set(0, 0, 0); U.flash.value.setRGB(0, 0, 0);
    U.lens.value = 0.3; U.lensRain.value = 0; walker.place(2.9, 15.9, -1.93, -0.05, 0); walker.on = true; S.plan = 0; S.booth = 0; S.told = S.sat = false; setPhase('camp');
    show('元洲仔。夜還沒有過去。'); events.cap = 4;
  }
  function flats(on) { for (const c of chunks.live.values()) for (const o of c.group.children) if (o.userData.flat) o.visible = on; }
  function strike() { // pack up
    camp.leave(); walker.on = false; walker.release(); rain.visible = true; for (const o of traffic.meshes) o.visible = true;
    flats(true); body.beam.intensity = body.beamPower; body.fill.intensity = body.fillPower; for (const l of lamps.lights) l.post = -1; setView(rig.mode); rig.fov = 0;
  }

  // One step of life at the camp. The physics world is asleep.
  function rest(dt) {
    S.time += dt; input.read(idle); const live = S.phase === 'camp', hold = life.on && !life.over ? life.night : 0;
    if (live) {
      if (DEBUG.auto) camper();
      const busy = life.busy?.id, seat = life.rest && camp.sitting; walker.update(busy || camp.postcard ? 0 : dt, { floors: SOLID.floors, boxes: camp.pose.table > 0.5 ? [...SOLID.boxes, ...SOLID.table] : SOLID.boxes }, seat ? { x: seat.seat[0], z: seat.seat.at(-1), eye: seat.eye } : null, S.walk);
      if (life.rest && walker.asked) { life.stand(); const q = SPOTS.find((v) => v.seat && Math.hypot(v.seat[0] - walker.x, v.seat.at(-1) - walker.z) < 1); if (q) walker.place(q.x, q.z, walker.yaw, walker.pitch); }
      const q = busy && SPOTS.find((v) => v.acts.includes(busy)); if (q) walker.face(dt, q.look); else if (seat && S.settle > 0) { S.settle -= dt; walker.face(dt, seat.view, 0.5); } else if (S.walk) walker.face(dt, S.walk.look, 0.4);
      const did = life.update(dt); if (did) finished(did);
      if (busy === 'cook') { S.pan = (S.pan ?? 0) - dt; if (S.pan < 0) { S.pan = 0.34; dream.simmer(); } }
      if (life.busy?.id === 'call') { const t = life.busy.t, line = BOOTH[S.booth]; if (line && t > line[0]) { S.booth++; events.say(line[1], line[2], 'phone', 2.8); } }
      if (life.left < CAMP.warn && !S.told && !life.over) { S.told = true; show('天要亮了，霧開始上來。'); events.cap = 4; dream.bell(0.5); }
      if (life.over) finish();
    }
    if (events.cap > 0) { events.cap -= dt; if (events.cap <= 0) show(''); }
    S.glitch = S.glitch < 0.01 ? 0 : S.glitch * Math.exp(-dt / 0.24); S.dream = damp(S.dream, 0.1, 2, dt);
    const late = 1 - hold, dawn = damp(U.dawn.value, lerp(...CAMP.dawn, late ** 1.7), live && life.left > life.held - 0.5 ? 0.001 : 0.8, dt), rise = smooth(0.82, 1, late);
    weather(dawn, S.dream); U.myth.value = mythAt(route, S.s); hemi.intensity *= CAMP.fill; S.sea = damp(S.sea ?? 1, 1, 0.5, dt); S.rush = 0; U.open.value = S.sea; U.rush.value = 0; U.glitch.value = S.glitch; U.parked.value = 1;
    U.fogGround.value = LOOK.fogGround[0] * lerp(0.16, 0.9, rise); U.fogBanks.value = lerp(0.12, 0.8, rise); U.fogColor.value.multiplyScalar(lerp(0.55, 1, dawn));
    U.astig.value = damp(U.astig.value, life.astig, 0.9, dt) * (CALM ? 0.8 : 1);
    halos.clear(); camp.aim(dt, camera, walker, S.time, camera.aspect > 1); sky.position.copy(camera.position);
    camera.matrixWorld.extractBasis(axisX, axisY, axisZ); U.camRight.value.copy(axisX); U.camUp.value.copy(axisY);
    places.update(dt, S, camera.position, halos); places.light.intensity = 0; for (const l of lamps.lights) l.l.intensity = 0;
    lost.bay(dt, camp, recall, S.phase === 'done' ? 0 : hold); eight.bay(S.time, S.time - S.moored, camp, S.phase === 'done' ? 0 : hold);
    camp.update(dt, S, life, walker, halos); halos.flush(); mist.update(S.s, origin);
    sound.update(van, 0, 0, false, true, true); dream.update(dt, S); passing.update(S.s, 0, S.u, -ROAD.lane, traffic.cars, null, 0); post.update(0.12, -0.12);
    camp.spot = live && !life.busy && !life.rest && !camp.postcard ? camp.seek(walker, life) : null;
    light?.update(dt, 0.9); air?.update(bulbs, dawn);
  }

  function act() {
    if (S.phase !== 'camp' || life.busy) return; if (life.rest) { life.stand(); walker.place(camp.sitting.x, camp.sitting.z, walker.yaw, walker.pitch); return; }
    const q = camp.spot ?? (camp.postcard ? null : camp.seek(walker, life)); if (!q) return;
    if (q.id === 'leave') { life.leave(); return; }
    if (q.why) { show(`${q.why}。`); events.cap = 2; return; }
    begin(q.id);
  }
  function begin(id) {
    if (!life.begin(id)) return false;
    if (ACTS[id].rest) { S.settle = 1.6; dream.cloth(); if (!S.sat) { S.sat = true; show(recall.seat()); events.cap = 4.5; } } else if (id === 'call') { S.booth = 0; dream.pickUp(); } else if (['awning', 'table', 'laundry'].includes(id)) dream.cloth(); else if (id === 'beer') dream.can(); else dream.click();
    return true;
  }
  function finished(id) {
    dream.done(Object.keys(life.done).length); if (id === 'call') dream.hangUp(); if (id === 'door') { S.glitch = 1; sound.glitch(); }
    if (ACTS[id].say) { show(ACTS[id].say); events.cap = 3.2; }
  }
  // ?auto after the road: walk to each thing in turn, then sit.
  function camper() {
    const id = PLAN[S.plan]; S.walk = null; if (!id || life.busy || life.rest) return;
    const q = SPOTS.find((v) => v.acts.includes(id)); if (Math.hypot(q.x - walker.x, q.z - walker.z) > 0.3) { S.walk = q; return; }
    if (begin(id)) S.plan++; else S.plan++;
  }

  const hud = { act: $('act'), text: $('actText'), bar: $('actBar'), hold: $('hold'), san: $('san'), num: $('sanNum'), mind: $('mind'), look: '' };
  function board() {
    const n = Math.round(life.san), q = camp.spot, b = life.busy, t = Math.ceil(life.left), text = b ? ACTS[b.id].text : life.rest ? '起身' : q ? (q.id === 'leave' ? (life.canDrive ? '上車，離開元洲仔' : '在車上睡到天亮') : (life.done[q.id] && ACTS[q.id].again) || ACTS[q.id].text) : '', why = q?.why ?? '', look = `${n}|${t}|${text}|${why}|${!!b}`;
    if (b) hud.bar.style.transform = `scaleX(${clamp(b.t / ACTS[b.id].t)})`;
    if (look === hud.look) return; hud.look = look;
    hud.act.hidden = !text; hud.act.classList.toggle('no', !!why); hud.act.classList.toggle('busy', !!b); hud.text.textContent = why ? `${text}（${why}）` : text; if (!b) hud.bar.style.transform = 'scaleX(0)';
    hud.hold.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; hud.hold.classList.toggle('late', t <= CAMP.warn); hud.san.style.width = `${n}%`; hud.num.textContent = n;
  }

  const mini = $('mini').getContext('2d'), stamp = $('stamp'), battery = $('battery'), level = $('level'), speedEl = $('speed'), gpsEl = $('gps');
  function overlay() {
    board(); const mind = `SAN ${String(Math.round(life.san)).padStart(3, '0')}`; if (hud.mind.textContent !== mind) hud.mind.textContent = mind;
    const f = Math.floor(S.time * 25) % 25, text = `${S.slipDate > 0 ? '2003/04/01' : '1997/07/01'} 03:59:59:${String(f).padStart(2, '0')}`;
    if (stamp.textContent !== text) stamp.textContent = text;
    const dreamHud = S.glitch > 0.25 || (S.stalk && S.dream > 0.3);
    const spd = dreamHud ? (S.slipDate > 0 ? '∞ KM/H' : '?? KM/H') : `${String(Math.round(Math.abs(S.flow) * 3.6)).padStart(3, '0')} KM/H`;
    if (speedEl.textContent !== spd) speedEl.textContent = spd;
    const p = clamp(S.s / FINISH);
    const gps = dreamHud
      ? (S.slipDate > 0 ? '97.0701°N 199.8000°E' : '−00.0000°N ∞°E')
      : `${(22.3824 + p * 0.068).toFixed(4)}°N ${(114.188 - p * 0.014).toFixed(4)}°E`;
    if (gpsEl.textContent !== gps) gpsEl.textContent = gps;
    if (S.shownPieces !== task.got.size) { S.shownPieces = task.got.size; $('count').textContent = `${task.got.size}/${TASK.count}`; sign.draw(mini, 120, 60, task.got); }
    const k = recall.at(S.s), room = `${MEMORY[k].name} ${recall.got(k)}/${recall.size(k)}`; if (S.room !== room) { S.room = room; $('room').textContent = room; }
    const b = Math.round(lerp(87, 4, p));
    if (S.battery !== b) { S.battery = b; battery.textContent = `${b}%`; level.style.width = `${b}%`; }
    if (DEBUG.on && S.frames % 15 === 0) $('debug').textContent = `${backend} ${TIER.name} dpr ${dpr.toFixed(2)} ${S.ms.toFixed(1)} ms  camp L${camp.level} van L${camp.vanLevel}\ndraws ${S.draws}  tris ${S.tris}\ns ${S.s.toFixed(0)}  u ${S.u.toFixed(2)}  ${(S.flow * 3.6).toFixed(0)} km/h (x${S.stretch.toFixed(2)})  slip ${van.slip.toFixed(2)}\ndream ${S.dream.toFixed(2)}  chunks ${chunks.live.size} (+${chunks.built} -${chunks.freed})  rebased ${S.rebased ?? 0}`;
  }

  function setView(mode) { rig.mode = mode; rig.cut(); body.view(mode === 'bodycam'); U.lens.value = mode === 'bodycam' ? 1 : 0.62; U.lensRain.value = mode === 'bodycam' ? 0 : 0.75; aim(0); }
  function setPhase(p) { S.phase = p; document.body.dataset.phase = p; }
  function drive() {
    sound.start(); dream.start(sound); passing.start(sound, traffic.cars.length);
    if (S.phase === 'done') { strike(); life.next(); traffic.restart(START); spawn(START); S.clock = 0; S.dream = 0.08; task.restart(); recall.restart(); events.restart(); body.dial('idle'); show(''); }
    if (DEBUG.camp && !S.camped) { S.camped = true; life.san = CAMP.skip; S.lid = 0.9; spawn(FINISH, 0, 12); setPhase('park'); $('go').blur(); return; }
    if (S.s < 200) { places.depart(S.s, 74); dream.doors(); }
    setPhase('drive'); $('go').blur();
  }
  function pause() { if (S.phase === 'drive' || S.phase === 'camp') { S.back = S.phase; walker.release(); const on = S.phase === 'drive'; $('pauseTitle').textContent = on ? '停在路肩' : '夜停在這裡'; $('resume').textContent = on ? '繼續開' : '回到元洲仔'; $('cam').hidden = !on; setPhase('paused'); sound.master?.gain.setTargetAtTime(0, sound.x.currentTime, 0.05); $('resume').focus(); } else if (S.phase === 'paused') { setPhase(S.back); document.activeElement?.blur(); } }
  function finish() {
    try { sessionStorage.setItem('littoral.san', Math.round(life.san)); } catch { /* private window */ } // for ebb/
    setPhase('done'); show(''); camp.postcard = true; walker.release(); const n = Math.round(life.san), slept = life.over === 'sleep';
    $('endTitle').textContent = slept ? '在車上睡到天亮' : '元洲仔，天亮了'; $('mended').textContent = `SAN ${n}。${slept ? '喝了酒，等酒醒才開車，明晚會少一點精神。' : n >= 70 ? '夠開下一晚了。' : '下一晚會從這裡開始。'}`;
    sign.draw($('final').getContext('2d'), 480, 240, task.got); $('tally').textContent = task.got.size === TASK.count ? '路牌拼好了。' : `路牌拼回 ${task.got.size} 塊，還有 ${TASK.count - task.got.size} 塊留在路上。`; $('recalled').textContent = recall.tally(); setTimeout(() => $('again').focus(), 2600); }
  function mute() { sound.muted = !sound.muted; $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? '開聲音' : '關聲音'; }
  const caption = $('caption'), pick = $('pick');
  function show(text, who = '') { $('zh').textContent = text; $('en').textContent = text && english(text); caption.hidden = !text; caption.dataset.who = who; }
  const events = new Events(dream, show);
  const answer = () => events.answer();
  let called = '';
  const phone = () => { if (events.call === called) return; called = events.call; body.dial(called); pick.hidden = called !== 'ring'; };
  const swap = () => { if (S.phase === 'camp') camp.postcard = !camp.postcard; else if (S.phase !== 'done' && S.phase !== 'park' && (S.phase !== 'paused' || S.back !== 'camp')) setView(rig.mode === 'bodycam' ? 'chase' : 'bodycam'); };
  const input = new Input({ KeyC: swap, KeyR: recover, KeyM: mute, KeyE: () => (S.phase === 'camp' ? act() : answer()), Escape: pause, KeyP: pause });
  for (const [id, f] of [['go', drive], ['resume', pause], ['again', drive], ['mute', mute], ['cam', swap], ['stop', pause], ['cam2', swap], ['pick', answer], ['act', act]]) $(id).addEventListener('click', f);
  walker.input = input; task.pull = () => life.reach; task.onCatch = (c) => { life.piece(); recall.keep(c.i); }; events.onCall = (ok) => life.phone(ok);
  document.addEventListener('visibilitychange', () => { if (document.hidden && (S.phase === 'drive' || S.phase === 'camp')) pause(); });

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h);
    camera.aspect = w / h; U.aspect.value = w / h; rig.fov = 0; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  traffic.restart(START);
  // Start somewhere else on the road, for tests and for looking around.
  function jump(s, speed = 0) { if (camp.on) strike(); spawn(s, 0, speed); S.prevS = S.s; S.dream = DEBUG.dream ?? dreamAt(S.s, SIGNS); task.skipTo(s); events.skipTo(s); }
  jump(DEBUG.start ?? START);
  setView('bodycam'); resize();

  function draw() { phone(); post.render(); S.draws = renderer.info.render.drawCalls; S.tris = renderer.info.render.triangles; S.frames++; overlay(); }
  const timer = new THREE.Timer();
  timer.connect(document);
  let slow = 0;
  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    S.ms = damp(S.ms, dt * 1000, 0.5, dt);
    // Trade sharpness for smoothness before the steering starts to feel late.
    slow = S.ms > 23 ? slow + dt : 0;
    if (slow > 1.5 && dpr > 0.6) { dpr = Math.max(0.6, dpr * 0.84); slow = 0; resize(); }
    simulate(dt); draw();
  }

  // Test hooks: read the state as text, or step time by hand with ?still.
  // three redraws the scene once per animation frame, so wait for one between
  // two rendered steps or the second shows (and counts) the first again.
  window.render_game_to_text = () => JSON.stringify({
    version: VERSION, backend, tier: TIER.name, phase: S.phase, view: rig.mode, axes: 's metres along road, u metres right of centre',
    s: +S.s.toFixed(1), u: +S.u.toFixed(2), kmh: +(van.speed * 3.6).toFixed(1), steer: +van.steer.toFixed(3), slip: +van.slip.toFixed(3), yawRate: +van.yawRate.toFixed(3),
    stretch: +S.stretch.toFixed(2), flowKmh: +(S.flow * 3.6).toFixed(0), clock: +S.clock.toFixed(1), pieces: task.got.size, call: events.call, answered: events.answered, sea: +(S.sea ?? 0).toFixed(2), halos: halos.n,
    dream: +S.dream.toFixed(2), glitch: +S.glitch.toFixed(2), chunks: chunks.live.size, built: chunks.built, freed: chunks.freed, rebased: S.rebased ?? 0, joints: S.joints, hits: S.hits,
    myth: +U.myth.value.toFixed(3), recall: MEMORY.map((_, k) => recall.got(k)), lost: lost.mesh.visible, eight: eight.mesh.visible, san: +life.san.toFixed(1), astig: +U.astig.value.toFixed(3), camp: { level: camp.level, van: camp.vanLevel, loaded: camp.models.got.size, failed: camp.models.failed.length, lights: (camp.all ?? []).length, left: +life.left.toFixed(1), cosy: life.cosy, done: life.done, cans: life.cans, busy: life.busy?.id ?? '', rest: life.rest ?? '', spot: camp.spot?.id ?? '', x: +walker.x.toFixed(2), z: +walker.z.toFixed(2), yaw: +walker.yaw.toFixed(2), over: life.over },
    scan: scanStats.scan, bakes: scanStats.bakes, draws: S.draws, tris: S.tris, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, ms: +S.ms.toFixed(1), wheels: van.grounded(),
    cars: traffic.cars.map((c) => +(c.s - S.s).toFixed(0)).sort((a, b) => a - b), sign: signText(SIGNS.find((g) => g.s > S.s) ?? SIGNS.at(-1)),
  });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) simulate(1 / 60); if (render) draw(); };
  if (DEBUG.on || DEBUG.still) window.littoral = { S, van, post, sound, U, renderer, scene, chunks, camera, rig, spawn, setView, drive, route, traffic, body, lamps, road, input, places, task, events, ghost, halos, dream, jump, answer, camp, life, walker, pitch, begin, act, recall, lost, eight };
  if (DEBUG.on) $('debug').hidden = false;
  // One frame with every place on stage, so nothing compiles on the road.
  simulate(1 / 60); places.warm(true); camp.warm(true); lost.warm(); eight.flush(true); task.plate.visible = task.ring.visible = ghost.g.visible = body.shell.visible = true; draw();
  places.warm(false); camp.warm(false); body.view(true); simulate(1 / 60); draw();
  if (!DEBUG.still) renderer.setAnimationLoop(frame);
  setPhase('ready');
  camp.fetch();
}
