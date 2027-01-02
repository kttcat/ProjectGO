// 潮間 (Ebb) V0.1, a page of Littoral. Ride down into a city the sea has let go of for a
// few minutes, bring two things at a time back up to the broken flyover, and
// sit down before the water does.
//
// mount() is the whole of it, on any stage (../../js/stage.js), talking through
// `ui`. boot() is its own page; ../../trip/ mounts the same thing after the
// crossing and hands in what came along.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { CALM, TIER, clamp, damp, lerp, smooth } from '../../js/config.js';
import { Mesher } from '../../js/geo.js';
import { Input } from '../../js/input.js';
import { clear, makeStage } from '../../js/stage.js';
import { both } from '../../trip/lines.js';
import { Models, propFile, standIn } from '../../js/models.js';
import { makeAggregate, makeNoise } from '../../js/textures.js';
import { Walker } from '../../js/walker.js';
import { E, SUN, makeFog, makeSky } from './air.js';
import { Bike, Hands } from './bike.js';
import { furnish, into, makeLand, raise } from './build.js';
import { Cranes } from './cranes.js';
import { City, beside, homeward, outward } from './city.js';
import { BOOTH, DEBUG, DECK, DOOR, DOORS, FOOT, ITEMS, RACK, TIDE, VERSION, ground, onDeck } from './config.js';
import { Guide, LEARNT, OPENING } from './guide.js';
import plan from './plan.js';
import { clothMaterial, glowMaterial, groundMaterial, leafMaterial, plainMaterial, steelMaterial, toyMaterial, wallMaterial } from './paint.js';
import { makePost } from './post.js';
import { makeRider } from './rider.js';
import { Day, IDS } from './rules.js';
import { FIRE, PARK, campKit, furnishSites, parcel, string } from './sites.js';
import { Sound } from './sound.js';
import { Balloons, Spray, grow, makeGlows, makePlanes, makeSea } from './world.js';

const $ = (id) => document.getElementById(id), LITE = TIER.name === 'lite', PI = Math.PI, store = { get() { try { const v = sessionStorage.getItem('littoral.san'); return v === null || !Number.isFinite(+v) ? undefined : clamp(+v, 0, 100); } catch { return undefined; } }, set(v) { try { sessionStorage.setItem('littoral.san', v); } catch { /* private window */ } } };

// On foot, in a city instead of on a quay.
class Stroll extends Walker {
  place(x, z, yaw, pitch = -0.04) { super.place(x, z, yaw, pitch); this.eye = FOOT.eye; this.y = this.ground ?? 0; }
  face(dt, [x, y, z], tau) { const dx = x - this.x, dz = z - this.z, d = Math.atan2(dx, dz) - this.yaw; this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt / tau)); this.pitch = damp(this.pitch, Math.atan2(y - this.y - this.eye, Math.hypot(dx, dz)), tau, dt); }
  go(dt, city, level, auto) {
    const k = this.input.codes; this.turn(((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * 1.8 * dt, 0); const [r, f] = this.want(), s = Math.sin(this.yaw), c = Math.cos(this.yaw); let wx = -c * r + s * f, wz = s * r + c * f;
    if (auto) { const dx = auto[0] - this.x, dz = auto[1] - this.z, d = Math.hypot(dx, dz) || 1; wx = dx / d; wz = dz / d; }
    const deck = onDeck(this.x, this.z, this.y), depth = Math.max(0, level - this.y), v = FOOT.walk * (1 - 0.6 * smooth(0.1, 0.9, depth)); this.v.x = damp(this.v.x, wx * v, 0.1, dt); this.v.z = damp(this.v.z, wz * v, 0.1, dt); const p = { x: this.x + this.v.x * dt, z: this.z + this.v.z * dt }, x0 = this.x, z0 = this.z; city.push(p, FOOT.radius, deck, true); this.x = p.x; this.z = p.z;
    const go = Math.hypot(this.x - x0, this.z - z0), was = Math.floor(this.step / PI); this.step += go * 3.9; this.foot = Math.floor(this.step / PI) !== was; this.y = damp(this.y, city.under(this.x, this.z, this.y + 0.3), 0.07, dt); this.pace = go / Math.max(dt, 1e-4); this.bob = CALM ? 0 : Math.sin(this.step) * 0.022 * clamp(this.pace / 3); this.depth = depth;
  }
}

// ui: phase, say, set, text, done, ask. mem: where SAN is kept between days.
// trip: { tie, hello, from: [x, z, yaw], late: s, ruin(city), deep(world) }, all of it
// optional: what the night before has left in these streets, and what comes in
// with the water (`low`: ../../trip/below.js).
export async function mount(stage, ui, { mem = store, context = null, trip = null } = {}) {
  const { renderer, el } = stage, off = new AbortController(), data = await plan();
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.12, 2200), noise = stage.keep('noise', makeNoise), stone = stage.keep('stone', makeAggregate), right = uniform(new THREE.Vector3(1, 0, 0)), up = uniform(new THREE.Vector3(0, 1, 0)); camera.layers.enable(1); scene.background = new THREE.Color(0xe9d5d6); scene.fogNode = makeFog(); E.mark.value = TIDE.mark; E.calm.value = CALM ? 0 : 1; E.soft.value = CALM ? 0.25 : 0.55;

  const sun = new THREE.DirectionalLight(0xffeacb, 3.5), hemi = new THREE.HemisphereLight(0xcfdcf6, 0xe2bda9, 2.1), dayC = [new THREE.Color(0xffeacb), new THREE.Color(0xff9c86)], skyC = [new THREE.Color(0xcfdcf6), new THREE.Color(0x7d78b8)], lowC = [new THREE.Color(0xe2bda9), new THREE.Color(0x7a5a78)]; sun.position.copy(SUN).multiplyScalar(720); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -350, right: 350, top: 300, bottom: -250, near: 260, far: 1150 }); sun.shadow.mapSize.setScalar(LITE ? 2048 : 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.25; sun.shadow.autoUpdate = false; scene.add(sun, sun.target, hemi);

  // The city.
  const city = new City(trip?.plan ? trip.plan(data) : data), ruin = trip?.ruin?.(city), field = city.field(LITE ? 768 : 1024, 340), walls = wallMaterial(noise), plain = plainMaterial(noise), toy = toyMaterial(), glow = glowMaterial(), cloth = clothMaterial(), add = (geo, mat, { cast = true, get = true, layer = 0, to = scene } = {}) => { const o = new THREE.Mesh(geo.build?.() ?? geo, mat); o.castShadow = cast; o.receiveShadow = get; o.layers.set(layer); to.add(o); return o; };
  scene.add(makeSky(noise)); add(makeLand(), groundMaterial(noise, stone, field), { cast: false, layer: 1 }); const H = raise(city, LITE); for (const p of H.parts) { add(p.front, walls); add(p.plain, plain); } if (!H.cloth.empty) add(H.cloth, cloth);
  const rooms = furnishSites(city, noise), fit = furnish(city, field); add(rooms.m, plain); add(rooms.g, glow, { cast: false, get: false }); add(rooms.cloth, cloth); scene.add(rooms.extra); add(fit.m, plain); add(fit.glow, glow, { cast: false, get: false }); const green = glowMaterial(E.green.mul(0.75).add(0.25)); add(fit.green, green, { cast: false, get: false });
  for (const o of grow(city, field, leafMaterial(noise), LITE)) scene.add(o); const sea = makeSea(noise, LITE ? 0 : 0.5); scene.add(sea.far); if (sea.near) scene.add(sea.near, sea.mirror.target); const planes = makePlanes(toy); scene.add(planes.o);
  ruin?.build({ add, plain, glow, toy, scene, noise, signs: () => stage.keep('signs', ruin.signs) });
  const low = trip?.deep?.({ city, field, scene, noise, toy, cut: [walls, plain, cloth] }) ?? null;
  const swings = rooms.swings.map(({ p, t }) => { const g = new THREE.Group(), q = new Mesher(); for (const s of [1, -1]) q.quad([s * 0.25, -1.95, 0.01], [s * 0.25 + 0.025, -1.95, 0.01], [s * 0.25 + 0.025, 0, 0.01], [s * 0.25, 0, 0.01], [0.5, 0.52, 0.55]); q.box([0, -1.97, 0], [0.29, 0, 0], [0, 0.025, 0], [0, 0, 0.11], [0.3, 0.55, 0.8]); g.position.set(...p); g.rotation.y = t; add(q, toy, { cast: false, to: g }); scene.add(g); return g; });

  // What can be taken: one thing in the room, one on the rack, one at the camp.
  const kit = campKit(noise), site = {}, rack = {}, home = {}, pulse = glowMaterial(E.camp.mul(1)), flame = glowMaterial(E.fire.mul(0.25).add(0.75)), group = (...list) => { const g = new THREE.Group(); for (const [m, mat, o] of list) if (!m.empty) add(m, mat, { to: g, cast: false, ...o }); scene.add(g); return g; }; group([kit.base, plain, { cast: true }]);
  for (const id of IDS) {
    const p = parcel(id), s = rooms.spots[id], g = site[id] = group([p.m, toy], [p.g, glow]); g.position.set(...s.p); g.rotation.y = s.t; rack[id] = group([p.m, toy], [p.g, glow]); rack[id].scale.setScalar(0.82); rack[id].visible = false; const k = kit.put[id]; home[id] = group([k.m, plain], [k.g, id === 'lights' ? pulse : id === 'stove' ? flame : glow], ...(k.sky ? [[k.sky, kit.sky]] : [])); home[id].visible = false;
    if (s.screen) { g.clear(); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); const q = new Mesher(); q.quad(...s.screen, [1, 1, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]); add(q, kit.sky, { to: g, cast: false }); }
    if (s.poles) { const m = new Mesher(), l = new Mesher(); for (let i = 0; i < 4; i++) string(m, l, s.poles[i], s.poles[(i + 1) % 4], 13, 0.6, i); string(m, l, s.poles[0], s.poles[2], 17, 0.8, 1); g.clear(); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); add(m, toy, { to: g, cast: false }); add(l, glow, { to: g, cast: false }); }
  }
  const fireGlow = [FIRE[0], DECK.top + 0.5, FIRE[1], 3.2, 1, 0.55, 0.25, 2], campGlow = [[-4.4, 2.4, -105.8], [0, 3, -104], [5.5, 3, -103], [-5, 3.3, -99]].map(([x, y, z]) => [x, DECK.top + y, z, 3.4, 0.5, 0.3, 0.16, 1]); scene.add(makeGlows([...rooms.glows, ...fit.glows, fireGlow, ...campGlow], right, up));
  const hearth = new THREE.PointLight(0xff9a55, 0, 11, 1.7); hearth.position.set(FIRE[0], DECK.top + 0.7, FIRE[1]); scene.add(hearth);

  // Borrowed props (meshmoor, CC0). Boxes stand in until they arrive.
  const models = new Models(), lent = { at: null }; function borrow() { const s = new Mesher(), g = new Mesher(); for (const [id, x, y, z, t] of [...rooms.cdn, ['phone_booth', ...fit.booth]]) { const src = models.near(propFile(id)) ?? standIn(id); for (const p of src.parts) { if (p.kind === 'glass') continue; const k = p.kind === 'glow' ? 1.5 : 1.25; into(p.kind === 'glow' ? g : s, { p: p.pos, n: p.nor, c: Array.from(p.col, (v) => Math.min(v * k + 0.02, 1.6)), t: new Float32Array(p.pos.length / 3 * 2), i: p.idx }, [x, y, z, t]); } } if (lent.at) { scene.remove(lent.at); lent.at.traverse((o) => o.geometry?.dispose()); } lent.at = group([s, toy, { cast: true }], [g, glow]); } borrow();
  const steel = steelMaterial(noise), cranes = new Cranes((m) => add(m, steel)); cranes.load().then(() => { if (S.gone) return; cranes.show(); sun.shadow.needsUpdate = true; });

  const bike = new Bike(city), hands = new Hands(), rider = makeRider(toy, glow), balloons = new Balloons(scene, IDS.length), spray = new Spray(scene, right, up), sound = new Sound(context), day = new Day(city, mem.get(), trip?.tie), post = makePost(renderer, scene, camera, noise, LITE); scene.add(rider.g); rider.g.traverse((o) => { o.receiveShadow = false; }); rider.slots[0].position.set(0, 0.825, -0.78); rider.slots[1].position.set(0, 1.12, -0.78);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 2.5).rotateX(-PI / 2), (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(58,44,78,.55)'); g.addColorStop(1, 'rgba(58,44,78,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.MeshBasicNodeMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); })()); blob.layers.set(1); blob.renderOrder = 1; scene.add(blob);

  const S = { phase: 'ready', back: '', time: 0, view: 'chase', cap: 0, frames: 0, ms: 16, draws: 0, tris: 0, end: 0, swept: 0, level: TIDE.low, far: 0, green: 0, yaw: PI, doors: 0, hint: 0, said: new Set(), calls: 0, mirror: 0, days: 0, line: '' }, cam = { p: new THREE.Vector3(), l: new THREE.Vector3(), yaw: PI, roll: 0, fresh: true, fov: 0 }, v3 = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
  const walker = new Stroll(el, { codes: new Set(), gamepad: () => null }, off.signal), railAt = (i) => [(i % 2 ? 1 : -1) * 6.9, DECK.top + 0.9, -95.2 - Math.floor(i / 2) * 3.1], camped = () => bike.deck && bike.z > DECK.camp - 8, say = (t, s = 3.6) => { ui.say(S.line = t); S.cap = s; }, once = (k, t, s) => { if (S.said.has(k)) return; S.said.add(k); say(t, s); };

  const guide = new Guide(city, Object.fromEntries(IDS.map((id) => [id, rooms.spots[id].door]))), touch = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false; let taught = false;
  function setPhase(p) { S.phase = p; ui.phase(p); }
  let first = null; // the one morning that does not start at the camp
  function reset() { low?.reset(); day.start = mem.get() ?? day.start; day.reset(); first = trip?.from && !S.days++ ? trip.from : null; if (first && trip.late) day.t = trip.late; if (DEBUG.tide !== null) day.t = DEBUG.tide; if (first) bike.reset(...first, ground(first[0], first[1])); else bike.reset(PARK[0] - 1.2, PARK[1], PI); S.said.clear(); Object.assign(S, { end: 0, doors: 0, calls: 0, view: 'chase', level: day.level, age: 0, moved: false, glance: 0, script: [] }); guide.start(!taught && !(first && trip.late)); E.dusk.value = E.camp.value = E.fire.value = 0; cam.fresh = true; IDS.forEach((id, i) => { const s = rooms.spots[id]; site[id].visible = true; home[id].visible = rack[id].visible = false; balloons.hold(i, s.stand[0], s.y + 0.4, s.stand[2], 33 + (i % 3) * 3, 2.1, true); }); light(0); sun.shadow.needsUpdate = true; }
  function light(k) { sun.color.copy(dayC[0]).lerp(dayC[1], k); sun.intensity = lerp(3.5, 0.9, k); hemi.color.copy(skyC[0]).lerp(skyC[1], k); hemi.groundColor.copy(lowC[0]).lerp(lowC[1], k); hemi.intensity = lerp(2.1, 1.25, k); }

  function getOn() { setPhase('ride'); walker.on = false; walker.release(); cam.fresh = S.view === 'eye'; sound.kick(); }
  function dismount() {
    bike.v = 0; setPhase('foot'); walker.on = true; walker.ground = bike.y; const c = Math.cos(bike.yaw), s = Math.sin(bike.yaw); let best = null; for (const k of [1, -1, 1.5, -1.5]) { const p = { x: bike.x + c * 0.95 * k, z: bike.z - s * 0.95 * k }; if (!city.push({ ...p }, FOOT.radius, bike.deck, true)) { best = p; break; } best ??= p; } walker.place(best.x, best.z, bike.yaw); sound.click();
    if (camped() && day.rack.length) unload();
  }
  function unload() { const got = day.unload(); for (const id of got) { rack[id].visible = false; home[id].visible = true; const i = IDS.indexOf(id), p = railAt(i); balloons.at[i].p.y += 2.6; balloons.hold(i, ...p, 3 + (i % 3) * 0.6, 0.62); } sound.home(got.length); bike.yaw = PI; bike.x = clamp(bike.x, -3, 4.5); bike.z = Math.min(bike.z, -114); say(got.map((id) => ITEMS[id].put).join(''), 4.5); const n = day.at('camp').length; if (n === IDS.length) say('城裡沒有東西要拿了。坐下吧。', 6); }
  function take(id) { if (!day.take(id)) return; site[id].visible = false; const i = day.rack.length - 1; rider.slots[i].add(rack[id]); rack[id].visible = true; balloons.at[IDS.indexOf(id)].size = 0.5; sound.take(); say(`${ITEMS[id].name}。${ITEMS[id].got}`, 3.6); }
  function sweep() { const lost = day.sweep(); for (const id of lost) { rack[id].visible = false; balloons.free(IDS.indexOf(id)); } E.white.value = 1; sound.wave(); bike.reset(PARK[0] - 1.2, PARK[1], PI); if (S.phase === 'foot') { walker.ground = DECK.top; walker.place(1.5, -112, 0); } cam.fresh = true; say(lost.length ? `潮水把你送回營地，留下了${lost.map((k) => ITEMS[k].name).join('和')}。` : '潮水把你送回了營地。', 5); hands.line = null; pilot.plan = null; }
  function finish() { if (S.phase !== 'ride' && S.phase !== 'foot') return; day.rest(); low?.reset(); mem.set(Math.round(day.san)); setPhase('rest'); walker.on = false; walker.release(); S.end = 0; S.from = S.level; cam.fresh = true; E.white.value = 0.75; say(''); rider.update(1, bike, false, S.time, true); }
  function close() { const r = day.report(); setPhase('done'); ui.done(r); }

  // What the hand could do from here.
  const LINES = ['「喂？你那邊幾點？」「四點。」「我們這邊也是。」', '「不用趕。海會等你先走。」', '「燈不用關。」']; function call() { S.calls++; sound.click(); const left = IDS.filter((k) => day.where[k] === 'out').sort((a, b) => day.sill(a) - day.sill(b)), id = left[(S.calls - 1) % Math.max(1, left.length)], where = id && { stove: '北邊還有一間廚房', lights: '彎巷裡的遊樂場', canvas: '西南邊的露天戲院', peach: '海邊的雜貨店', blanket: '東邊有人把客廳留著', cake: '大道旁邊有一場生日會', radio: '西邊的教室', boots: '東南邊的泳池' }[id]; say(id ? `「${where}，${ITEMS[id].name}還在。」` : LINES[S.calls % 3], 5); }
  const near = (x, z, r, y = walker.y) => { const d = Math.hypot(x - walker.x, z - walker.z); if (d > r || Math.abs(y - walker.y) > 1.6) return Infinity; const a = Math.atan2(x - walker.x, z - walker.z) - (low?.face ?? walker.yaw); return d - Math.cos(a) * 0.9; };
  function seek() {
    if (S.phase === 'ride') return Math.abs(bike.v) < 2.6 && (S.moved || S.age > 12) ? { kind: 'off', text: camped() && day.rack.length ? '下車，把東西搬進營地' : '下車' } : null; if (S.phase !== 'foot') return null; let best = null, m = Infinity; const see = (d, o) => { if (d < m) { m = d; best = o; } };
    for (const id of IDS) if (day.where[id] === 'out') { const s = rooms.spots[id]; see(Math.min(near(s.p[0], s.p[2], s.r, s.y), near(s.stand[0], s.stand[2], 1.5, s.y)) - 0.5, { kind: 'take', id, text: `拿${ITEMS[id].name}`, why: day.why(id) }); }
    see(near(bike.x, bike.z, 2.3, bike.y), { kind: 'on', text: '上車' }); see(near(BOOTH[0], BOOTH[1], 2, fit.booth[1]), { kind: 'call', text: '接電話' }); if (onDeck(walker.x, walker.z, walker.y)) see(near(FIRE[0], FIRE[1] - 1.6, 3.1), { kind: 'rest', text: day.at('camp').length ? '坐下，等潮水上來' : '什麼都沒帶，先坐下' }); for (const g of ruin?.guards ?? []) if (!day[g.id]) see(near(...g.stand, g.r), { kind: 'greet', id: g.id, text: g.act }); return best;
  }
  // Whoever was not greeted in the night can still be greeted now.
  function greet(id) { if (!day.greet(id)) return; const g = ruin.guards.find((q) => q.id === id); S.face = { at: [g.at[0], ground(...g.at) + 0.8, g.at[1]], t: 1.1 }; sound.take(); say(g.said, 4.5); }
  function act() { const q = S.spot = seek(); if (!q) return; if (q.why) { say(`${q.why}。`, 2); sound.click(); return; } ({ off: dismount, on: getOn, call, rest: finish, take: () => take(q.id), greet: () => greet(q.id) })[q.kind](); }

  function doorway(x0, z0) {
    DOORS.forEach(([x, z, t], i) => { const c = Math.cos(t), s = Math.sin(t), L = (a, b) => [(a - x) * c - (b - z) * s, (a - x) * s + (b - z) * c], [u0, v0] = L(x0, z0), [u, w] = L(bike.x, bike.z); if (v0 * w > 0 || Math.abs(u) > DOOR.w / 2 || Math.abs(u0) > DOOR.w || S.justDoor > 0 || Math.abs(w) > 1) return; const o = DOORS[1 - i]; if (Math.max(S.level - ground(x, z), S.level - ground(o[0], o[1])) > 0.25) { say('門的另一邊是水。', 3); S.justDoor = 1; return; }
      const dx = o[0] - x, dz = o[1] - z, y = bike.y; bike.x += dx; bike.z += dz; bike.y = ground(bike.x, bike.z); S.justDoor = 0.7; S.doors++; E.white.value = 1; cam.fresh = true; for (const id of day.rack) { const b = balloons.at[IDS.indexOf(id)]; b.p.x += dx; b.p.z += dz; b.p.y += bike.y - y; } sound.door(); once('door', '門的另一邊，還是四點。', 3); });
  }

  // ?auto: rides, walks, fetches, goes home. Same rules, same walls.
  const pilot = { plan: null, trips: [['peach', 'boots'], ['canvas', 'radio'], ['cake', 'stove'], ['lights', 'blanket']], n: 0, job: '', foot: null, walk: null };
  const shut = (x, z) => S.level + 0.3 - ground(x, z) > day.wade;
  function drive(dt) {
    const P = pilot; P.walk = null; if (P.wait > 0) { P.wait -= dt; Object.assign(bike.input, { steer: 0, gas: 0, brake: 1, hand: 0 }); return; }
    if (S.phase === 'ride') {
      Object.assign(bike.input, { steer: 0, gas: 0, brake: 1, hand: 0 });
      if (!P.plan) { if (camped() && day.rack.length) { if (Math.abs(bike.v) < 0.3) { dismount(); P.wait = 1.6; } return; } const trip = P.trips[P.n++]; if (!trip || day.left < 78) { if (Math.abs(bike.v) < 0.3) { dismount(); P.job = 'rest'; } return; } P.plan = trip.filter((id) => day.where[id] === 'out'); P.job = ''; hands.line = null; if (!P.plan.length) { P.plan = null; return; } }
      if (hands.done && !P.job) { const id = P.plan[0]; if (!id) { const l = homeward(city, bike.x, bike.z, shut) ?? homeward(city, bike.x, bike.z); hands.go([...l.slice(0, -1), [PARK[0] - 2, PARK[1] + 1]]); P.job = 'home'; } else { const e = rooms.spots[id].door, w = bike.deck ? outward(city, ...e, shut) : beside(city.way(bike.x, bike.z, ...e, shut)?.line ?? []).line; if (!w?.length) { P.plan.shift(); return; } hands.go([...w, e]); P.job = id; } }
      if (!hands.done) { hands.drive(bike, dt, bike.input); return; } if (Math.abs(bike.v) > 0.35) return; if (P.job === 'home') { P.plan = null; P.job = ''; return; } dismount(); P.foot = null; P.wait = 0.5; return;
    }
    if (S.phase !== 'foot') return; if (P.job === 'rest') { const t = [0.5, -104.2]; P.foot ??= city.walk(walker.x, walker.z, ...t, true); follow(dt, t, finish, [0, 1, -60]); return; } if (!P.job) { getOn(); P.wait = 0.4; return; }
    const s = rooms.spots[P.job], out = day.where[P.job] === 'out' && !day.why(P.job), t = out ? [s.stand[0], s.stand[2]] : [walker.x, walker.z]; if (out) { P.foot ??= city.walk(walker.x, walker.z, ...t); follow(dt, t, () => { take(P.job); P.foot = null; P.wait = 0.7; }, s.look); return; }
    P.foot ??= city.walk(walker.x, walker.z, bike.x + Math.cos(bike.yaw) * 0.95, bike.z - Math.sin(bike.yaw) * 0.95); follow(dt, [bike.x, bike.z], () => { P.plan.shift(); P.job = ''; P.foot = null; getOn(); P.wait = 0.3; }, [bike.x, bike.y + 0.8, bike.z], 1.5);
  }
  function follow(dt, t, done, look, r = 0.5) { const P = pilot; while (P.foot?.length && Math.hypot(P.foot[0][0] - walker.x, P.foot[0][1] - walker.z) < 0.28) P.foot.shift(); if (Math.hypot(t[0] - walker.x, t[1] - walker.z) < r || !P.foot?.length) { walker.face(dt, look, 0.12); P.t = (P.t ?? 0) + dt; if (P.t > 0.45) { P.t = 0; done(); } return; } P.walk = P.foot[0]; walker.face(dt, [P.foot[Math.min(4, P.foot.length - 1)][0], walker.y + 1.5, P.foot[Math.min(4, P.foot.length - 1)][1]], 0.2); }

  const POST = { p: [2.4, DECK.top + 1.8, -112.7], l: [-0.35, DECK.top - 0.3, -84] };
  function aim(dt) {
    const wide = camera.aspect > 1; let fov = wide ? 58 : 74, roll = 0; const k = (t) => (cam.fresh ? 1 : 1 - Math.exp(-dt / t));
    if (S.phase === 'ride' || (S.phase === 'paused' && S.back === 'ride')) {
      const sp = Math.abs(bike.v), fast = smooth(5, 24, sp), sx = Math.sin(bike.yaw), cz = Math.cos(bike.yaw);
      if (S.view === 'eye') { const sh = bike.bump * Math.sin(S.time * 53) * (CALM ? 0.2 : 0.5), lx = Math.cos(bike.yaw), lz = -Math.sin(bike.yaw), L = bike.lean * 0.9; cam.p.set(bike.x - sx * 0.16 + lx * L * 0.9, bike.y + 1.52 * Math.cos(L) + sh, bike.z - cz * 0.16 + lz * L * 0.9); cam.yaw = bike.yaw + bike.steer * 0.1; cam.l.set(cam.p.x + Math.sin(cam.yaw) * 10, cam.p.y - 1.35 + Math.sin(bike.pitch) * 10, cam.p.z + Math.cos(cam.yaw) * 10); roll = -bike.lean * (CALM ? 0.25 : 0.62); fov = wide ? lerp(66, 78, fast) : 82; } else {
        let d = (S.glance > 0 ? 0 : bike.yaw - bike.slip * 0.4) - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cam.yaw += d * k(S.age < 6 && !S.moved ? 0.5 : 0.26); const back = (wide ? 4.5 : 5.6) + fast * 0.9, p = { x: bike.x - Math.sin(cam.yaw) * back, z: bike.z - Math.cos(cam.yaw) * back }; for (let i = 0; i < 3; i++) city.push(p, 0.45, bike.deck, true); const y = Math.max(bike.y + 1.75, (bike.deck ? 0 : ground(p.x, p.z)) + 0.9, bike.deck ? 0 : S.level + 0.7); cam.p.set(p.x, cam.fresh ? y : damp(cam.p.y, y, 0.14, dt), p.z); const a = cam.yaw + bike.yawRate * 0.16; cam.l.set(bike.x + Math.sin(a) * 7, bike.y + 1.05, bike.z + Math.cos(a) * 7); roll = -bike.lean * (CALM ? 0.05 : 0.2); fov = wide ? lerp(57, 70, fast) : lerp(70, 80, fast); }
    } else if (S.phase === 'foot' || S.phase === 'paused') { cam.p.set(walker.x, walker.y + FOOT.eye + (walker.bob ?? 0), walker.z); const c = Math.cos(walker.pitch); cam.l.set(cam.p.x + Math.sin(walker.yaw) * c * 5, cam.p.y + Math.sin(walker.pitch) * 5, cam.p.z + Math.cos(walker.yaw) * c * 5); cam.yaw = walker.yaw; fov = wide ? 64 : 76; } else {
      const t = S.phase === 'ready' ? Math.sin(S.time * 0.1) * 0.4 : smooth(0, 22, S.end), up2 = S.phase === 'ready' ? 0 : t; cam.p.set(POST.p[0] - t * 0.9, POST.p[1] + up2 * 1.25, POST.p[2] - up2 * 2.7); cam.l.set(POST.l[0], POST.l[1] - up2 * 0.2 - (wide ? 0 : 7.5), POST.l[2]); fov = wide ? 50 : 72; }
    cam.fresh = false; cam.roll = damp(cam.roll, roll, 0.08, dt); const H = low?.lift(dt, cam.p, cam.l, fov, cam.roll, wide) ?? null; if (H) fov = H.fov; camera.position.copy(H?.p ?? cam.p); camera.up.set(0, 1, 0); camera.lookAt(H?.l ?? cam.l); camera.rotateZ(H?.roll ?? cam.roll); if (Math.abs(fov - cam.fov) > 0.02) { cam.fov = camera.fov = fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(ax, ay, az); right.value.copy(ax); up.value.copy(ay);
  }

  // With the sea at your feet: what is under it, told where you are and how loud.
  const HUM = { up: () => sound.puff('bandpass', 420, 0.4, 0.06, 1.8), // It answers in the notes of the music box: a lamp each, going up. Then a voice
    // too low and too slow to be meant for you.
    lamp: (n) => sound.bell(196 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][n] / 12), 0.055, { to: sound.far }),
    heard: () => { for (const [hz, when, len, v, bend] of [[98, 0, 3.6, 0.15, 0.66], [147, 0.12, 3, 0.07, 0.7], [73, 2.6, 4.2, 0.13, 1.3], [110, 2.9, 3.4, 0.05, 1.22]]) sound.tone(hz, len, v, { when, bend, attack: len * 0.35, to: sound.far }); },
    rise: () => { sound.tone(44, 3, 0.2, { attack: 1.4, bend: 1.25 }); sound.puff('lowpass', 300, 0.5, 0.1, 2.6); for (let i = 0; i < 5; i++) sound.puff('bandpass', 380 + i * 90, 3, 0.03 + i * 0.008, 0.5, { when: 0.3 + i * 0.42 }); },
    turn: () => { sound.wave(); sound.puff('highpass', 1500, 0.3, 0.13, 1.9, { when: 0.08 }); sound.puff('bandpass', 800, 0.4, 0.12, 3.4, { when: 0.5, to: sound.far }); sound.tone(58, 1.6, 0.22, { bend: 0.6, attack: 0.02 }); [12, 7, 4, 2, 0].forEach((k, i) => sound.bell(196 * 2 ** (k / 12), 0.035, { when: 1.1 + i * 0.3, to: sound.far })); } };
  function under(dt) {
    const on = S.phase === 'ride', o = on ? bike : walker, line = low.update(dt, { level: S.level, san: day.san, x: o.x, y: on ? bike.y : walker.y ?? 0, z: o.z, yaw: on ? bike.yaw : walker.yaw, v: bike.v, vx: walker.v.x, vz: walker.v.z, pace: on ? 0 : walker.pace ?? 0, gas: bike.input.gas, deck: on ? bike.deck : onDeck(walker.x, walker.z, walker.y), riding: on, live: true, free: (x, z) => !city.push({ x, z }, 0.7, false, !on), hum: (k, n) => sound.x && HUM[k](n), hurt(cost, [x, z]) { day.san = Math.max(0, day.san - cost); if (on) { bike.reset(x, z, bike.yaw, ground(x, z)); pilot.plan && (hands.k = hands.t = 0); } else { walker.ground = ground(x, z); walker.place(x, z, walker.yaw, walker.pitch); } E.white.value = Math.max(E.white.value, CALM ? 0.1 : 0.35); } });
    if (line) say(...line);
  }

  function simulate(dt) {
    if (S.phase === 'paused') return; S.time += dt; const live = S.phase === 'ride' || S.phase === 'foot'; S.justDoor = Math.max(0, (S.justDoor ?? 0) - dt); E.white.value = E.white.value < 0.005 ? 0 : E.white.value * Math.exp(-dt / 0.34);
    if (live) {
      for (const id of day.update(dt)) { balloons.free(IDS.indexOf(id)); site[id].visible = false; say('遠處有一顆氣球鬆開，飄走了。', 4); } S.level = day.level; if (DEBUG.auto) drive(dt); else if (S.phase === 'ride') input.read(bike.input);
      if (S.phase === 'ride') { for (let left = dt; left > 1e-6; left -= 1 / 60) { const h = Math.min(left, 1 / 60), x = bike.x, z = bike.z; bike.update(h, S.level, day.wade); doorway(x, z); if (bike.hit > 1.5) sound.bump(bike.hit / 12); } if (bike.blocked) once(`deep${day.has('boots')}`, day.has('boots') ? '連雨鞋都不夠深了。' : '再過去，水就太深了。', 3); if (S.level - bike.y > day.wade + TIDE.swept && !bike.deck) sweep(); } else { Object.assign(bike.input, { steer: 0, gas: 0, brake: 0, hand: 1 }); walker.go(dt, city, S.level, pilot.walk); if (walker.foot) sound.step(walker.depth > 0.04); if (walker.depth > 1.25) sweep(); }
      if (low) under(dt);
      if (ruin) { ruin.update(dt, day); if (S.face) { if (S.phase === 'foot') walker.face(dt, S.face.at, 0.25); if ((S.face.t -= dt) < 0) S.face = null; } const o = S.phase === 'foot' ? walker : bike; for (const g of ruin.guards) if (day[g.id] && S.cap <= 0 && Math.hypot(g.at[0] - o.x, g.at[1] - o.z) < 9) once(`met${g.id}`, g.met, 4); if (day.held > 0) once('held', ruin.held, 4.5); if (day.kept) once('kept', ruin.kept, 5); }
      const t = day.t; if (t > 62 && t < 90) once('turn', '海在回來了。', 3.6); if (day.left < TIDE.warn && day.left > 1) once('late', '水快到牆上那條線了。', 4); if (day.over) { if (!(S.phase === 'foot' ? onDeck(walker.x, walker.z, walker.y) : bike.deck)) sweep(); else if (day.rack.length && camped()) unload(); finish(); }
    } else if (S.phase === 'rest' || S.phase === 'done') { S.end += dt; const k = smooth(0.4, 12, S.end); S.level = lerp(S.from, TIDE.last, smooth(0, 13, S.end)); E.dusk.value = k; light(k); if (S.phase === 'rest' && S.end > 9.5) close(); }
    if (S.cap > 0 && (S.cap -= dt) <= 0) ui.say(S.line = '');
    if (live) lead(dt);
    const has = (id) => (day.where[id] === 'camp' ? 1 : 0); E.time.value = S.time; E.level.value = S.level; E.camp.value = damp(E.camp.value, has('lights'), 0.5, dt); E.fire.value = damp(E.fire.value, has('stove') * (0.86 + 0.14 * Math.sin(S.time * 9) * Math.sin(S.time * 5.3)), 0.12, dt); hearth.intensity = E.fire.value * lerp(5, 26, E.dusk.value); S.green = damp(S.green, Math.hypot(camera.position.x, camera.position.z) < 75 ? 1.9 : 0.2, 0.4, dt); E.green.value = S.green;
    const riding = S.phase === 'ride'; rider.update(dt, bike, riding, S.time, S.view === 'eye' && !(low?.k > 0.3)); blob.position.set(bike.x, bike.y + 0.02, bike.z); blob.rotation.set(0, bike.yaw, 0); blob.visible = bike.depth < 0.1; swings.forEach((g, i) => { g.children[0].rotation.x = Math.sin(S.time * 1.9 + i) * (0.16 - i * 0.07) * (CALM ? 0.3 : 1); });
    day.rack.forEach((id, i) => { const b = IDS.indexOf(id); rider.slots[i].getWorldPosition(v3); balloons.hold(b, v3.x, v3.y + 0.2, v3.z, 2.1 + i * 0.5, 0.36); }); balloons.update(dt, S.time); planes.update(S.time); if (riding) aim(dt); spray.update(dt, bike); if (!riding) aim(dt);
    const shoreZ = (4.6 - S.level) / 0.0165, off = Math.max(0, shoreZ - camera.position.z); S.mirror = smooth(150, 70, off) * (S.phase === 'done' || S.phase === 'rest' ? 1 : 1); if (low) S.mirror *= 1 - low.k; sea.set(S.level, S.mirror);
    const listen = (x, z, far = 15) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz); return [d > 130 ? 0 : 1 / (1 + (d / far) ** 2), (dx * ax.x + dz * ax.z) / Math.max(d, 4)]; }; sound.update(dt, { on: live || S.phase === 'rest' || S.phase === 'done', riding, v: bike.v, load: bike.input.gas, depth: bike.depth, rough: bike.rough, time: S.time, sea: smooth(190, 0, off), dusk: E.dusk.value, rooms: [...IDS.filter((id) => day.where[id] === 'out').map((id) => [id, ...listen(rooms.spots[id].p[0], rooms.spots[id].p[2])]), ...(live ? [['phone', ...listen(BOOTH[0], BOOTH[1], 12)]] : [])] });
  }

  const live_ = () => S.phase === 'ride' || S.phase === 'foot';
  // The opening lines, the look over the shoulder, the arrow.
  function lead(dt) {
    S.age += dt; S.moved ||= Math.abs(bike.v) > 2.6; const i = bike.input; S.glance = S.phase === 'ride' && !(i.gas || i.brake || i.steer) ? S.glance - dt : 0;
    while (S.script.length && S.age >= S.script[0][0]) { const [, line, s] = S.script.shift(); if (line && guide.to && guide.to !== 'camp') say(line(guide.to), s); }
    const was = guide.to, o = S.phase === 'foot' ? walker : bike; guide.update(dt, { x: o.x, z: o.z, deck: S.phase === 'foot' ? onDeck(walker.x, walker.z, walker.y) : bike.deck, foot: S.phase === 'foot' }, day, shut);
    if (guide.to !== was) for (const id of IDS) if (day.where[id] === 'out') balloons.at[IDS.indexOf(id)].r = id === guide.to ? 3.2 : 2.1;
    if (!guide.on && !taught && day.at('camp').length && S.cap <= 0) { taught = true; say(LEARNT, 5); }
    if (guide.to) { ui.text('wayTo', guide.name); ui.text('wayLeft', `${Math.max(10, Math.round(guide.left / 10) * 10)} m`); ui.style('wayArrow', 'transform', `rotate(${((cam.yaw - guide.bearing) * 180 / Math.PI).toFixed(0)}deg)`); }
  }

  let shown = '';
  function board() { const q = DEBUG.auto ? null : S.spot = seek(), act = q ? (q.why ? `${q.text}（${q.why}）` : q.text) : '', t = Math.ceil(day.left), san = Math.round(day.san), way = live_() && guide.to !== '' && !low?.hush, hint = way && !S.moved && S.phase === 'ride' ? (touch ? '按住「油」' : '按住 W') : '', look = `${act}|${day.rack.join()}|${day.knows ? t : ''}|${S.phase}|${san}|${way}|${hint}`; if (look === shown) return; shown = look; ui.set({ act, no: !!q?.why, way, hint, rack: day.rack.map((id) => ITEMS[id].name), san, tide: day.knows ? `離滿潮 ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '' }); }

  function start() {
    sound.start(); reset(); getOn(); guide.update(1, bike, day, shut);
    const late = first && trip.late; if (late) { /* the sea has the first word */ } else if (first) say(trip.hello, guide.on ? 4.9 : 9); else if (!guide.on) say('海退到最遠了。氣球下面，都還有東西。', 5.5);
    if (guide.on) { S.script = late ? [] : [...OPENING[first ? 'jetty' : 'camp']]; if (!first && !CALM && !DEBUG.auto) { S.glance = 2.9; cam.yaw = 0; } }
    if (DEBUG.end) { for (const id of IDS) { day.where[id] = 'camp'; site[id].visible = false; home[id].visible = true; balloons.hold(IDS.indexOf(id), ...railAt(IDS.indexOf(id)), 3.2, 0.62, true); } finish(); }
  }
  function pause() { if (S.phase === 'ride' || S.phase === 'foot') { S.back = S.phase; walker.release(); setPhase('paused'); sound.master?.gain.setTargetAtTime(0, sound.x.currentTime, 0.05); } else if (S.phase === 'paused') setPhase(S.back); }
  function swap() { S.view = S.view === 'chase' ? 'eye' : 'chase'; cam.fresh = true; }
  function right_() { if (S.phase !== 'ride' || S.righted > S.time - 1) return; S.righted = S.time; const n = bike.deck ? { x: 0, z: clamp(bike.z, DECK.z0 + 6, DECK.camp), s: null } : city.nearest(bike.x, bike.z), t = n.s ? Math.atan2(n.s.b[0] - n.s.a[0], n.s.b[1] - n.s.a[1]) : PI, f = Math.cos(t - bike.yaw) < 0 && n.s ? t + PI : t; bike.reset(n.x, n.z, f, bike.deck ? DECK.top : ground(n.x, n.z)); cam.fresh = true; }
  const input = new Input({ KeyE: act, KeyC: swap, KeyR: right_, KeyM: () => ui.ask('mute'), Escape: pause, KeyP: pause }, off.signal); walker.input = input;

  function resize(w, h) { camera.aspect = w / h; E.aspect.value = camera.aspect; cam.fov = 0; camera.updateProjectionMatrix(); } resize(innerWidth, innerHeight); reset(); S.days = 0;
  function draw() { board(); post.render(); ui.text('sea', `SEA ${S.level < 0 ? '-' : '+'}${Math.abs(S.level).toFixed(2)} M`); if (DEBUG.on && stage.frames % 12 === 0) ui.text('debug', `${stage.backend} ${TIER.name} dpr ${stage.dpr.toFixed(2)} ${stage.ms.toFixed(1)} ms\ndraws ${stage.draws} tris ${stage.tris}\n${bike.x.toFixed(0)}, ${bike.z.toFixed(0)}  ${(bike.v * 3.6).toFixed(0)} km/h  depth ${bike.depth.toFixed(2)}\nlevel ${S.level.toFixed(2)}  t ${day.t.toFixed(0)}  san ${day.san.toFixed(0)}`); }
  const text = () => ({ version: VERSION, phase: S.phase, view: S.view, axes: 'metres, x east, z south', bike: { x: +bike.x.toFixed(1), y: +bike.y.toFixed(2), z: +bike.z.toFixed(1), yaw: +bike.yaw.toFixed(2), kmh: +(bike.v * 3.6).toFixed(1), lean: +bike.lean.toFixed(2), depth: +bike.depth.toFixed(2), deck: bike.deck }, walker: { x: +walker.x.toFixed(1), y: +(walker.y ?? 0).toFixed(2), z: +walker.z.toFixed(1), yaw: +walker.yaw.toFixed(2) }, t: +day.t.toFixed(1), level: +S.level.toFixed(2), rack: day.rack, camp: day.at('camp'), sea: day.at('sea'), out: day.at('out'), san: day.san, over: day.over, swept: day.swept, doors: S.doors, spot: seek()?.text ?? '', caption: S.line, way: guide.to ? { to: guide.to, left: Math.round(guide.left), turn: +Math.atan2(Math.sin(guide.bearing - cam.yaw), Math.cos(guide.bearing - cam.yaw)).toFixed(2) } : null, glance: S.glance > 0, models: [models.got.size, models.failed.length], ...(low ? { above: low.text() } : {}), ...(trip ? { earth: day.earth, stone: day.stone, held: +day.held.toFixed(1), kept: day.kept } : {}) });
  function dispose() { S.gone = true; off.abort(); sound.stop(); post.dispose(); clear(scene, [sun.shadow, sea.mirror?.reflector]); }
  simulate(1 / 60); for (const id of IDS) home[id].visible = rack[id].visible = true; if (sea.near) sea.near.visible = true; draw(); for (const id of IDS) home[id].visible = rack[id].visible = false; simulate(1 / 60); draw(); setPhase('ready');
  (async () => { for (const id of new Set([...rooms.cdn.map((q) => q[0]), 'phone_booth'])) await models.load(propFile(id)); if (S.gone) return; borrow(); sun.shadow.needsUpdate = true; S.models = true; })();
  return { id: 'ebb', tick: simulate, draw, resize, start, act, pause, swap, text, dispose, mute: (v) => { sound.muted = v; }, get live() { return S.phase === 'ride' || S.phase === 'foot'; }, get san() { return day.san; }, debug: { S, E, day, bike, walker, city, camera, cam, scene, renderer, sea, rooms, balloons, act, start, mount: getOn, dismount, take, unload, finish, seek, swap, setPhase, pilot, post, sun, sound, models, site, home, input, ruin, greet, low } };
}

// Its own page: index.html beside this, plain elements, no shell.
export async function boot() {
  const stage = await makeStage($('view'), { webgl: DEBUG.webgl }), rack = [...$('rack').children]; let muted = false, leg = null;
  const ui = {
    phase(p) { document.body.dataset.phase = p; if (p === 'paused') $('resume').focus(); }, say(l) { const p = both(l); $('say').hidden = !p; if (p) [$('zh').textContent, $('en').textContent] = p; }, text(id, v) { const o = $(id); if (o && o.textContent !== v) o.textContent = v; }, style(id, k, v) { const o = $(id); if (o) o.style[k] = v; },
    set({ act, no, way, hint, rack: on, tide }) { $('way').hidden = !way; $('wayKey').hidden = !hint; $('wayKey').textContent = hint; $('act').hidden = !act; $('act').classList.toggle('no', no); $('actText').textContent = act; rack.forEach((o, i) => { o.textContent = on[i] ?? '空位'; o.classList.toggle('full', !!on[i]); }); $('tide').hidden = !tide; $('tide').textContent = tide; },
    done(r) { $('endTitle').textContent = r.title; $('endLines').replaceChildren(...r.lines.map((t) => { const p = document.createElement('p'); p.textContent = t; return p; })); $('endSan').textContent = `帶回 ${r.n} 件，留給海 ${r.sea} 件。SAN ${r.san}，會帶到下一段路。`; setTimeout(() => $('again').focus({ preventScroll: true }), 1400); },
    ask() { muted = !muted; leg.mute(muted); $('mute').setAttribute('aria-pressed', muted); $('mute').textContent = muted ? '開聲音' : '關聲音'; },
  };
  leg = await mount(stage, ui); stage.put(leg); const go = () => { leg.start(); document.activeElement?.blur(); };
  for (const [id, f] of [['go', go], ['again', go], ['resume', () => { leg.pause(); document.activeElement?.blur(); }], ['mute', ui.ask], ['cam', leg.swap], ['cam2', leg.swap], ['stop', leg.pause], ['act', leg.act]]) $(id).addEventListener('click', f); document.addEventListener('visibilitychange', () => { if (document.hidden && leg.live) leg.pause(); });
  window.render_game_to_text = () => JSON.stringify({ ...leg.text(), backend: stage.backend, tier: TIER.name, draws: stage.draws, tris: stage.tris, ms: +stage.ms.toFixed(1) });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) leg.tick(1 / 60); if (render) stage.draw(); };
  if (DEBUG.on || DEBUG.still) window.ebb = leg.debug; if (DEBUG.on) $('debug').hidden = false;
  if (!DEBUG.still) stage.run(leg.tick); if (DEBUG.auto || DEBUG.end) leg.start();
}
