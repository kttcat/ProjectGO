// Littoral, the northern leg: 16.4 km from Tolo Harbour to Deep Bay, sea to
// sea, along a road that gets older the further north it goes. Three place
// names ask three things of the driver; the last one is to stop driving.
//
// Trimmed from ../../js/main.js. Stepping, rebasing and the lens are the same
// few lines twice; they want to move into a shared file once the first leg
// has stopped changing under them.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { CALM, DEBUG, DRAGON, DRIVE, DRUM, HORSE, HOUR, LINE, LOOK, ROAD, SAN, START, TIER, VERSION, clamp, damp, hash, lerp, smooth } from './config.js';
import { Sound } from '../../js/audio.js';
import { Rig } from '../../js/camera.js';
import { BRIDGES, Chunks, LampLights } from '../../js/chunks.js';
import { DreamSound } from '../../js/dreamsound.js';
import { Halos, Mist, makeFog } from '../../js/fog.js';
import { Input } from '../../js/input.js';
import { Life } from '../../js/life.js';
import { autopilot, carry, stretchAt } from '../../js/pace.js';
import { makePost } from '../../js/post.js';
import { makeRain } from '../../js/rain.js';
import { Route } from '../../js/route.js';
import { makeSky } from '../../js/sky.js';
import { makeGround, makeRoad } from '../../js/surface.js';
import { makeAggregate, makeDrops, makeNoise, makeTrees } from '../../js/textures.js';
import { U } from '../../js/uniforms.js';
import { makeVan } from '../../js/van.js';
import { BODY, DT, Vehicle } from '../../js/vehicle.js';
import { Walker } from '../../js/walker.js';
import { attribute, float, mix, step as cut, uniform } from 'three/tsl';
import { Dragon } from './dragon.js';
import { Passage, SKINS, dreamAt, lampsAt, mythAt, onDragon, underAt } from './legend.js';
import { Drums, FLOORS, Hills, Horses, Post, SPOTS, Shuttle, WALLS } from './places.js';
import { SIGNS, loadSignFont, signText } from './signs.js';
import { stampForm } from './form.js';

const $ = (id) => document.getElementById(id);
const ORIGIN = [22.3824, 114.188]; // Sha Tin Station, the zero of route.json

// Said once, when the van gets there. Nobody says it; it is just so.
const LINES = [
  [420, '末班穿梭巴士在前面。跟著它往北。'], [5620, '右邊的山腰上，燈一盞一盞亮起來。'], [6560, '路燈都讓牠帶走了。'], [6960, '跟在牠底下，牠替你照路。'], [8240, '牠游回山裡去了。'],
  [9440, '雨裡有鼓聲。鼓響的那一下，才看得見路。'], [9600, '穿過鼓皮，燈會多亮一會兒。'], [11260, '鼓聲停了，只剩下雨。'], [13720, '邊界以前在這裡，再前面也是。'], [15470, '前面有馬，背上沒有人。慢慢開，牠們會讓路。'], [16120, '在紅線前停車，下馬。'],
];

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
  const sky = makeSky(noise), rain = makeRain(), hemi = new THREE.HemisphereLight(0x8f93b8, 0x15120f, 0.1), gust = uniform(1).setName('uGust');
  rain.material.opacityNode = rain.material.opacityNode.mul(gust);
  scene.add(sky, rain, hemi);

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const route = new Route(data), road = makeRoad(noise, stone);
  scene.add(road.mirror.target);
  road.mirror.reflector.getVirtualCamera(camera).layers.set(0);
  const chunks = new Chunks(scene, route, { road: road.material, ground: makeGround(noise, stone) }, RAPIER, world, noise, trees), M = chunks.mats;
  // Street lamps can be taken away here; cat's eyes stay.
  const lampsLeft = uniform(1).setName('uLampsLeft');
  M.glow.colorNode = M.glow.colorNode.mul(mix(lampsLeft, float(1), cut(1.5, attribute('color', 'vec3').x)));
  const lamps = new LampLights(scene, route), van = new Vehicle(RAPIER, world), body = makeVan(scene, noise, drops), rig = new Rig(camera), sound = new Sound(), dream = new DreamSound();
  const halos = new Halos(scene), mist = new Mist(scene, route, noise), post = makePost(renderer, scene, camera, noise, drops);
  const hills = new Hills(scene, route.peaks), dragon = new Dragon(scene, route), drums = new Drums(scene, route), horses = new Horses(scene, route), shuttle = new Shuttle(scene, route, M), gate = new Post(scene, route, M, noise), life = new Life(), pass = new Passage();
  gate.seen(camera, sky, halos.mesh, body.shell); body.shell.traverse((o) => o.layers.enable(2));

  const S = { phase: 'ready', s: START, u: 0, time: 0, dream: 0, glitch: 0, slipDate: 0, acc: 0, stuck: 0, hits: 0, joints: 0, frames: 0, ms: 16, flow: 0, stretch: 1, clock: 0, tube: 0, sea: 0, rush: 0, foot: false, morning: 0, drawnMorning: 0, tick: 0, say: 0, cap: 0, flare: 0 };
  let origin = { x: 0, y: 0, z: 0 };
  const pose = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() }), now = pose(), old = pose(), shown = pose();
  const lampColor = new THREE.Color(), glowA = new THREE.Color(), fogA = new THREE.Color(LOOK.fog[0]), fogB = new THREE.Color(LOOK.fog[1]), fogC = new THREE.Color(LOOK.fogDawn), skyA = new THREE.Color(0x0f1220), skyB = new THREE.Color(0x5a5275), skyC = new THREE.Color(0xd9b6ae), dir = {}, axisX = new THREE.Vector3(), axisY = new THREE.Vector3(), axisZ = new THREE.Vector3(), tgt = new THREE.Vector3(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const pull = (o) => { const t = van.body.translation(), r = van.body.rotation(); o.p.set(t.x, t.y, t.z); o.q.set(r.x, r.y, r.z, r.w); };
  const settle = () => { U.shift.value.set(origin.x, origin.z); drums.place(origin); gate.place(origin); };

  // Put the van at s and make the world around it exist.
  function spawn(s, u = 0, speed = 0) {
    const p = route.place(s, u, 0, {});
    origin = { x: p.x, y: p.y, z: p.z };
    chunks.rebase(origin); chunks.update(s, true); trim();
    van.reset({ x: 0, y: 0.02, z: 0 }, p.fx, p.fz, speed);
    settle(); pull(now);
    for (const o of [old, shown]) { o.p.copy(now.p); o.q.copy(now.q); }
    S.s = s; S.u = u; S.stuck = 0; S.acc = 0; rig.cut();
  }

  // Floating origin: the van never strays far from (0, 0, 0).
  function rebase() {
    const t = van.body.translation();
    if (Math.hypot(t.x, t.z) < ROAD.rebase) return;
    const d = { x: -t.x, y: -t.y + BODY.ride, z: -t.z };
    origin = { x: origin.x - d.x, y: origin.y - d.y, z: origin.z - d.z };
    van.shiftBy(d.x, d.y, d.z); chunks.rebase(origin); settle(); rig.shift(d.x, d.y, d.z);
    for (const o of [now, old]) { o.p.x += d.x; o.p.y += d.y; o.p.z += d.z; }
    S.rebased = (S.rebased ?? 0) + 1;
  }
  // Nothing generic is built past the line.
  function trim() { for (const [k, c] of chunks.live) if (k * ROAD.chunk >= LINE) c.group.visible = false; }

  function step() {
    input.read(van.input);
    if (S.phase === 'drive' && DEBUG.auto) hands();
    if (S.phase !== 'drive') Object.assign(van.input, { steer: 0, gas: 0, brake: S.phase === 'park' && van.speed > 0.8 ? 0.6 : 0, hand: S.phase !== 'paused' && van.speed < 1.2 ? 1 : 0 });
    const was = van.body.linvel(), s0 = S.s;
    van.update(S.dream);
    world.step();
    old.p.copy(now.p); old.q.copy(now.q); pull(now);
    const at = route.project(now.p.x + origin.x, now.p.z + origin.z, S.s + van.speed * DT);
    const k = DEBUG.pace ?? (S.phase === 'drive' ? stretchAt(at.s, van.speed) : 1 + (S.stretch - 1) * 0.985);
    S.stretch = k; S.flow = van.speed * k;
    const more = Math.max(0, van.speed) * (k - 1) * DT;
    if (more > 1e-4) { carry(van.body, route, origin, at.s, more); pull(now); at.s += more; }
    S.s = at.s; S.u = at.u;
    if (S.phase === 'drive') {
      life.drive(at.s - s0, S.dream); life.add(pass.drive(S.s, S.u, S.s - s0, van.speed));
      if (pass.struck >= 0) { drums.strike(pass.struck); S.flare = CALM ? 0.4 : 0.8; boom(1); rig.kick(0.18); }
      const g = pass.gate(S.s, van.speed);
      if (g === 'loop') { loop(); return; } // no joint and no crash in being put back
      if (g === 'down') { setPhase('park'); show(''); S.lid = 0; }
    }

    // Axles over the joints: front first, then rear.
    for (const axle of [1, -1]) {
      const a = s0 + axle * BODY.axle, b = S.s + axle * BODY.axle;
      if (Math.floor((a + 16) / DRIVE.jointSpacing) !== Math.floor((b + 16) / DRIVE.jointSpacing) && Math.abs(b - a) < 4) {
        const f = van.joint(axle, S.dream) / Math.sqrt(S.stretch);
        if (f > 0.005) { rig.kick(f); sound.joint(f, axle > 0); S.joints++; }
      }
    }
    const v = van.body.linvel(), jolt = Math.hypot(v.x - was.x, v.z - was.z);
    if (jolt > 1.1) { S.hits++; if (S.phase === 'drive') life.hit(); sound.crash(jolt / 7); rig.vel.x += (hash(S.hits) - 0.5) * jolt * 0.2; rig.kick(jolt * 0.1); S.glitch = Math.max(S.glitch, clamp(jolt / 9)); }
    const lost = van.axes().up[1] < 0.35 || Math.abs(S.u) > ROAD.width / 2 + 1.5 || now.p.y + origin.y < route.height(S.s) - 3;
    S.stuck = lost ? S.stuck + DT : 0;
    if (S.stuck > 1.2) recover();
  }

  function recover() { if (S.phase !== 'drive') return; spawn(clamp(S.s, START, LINE - 30), 0, 0); S.glitch = 1; sound.glitch(); }

  // Driven over the line: the road has not finished with you.
  function loop() {
    life.add(HORSE.loop); spawn(HORSE.again, clamp(S.u, -3.5, 3.5), Math.min(van.speed, 14)); horses.restart(); S.glitch = 1; S.slipDate = 1.7; sound.glitch(); S.say = LINES.findIndex((l) => l[0] > HORSE.again + 300);
    show('又開回這裡了。過去的人，都是走過去的。', 5);
  }

  // ?auto: under the dragon, over the skins, and slowly past the horses.
  function hands() {
    const next = SKINS.find((k) => k.s > S.s - 2), want = S.s > DRAGON.road[0] - 60 && S.s < DRAGON.road[1] ? underAt(S.s + 8) : next && next.s - S.s < 190 ? next.u : 0;
    autopilot(van, route, S.s, S.u, want, van.input);
    const left = LINE - 7 - S.s, top = S.s > HORSE.from - 340 ? Math.min(9.5, Math.sqrt(Math.max(0, left) * 2 * 1.6)) : 99;
    if (van.speed > top) { van.input.gas = 0; van.input.brake = clamp((van.speed - top) * 0.3); }
    if (left < 1.5) { van.input.gas = 0; van.input.brake = 0.8; }
  }

  // --- what it sounds like ---
  function boom(k) { if (!sound.x) return; sound.thud(0.62 * k, 62); sound.thud(0.4 * k, 96, 0.012); sound.burst('lowpass', 320, 0.7, 0.3 * k, 0.34); dream.tone(58, 0.9, 0.2 * k, { bend: 0.8, to: dream.far }); }
  function distant(k) { if (!sound.x) return; dream.tone(74, 0.5, 0.34 * k, { bend: 0.72, to: dream.far }); dream.tone(52, 0.7, 0.16 * k, { bend: 0.8 }); sound.burst('lowpass', 240, 0.6, 0.07 * k, 0.22); }
  function voice() { const r = [196, 220, 261.6, 293.7, 329.6][Math.floor(S.time * 1.7) % 5]; dream.tone(r, 1.9, 0.03, { type: 'triangle', attack: 0.5, bend: 1.06, to: dream.far }); dream.tone(r / 2, 1.7, 0.045, { attack: 0.4, bend: 1.04 }); }

  function aim(dt) {
    rig.update(dt, shown.p, shown.q, van, route.bend(S.s + clamp(van.speed, 0, 40) * 1.1 + 6), S.time);
    sky.position.copy(camera.position); rain.position.copy(camera.position); mirror();
  }
  function mirror() { road.mirror.target.position.set(camera.position.x, route.height(Math.min(S.s + 9, route.end)) - origin.y, camera.position.z); road.mirror.target.updateMatrixWorld(); }

  // What the hour does to the sky, the fog and the fill light.
  function weather(dawn, D) {
    U.time.value = S.time % 3600; U.dream.value = D; U.dawn.value = dawn; U.fx.value = CALM ? 0.25 : 1;
    U.fogColor.value.copy(fogA).lerp(fogB, D).lerp(fogC, smooth(0.45, 1, dawn) * 0.62);
    U.sky.value.copy(skyA).lerp(skyB, smooth(0, 0.62, dawn)).lerp(skyC, smooth(0.55, 1, dawn)).lerp(fogB, D * 0.3);
    hemi.intensity = 0.09 + dawn * 0.5 + smooth(0.55, 1, dawn) * 1.3 + D * 0.08;
  }
  function eyes() { camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(axisX, axisY, axisZ); U.camRight.value.copy(axisX); U.camUp.value.copy(axisY); }
  function fade(dt) { S.glitch = S.glitch < 0.01 ? 0 : S.glitch * Math.exp(-dt / 0.24); if (CALM) S.glitch = Math.min(S.glitch, 0.35); S.slipDate = Math.max(0, S.slipDate - dt); S.flare *= Math.exp(-dt / 0.55); U.glitch.value = S.glitch; if (S.cap > 0 && (S.cap -= dt) <= 0) show(''); }
  const shy = (i) => { if (pass.startle(i)) { life.add(HORSE.bolt); S.glitch = Math.max(S.glitch, 0.3); if (!pass.told.has('shy')) { pass.told.add('shy'); show('太快了，牠嚇跑了。', 2.6); } } };

  function simulate(dt) {
    if (S.phase === 'paused') return;
    if (S.foot) { afoot(dt); return; }
    S.time += dt; S.acc = Math.min(S.acc + dt, DT * 5);
    while (S.acc >= DT) { S.acc -= DT; step(); }
    if (S.phase === 'drive') S.clock += dt;
    rebase(); chunks.update(S.s); trim();
    const k = S.acc / DT;
    shown.p.lerpVectors(old.p, now.p, k); shown.q.slerpQuaternions(old.q, now.q, k);
    if (S.phase === 'drive' && S.say < LINES.length && S.s > LINES[S.say][0]) { const [at, text] = LINES[S.say++]; if (S.s - at < 160) show(text, 4.2); }

    const myth = mythAt(route, S.s);
    S.dream = damp(S.dream, DEBUG.dream ?? dreamAt(route, S.s), 0.9, dt); fade(dt); halos.clear();
    for (const g of SIGNS) if (g.name && S.prevS < g.s - 5 && S.s >= g.s - 5) { S.glitch = 0.7; S.slipDate = 1.4; sound.glitch(); }
    S.prevS = S.s;
    const D = S.dream, dawn = lerp(...HOUR.road, myth);
    S.sea = damp(S.sea, 1 - smooth(150, 330, route.shore(S.s + 30)), 0.5, dt); S.rush = damp(S.rush, smooth(25, 105, S.flow), 0.3, dt);
    weather(dawn, D); U.open.value = S.sea; U.rush.value = S.rush;

    // The drum first: everything else in the dark takes its light from it.
    const hit = drums.update(dt, S.s, origin, halos, CALM), wet = drums.k, beat = Math.max(drums.beat, S.flare), left = S.left = lampsAt(S.s, beat);
    if (hit && S.phase === 'drive') distant(0.55 + 0.45 * wet);
    lampsLeft.value = left; gust.value = 1 + 1.7 * wet;
    U.fogGround.value = lerp(...LOOK.fogGround, D) * (1 - 0.35 * wet) * (1 - 0.3 * smooth(LINE - 700, LINE - 100, S.s)); U.fogBanks.value = lerp(...LOOK.fogBanks, D) * (1 - 0.35 * wet);
    route.at(S.s, dir); U.right.value.set(-dir.fz, dir.fx); U.ground.value = dir.y - origin.y;
    U.tube.value = 0; U.tubeOn.value = 1;
    lamps.update(S.s, origin, D, S.glitch, S.time);
    for (const { l } of lamps.lights) l.intensity *= left;
    U.lamp.value.multiplyScalar(left);

    const post0 = Math.round(S.s / ROAD.lampGap), d = S.s + 2 - post0 * ROAD.lampGap, fl = U.flash.value.setRGB(0, 0, 0);
    lamps.color(post0, D, lampColor).multiplyScalar(0.34 * Math.exp(-((d / 11) ** 2)) * (1 - S.glitch * 0.6) * left);
    if (wet > 0) fl.setRGB(0.3, 0.28, 0.22).multiplyScalar(beat * wet);

    body.rig.position.copy(shown.p); body.rig.quaternion.copy(shown.q);
    for (const g of [body.shell, body.cabin]) g.position.y = -BODY.ride;
    body.update(van, dt, S.time, S.flow, wet > 0.5);
    if (body.wiperHit) sound.wiper(body.wiperHit);
    const dim = lerp(1, 0.3, wet); body.beam.intensity = body.beamPower * dim; body.fill.intensity = body.fillPower * dim;
    aim(dt); eyes(); hills.update(camera.position.x + origin.x, camera.position.z + origin.z);

    const under = onDragon(S.s) ? 1 - smooth(DRAGON.near * 0.8, DRAGON.near * 2, Math.abs(S.u - underAt(S.s))) : 0; S.under = damp(S.under ?? 0, under, 0.35, dt);
    if (dragon.update(S.s, origin, S.time, 0.8 + 0.5 * S.under, camera.position)) {
      if (left < 0.3 && wet === 0) { dragon.lend(lamps.lights, S.s, origin, (0.55 + 0.75 * S.under) * (1 - left)); glowA.setHex(LOOK.sodium).multiplyScalar((1 - left) * (0.1 + 0.34 * S.under) * smooth(DRAGON.road[0] - 160, DRAGON.road[0], S.s) * (1 - smooth(DRAGON.road[1], DRAGON.off, S.s))); fl.r += glowA.r; fl.g += glowA.g; fl.b += glowA.b; }
      if (S.phase === 'drive' && (S.sing = (S.sing ?? 0) - dt) < 0) { S.sing = 1.15; if (S.s > DRAGON.down[0] - 300) voice(); }
    }
    U.cabin.value.setRGB(0.035 + lampColor.r + fl.r * 0.9, 0.032 + lampColor.g + fl.g * 0.9, 0.03 + lampColor.b + fl.b * 0.9).lerp(U.sky.value, 0.15 + dawn * 0.25);

    shuttle.update(dt, S.s, origin, gate, halos); horses.update(dt, S.s, van.speed, origin, gate, false, shy); gate.update(S.s, halos, lamps.lights, dawn); S.hoof = horses.near;
    if (horses.walk > 0.05 && sound.x && (S.clop = (S.clop ?? 0) - dt) < 0) { S.clop = 0.29 + 0.05 * hash(Math.floor(S.time * 9), 3); sound.burst('bandpass', 1250, 2.2, 0.06 * horses.walk, 0.05); sound.thud(0.07 * horses.walk, 130); }
    lamps.halos(S.s, origin, D, S.glitch, lerp(0.95 / 0.6, dawn, left), halos);
    halos.flush(); mist.update(S.s, origin);
    const v = van.body.linvel();
    U.wind.value.set(-v.x * S.stretch + 0.8, -8.5, -v.z * S.stretch);
    U.rain.value.addScaledVector(U.wind.value, dt);
    for (const a of 'xyz') U.rain.value[a] %= 1e4 * (a === 'y' ? 9 : 22) / 10;
    sound.update(van, D, Math.max(...BRIDGES.map((b) => 1 - smooth(5, 24, Math.abs(S.s - b + 2)))), rig.mode === 'chase', S.phase === 'drive' || S.phase === 'park');
    dream.update(dt, S);
    post.update(D, S.rush * 0.12);
    U.astig.value = damp(U.astig.value, life.astig, 0.6, dt) * (CALM ? 0.6 : 1); U.parked.value = 0;
    if (S.phase === 'park' && (S.lid += dt) > 1.15 && Math.abs(van.speed) < 0.4) dismount();
  }

  // --- on foot ------------------------------------------------------------
  // The van stays where it was stopped. Local axes as in POST: x to its left,
  // z onwards from the line.
  const walker = new Walker($('view'), { codes: new Set(), gamepad: () => null }), idle = { steer: 0, gas: 0, brake: 0, hand: 0 }, solid = { floors: FLOORS, boxes: [] };
  function dismount() {
    const x = -S.u, z = S.s - LINE, out = x > 0 ? -1 : 1; // the side with more road left
    S.foot = true; S.flow = 0; S.stretch = 1; S.glitch = 0; S.flare = 0; van.reset(van.body.translation(), dir.fx, dir.fz, 0); pull(now); old.p.copy(now.p); old.q.copy(now.q); van.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    solid.boxes = [...WALLS, [x - 0.95, z - 2.1, x + 0.95, z + 2.1]]; body.view(false); rain.visible = false; body.beam.intensity = body.beamPower * 0.35; body.fill.intensity = 0;
    gate.open(true); U.lens.value = 0.3; U.lensRain.value = 0; U.film.value.set(0, 0, 0); walker.place(x + out * 1.5, z + 0.2, 0, 0.02, 0); walker.on = true; S.busy = 0; S.plan = 0; S.spot = null; S.morning = S.drawnMorning = 0; S.tick = 0;
    setPhase('camp'); show('引擎停了。末班車也停在這裡，車上沒有人。', 4.5);
  }
  function remount() { S.foot = false; walker.on = false; walker.release(); gate.open(false); rain.visible = true; for (const l of lamps.lights) l.post = -1; setView(rig.mode); rig.fov = 0; $('hour').classList.remove('on'); }

  const ACT = { form: ['蓋章', 2.4], wait: ['等天亮', 1.6] };
  function afoot(dt) {
    S.time += dt; input.read(idle); const live = S.phase === 'camp';
    if (live) {
      const at = S.spot && SPOTS.find((q) => q.id === S.spot); let go = null;
      if (DEBUG.auto && !S.busy) { const q = SPOTS[pass.stamped ? 1 : 0], near = Math.hypot(q.x - walker.x, q.z - walker.z); go = near < 0.5 ? null : walker.z < 9 || (q.id === 'wait' && walker.z < 30 && Math.abs(walker.x) > 0.6 && walker.z > 23) ? { x: 0, z: Math.max(walker.z + 3, 10), look: q.look } : { x: q.id === 'wait' ? 0 : q.x, z: q.z, look: q.look }; if (!go) act(); }
      walker.update(S.busy ? 0 : dt, solid, null, go);
      if (S.busy && at) { walker.face(dt, at.look); if ((S.busy += dt) >= ACT[at.id][1]) finished(at.id); } else if (go) walker.face(dt, go.look, 0.5);
      S.spot = S.busy ? S.spot : SPOTS.find((q) => Math.hypot(q.x - walker.x, q.z - walker.z) < q.r && (q.id !== 'form' || !pass.stamped))?.id ?? null;
    }
    // Once the form is stamped, time goes on.
    if (pass.stamped) { S.morning = Math.min(1, S.morning + dt / HOUR.take); S.tick += dt; }
    fade(dt); S.dream = damp(S.dream, 0.04, 2, dt);
    const m = smooth(0, 1, S.morning), dawn = lerp(HOUR.road[1], HOUR.open, m);
    weather(dawn, S.dream); hemi.intensity *= 1.5; S.sea = damp(S.sea, 1, 0.5, dt); S.rush = 0; U.open.value = S.sea; U.rush.value = 0; U.parked.value = 1; U.flash.value.setRGB(0, 0, 0);
    U.fogGround.value = LOOK.fogGround[0] * lerp(0.45, 0.3, m); U.fogBanks.value = lerp(0.35, 0.2, m); route.at(LINE, dir); U.right.value.set(dir.fx, dir.fz); U.ground.value = gate.g.position.y;
    U.astig.value = damp(U.astig.value, life.astig, 0.9, dt) * (CALM ? 0.8 : 1);
    halos.clear(); look(dt, live); sky.position.copy(camera.position); eyes(); mirror(); hills.update(camera.position.x + origin.x, camera.position.z + origin.z);
    body.rig.position.copy(now.p); body.rig.quaternion.copy(now.q); body.update(van, 0, S.time, 0, false);
    shuttle.update(dt, S.s, origin, gate, halos); horses.update(dt, S.s, 0, origin, gate, true, shy); gate.update(S.s, halos, lamps.lights, m, true); S.hoof = 0; halos.flush(); mist.update(S.s, origin);
    sound.update(van, 0, 0, false, true, true); dream.update(dt, S); post.update(0.1, -0.1 - 0.12 * m);
  }

  // Through the walker's eyes; at the end, from out on the water looking back.
  function look(dt, live) {
    const wide = camera.aspect > 1, still = CALM ? 0 : 1; let fov;
    if (live || S.phase === 'paused') {
      const q = gate.world([walker.x, walker.rise + walker.eye, walker.z]); camera.position.set(q.x, q.y, q.z);
      euler.set(walker.pitch + Math.sin(S.time * 0.77) * 0.003 * still, walker.yaw + gate.yaw + Math.PI + Math.sin(S.time * 0.53) * 0.004 * still, 0); camera.quaternion.setFromEuler(euler);
      fov = wide ? clamp(2 * Math.atan(Math.tan(0.79) / camera.aspect) * 180 / Math.PI, 46, 72) : 72;
    } else {
      S.orbit = (S.orbit ?? 0) + dt * (CALM ? 0.01 : 0.03); const a = Math.sin(S.orbit) * 0.2 - 0.1, p = gate.world([Math.sin(a) * 58 - 6, 1.1, 76 + Math.cos(a) * 44]), q = gate.world([wide ? 7 : 0, 3.2, 40], {});
      camera.position.set(p.x, p.y, p.z); camera.up.set(0, 1, 0); camera.lookAt(tgt.set(q.x, q.y, q.z)); fov = wide ? 36 : 60;
    }
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  function act() {
    if (S.phase !== 'camp' || S.busy || !S.spot) return;
    if (S.spot === 'wait' && !pass.stamped) { show('表格還在亭子裡，沒有蓋章。', 2.6); return; }
    S.busy = 1e-4; if (S.spot === 'form') dream.cloth();
  }
  function finished(id) {
    S.busy = 0; if (id === 'wait') { finish(); return; }
    pass.stamped = true; life.add(HORSE.san); boom(0.5); dream.bell(0.6); S.glitch = 0.5; $('hour').classList.add('on'); show('四點了。這一晚第一次走到四點。', 4.5);
  }

  const mini = [$('m0'), $('m1'), $('m2')], stamp = $('stamp'), battery = $('battery'), level = $('level'), speedEl = $('speed'), gpsEl = $('gps'), hud = { act: $('act'), text: $('actText'), bar: $('actBar'), san: $('san'), num: $('sanNum'), mind: $('mind'), hour: $('hour') }, set = (e, t) => { if (e.textContent !== t) e.textContent = t; }, two = (v) => String(v).padStart(2, '0');
  function overlay() {
    const n = Math.round(life.san); set(hud.mind, `SAN ${String(n).padStart(3, '0')}`);
    if (S.foot) {
      const t = S.spot && S.phase === 'camp' ? ACT[S.spot][0] : ''; hud.act.hidden = !t; set(hud.text, t); hud.act.classList.toggle('busy', !!S.busy); hud.bar.style.transform = `scaleX(${S.busy ? clamp(S.busy / ACT[S.spot][1]) : 0})`;
      hud.san.style.width = `${n}%`; set(hud.num, `${n}`); set(hud.hour, pass.stamped ? `04:${two(Math.floor(S.tick / 60))}:${two(Math.floor(S.tick) % 60)}` : '03:59:59');
      return;
    }
    set(stamp, `${S.slipDate > 0 ? '2003/04/01' : '1997/07/01'} 03:59:59:${two(Math.floor(S.time * 25) % 25)}`);
    const odd = S.glitch > 0.25; set(speedEl, odd ? '?? KM/H' : `${String(Math.round(Math.abs(S.flow) * 3.6)).padStart(3, '0')} KM/H`);
    if (S.frames % 6 === 0) { const x = now.p.x + origin.x, z = now.p.z + origin.z; set(gpsEl, `${(ORIGIN[0] - z / 110880).toFixed(4)}°N ${(ORIGIN[1] + x / 102940).toFixed(4)}°E`); }
    const seen = pass.under + pass.over > 0; set(mini[0], seen ? `${Math.round(pass.share * 100)}%` : '--'); set(mini[1], `${pass.heard.size}/${DRUM.count}`); set(mini[2], pass.loops ? `折返 ${pass.loops}` : '--');
    const b = Math.round(lerp(64, 1, clamp(S.s / LINE))); if (S.battery !== b) { S.battery = b; battery.textContent = `${b}%`; level.style.width = `${b}%`; }
    if (DEBUG.on && S.frames % 15 === 0) $('debug').textContent = `${backend} ${TIER.name} dpr ${dpr.toFixed(2)} ${S.ms.toFixed(1)} ms\ndraws ${S.draws}  tris ${S.tris}\ns ${S.s.toFixed(0)}  u ${S.u.toFixed(2)}  ${(S.flow * 3.6).toFixed(0)} km/h (x${S.stretch.toFixed(2)})\ndream ${S.dream.toFixed(2)}  lamps ${(S.left ?? 1).toFixed(2)}`;
  }

  function setView(mode) { rig.mode = mode; rig.cut(); body.view(mode === 'bodycam'); U.lens.value = mode === 'bodycam' ? 1 : 0.62; U.lensRain.value = mode === 'bodycam' ? 0 : 0.75; aim(0); }
  function setPhase(p) { S.phase = p; document.body.dataset.phase = p; }
  function drive() {
    sound.start(); dream.start(sound);
    if (S.phase === 'done') { if (S.foot) remount(); life.next(); pass.restart(); horses.restart(); shuttle.restart(); spawn(START); S.clock = 0; S.say = 0; S.dream = 0.06; show(''); }
    setPhase('drive'); $('go').blur(); $('again').blur();
  }
  function pause() {
    if (S.phase === 'drive' || S.phase === 'camp') { S.back = S.phase; walker.release(); const on = S.phase === 'drive'; $('pauseTitle').textContent = on ? '停在路肩' : '停在線前'; $('resume').textContent = on ? '繼續開' : '繼續走'; $('cam').hidden = !on; setPhase('paused'); sound.master?.gain.setTargetAtTime(0, sound.x.currentTime, 0.05); $('resume').focus(); }
    else if (S.phase === 'paused') { setPhase(S.back); $('resume').blur(); }
  }
  function finish() {
    setPhase('done'); show(''); walker.release(); stampForm($('final').getContext('2d'), 960, 600, pass.rows(), true);
    $('endTitle').textContent = '天亮了，路還在'; $('tally').textContent = '從吐露港開到后海灣，從海到海。'; $('mended').textContent = `SAN ${Math.round(life.san)}。${pass.loops ? `在落馬洲折返 ${pass.loops} 次，才肯下馬。` : '第一次就停了下來。'}`;
    try { sessionStorage.setItem('littoral.san', String(Math.round(life.san))); } catch { /* private window: the next leg starts fresh */ }
    setTimeout(() => $('again').focus(), 2600);
  }
  function mute() { sound.muted = !sound.muted; $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? '開聲音' : '關聲音'; }
  const caption = $('caption');
  function show(text, secs = 0) { caption.textContent = text; S.cap = secs; }
  const swap = () => { if (S.phase === 'ready' || S.phase === 'drive' || (S.phase === 'paused' && S.back === 'drive')) setView(rig.mode === 'bodycam' ? 'chase' : 'bodycam'); };
  const input = new Input({ KeyC: swap, KeyR: recover, KeyM: mute, KeyE: act, Escape: pause, KeyP: pause });
  for (const [id, f] of [['go', drive], ['resume', pause], ['again', drive], ['mute', mute], ['cam', swap], ['stop', pause], ['cam2', swap], ['act', act]]) $(id).addEventListener('click', f);
  walker.input = input;
  document.addEventListener('visibilitychange', () => { if (document.hidden && (S.phase === 'drive' || S.phase === 'camp')) pause(); });

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h);
    camera.aspect = w / h; U.aspect.value = w / h; rig.fov = 0; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  // Whoever came up the first leg arrives with what it left them.
  try { const v = sessionStorage.getItem('littoral.san'); if (v !== null && Number.isFinite(+v)) life.san = clamp(+v, SAN.floor, 100); } catch { /* fine, SAN.start */ }

  // Start somewhere else on the road, for tests and for looking around.
  function jump(s, speed = 0) { if (S.foot) remount(); spawn(s, 0, speed); S.prevS = S.s; S.dream = DEBUG.dream ?? dreamAt(route, S.s); pass.skipTo(s); S.say = LINES.findIndex((l) => l[0] > s); if (S.say < 0) S.say = LINES.length; if (s < HORSE.from) horses.restart(); }
  jump(DEBUG.start ?? START);
  setView('bodycam'); resize();

  function draw() { post.render(); S.draws = renderer.info.render.drawCalls; S.tris = renderer.info.render.triangles; S.frames++; overlay(); }
  const timer = new THREE.Timer();
  timer.connect(document);
  let slow = 0;
  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    S.ms = damp(S.ms, dt * 1000, 0.5, dt);
    slow = S.ms > 23 ? slow + dt : 0; // trade sharpness for smoothness
    if (slow > 1.5 && dpr > 0.6) { dpr = Math.max(0.6, dpr * 0.84); slow = 0; resize(); }
    simulate(dt); draw();
  }

  // Test hooks, as on the first leg.
  window.render_game_to_text = () => JSON.stringify({
    version: VERSION, backend, tier: TIER.name, phase: S.phase, view: rig.mode, axes: 's metres along road, u metres right of centre; on foot x metres left of the lane, z metres past the line',
    s: +S.s.toFixed(1), u: +S.u.toFixed(2), kmh: +(van.speed * 3.6).toFixed(1), stretch: +S.stretch.toFixed(2), flowKmh: +(S.flow * 3.6).toFixed(0), clock: +S.clock.toFixed(1), san: +life.san.toFixed(1), dream: +S.dream.toFixed(2), glitch: +S.glitch.toFixed(2), lamps: +(S.left ?? 1).toFixed(2), dawn: +U.dawn.value.toFixed(2),
    dragon: { want: +underAt(S.s).toFixed(2), share: +pass.share.toFixed(2) }, drums: { heard: pass.heard.size, missed: pass.missed.size, beat: +(drums.beat ?? 0).toFixed(2) }, horses: { bolted: pass.bolted.size, loops: pass.loops, at: horses.pack.map((h) => +(h.s - S.s).toFixed(0)) },
    foot: { on: S.foot, x: +walker.x.toFixed(2), z: +walker.z.toFixed(2), spot: S.spot ?? '', stamped: pass.stamped, hour: hud.hour.textContent }, hits: S.hits, joints: S.joints, rebased: S.rebased ?? 0, chunks: chunks.live.size, built: chunks.built, freed: chunks.freed, halos: halos.n, hills: hills.shown,
    draws: S.draws, tris: S.tris, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, ms: +S.ms.toFixed(1), caption: caption.textContent, sign: signText(SIGNS.find((g) => g.s > S.s) ?? SIGNS.at(-1)),
  });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) simulate(1 / 60); if (render) draw(); };
  if (DEBUG.on || DEBUG.still) window.littoral = { S, van, post, sound, U, renderer, scene, chunks, camera, rig, spawn, jump, setView, drive, route, body, lamps, road, input, dragon, drums, horses, shuttle, gate, hills, halos, dream, life, pass, walker, dismount, act, finish, underAt };
  if (DEBUG.on) $('debug').hidden = false;
  // One frame with everything on stage, so nothing compiles on the road.
  simulate(1 / 60); const cast = [dragon.body, dragon.head, dragon.lights.mesh, drums.mesh, horses.mesh, shuttle.g, gate.g, body.shell], was = cast.map((o) => o.visible); for (const o of cast) o.visible = true; gate.open(true); gate.g.traverse((o) => { o.frustumCulled = false; }); draw();
  gate.g.traverse((o) => { o.frustumCulled = o !== gate.water.mesh; }); gate.open(false); cast.forEach((o, i) => { o.visible = was[i]; }); body.view(true); simulate(1 / 60); draw();
  if (!DEBUG.still) renderer.setAnimationLoop(frame);
  setPhase('ready');
}
