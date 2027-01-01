// Littoral V0.2: one van, one road, the hour before dawn, at dream pace.
// Wires the parts together: surface, lens and road from V0.1; fog, places,
// pieces and events from V0.2.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { CALM, DEBUG, DRIVE, LOOK, PACE, ROAD, SCRAPE, SITES, TASK, TIER, VERSION, clamp, damp, hash, lerp, smooth } from './config.js';
import { Sound } from './audio.js';
import { Rig } from './camera.js';
import { BRIDGES, Chunks, LampLights } from './chunks.js';
import { DreamSound } from './dreamsound.js';
import { Events, Ghost } from './events.js';
import { Halos, Mist, makeFog } from './fog.js';
import { Input } from './input.js';
import { Landmarks } from './landmarks.js';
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
import { U } from './uniforms.js';
import { makeVan } from './van.js';
import { BODY, DT, Vehicle } from './vehicle.js';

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
  const traffic = new Traffic(scene, route, RAPIER, world), rig = new Rig(camera), sound = new Sound();
  const sign = homeSign(TASK.cols, TASK.rows), halos = new Halos(scene), mist = new Mist(scene, route, noise);
  const places = new Landmarks(scene, route, chunks, noise, sign), task = new Task(scene, route, chunks.mats.sheet, sign), ghost = new Ghost(scene, route), dream = new DreamSound();
  const post = makePost(renderer, scene, camera, noise, drops);

  const S = { phase: 'ready', s: START, u: 0, time: 0, dream: 0, glitch: 0, slipDate: 0, acc: 0, stuck: 0, hits: 0, far: START, under: 0, joints: 0, frames: 0, ms: 16, flow: 0, stretch: 1, clock: 0, tube: 0 };
  let origin = { x: 0, y: 0, z: 0 };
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
    traffic.place(origin, true); places.place(origin);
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
    van.shiftBy(d.x, d.y, d.z); chunks.rebase(origin); traffic.place(origin, true); places.place(origin); rig.shift(d.x, d.y, d.z);
    for (const o of [now, old]) { o.p.x += d.x; o.p.y += d.y; o.p.z += d.z; }
    U.shift.value.set(origin.x, origin.z);
    S.rebased = (S.rebased ?? 0) + 1;
  }

  function step() {
    input.read(van.input);
    if (S.phase === 'drive' && DEBUG.auto) { const c = task.next(S.s); autopilot(van, route, S.s, S.u, c && c.s - S.s < 330 ? c.u : 0, van.input); }
    if (S.phase !== 'drive') Object.assign(van.input, { steer: 0, gas: 0, brake: S.phase === 'done' ? 0.45 : 0, hand: S.phase === 'ready' ? 1 : 0 });
    const was = van.body.linvel(), s0 = S.s;
    van.update(S.dream);
    if (S.phase === 'drive' || S.phase === 'done') traffic.step(S.s, DT, S.stretch);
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
    if (jolt > 1.1) { S.hits++; sound.crash(jolt / 7); rig.vel.x += (hash(S.hits) - 0.5) * jolt * 0.2; rig.kick(jolt * 0.1); S.glitch = Math.max(S.glitch, clamp(jolt / 9)); }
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

  function simulate(dt) {
    if (S.phase === 'paused') return;
    S.time += dt; S.acc = Math.min(S.acc + dt, DT * 5);
    while (S.acc >= DT) { S.acc -= DT; step(); }
    if (S.phase === 'drive') S.clock += dt;
    rebase(); chunks.update(S.s);
    const k = S.acc / DT;
    shown.p.lerpVectors(old.p, now.p, k); shown.q.slerpQuaternions(old.q, now.q, k);

    // Night, dream and dawn all follow the distance driven.
    const want = DEBUG.dream ?? dreamAt(S.s, SIGNS);
    S.dream = damp(S.dream, want, 0.9, dt);
    for (const g of SIGNS) if (g.dream && S.prevS < g.s - 5 && S.s >= g.s - 5) { S.glitch = 1; S.slipDate = 1.7; sound.glitch(); }
    const beat = Math.floor(S.time / 9);
    if (beat !== S.beat) { S.beat = beat; if (S.dream > 0.5 && hash(beat, 8) < 0.5 && S.phase === 'drive') { S.glitch = 0.8; S.slipDate = 0.5; sound.glitch(); } }
    S.prevS = S.s;
    S.glitch = S.glitch < 0.01 ? 0 : S.glitch * Math.exp(-dt / 0.24);
    S.slipDate = Math.max(0, S.slipDate - dt);
    const dawn = smooth(2600, 10400, S.s), D = S.dream;
    halos.clear(); S.glitch = CALM ? Math.min(S.glitch, 0.35) : S.glitch;
    U.time.value = S.time % 3600; U.dream.value = D; U.glitch.value = S.glitch; U.dawn.value = dawn;
    const morning = smooth(0.45, 1, dawn), wet = S.s > SITES.river[0] - 30 && S.s < SITES.river[1] ? 40 : route.shore(S.s + 30);
    S.sea = damp(S.sea ?? 0, 1 - smooth(150, 330, wet), 0.5, dt); S.rush = damp(S.rush ?? 0, smooth(25, 105, S.flow), 0.3, dt);
    U.fogColor.value.copy(fogA).lerp(fogB, D).lerp(fogC, morning * 0.62);
    U.fogGround.value = lerp(...LOOK.fogGround, D) * (1 - 0.35 * morning) * (1 - 0.3 * (S.hush ?? 0)); U.fogBanks.value = lerp(...LOOK.fogBanks, D) * (1 - 0.3 * morning);
    U.open.value = S.sea; U.rush.value = S.rush; U.fx.value = CALM ? 0.25 : 1;
    route.at(S.s, dir); U.right.value.set(-dir.fz, dir.fx); U.ground.value = dir.y - origin.y;
    S.tube = smooth(8230, 8300, S.s); U.tube.value = S.tube; U.tubeOn.value = S.tube <= 0 || S.tube >= 1 ? 1 : hash(Math.floor(S.time * 14), 77) > 0.55 ? 1 : 0.12;
    U.sky.value.copy(skyA).lerp(skyB, smooth(0, 0.62, dawn)).lerp(skyC, smooth(0.55, 1, dawn)).lerp(fogB, D * 0.3);
    hemi.intensity = 0.09 + dawn * 0.5 + smooth(0.55, 1, dawn) * 1.3 + D * 0.08;
    lamps.update(S.s, origin, D, S.glitch, S.time);

    const post0 = Math.round(S.s / ROAD.lampGap), d = S.s + 2 - post0 * ROAD.lampGap;
    lamps.color(post0, D, lampColor).multiplyScalar(0.34 * Math.exp(-((d / 11) ** 2)) * (1 - S.glitch * 0.6));
    const fl = U.flash.value, tb = S.tube * U.tubeOn.value * 0.05, lid = 1 - 0.75 * U.film.value.x;
    U.cabin.value.setRGB(0.035 + lampColor.r + fl.r * 0.9 + tb * 0.7, 0.032 + lampColor.g + fl.g * 0.9 + tb, 0.03 + lampColor.b + fl.b * 0.9 + tb * 0.92).lerp(U.sky.value, 0.15 + dawn * 0.25 * lid);

    body.rig.position.copy(shown.p); body.rig.quaternion.copy(shown.q);
    for (const g of [body.shell, body.cabin]) g.position.y = -BODY.ride;
    body.update(van, dt, S.time, S.flow, S.s > SCRAPE[0][0] - 60 && S.s < SCRAPE.at(-1)[0] + 300);
    if (body.wiperHit) sound.wiper(body.wiperHit);
    aim(dt);
    camera.matrixWorld.extractBasis(axisX, axisY, axisZ); U.camRight.value.copy(axisX); U.camUp.value.copy(axisY);
    places.update(dt, S, camera.position, halos); ghost.update(dt, S, van, origin, halos);
    lamps.halos(S.s, origin, D, S.glitch, dawn, halos);
    if (S.phase === 'drive') task.update(dt, S, origin, halos, dream);
    events.update(dt, S, DEBUG.auto); events.glass(dt, S.s, body.wiperStart);
    halos.flush(); mist.update(S.s, origin);
    const v = van.body.linvel();
    U.wind.value.set(-v.x * S.stretch + 0.8, -8.5, -v.z * S.stretch);
    U.rain.value.addScaledVector(U.wind.value, dt);
    for (const a of 'xyz') U.rain.value[a] %= 1e4 * (a === 'y' ? 9 : 22) / 10;

    S.under = Math.max(...BRIDGES.map((b) => 1 - smooth(5, 24, Math.abs(S.s - b + 2))));
    sound.update(van, D, S.under, rig.mode === 'chase', S.phase === 'drive' || S.phase === 'done');
    dream.update(dt, S);
    post.update(D, morning * -0.25 + S.rush * 0.12);
    if (S.phase === 'drive' && S.s > FINISH) finish();
  }

  const mini = $('mini').getContext('2d'), stamp = $('stamp'), battery = $('battery'), level = $('level'), speedEl = $('speed'), gpsEl = $('gps');
  function overlay() {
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
    const b = Math.round(lerp(87, 4, p));
    if (S.battery !== b) { S.battery = b; battery.textContent = `${b}%`; level.style.width = `${b}%`; }
    if (DEBUG.on && S.frames % 15 === 0) $('debug').textContent = `${backend} ${TIER.name} dpr ${dpr.toFixed(2)} ${S.ms.toFixed(1)} ms\ndraws ${S.draws}  tris ${renderer.info.render.triangles}\ns ${S.s.toFixed(0)}  u ${S.u.toFixed(2)}  ${(S.flow * 3.6).toFixed(0)} km/h (x${S.stretch.toFixed(2)})  slip ${van.slip.toFixed(2)}\ndream ${S.dream.toFixed(2)}  chunks ${chunks.live.size} (+${chunks.built} -${chunks.freed})  rebased ${S.rebased ?? 0}`;
  }

  function setView(mode) { rig.mode = mode; rig.cut(); body.view(mode === 'bodycam'); U.lens.value = mode === 'bodycam' ? 1 : 0.62; U.lensRain.value = mode === 'bodycam' ? 0 : 0.75; aim(0); }
  function setPhase(p) { S.phase = p; document.body.dataset.phase = p; }
  function drive() {
    sound.start(); dream.start(sound);
    if (S.phase === 'done') { traffic.restart(START); spawn(START); S.clock = 0; S.dream = 0.08; task.restart(); events.restart(); body.dial('idle'); show(''); }
    if (S.s < 200) { places.depart(S.s, 74); dream.doors(); }
    setPhase('drive'); $('go').blur();
  }
  function pause() { if (S.phase === 'drive') { setPhase('paused'); sound.master?.gain.setTargetAtTime(0, sound.x.currentTime, 0.05); $('resume').focus(); } else if (S.phase === 'paused') { setPhase('drive'); document.activeElement?.blur(); } }
  function finish() { setPhase('done'); show(''); sign.draw($('final').getContext('2d'), 480, 240, task.got); $('tally').textContent = task.got.size === TASK.count ? '路牌拼好了。' : `路牌拼回 ${task.got.size} 塊，還有 ${TASK.count - task.got.size} 塊留在路上。`; setTimeout(() => $('again').focus(), 2600); }
  function mute() { sound.muted = !sound.muted; $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? '開聲音' : '關聲音'; }
  const caption = $('caption'), pick = $('pick');
  function show(text, who = '') { caption.textContent = text; caption.dataset.who = who; }
  const events = new Events(dream, show);
  const answer = () => events.answer();
  let called = '';
  const phone = () => { if (events.call === called) return; called = events.call; body.dial(called); pick.hidden = called !== 'ring'; };
  const swap = () => setView(rig.mode === 'bodycam' ? 'chase' : 'bodycam');
  const input = new Input({ KeyC: swap, KeyR: recover, KeyM: mute, KeyE: answer, Escape: pause, KeyP: pause });
  for (const [id, f] of [['go', drive], ['resume', pause], ['again', drive], ['mute', mute], ['cam', swap], ['stop', pause], ['cam2', swap], ['pick', answer]]) $(id).addEventListener('click', f);
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.phase === 'drive') pause(); });

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h);
    camera.aspect = w / h; U.aspect.value = w / h; rig.fov = 0; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  traffic.restart(START);
  // Start somewhere else on the road, for tests and for looking around.
  function jump(s, speed = 0) { spawn(s, 0, speed); S.prevS = S.s; S.dream = DEBUG.dream ?? dreamAt(S.s, SIGNS); task.skipTo(s); events.skipTo(s); }
  jump(DEBUG.start ?? START);
  setView('bodycam'); resize();

  function draw() { phone(); post.render(); S.draws = renderer.info.render.drawCalls; S.frames++; overlay(); }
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
    draws: S.draws, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, ms: +S.ms.toFixed(1), wheels: van.grounded(),
    cars: traffic.cars.map((c) => +(c.s - S.s).toFixed(0)).sort((a, b) => a - b), sign: signText(SIGNS.find((g) => g.s > S.s) ?? SIGNS.at(-1)),
  });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) simulate(1 / 60); if (render) draw(); };
  if (DEBUG.on || DEBUG.still) window.littoral = { S, van, post, sound, U, renderer, scene, chunks, camera, rig, spawn, setView, drive, route, traffic, body, lamps, road, input, places, task, events, ghost, halos, dream, jump, answer };
  if (DEBUG.on) $('debug').hidden = false;
  // One frame with every place on stage, so nothing compiles on the road.
  simulate(1 / 60); places.warm(true); task.plate.visible = task.ring.visible = ghost.g.visible = body.shell.visible = true; draw();
  places.warm(false); body.view(true); simulate(1 / 60); draw();
  if (!DEBUG.still) renderer.setAnimationLoop(frame);
  setPhase('ready');
}
