// Littoral, the street of shades: the picture, the camera and the clock of the
// fight in rules.js. It is a leg like the others, on whatever stage it is
// given, so that ../../trip/ can put it on later; for now it has its own page.
import * as THREE from 'three/webgpu';
import { Halos } from '../../js/fog.js';
import { CALM, DEBUG, LOOK as LOOK0, TIER, clamp, damp, hash, lerp, smooth } from '../../js/config.js';
import { makePost } from '../../js/post.js';
import { clear } from '../../js/stage.js';
import { Mesher, bar, loft } from '../../js/geo.js';
import { makeAggregate, makeDrops, makeNoise } from '../../js/textures.js';
import { U } from '../../js/uniforms.js';
import { E } from '../../ebb/js/air.js';
import { Subtitles, seaText } from '../../border/js/film.js';
import { Lamps } from '../../border/js/lamps.js';
import { glassMaterial, gleamMaterial, glowMaterial, makeFog, signMaterials, wallMaterial } from '../../border/js/paint.js';
import { makeGround } from '../../border/js/sea.js';
import { loadFonts, makeSigns } from '../../border/js/signs.js';
import { makeTown } from '../../border/js/town.js';
import { makePerson } from '../../trip/person.js';
import { bot } from './bot.js';
import { ARRIVE, KIND, KINDS, LEAVE, MIND, SKILLS, STREET, VERSION, VIEW, WAVES, YOU } from './config.js';
import { Figures } from './figures.js';
import { Hands } from './hands.js';
import { SAID, WAVE, sheet } from './lines.js';
import { Boxes, Lights, Marks, makeStrokes } from './marks.js';
import { Fight, MODE, ground } from './rules.js';
import { Ears } from './sound.js';
import { cutaway, makeTide } from './tide.js';
import { Street } from './weather.js';

const LOOK = { ...LOOK0, barrel: [0.04, 0.08], aberration: [0.002, 0.009], grain: [0.06, 0.09], bloomThreshold: 0.8, bloomStrength: [0.24, 0.42], wave: [0.6, 0.006], fog: [0x0b1318, 0x15172a], shadowTint: [0x0c2a2c, 0x1c1a34] };
const q0 = new URLSearchParams(location.search), num = (k, d) => (q0.has(k) && Number.isFinite(+q0.get(k)) ? +q0.get(k) : d);

// An umbrella, shut and open. The hand is at the origin and it points down.
function umbrella(mat) {
  const shut = new Mesher(), open = new Mesher(), C = [0.1, 0.2, 0.3], R = [0.95, 0.55, 0.14]; loft(shut, [[0, 0.1, 0, 0.02, 0.02], [0, 0, 0, 0.028, 0.028], [0, -0.2, 0, 0.04, 0.04], [0, -0.3, 0, 0.075, 0.075], [0, -1, 0, 0.04, 0.04], [0, -1.14, 0, 0.012, 0.012]], (i) => (i < 2 ? [0.5, 0.3, 0.16] : i === 3 ? R : C), 10, 'y');
  const N = 10, r = [[0.02, -1.12], [0.6, -1.02], [1.05, -0.78], [1.22, -0.56]], P = (i, k) => [Math.cos(k / N * 6.2832) * r[i][0], r[i][1], Math.sin(k / N * 6.2832) * r[i][0]]; for (let i = 0; i < 3; i++) for (let k = 0; k < N; k++) { const c = i === 2 ? R : k % 2 ? C : [0.14, 0.27, 0.38]; open.quad(P(i, k), P(i, k + 1), P(i + 1, k + 1), P(i + 1, k), c, [0, 0]); open.quad(P(i, k + 1), P(i, k), P(i + 1, k), P(i + 1, k + 1), c, [0, 0]); } bar(open, [0, 0.1, 0], [0, -1.14, 0], 0.035, [0.5, 0.3, 0.16]); open.t.fill(0);
  const g = new THREE.Group(), a = new THREE.Mesh(shut.build(), mat), b = new THREE.Mesh(open.build(), mat); g.add(a, b); return { g, a, b };
}

// From up here the wires would run straight across whoever is fighting.
function unwire(m) { const at = (i, k) => (m.p[m.i[i] * 3 + k] + m.p[m.i[i + 1] * 3 + k] + m.p[m.i[i + 2] * 3 + k]) / 3, keep = []; for (let i = 0; i < m.i.length; i += 3) if (!(Math.abs(at(i, 0)) < 9.6 && at(i, 1) > 7.4)) keep.push(m.i[i], m.i[i + 1], m.i[i + 2]); m.i = keep; }

// stage: ../../js/stage.js. ui: phase, say, set, text, style, done.
export async function mount(stage, ui, { san = null, context = null } = {}) {
  const { renderer, el } = stage, off = new AbortController(); await loadFonts(); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.5, 400); scene.background = new THREE.Color(0x03060a); camera.layers.enable(1);
  const noise = stage.keep('noise', makeNoise), stone = stage.keep('stone', makeAggregate), signs = signMaterials(stage.keep('signs', makeSigns)); scene.fogNode = makeFog();
  const mats = { wall: wallMaterial(noise), gleam: gleamMaterial(noise), glass: glassMaterial(noise), glow: glowMaterial(noise), dull: signs.dull, lit: signs.lit }, hemi = new THREE.HemisphereLight(0x7fa6da, 0x241f2a, 1.25), moon = new THREE.DirectionalLight(0x9dbdea, 1.05), sea = makeTide(noise), hole = cutaway([mats.wall, mats.gleam, mats.glass, mats.glow, signs.dull, signs.lit], noise); moon.position.set(-0.5, 1, -0.35); scene.add(hemi, moon, makeGround(noise, stone), sea.o);
  const lamps = new Lamps(scene), halos = new Halos(scene), street = makeTown()[0], town = new THREE.Group(); unwire(street.wall); for (const id of ['wall', 'gleam', 'glass', 'glow', 'dull', 'lit']) if (!street[id].empty) town.add(new THREE.Mesh(street[id].build(), mats[id])); scene.add(town); for (const o of street.lamps) o.halo = (o.halo ?? 0) * 0.15; lamps.add(street.lamps);         // from up here a halo looks like something to pick up
  const coat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55 }), you = makePerson(coat), brolly = umbrella(coat), own = new THREE.PointLight(0xffbf78, 30, 12, 1.6), flash = new THREE.PointLight(0xffffff, 0, 12, 1.6); you.hand[1].add(brolly.g); scene.add(you.g, own, flash);
  const figures = new Figures(scene, noise), marks = new Marks(scene, 48), strokes = makeStrokes(scene, noise), lights = new Lights(scene, TIER.name === 'lite' ? 160 : 320), boxes = new Boxes(scene, coat), night = new Street(scene, noise);
  const post = makePost(renderer, scene, camera, noise, stage.keep('drops', makeDrops), LOOK), film = new Subtitles(ui), ears = new Ears(context), input = { mx: 0, mz: 0, ax: 0, az: 0, swing: false, open: false, beam: false, roll: false };
  const S = { phase: 'ready', time: 0, shake: 0, hurt: 0, flash: 0, x: 0, z: 141, lx: 0, lz: 0, fade: 1, wide: true, said: new Set(), rolled: 0, walked: 0, done: 0, runs: 0, heavy: 0 }, v = new THREE.Vector3(), d3 = new THREE.Vector3(), look = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
  let F = null; const setPhase = (p) => { S.phase = p; ui.phase(p); }, once = (k, secs, soon = false) => { if (S.said.has(k)) return; S.said.add(k); film.say(SAID[k], secs, soon); };
  const hands = new Hands(el, { Escape: pause, KeyP: pause, KeyM: () => ui.ask('mute'), Enter: () => 0 }, off.signal), stand = (x, z) => ground(x, z), surf = (x, z) => Math.max(ground(x, z), F.level);

  function begin() { F = new Fight({ seed: (ui.run ?? 0) + S.runs * 31 + num('seed', 1), san: num('san', san === null ? MIND.start : clamp(san, 35, MIND.start + 10)), wave: clamp(num('wave', 1) - 1, 0, WAVES.length - 1) }); film.clear(); S.said.clear(); lights.s.clear(); boxes.p.clear(); night.clear(); Object.assign(S, { shake: 0, hurt: 0, flash: 0, x: F.you.x, z: F.you.z, lx: 0, lz: 0, done: 0, walked: 0, punch: 0, hush: 0 }); }
  // From a point on the screen to one on the street.
  function world([x, y]) { v.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(camera); d3.copy(v).sub(camera.position); if (d3.y > -0.01) return null; const k = (stand(F.you.x, F.you.z) + 0.7 - camera.position.y) / d3.y; return [camera.position.x + d3.x * k, camera.position.z + d3.z * k]; }

  // What the rules say has happened, for the eye and the ear.
  function heard(e) {
    const far = e.x === undefined ? 0 : Math.hypot(e.x - F.you.x, e.z - F.you.z); ears.play(e, far); const y = e.x === undefined ? 0 : stand(e.x, e.z);
    if (e.k === 'gone') night.send(e.x, y, e.z); if (e.k === 'hit' && e.hard) S.punch = 1; if (e.k === 'open') S.hush = 1;
    if (e.k === 'hit') { lights.spray(e.x, y + 0.9, e.z, e.dx, e.dz, e.hard ? 9 : 5); S.shake = Math.max(S.shake, e.hard ? 0.34 : 0.16); S.flash = Math.max(S.flash, e.hard ? 1 : 0.5); flash.position.set(e.x, y + 1.6, e.z); flash.color.setRGB(1, 0.8, 0.5); }
    if (e.k === 'gone') lights.free(e.x, y, e.z, e.kind === 3 ? 90 : 16, e.kind === 3 ? 2.4 : 1.8, e.kind === 3 ? 2.4 : 0.4); if (e.k === 'gone' && e.kind === 3) { S.shake = 1; S.flash = 2; }
    if (e.k === 'box') boxes.smash(e.x, y, e.z, e.vx, e.vz, e.box); if (e.k === 'slam') { S.shake = Math.max(S.shake, 0.5 / (1 + far * 0.1)); lights.spray(e.x, y, e.z, 0, 1, 7); lights.spray(e.x, y, e.z, 0, -1, 7); } if (e.k === 'drop') lights.splash(e.x, surf(e.x, e.z) + 0.1, e.z, 9);
    if (e.k === 'touch') { S.shake = Math.max(S.shake, 0.8); S.hurt = 1; once('touch', 4, true); } if (e.k === 'open') { S.shake = Math.max(S.shake, 0.3); flash.position.set(e.x, y + 1.5, e.z); S.flash = 1.4; flash.color.setRGB(1, 0.72, 0.3); } if (e.k === 'roll' && F.you.depth > 0.03) lights.splash(e.x, F.level, e.z, 8);
    if (e.k === 'arrive' && e.kind) once(KINDS[e.kind], 4.4, true); if (e.k === 'door') once('door', 3); if (e.k === 'piece') once('piece', 3.6); if (e.k === 'breath') film.say(SAID.breath[e.wave], 2.8); if (e.k === 'over') { film.say(SAID[e.how], 4, true); S.done = e.how === 'sea' ? 2.6 : 3.4; hands.live = false; }
  }

  function simulate(dt) {
    if (S.phase === 'paused') return; S.time += dt; const live = S.phase === 'fight', y = F.you;
    if (live && !F.over) { hands.read(input, VIEW.yaw, world, y); if (DEBUG.auto) Object.assign(input, bot(F)); else if (!input.aimed && input.swing) { let d0 = 7; for (let i = 0; i < F.shades.n; i++) if (F.solid(i)) { const dx = F.shades.x[i] - y.x, dz = F.shades.z[i] - y.z, d = Math.hypot(dx, dz); if (d < d0) { d0 = d; input.ax = dx; input.az = dz; } } } } else Object.assign(input, { mx: 0, mz: 0, ax: 0, az: 0, swing: false, open: false, beam: false, roll: false });
    if (live) for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 60) { for (const e of F.update(Math.min(left, 1 / 60), input)) heard(e); input.open = input.beam = input.roll = false; }
    if (live) { if (F.time > 0.4) once('start', 4.2); if (F.wave === 0 && F.shades.n) once('how', 4.4); if (F.over && (S.done -= dt) <= 0) { const end = sheet(F); film.clear(); ui.done({ san: F.san, end, how: F.over, tally: F.tally }); S.phase = 'done'; } }
    film.update(dt); body(dt); picture(dt); ears.update(dt, { live: live, time: S.time, sea: 0.35 + 0.5 * clamp((F.level + 1) / 4) });
  }

  // The one in yellow: what the arm does, and everything that comes out of it.
  function body(dt) {
    const y = F.you, held = F.stop > 0, h = stand(y.x, y.z); let yaw = y.yaw, busy = [-0.28, 0.06], tilt = -0.9, lean = null; const c = YOU.chain[y.link], { swing, ring, torch } = strokes; swing.o.visible = ring.o.visible = torch.o.visible = false; let opened = false;
    if (y.act === 'swing') { const side = y.link === 1 ? -1 : 1, k = smooth(c.wind * 0.6, c.wind + c.live, y.t), turn = y.link === 2 ? 2.6 : 1.25; yaw += side * (y.t < c.wind ? turn * smooth(0, c.wind, y.t) : lerp(turn, -turn, k)) * (y.t > c.wind + c.live ? 1 - smooth(c.wind + c.live, c.wind + c.live + c.rest, y.t) : 1); busy = [-1.5, 0.1]; tilt = 0; lean = 0.24; const p = clamp((y.t - c.wind) / (c.live + 0.13)); if (y.t > c.wind && p < 1) { swing.o.visible = true; swing.o.position.set(y.x, h + 0.95, y.z); swing.o.rotation.y = y.yaw; swing.k.value = p; swing.half.value = c.half + 0.15; swing.dir.value = -side; swing.reach.value = c.reach + 0.15; swing.hard.value = y.link === 2 ? 1 : 0; } }
    if (y.act === 'open') { busy = [-1.55, 0]; tilt = 0; opened = true; lean = 0.1; } const s = SKILLS.open, since = s.cool - y.open - s.at; if (y.open > 0 && since > 0 && since < 0.45 && !held) S.ring = since; if (y.open > 0 && since > 0 && since < 0.45) { ring.o.visible = true; ring.o.position.set(y.x, h + 0.5, y.z); ring.k.value = since / 0.45; ring.reach.value = s.reach; }
    if (y.act === 'beam') { const b = SKILLS.beam, k = smooth(0, b.wind, y.t) * smooth(b.wind + b.time, b.wind + b.time - 0.12, y.t); busy = [-1.5, 0]; tilt = -1.9; torch.o.visible = true; torch.o.position.set(y.x + Math.sin(y.yaw) * 0.5, h + 1.05, y.z + Math.cos(y.yaw) * 0.5); torch.o.rotation.y = y.yaw; torch.o.scale.set(b.half * 3.4, 1, b.reach); torch.on.value = k; flash.position.set(y.x + Math.sin(y.yaw) * 5, h + 1.7, y.z + Math.cos(y.yaw) * 5); flash.color.setRGB(1, 0.9, 0.66); S.flash = Math.max(S.flash, k * 1.5); }
    if (y.act === 'roll') { const k = y.t / YOU.roll.time; lean = Math.sin(k * Math.PI) * 1.05; } you.yaw = yaw; you.update(held ? 0 : dt, { x: y.x, y: h, z: y.z, yaw }, held || y.act === 'roll' ? 0 : y.pace, busy); if (lean !== null) you.lean.rotation.x = lean; if (y.act === 'roll') you.g.position.y = h - 0.3 * Math.sin(y.t / YOU.roll.time * Math.PI); brolly.g.rotation.x = tilt; brolly.a.visible = !opened; brolly.b.visible = opened; if (opened) { const k = smooth(0, s.at, y.t); brolly.b.scale.set(k, 1, k); }
    S.walked += held ? 0 : y.pace * dt; if (S.walked > 1.35) { S.walked = 0; ears.step(y.depth); if (y.depth > 0.03) lights.splash(y.x, F.level, y.z, 3); } own.position.set(y.x, h + 2.4, y.z); own.intensity = 30;
  }

  // Everything that is looked at, once the rules have moved it.
  function picture(dt) {
    const y = F.you, still = F.stop > 0 ? 0 : dt; U.time.value = E.time.value = S.time % 3600; sea.set(F.level);
    // The camera: ahead of you, towards where you point, never into a house.
    const lx = clamp(input.ax / 7, -1, 1) * VIEW.lead * (input.aimed ? 1 : 0), lz = clamp(input.az / 7, -1, 1) * VIEW.lead * (input.aimed ? 1 : 0); S.lx = damp(S.lx, lx, 0.35, dt); S.lz = damp(S.lz, lz, 0.35, dt); S.x = damp(S.x, clamp(y.x, -6, 6) + S.lx, VIEW.lag, dt); S.z = damp(S.z, clamp(y.z, 137.5, 181) + S.lz, VIEW.lag, dt);
    S.punch = Math.max(0, S.punch - dt * 4); S.hush = Math.max(0, S.hush - dt / 1.1); S.shake = Math.max(0, S.shake - dt * 3.2); S.hurt = Math.max(0, S.hurt - dt / 0.5); S.flash = Math.max(0, S.flash - dt * 6); flash.intensity = S.flash * 34; const k = CALM ? 0 : S.shake * S.shake * VIEW.shake, n = (i) => (hash(Math.floor(S.time * 48), i) - 0.5) * 2 * k, away = VIEW.away * (S.wide ? 1 : 1.06) * (1 - (CALM ? 0 : 0.045 * S.punch * S.punch)), c = Math.cos(VIEW.pitch), base = stand(0, S.z);
    look.set(S.x + n(1), base + 0.8 + n(2), S.z + n(3)); camera.position.set(look.x - Math.sin(VIEW.yaw) * c * away, look.y + Math.sin(VIEW.pitch) * away, look.z - Math.cos(VIEW.yaw) * c * away); camera.lookAt(look); hole.value.set(y.x, stand(y.x, y.z) + 0.9, y.z); camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(ax, ay, az); U.camRight.value.copy(ax); U.camUp.value.copy(ay);
    figures.show(F.shades, (i) => Math.max(stand(F.shades.x[i], F.shades.z[i]), F.level - 0.3), { modes: MODE, arrive: ARRIVE, leave: LEAVE }); marks.show(F.marks, surf); lights.update(still, F.bits, surf, S.time); boxes.step(still, F.boxes, stand, F.level);
    const tired = 1 - clamp((F.san - 15) / 50), D = 0.06 + 0.3 * tired; U.dream.value = damp(U.dream.value, D, 0.8, dt); U.glitch.value = (CALM ? 0.12 : 0.42) * S.hurt * S.hurt; halos.clear(); look.set(S.x, base + 2, S.z + 4); lamps.update(dt, look, F.level, S.time, halos, dt > 0.5); halos.flush(); night.update(still, look, F.level, smooth(0, 0.6, S.hush), (n) => ears.lamp(n)); post.update(D * 0.5); renderer.toneMappingExposure = 1.25;
  }

  // --- buttons and numbers ---
  function start() { ears.start(); begin(); setPhase('fight'); hands.live = true; hands.release(); }
  function pause() { if (S.phase === 'fight') { if (F.over) return; hands.release(); hands.live = false; setPhase('paused'); if (ears.on) ears.base.master.gain.setTargetAtTime(0, ears.base.x.currentTime, 0.05); } else if (S.phase === 'paused') { hands.live = true; setPhase('fight'); } }
  const cover = (id, left, all) => { ui.style(`cover-${id}`, 'transform', `scaleY(${clamp(left / all).toFixed(3)})`); ui.text(`left-${id}`, left > 0.05 && all > 1 ? (left < 1 ? left.toFixed(1) : String(Math.ceil(left))) : ''); };
  function overlay() {
    const y = F.you, left = Math.max(0, F.dry - STREET.z[0]), all = STREET.z[1] - STREET.z[0]; ui.text('mind', `SAN ${String(Math.round(F.san)).padStart(3, '0')}`); ui.text('sea', seaText(F.level)); ui.style('dry', 'transform', `scaleX(${clamp(left / all).toFixed(3)})`); ui.style('ford', 'transform', `scaleX(${clamp((F.edge - STREET.z[0]) / all).toFixed(3)})`); ui.text('dryText', left < 1 ? '沒有乾的路了' : `乾的路 ${Math.round(left)} 公尺`);
    cover('open', y.open, SKILLS.open.cool); cover('beam', y.beam, SKILLS.beam.cool); cover('roll', Math.max(0, y.rollCool), YOU.roll.cool + YOU.roll.time); ui.text('run', F.run > 2 ? `連 ${F.run}` : ''); ui.style('run', 'opacity', clamp(F.runT / 0.6).toFixed(2)); ui.set({ wave: F.wave < 0 ? '' : WAVE[F.wave], left: F.wave < 0 ? 0 : F.left, low: F.san < 30 });
    if (DEBUG.on && stage.frames % 15 === 0) ui.text('debug', `${stage.backend} ${TIER.name} dpr ${stage.dpr.toFixed(2)} ${stage.ms.toFixed(1)} ms\ndraws ${stage.draws}  tris ${stage.tris}\nshades ${F.shades.n}  marks ${F.marks.n}  lights ${lights.s.n}`);
  }
  function resize(w, h) { const a = w / h; S.wide = a > 1; U.aspect.value = E.aspect.value = a; camera.aspect = a; camera.fov = S.wide ? VIEW.fov : VIEW.fovTall; camera.updateProjectionMatrix(); }
  U.fx.value = CALM ? 0.2 : 0.7; E.calm.value = CALM ? 0 : 1; U.fogColor.value.setHex(LOOK.fog[0]); U.lens.value = 0.3; U.astig.value = 0; U.dawn.value = 0.1; U.lensRain.value = U.rush.value = U.parked.value = U.tube.value = U.open.value = 0; U.film.value.set(0, 0, 0); E.white.value = E.dusk.value = 0;
  function draw() { post.render(); overlay(); }
  const text = () => ({ version: VERSION, phase: S.phase, axes: 'x metres to the left, z metres towards the sea, y up', you: { x: +F.you.x.toFixed(2), z: +F.you.z.toFixed(2), yaw: +F.you.yaw.toFixed(2), act: F.you.act, depth: +F.you.depth.toFixed(2), open: +F.you.open.toFixed(1), beam: +F.you.beam.toFixed(1) }, san: +F.san.toFixed(1), sea: +F.level.toFixed(2), edge: F.edge, wave: F.wave, left: F.left, run: F.run, shades: Array.from({ length: F.shades.n }, (_, i) => [KINDS[F.shades.kind[i]], +F.shades.x[i].toFixed(1), +F.shades.z[i].toFixed(1), F.shades.mode[i], Math.round(F.shades.life[i])]), marks: F.marks.n, bits: F.bits.n, boxes: F.boxes.n, over: F.over, tally: F.tally });
  function dispose() { off.abort(); ears.stop(); post.dispose(); clear(scene); }

  // One frame with everything on stage, so nothing compiles on the way.
  begin(); resize(innerWidth, innerHeight); KINDS.forEach((k, i) => F.shades.add({ x: i * 2 - 3, z: 146, kind: i, life: 1, mode: MODE.walk, seed: 0.3 })); F.marks.add({ x: 0, z: 150, half: 2, t: 1, total: 2 }); body(1 / 60); picture(1 / 60); for (const s of Object.values(strokes)) s.o.visible = true; brolly.b.visible = true; lights.add({ x: 0, y: 4, z: 145 }); draw(); begin(); body(1 / 60); picture(1); draw(); setPhase('ready');
  return { id: 'shade', tick: simulate, draw, resize, start, pause, text, dispose, act() {}, press: (id) => hands.press(id), lift: (id) => hands.lift(id), mute: (m) => { ears.muted = m; }, get live() { return S.phase === 'fight'; }, get san() { return F.san; }, debug: { S, U, E, KIND, scene, camera, hands, input, figures, marks, lights, boxes, strokes, lamps, you, post, hemi, moon, own, begin, get F() { return F; } } };
}
