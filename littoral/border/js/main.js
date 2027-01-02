// Littoral, the crossing: from a departures hall to the sea, on foot, under
// two lines of subtitles that never agree. What you believe moves the water;
// the water decides whether there is a street. Rules in rules.js, all of them.
import * as THREE from 'three/webgpu';
import { AT, AUTO, BOAT, CALM, DEBUG, DECK, ENDS, FINDS, LANE, LOOK, PIER, POSTS, SEA, STREETS, TIER, VERSION, clamp, damp, lerp, smooth } from './config.js';
import { Halos } from '../../js/fog.js';
import { Input } from '../../js/input.js';
import { makePost } from '../../js/post.js';
import { makeSky } from '../../js/sky.js';
import { makeAggregate, makeDrops, makeNoise } from '../../js/textures.js';
import { U } from '../../js/uniforms.js';
import { E } from '../../ebb/js/air.js';
import { City } from '../../ebb/js/city.js';
import { makeRider } from '../../ebb/js/rider.js';
import { LINES, Subtitles, Tape, Worn } from './film.js';
import { Lamps } from './lamps.js';
import { cityMaterial, glassMaterial, gleamMaterial, glowMaterial, makeFog, signMaterials, wallMaterial } from './paint.js';
import { Lines } from './posts.js';
import { Crossing, afloat, berths, floorAt, ground, guide, postAt, streetAt } from './rules.js';
import { makeGround, makeSea } from './sea.js';
import { loadFonts, makeSigns, rect } from './signs.js';
import { Ears } from './sound.js';
import { backdrop, blocks, makeTown, sampan, ship } from './town.js';
import { Stroll } from './walk.js';

const $ = (id) => document.getElementById(id), SHIP = [-15, 408];

export async function boot() {
  const renderer = new THREE.WebGPURenderer({ antialias: TIER.msaa, forceWebGL: DEBUG.webgl, powerPreference: 'high-performance' });
  const [data] = await Promise.all([fetch(new URL('../../ebb/data/city.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`city.json ${r.status}`); return r.json(); }), loadFonts(), renderer.init()]);
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'; let dpr = Math.min(devicePixelRatio || 1, TIER.dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; $('view').append(renderer.domElement); renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.05, 1600); scene.background = new THREE.Color(0x020306); camera.layers.enable(1);
  const noise = makeNoise(), stone = makeAggregate(), signs = signMaterials(makeSigns()); scene.fogNode = makeFog();
  const mats = { wall: wallMaterial(noise), gleam: gleamMaterial(noise), glass: glassMaterial(noise), glow: glowMaterial(noise), dull: signs.dull, lit: signs.lit, slip: signs.dull }, city = cityMaterial(noise);
  const sky = makeSky(noise), hemi = new THREE.HemisphereLight(0x7890ac, 0x1c1a16, 0.5), moon = new THREE.DirectionalLight(0x93a9c6, 0), sea = makeSea(noise, TIER.mirror); moon.position.set(-0.5, 1, 0.55); scene.add(sky, hemi, moon, makeGround(noise, stone), sea.far, sea.near, sea.mirror.target); sea.mirror.reflector.getVirtualCamera(camera).layers.set(0);
  const mesh = (q, mat, to = scene) => { const o = new THREE.Mesh(q.build ? q.build() : q, mat); to.add(o); return o; }, lamps = new Lamps(scene), halos = new Halos(scene), lines = new Lines(scene, mats, signs);

  // Every stretch is one group of at most six meshes; those far behind rest.
  const stretch = (k, from, to) => { const g = new THREE.Group(); for (const id of ['wall', 'gleam', 'glass', 'glow', 'dull', 'lit']) if (!k[id].empty) mesh(k[id], mats[id], g); scene.add(g); lamps.add(k.lamps); return { g, from, to, solid: k.solid }; };
  const town = makeTown(), parts = [stretch(lines.kits[0], 0, 222), stretch(town[0], 0, 262), stretch(lines.kits[1], 0, 300), stretch(town[1], 120, 400), stretch(lines.kits[2], 150, 400), stretch(town[2], 190, 400)], solid = parts.flatMap((p) => p.solid); lamps.add(lines.lamps);
  const { front, plain, n: houses } = backdrop(new City(data)); mesh(front, city); const roofs = mesh(plain, mats.wall); roofs.layers.set(1); scene.add(blocks(mats.wall));
  const boat = new THREE.Group(), b = sampan(), bow = { p: [0, -99, 0], c: [1, 0.66, 0.34], i: 7, r: 12, halo: 0.55 }; mesh(b.body, mats.gleam, boat); mesh(b.glow, mats.glow, boat); scene.add(boat); lamps.add([bow]);
  const big = new THREE.Group(), s6 = ship(); mesh(s6.body, mats.gleam, big); mesh(s6.glow, mats.glow, big); big.position.set(SHIP[0], 0, SHIP[1]); scene.add(big); const six = s6.lamps.map((p) => ({ at: p, p: [0, 0, 0], c: [1, 0.62, 0.3], i: 2, r: 20, halo: 0.9 })); lamps.add(six);
  const paint = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.42 }), bike = makeRider(paint, mats.glow), park = { x: ENDS.bike[0], y: PIER.top, z: ENDS.bike[1], yaw: 0.5, slip: 0, pitch: 0, lean: 0, bump: 0, steer: 0.3, v: 0, roll: 0 }; scene.add(bike.g); bike.update(9, park, false, 0, false); lamps.add([{ p: [ENDS.bike[0] + 0.5, park.y + 1.2, ENDS.bike[1] + 1.4], c: [1, 0.8, 0.5], i: 5, r: 12, halo: 0.5 }]);

  const post = makePost(renderer, scene, camera, noise, makeDrops()), worn = new Worn(camera, renderer), film = new Subtitles(), tape = new Tape(), ears = new Ears();
  let brought = null; try { const v = sessionStorage.getItem('littoral.san'); if (v !== null && Number.isFinite(+v)) brought = +v; } catch { /* private window: start in the middle */ }
  const X = new Crossing(brought), S = { phase: 'ready', back: '', time: 0, frames: 0, ms: 16, draws: 0, tris: 0, glitch: 0, dream: 0, boat: null, near: '', act: '', called: -1, lid: 0, end: 0, light: 0.5, told: new Set(), said: '', cold: 0, depth: 0, hour: 0 }, v3 = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3(), eye = new THREE.Vector3();
  const input = new Input({ KeyE: act, Space: act, Enter: () => S.phase === 'camp' && act(), KeyM: mute, Escape: pause, KeyP: pause }), pad = { steer: 0, gas: 0, brake: 0, hand: 0 }, walker = new Stroll($('view'), input);

  const setPhase = (p) => { S.phase = p; document.body.dataset.phase = p; }, once = (k, secs) => { if (S.told.has(k)) return false; S.told.add(k); film.say(k, secs); return true; };
  function jolt(k) { S.glitch = Math.max(S.glitch, CALM ? k * 0.35 : k); ears.glitch(); }

  function begin(again = false) {
    X.restart(again ? X.run + 1 : X.run); lines.deal(X.calls); film.clear(); tape.restart(); S.told.clear(); Object.assign(S, { boat: null, near: '', act: '', called: -1, lid: 0, end: 0, cold: 0, glitch: 0 }); walker.place(0, 98.6, 0, -0.04, DECK); walker.step = 0; worn.cut();
    if (AT && !again) jump(AT);
  }
  // ?at=: start further on, as if every line before had been believed by turns.
  function jump(id) { const i = { school: 1, watch: 1, town: 2, dike: 2, shore: 3 }[id]; if (!i) return; while (X.believed.length < i) { const p = X.believed.length; X.pass(p, X.calls[p].side * ((AUTO ?? 'zez')[p] === 'e' ? -1 : 1)); tape.pass(); if (p < i - 1 || ['watch', 'dike'].includes(id)) X.took(p, afloat(p, X.want) ? 'boat' : 'walk'); } X.level = X.want; const z = { school: 134, watch: 196.5, town: 222, dike: 270.6, shore: 290 }[id]; walker.place(0, afloat(i - 1, X.level) && streetAt(z) >= 0 ? STREETS[i - 1].down[0] - 1 : z, 0, -0.04, DECK); }

  // --- what a hand can do from here ---
  function reach() {
    const i = streetAt(walker.z); if (S.boat) { const f = X.near(0, S.boat.z, true); return f ? { id: f, text: FINDS[f].act } : null; }
    const k = near(); if (k >= 0 && X.way.length === k) return { id: 'boat', text: '上船' };
    if (i === 2 && Math.hypot(walker.x - ENDS.bike[0], walker.z - ENDS.bike[1]) < 2.3) return { id: 'bike', text: '騎走它' };
    const f = i >= 0 ? X.near(walker.x, walker.z, false) : ''; return f ? { id: f, text: FINDS[f].act } : null;
  }
  // The stretch whose boat is within reach, or -1.
  function near() { const i = STREETS.findIndex((s, k) => walker.z > s.down[0] - 1.5 && k < X.believed.length && afloat(k, X.level) && Math.abs(walker.z - berths(k, X.level)[0]) < BOAT.near); return i; }
  function act() {
    if (S.phase !== 'camp' || S.lid > 0.4) return; const r = reach(); if (!r) return; if (r.id === 'boat') { aboard(near()); return; } if (r.id === 'bike') { X.took(2, 'walk'); finish(); return; }
    if (X.find(r.id)) { S.look = { at: FINDS[r.id].look, z: FINDS[r.id].at[1], t: 2.4, y: FINDS[r.id].high || r.id === 'telly' ? 0 : floorAt(...FINDS[r.id].at) ?? 0 }; film.say(r.id, 4.4, true); ears.found(r.id); S.glitch = Math.max(S.glitch, CALM ? 0.1 : 0.3); }
  }
  function aboard(i) { const [a, z] = berths(i, X.level); S.boat = { i, z: a, to: z, t: 0 }; X.took(i, 'boat'); walker.stick = null; film.say(i === 2 ? 'ship' : 'aboard', 3.8, true); ears.board(); worn.jolt(-0.5); if (i === 2) ears.horn(); }
  function ashore() { const { i, to } = S.boat; S.boat = null; if (i === 2) { finish(); return; } const z = to + 2.7; walker.place(0, z, walker.yaw, walker.pitch, floorAt(0, z) ?? DECK); ears.board(); worn.jolt(-0.6); }

  // The water, the floor and the lines, in the order a body meets them.
  function walk(dt) {
    const i = streetAt(walker.z), x0 = walker.x, z0 = walker.z, d = S.depth = X.depth(walker.x, walker.z), auto = AUTO ? pilot() : null; if (S.lid > 0) return;
    const foot = walker.move(dt, 1 / (1 + d * 0.7), solid, auto); if (auto) walker.face(dt, S.look ? target() : [auto.x * 0.6, walker.rise + 1.25, walker.z + 9], 0.7);
    if (foot) { ears.step(i < 0 ? 'deck' : i === 2 ? 'sand' : 'street', d); worn.jolt(0.16 + d * 0.1); }
    const p = X.believed.length, post = POSTS[p]; if (post && z0 < post.line && walker.z >= post.line) { const as = X.pass(p, walker.x); if (as) through(p, as); }
    if (i < 0) return; const wet = X.wade(walker.x, walker.z, dt);
    if (wet === 'wait') { walker.x = x0; walker.z = z0; walker.v.x = walker.v.z = 0; } else if (wet === 'swept') { film.say('deep', 3.4, true); ears.swept(); S.lid = 1.5; S.back0 = i; S.past = X.way.length > i; } else if (wet === 'cold' && (S.cold += dt) > 5) once('cold', 3);
    if (STREETS[i].up && walker.z > STREETS[i].up[1] + 1) X.took(i, 'walk');
  }
  function target() { const { at, z, y } = S.look; return [at[0], y + at[1], z]; }
  function pilot() {
    const r = reach(); if (r && !S.look) act(); if (S.boat) return null; const i = streetAt(walker.z); if (i === 2 && walker.z > 289) return walker.z < PIER.z[0] - 0.6 ? { x: ENDS.bike[0] - 0.9, z: PIER.z[0] } : { x: ENDS.bike[0] - 0.9, z: ENDS.bike[1] - 1.2 };
    if (i >= 0 && afloat(i, X.level) && X.way.length === i) return { x: 0, z: berths(i, X.level)[0] }; const k = X.believed.length - 1; if (k >= 0 && X.way.length === k && walker.z > STREETS[k].down[0] - 8 && afloat(k, X.want)) return { x: 0, z: Math.min(walker.z + 2, berths(k, X.level)[0] - 0.4) }; return guide(X, AUTO, walker.x, walker.z);
  }
  function through(p, as) { jolt(0.75); ears.pass(as); tape.pass(); film.hold(null); film.say(as, 3.2, true); S.next = { t: 3.4, up: as === 'en', i: p }; S.hour = 0; }

  function voyage(dt) {
    const o = S.boat, back = walker.want()[1] < -0.3 && !AUTO; o.t += dt; o.to = o.i === 2 ? ENDS.out : berths(o.i, X.level)[1]; o.v = damp(o.v ?? 0, back ? 0.5 : BOAT.speed, 0.7, dt); o.z += o.v * dt; walker.x = 0; walker.z = o.z; walker.pace = 0; walker.turn(((input.codes.has('ArrowLeft') ? 1 : 0) - (input.codes.has('ArrowRight') ? 1 : 0)) * 1.7 * dt, 0); S.depth = X.level - ground(0, o.z);
    if (AUTO) { const r = reach(); if (r && !S.look) act(); walker.face(dt, S.look ? target() : [Math.sin(o.t * 0.5) * 2.4, X.level + 1.4, o.z + 10], 0.9); } if (o.z >= o.to) ashore();
  }

  // What is said, and when. A call stays up until its line is behind you.
  function script(dt) {
    const p = postAt(walker.z), n = X.believed.length, i = streetAt(walker.z); if (S.next && (S.next.t -= dt) < 0) { film.say(S.next.up ? 'up' : 'down', 3); ears.sea(S.next.up); S.next = null; }
    if (!S.told.has('start') && S.phase === 'camp') once('start', 4.6);
    if (p === n && S.called < n && (n || S.time - S.from > 5.2)) { S.called = n; const c = X.calls[n]; if (n === 2) { once('zero', 4.4); S.hour = 1; } film.hold([c.zh, c.en]); ears.call(n, c.lamp ?? 0); }
    if (i === 0 && !S.boat && walker.z > 131) once('school', 4); const k = near(); if (k >= 0 && !S.boat && X.way.length === k) { if (!S.told.has(`boat${k}`)) { S.told.add(`boat${k}`); film.say('boat', 4); } } if (i === 2 && !S.boat && walker.z > 296) once('bike', 4.2);
  }

  function simulate(dt) {
    if (S.phase === 'paused') return; S.time += dt; input.read(pad); const live = S.phase === 'camp'; X.sea(dt);
    if (live) { if (S.boat) voyage(dt); else walk(dt); if (S.phase === 'camp') script(dt); }
    if (S.look) { if (!AUTO && S.look.t > 1.2) walker.face(dt, target(), 0.3); if ((S.look.t -= dt) < 0) S.look = null; }
    if (S.lid > 0) { S.lid -= dt; if (S.lid < 0.7 && S.back0 !== undefined) { const s = STREETS[S.back0], z = S.past ? s.up[0] + 0.8 : Math.min(s.down[0] - 0.8, berths(S.back0, X.level)[0] - 0.5); walker.place(0, z, S.past ? Math.PI : 0, -0.06, floorAt(0, z) ?? DECK); worn.cut(); S.back0 = undefined; } }
    film.update(dt); S.glitch = S.glitch < 0.01 ? 0 : S.glitch * Math.exp(-dt / 0.3);

    // A float on the swell, or a boat tied up at the stairs.
    const swell = CALM ? 0.25 : 1, lift = (x, z) => (Math.sin(S.time * 0.83 + z * 0.2) * 0.045 + Math.sin(S.time * 1.31 + x) * 0.02) * swell; let bz = -99; if (S.boat) bz = S.boat.z + 0.9; else { const k = X.believed.length - 1; if (k >= 0 && X.way.length === k && afloat(k, X.level)) bz = berths(k, X.level)[0] + 1.2; } const shown = bz > 0; boat.visible = shown; const tilt = [Math.sin(S.time * 0.71) * 0.016 * swell, Math.sin(S.time * 0.93 + 1) * 0.022 * swell];
    if (shown) { boat.position.set(0, X.level + 0.16 + lift(0, bz), bz); boat.rotation.set(-tilt[0], 0, tilt[1]); v3.set(...b.lamp).applyEuler(boat.rotation).add(boat.position); bow.p = [v3.x, v3.y, v3.z]; } else bow.p[1] = -99;
    big.visible = walker.z > 250; big.position.y = X.level - 1.2 + lift(SHIP[0], SHIP[1]) * 2; big.rotation.y = 1.15; for (const o of six) { v3.set(...o.at).applyEuler(big.rotation).add(big.position); o.p = [v3.x, v3.y, v3.z]; o.halo = big.visible ? 0.9 : 0; }
    if (S.phase === 'done') outro(dt); else if (S.boat) worn.update(dt, walker, [0, X.level + BOAT.eye + lift(0, S.boat.z), S.boat.z - 0.75], S.time, tilt); else worn.update(dt, walker, [walker.x, walker.rise + walker.eye, walker.z], S.time);
    lines.update(dt, S.boat ? 99 : walker.x, walker.z); look(dt);
    ears.update(dt, { time: S.time, glitch: S.glitch, live, sea: lerp(0.25, 1, smooth(96, 290, walker.z)) * lerp(0.7, 1.1, clamp((X.level + 1.1) / 5.5)), tube: postAt(walker.z) === 0 || Math.hypot(walker.x + 14, walker.z - 166) < 13 ? 0.9 : 0, tv: smooth(20, 5, Math.hypot(walker.x - 15, walker.z - 238)), ring: !S.boat && !X.found.includes('phone') && X.believed.length === 1 && !afloat(0, X.level) && Math.abs(walker.z - FINDS.phone.at[1]) < 26, boat: !!S.boat, under: postAt(walker.z) === 0 ? 0.6 : 0.12 });
    if (!S.boat && live) tape.update(dt, walker.z, X.level, S.glitch > 0.3); else if (live) tape.update(dt, S.boat?.z ?? walker.z, X.level, S.glitch > 0.3);
  }

  // Everything the picture is made from, once the camera is where it will be.
  function look(dt) {
    camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(ax, ay, az); U.camRight.value.copy(ax); U.camUp.value.copy(ay); eye.copy(camera.position); sky.position.copy(eye); const z = eye.z, far = smooth(200, 330, z), D = S.dream = damp(S.dream, DEBUG.dream ?? 0.12 + 0.62 * (1 - X.san / 100), 1.6, dt), dawn = lerp(0.03, 0.34, far) + (S.phase === 'done' ? 0.2 * smooth(0, 14, S.end) : 0);
    U.time.value = E.time.value = S.time % 3600; U.dream.value = D; U.dawn.value = dawn; U.glitch.value = S.glitch; U.open.value = smooth(262, 300, z); U.lens.value = 1; U.ground.value = X.level;
    for (const p of parts) p.g.visible = z > p.from && z < p.to; const over = eye.y - X.level, wet = z > 126 && (S.boat || X.level > ground(0, clamp(z + 14, 134, 330)) - 0.4 || z > 262); sea.set(X.level, TIER.mirror ? smooth(8.5, 6.5, over) * (wet ? 1 : 0) : 0); halos.clear(); const here = lamps.update(dt, eye, X.level, S.time, halos, dt > 0.5); halos.flush();
    S.light = damp(S.light, here, 0.25, dt); worn.expose(dt, here); U.flash.value.setRGB(0, 0, 0); U.cabin.value.setRGB(0.05, 0.05, 0.05); const out = smooth(124, 131, z); hemi.intensity = lerp(0.5, lerp(1.25, 1.05, far), out) + D * 0.1; moon.intensity = 0.34 * out; post.update(D * 0.6, -0.12);
  }
  // Afterwards the camera lies where it was dropped.
  function outro(dt) { S.end += dt; const a = S.end * (CALM ? 0.004 : 0.012), wide = camera.aspect > 1; if (X.end === 'sand') { camera.position.set(ENDS.bike[0] - 1.3 + a, PIER.top + 0.42, ENDS.bike[1] - 4.6); camera.up.set(0, 1, 0); camera.lookAt(v3.set(ENDS.bike[0] + (wide ? 1.5 : 0), park.y + 0.8, ENDS.bike[1] + 1)); } else { camera.position.set(-1 + a * 3, X.level + 1.25 + Math.sin(S.time * 0.8) * 0.05, ENDS.out - 2 + a * 4); camera.lookAt(v3.set(SHIP[0] + (wide ? 17 : 3), X.level + 6, SHIP[1])); } }

  // --- buttons, hours, endings ---
  function go() { ears.start(); const again = S.phase === 'done'; begin(again); S.from = S.time; walker.on = true; walker.release(); setPhase('camp'); $('go').blur(); $('again').blur(); }
  function pause() {
    if (S.phase === 'camp') { walker.release(); const san = Math.round(X.san), w = X.level - ground(0, 200); $('mind').textContent = `SAN ${san}。海在${X.level < 0 ? `海平面下 ${(-X.level).toFixed(1)}` : `海平面上 ${X.level.toFixed(1)}`} 公尺，${w > SEA.wade ? '街上走不過去。' : w > 0.1 ? '街上淹到腳。' : '街上是乾的。'}`; setPhase('paused'); if (ears.on) ears.base.master.gain.setTargetAtTime(0, ears.base.x.currentTime, 0.05); $('resume').focus(); } else if (S.phase === 'paused') { setPhase('camp'); $('resume').blur(); }
  }
  function mute() { ears.muted = !ears.muted; $('mute').setAttribute('aria-pressed', ears.muted); $('mute').textContent = ears.muted ? '開聲音' : '關聲音'; }
  function finish() {
    setPhase('done'); S.end = 0; walker.on = false; walker.release(); film.clear(); S.glitch = CALM ? 0.2 : 0.7; const sand = X.end === 'sand', san = Math.round(X.san); $('endTitle').textContent = sand ? '突堤上有一輛機車' : '海裡有一條船'; $('rows').replaceChildren(...X.rows().map((r) => { const tr = document.createElement('tr'); r.forEach((t, i) => { const c = document.createElement(i ? 'td' : 'th'); if (!i) c.scope = 'row'; c.textContent = t; tr.append(c); }); return tr; }));
    $('tally').textContent = `SAN ${san}，海在 ${X.level.toFixed(1)} 公尺。${X.found.length ? `路上停下來 ${X.found.length} 次。` : '路上沒有停下來。'}會帶到下一段。`; const a = $('onward'); a.href = sand ? '../ebb/' : '../../townplace/?region=ship'; a.textContent = sand ? '騎著它進潮間' : '換到夜船上';
    try { sessionStorage.setItem('littoral.san', String(san)); } catch { /* the next leg starts fresh */ } ears.sea(!sand); setTimeout(() => $('again').focus({ preventScroll: true }), 2600);
  }
  function overlay() { const r = S.phase === 'camp' && S.lid <= 0 ? reach() : null, t = r?.text ?? ''; if (S.act !== t) { S.act = t; $('act').hidden = !t; if (t) $('actText').textContent = t; } const lid = S.lid > 0 ? smooth(1.5, 1.1, S.lid) * smooth(0, 0.5, S.lid) : 0; if (S.shut !== lid) { S.shut = lid; $('lid').style.opacity = lid; }
    if (DEBUG.on && S.frames % 15 === 0) $('debug').textContent = `${backend} ${TIER.name} dpr ${dpr.toFixed(2)} ${S.ms.toFixed(1)} ms\ndraws ${S.draws}  tris ${S.tris}\nx ${walker.x.toFixed(1)} z ${walker.z.toFixed(1)}  san ${X.san.toFixed(0)}  sea ${X.level.toFixed(2)}\nlight ${S.light.toFixed(2)} open ${worn.open.toFixed(2)} dream ${S.dream.toFixed(2)}`; }

  for (const [id, f] of [['go', go], ['resume', pause], ['again', go], ['mute', mute], ['stop', pause], ['act', act]]) $(id).addEventListener('click', f);
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.phase === 'camp') pause(); });
  function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h); U.aspect.value = E.aspect.value = w / h; worn.size(w / h); } addEventListener('resize', resize);
  U.fx.value = CALM ? 0.25 : 1; E.calm.value = CALM ? 0 : 1; U.right.value.set(0, 1); U.fogColor.value.setHex(LOOK.fog[0]); U.astig.value = 0.12; U.lensRain.value = 0;

  function draw() { post.render(); S.draws = renderer.info.render.drawCalls; S.tris = renderer.info.render.triangles; S.frames++; overlay(); }
  const timer = new THREE.Timer(); timer.connect(document); let slow = 0;
  function frame() { timer.update(); const dt = Math.min(timer.getDelta(), 0.1); S.ms = damp(S.ms, dt * 1000, 0.5, dt); slow = S.ms > 23 ? slow + dt : 0; if (slow > 1.5 && dpr > 0.6) { dpr = Math.max(0.6, dpr * 0.84); slow = 0; resize(); } simulate(dt); draw(); }

  // Test hooks, as on the other legs.
  window.render_game_to_text = () => JSON.stringify({ version: VERSION, backend, tier: TIER.name, phase: S.phase, axes: 'x metres to the left, z metres towards the sea, y up', x: +walker.x.toFixed(2), z: +walker.z.toFixed(2), yaw: +walker.yaw.toFixed(2), eye: eye.toArray().map((v) => +v.toFixed(2)), post: postAt(walker.z), street: streetAt(walker.z), run: X.run, calls: X.calls, san: +X.san.toFixed(1), sea: +X.level.toFixed(2), want: +X.want.toFixed(2), depth: +S.depth.toFixed(2), boat: S.boat && { to: +S.boat.to.toFixed(1), street: S.boat.i }, near: reach()?.id ?? '', believed: X.believed, way: X.way, found: X.found, swept: X.swept, end: S.phase === 'done' ? X.end : '', zh: $('zh').textContent, en: $('en').textContent, tape: $('stamp').textContent, seaText: $('sea').textContent, light: +S.light.toFixed(2), open: +worn.open.toFixed(2), halos: halos.n, houses, draws: S.draws, tris: S.tris, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, ms: +S.ms.toFixed(1) });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) simulate(1 / 60); if (render) draw(); };
  if (DEBUG.on || DEBUG.still) window.littoral = { S, X, U, E, renderer, scene, camera, walker, worn, lamps, lines, sea, film, tape, ears, parts, go, act, finish, jump, begin, LINES, LANE, rect };
  if (DEBUG.on) $('debug').hidden = false;

  // One frame with everything on stage, so nothing compiles on the way.
  begin(); resize(); simulate(1 / 60); const rest = []; scene.traverse((o) => { if (o.isMesh) { rest.push([o, o.frustumCulled]); o.frustumCulled = false; } }); for (const p of parts) p.g.visible = true; boat.visible = big.visible = true; sea.set(X.level, 1); draw(); for (const [o, v] of rest) o.frustumCulled = v; simulate(1); draw();
  if (!DEBUG.still) renderer.setAnimationLoop(frame); setPhase('ready');
}
