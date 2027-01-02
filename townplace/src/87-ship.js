// 87-ship: the ocean line itself (?region=ship). Sail a leg, drop the
// anchor off a village, live a day on deck, count heads at night.
// The ship never lands. Rules are in 81, looks in 82-84, page in 85,
// what the crew ask you to carry in 88, other players' letters in 89,
// recipes in 91, the radio in 92, pages and portraits in 93-95, what the
// crew mean by their answers in 97 (read on 98), what it leaves behind in 78.
// Two detail levels: L0 under way, L2 at anchor; a brush wipe hides the
// swap. The ship's village save is its own key; the village is untouched.
import * as THREE from 'three';
import { mulberry32, hashString, clamp } from './00-util.js';
import { storageGet, storageSet } from './55-save.js';
import { setDiagProviders, markMilestone, noteFrame, copyDiagnostics } from './66-diag.js';
import { SHIP_SAVE_KEY, TUNE, CREW, SELF, FACTS, placeOf, Voyage, parseVoyage, tasteOf, mealTalk, Line, Hull, crewHelm, keepOff, SHORE as LAND, AIM, BIG, POSTS, SEATS, SPOT, THING, WOK, frontOf, inner, shoreLine, slide, lit, faced, deal } from './81-ship-log.js';
import { brushTexture, createRig, paintMaterial, inkMaterial, rgb } from './82-ship-paint.js';
import * as M from './83-ship-models.js';
import { Hours, createSky, createSea, Effects, Page, seaAt } from './84-ship-sea.js';
import { ShipUI, make, knots } from './85-ship-ui.js';
import { ShipSound } from './86-ship-sound.js';
import { PAIRS } from './88-ship-errand.js';
import { CREW_SAVE_KEY, parseCrew } from './72-crew-net.js';
import { dressOf, keepsakes } from './78-crew-dress.js';
import { HEARD, WRITE_URL, loadBottles, pickBottle } from './89-ship-bottle.js';
import { CALLS, RADIO_KEY, nextUp, parseHeard } from './92-ship-radio.js';
import { createPortraits } from './95-ship-portrait.js';
import { TALES, TALE_KEY, Tales, habitOf, parseTales, ta, taleOf } from './97-ship-story.js';

const NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八'], many = (n) => (n === 2 ? '兩' : NUM[n] || '零') + '個';
const SHORE = LAND.off, LIFT = -M.WATER; // metres from rail to village; deck above sea
const DINGHY = [-3.75 * BIG, M.WATER, -5.1 * BIG], RAIL = 2.5 * (BIG - 1); // where the small boat hangs; how much further out the rail is than it was
const WALK = 3.1; // m/s, a longer deck
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function startShip(seed) {
  const q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches, tier = q.get('tier') === 'lite' || (q.get('tier') !== 'high' && coarse && (navigator.hardwareConcurrency || 8) <= 4) ? 'lite' : 'high';
  THREE.ColorManagement.enabled = false; // the painter mixes in display space
  const rand = mulberry32((typeof seed === 'number' ? seed : hashString(seed)) * 31 + Date.now() % 9973);
  const saved = parseVoyage(storageGet(SHIP_SAVE_KEY)); let V = new Voyage(rand, saved);

  // --- stage ---
  const gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); // first: without WebGL the loader's own message must stay visible
  document.title = '在冊六人｜Townplace 海洋線';
  const snd = new ShipSound();
  let heard = parseHeard(storageGet(RADIO_KEY));
  // ?story=ID reads one at once, ?told=ID,ID (or all) shows the deck after them. Both are for looking: nothing is kept.
  const peeked = taleOf(q.get('story')), trial = q.get('told') === 'all' ? TALES.map((t) => t.id) : (q.get('told') ?? '').split(',').filter(taleOf), dry = !!peeked || trial.length > 0;
  const net = parseCrew(storageGet(CREW_SAVE_KEY)), tales = new Tales(trial.length ? null : parseTales(storageGet(TALE_KEY))); for (const id of trial) tales.told[id] = 0; if (net.story && !tales.has('net')) tales.told.net = V.night; // told on his own page (76)
  let coat = trial.includes('net') || (net.story && net.skin === 'six') ? 'six' : null; const keepTales = () => dry || storageSet(tales.save(), TALE_KEY);
  const ui = new ShipUI({ act: () => press(), tap: () => { if (S.mode === 'fish' && S.line?.state === 'bite') press(); }, log: () => book(), mute: () => snd.toggle(), sound: (n, v) => snd.play(n, v),
    peek: () => ({ night: V.night, register: V.register, cards: V.cards, ties: V.errand.ties, heard, tales: { told: tales.told, card: tales.has('stove') ? tales.card : null } }), again: (id) => reread(id), wrote: (card) => { S.wrote = card; }, heard: (n) => { if (!heard.includes(n)) { heard = [...heard, n]; storageSet(heard, RADIO_KEY); } } }); ui.mute(snd.muted);
  const home = new URLSearchParams(location.search); for (const k of ['region', 'phase', 'night', 'tier', 'res', 'ring', 'radio', 'story', 'told']) home.delete(k); ui.home(location.pathname + (home.size ? '?' + home : ''));
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; ui.root.prepend(gl.domElement); gl.domElement.setAttribute('aria-label', '漁船「半日閒」');
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.06, 1400); cam.rotation.order = 'YXZ';
  const brush = brushTexture(tier === 'lite' ? 512 : 1024), rig = createRig(brush), hours = new Hours(rig), page = new Page(gl, rig, tier === 'lite' ? 2 : 4);
  // what somebody has on today; a story may ask for a coat from before or after (95)
  const COAT = { oil: null, six: 'cut', sewn: 'six' }, dress = (id, [c] = []) => dressOf(id, { told: Object.keys(tales.told), coat: c in COAT ? COAT[c] : coat });
  ui.pics = createPortraits(gl, brush, dress); ui.mount();
  const paint = paintMaterial(rig), ink = inkMaterial(rig), melt = paintMaterial(rig, { melt: true }), tint = paintMaterial(rig, { tint: true });
  const put = (made, parent = scene, mat = paint) => { const g = new THREE.Group(); g.add(new THREE.Mesh(made.paint, mat), new THREE.Mesh(made.ink, ink)); parent.add(g); return g; };
  const sky = createSky(rig, hours), sea = createSea(rig, hours, tier !== 'lite'), fx = new Effects(rig); scene.add(sky, sea, fx.mesh);
  const ship = new THREE.Group(), L0 = put(M.shipFar(), ship), L2 = new THREE.Group(); ship.add(L2); scene.add(ship); let deckReady = false;
  const isles = put(M.islands()), boat = M.sampan(), moored = put(boat, ship), trader = new THREE.Group(), plain = put(boat, trader), flask = put(M.bottleModel()), launch = put(M.customsLaunch()); moored.position.set(...DINGHY); moored.rotation.y = 0.08; moored.visible = trader.visible = launch.visible = flask.visible = false; scene.add(trader); let sweet = null, flags = null, parcel = null; // built when first needed
  const body = (id, mat = paint, line = ink) => M.embody(M.person(id, dress(id)), mat, line);
  const officer = body('officer'), rower = body('rower'); officer.group.position.set(0.72, 0.6, 1.1); officer.group.rotation.y = -1.57; launch.add(officer.group); rower.group.position.set(0, 0.08, -1.35); trader.add(rower.group);
  const spotAt = [0, 1, 2, 3].map(() => V3()), coast = new THREE.Group(); scene.add(coast); let shown = '';
  const hand = new THREE.Group(); cam.add(hand); scene.add(cam); let rod, lamp;
  const wire = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(13 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xf3e8cf })); wire.frustumCulled = false; wire.visible = false; scene.add(wire);
  const bob = put(M.floatModel()), meat = put(M.fishModel(), ship, tint), bowl = put(M.bowlModel(), ship); bob.visible = meat.visible = bowl.visible = false;
  let crew = [], guest = null, kept = null, mail = { ok: false, list: [] }; loadBottles().then((m) => { mail = m; });

  // --- state ---
  const S = { phase: 'title', t: 0, clock: 0, beat: 0, busy: false, wipe: 0, wipeTo: 0, mode: 'walk', orbit: 0.7, tilt: 0.2, called: null, trade: null, line: null, cook: null, counted: 0, idle: 0, calls: 0, tris: 0, ease: 0, lit: [0, 0, 0, 0], shore: 0, melt: -1, foot: 0, bottle: 'none', hush: false, used: { walk: 0, look: 0, helm: 0 }, still: 0 };
  const me = { x: SPOT.fish[0] + 0.7, z: 0.9, yaw: -1.57, pitch: -0.05, eye: 1.5, bob: 0 }, hull = new Hull(), goal = V3(0, 0, TUNE.leg_m), wind = 0.9; let target = null, last = performance.now(), frames = 0, slow = 0, dpr = 1;
  const where = () => (S.phase === 'sail' || S.phase === 'title' || S.phase === 'sign' ? '往' : '') + V.place.name + (S.phase === 'day' || S.phase === 'eat' ? '外海，下錨' : S.phase === 'night' ? '外海，夜' : '外海');
  const wait = (sec) => new Promise((r) => timers.push([sec, r])), timers = [];
  const shipToWorld = (x, y, z) => ship.localToWorld(V3(x, y, z));
  const at = (x, y, z) => (v) => ship.localToWorld(v.set(x, y, z));
  const head = (p) => (v) => p.bones.head.getWorldPosition(v).add(V3(0, 0.5, 0));
  const say = (i, text, sec) => { const c = crew[i]; if (c) ui.say(i, CREW[i].name, text, head(c.p), sec); snd.play('talk', i * 0.6); };

  const drop = (g) => { if (!g) return; g.traverse((o) => o.geometry?.dispose()); g.parent?.remove(g); };
  const longer = (t) => 2.2 + t.length * 0.13; // s to read a line
  const who = (i) => CREW[i].name;

  function size() {
    const w = innerWidth, h = innerHeight; dpr = Math.min(devicePixelRatio || 1, tier === 'lite' ? 1.25 : 1.75) * [1, 0.8, 0.64][S.ease] * (parseFloat(q.get('res')) || 1); gl.setPixelRatio(dpr); gl.setSize(w, h, false); rig.uPx.value = dpr; page.size(Math.round(w * dpr), Math.round(h * dpr));
    cam.aspect = w / h; cam.fov = w < h ? 76 : 60; cam.updateProjectionMatrix(); const m = w < 620 ? 6 : 12; page.u.uFrame.value.set(m, m, m, m); S.tall = w < h;
  }
  addEventListener('resize', size); size();

  // Which keys or drags to show. Each goes away once you have used it for a
  // moment, and comes back if you stand still for a while with nothing held.
  const NEED = 1.1; // s of use that count as learnt
  function teach(dt, I) {
    const u = S.used, go = Math.hypot(I.x, I.y) > 0.25, turn = Math.abs(I.dx) + Math.abs(I.dy) > 1 || I.turn;
    if (S.mode === 'sail') { if (go) u.helm += dt; } else if (S.mode === 'walk') { if (go) u.walk += dt; if (turn) u.look += dt * 2; }
    S.still = go || turn || I.hold ? 0 : S.still + dt; if (S.still > 16 && S.mode === 'walk') { S.still = 0; u.walk = u.look = Math.min(u.walk, NEED - 0.4); }
  }
  function prompt(paused) {
    const u = S.used, L = S.line?.state; let k = null;
    if (paused || S.phase === 'title') k = null; else if (S.mode === 'sail') k = S.phase === 'sail' && !S.hail && u.helm < NEED && S.clock < 24 ? 'sail' : null;
    else if (S.mode === 'walk' && L2.visible) k = u.walk < NEED ? 'walk' : u.look < NEED ? 'look' : null; else if (S.mode === 'fish') k = { bite: 'bite', fight: 'fight', tired: 'reel' }[L] ?? null;
    ui.hint(k, L === 'fight' ? -S.line.pull : 0);
  }

  // --- scene changes ---
  function setVillage(level) {
    const id = V.place.id, key = id + level; if (shown === key) return; shown = key;
    for (const c of [...coast.children]) { c.traverse((o) => o.geometry?.dispose()); coast.remove(c); } put(M.village(id, level === 2), coast);
  }
  function buildDeck() {
    if (deckReady) return; deckReady = true; put(M.shipNear(), L2);
    crew = CREW.map((c, i) => { const p = body(c.id); L2.add(p.group); return { i, p, x: 0, z: 0, f: 0, kind: 'stand', look: 0, seen: 0, on: true, k: i * 1.7 }; });
    rod = put(M.handRod(), hand); lamp = put(M.handLamp(), hand); leave();
  }
  function leave() { drop(kept); const made = keepsakes(Object.keys(tales.told)); kept = made ? put(made, L2) : null; }
  const stand = (c, [x, z, f], kind) => { Object.assign(c, { x, z, f, kind, seen: 0, count: 0 }); c.p.group.position.set(x, 0, z); c.p.group.rotation.y = f; };
  const DAY = ['stir', 'helm', 'mend', 'lamp', 'rail'];
  function level(n) { // 0 under way, 2 at anchor
    L0.visible = n === 0; L2.visible = n === 2; moored.visible = n === 2; isles.visible = true; setVillage(n); if (n === 2) buildDeck();
    if (n === 2) { hull.x = hull.z = hull.h = hull.v = 0; coast.position.set(-SHORE, 0, 4); coast.rotation.y = Math.PI / 2; isles.position.set(0, 0, 0); } else { coast.position.set(goal.x - SHORE, 0, goal.z + 4); coast.rotation.y = Math.PI / 2; }
    coast.updateMatrixWorld(true); const front = frontOf(shoreLine(V.place.id)); [-29, -11, 9, 28].forEach((x, i) => spotAt[i].copy(coast.localToWorld(V3(x, 5, front(x) + (V.place.id === 'sheko' ? -6 : 6)))));
    rod && (rod.visible = lamp.visible = false); wire.visible = bob.visible = meat.visible = bowl.visible = false; trader.visible = flask.visible = false; if (!flags) hoist(); S.trade = null; fx.list = []; S.urge = null; ui.clearPins(); ui.leanOn(false); ui.gauge(null);
  }
  async function wipe(mid) { S.busy = true; snd.play('page'); S.wipeTo = 1; await wait(calm ? 0.12 : 0.55); await mid(); await wait(0.1); S.wipeTo = 0; await wait(calm ? 0.1 : 0.4); S.busy = false; }

  // --- title ---
  async function title() {
    S.phase = 'title'; level(0); hours.to('day', 1); ui.show(false); hull.v = 6;
    const asked = ui.cover({ corner: 'kttc.', sub: '海洋線 第一號', title: '在冊六人', small: 'Six on the Register', text: saved ? `船在等你。今天往${V.place.name}。` : '船不靠岸。白天釣魚、做飯，晚上提燈數人頭。',
      buttons: saved ? [{ label: '接著走', sub: `第 ${V.night} 夜，往${V.place.name}`, value: 'go', main: true }, { label: '重來', sub: '從第一夜', value: 'new' }] : [{ label: '出海', value: 'go', main: true }] });
    if (q.has('radio')) { q.delete('radio'); ui.open('radio'); } // ?radio=1, the second door on the front page
    if (peeked && !S.peeked) { S.peeked = true; reread(peeked.id); }
    const pick = await asked; snd.wake(); if (pick === 'new') {
      if (!await ui.card({ title: '從第一夜重來？', mid: true, text: ['名冊和打過的結會清掉。食譜、無線電和他們說過的故事會留著。'], buttons: [{ label: '先不要', value: false, main: true }, { label: '重來', value: true }], cancel: false })) return title();
      const { cards } = V; V = new Voyage(rand); V.cards = cards; tales.night = 0; storageSet(V.save(), SHIP_SAVE_KEY); hoist(); } sail();
  }

  // --- under way ---
  function sail() {
    S.phase = 'sail'; S.clock = 0; S.mode = 'sail'; S.orbit = 0; S.tilt = 0.2; S.idle = 9; S.signed = V.register > 0; S.turned = 0; S.steered = 0; Object.assign(hull, { x: 0, z: 0, h: 0, v: 5, rudder: 0, sail: 1 }); goal.set(rand() * 60 - 30, 0, TUNE.leg_m); level(0); ui.show(true); ui.san(V.san);
    far('helm', V.night === 1 ? '錨起了。舵你要就拿去，不拿我來。' : '錨起了。下一個地方，也不上岸。', 4); S.meet = V.register ? 9e9 : 95;
    if (V.night === 1) ui.call('chum', CALLS.sail, 5); else if (nextUp(V.night, heard) >= 0) ui.call('chum', CALLS.more, 5);
  }
  const farAt = Object.fromEntries(Object.entries({ stove: [1, 2.2, -1.2], helm: [0.1, 2.6, -6.5], net: [1.2, 2, 4.2], lamp: [-0.8, 2.1, 0.6], mute: [2, 2.3, 1.7] }).map(([k, [x, y, z]]) => [k, [x * BIG, y, z * BIG]]));
  function far(id, text, sec) { const i = CREW.findIndex((c) => c.id === id); ui.say('far', CREW[i].name, text, at(...farAt[id]), sec); snd.play('talk', i * 0.6); }
  function sailing(dt, I) {
    if (Math.abs(I.x) > 0.1) { if (S.idle > 5) ui.note('你掌舵。放手老舵就接回去。'); S.idle = 0; S.steered += dt; } else S.idle += dt;
    S.orbit -= I.dx * 0.005; S.tilt = clamp(S.tilt + I.dy * 0.003, 0.05, 0.9); if (S.idle > 2 && !I.dx) S.orbit *= 1 - dt * 0.5;
    const off = Math.hypot(hull.x - goal.x, hull.z - goal.z); let helm = S.idle < 4 ? I.x : crewHelm(hull, goal.x, goal.z), cloth = I.y > 0.4 ? 1.12 : I.y < -0.4 ? 0.3 : 1; // W a little more sail, S nearly none
    if (off > 520) helm = crewHelm(hull, goal.x, goal.z); const keep = keepOff(hull, goal, helm); helm = keep.helm; if (keep.turned && S.clock > S.turned) { S.turned = S.clock + 12; far('helm', '淺了。再過去就是岸。', 3.4); }
    if (S.phase === 'sign' || S.hail) cloth = 0.12; hull.update(dt, wind, helm, cloth);
    if (hull.z > S.meet && !S.hail) customs();
    if (off < 34 && !S.busy && S.phase === 'sail') arrive();
    ui.goal(S.hail ? '關船靠過來了。' : V.night === 1 && S.clock < 14 ? (ui.touch ? '左下拖曳掌舵，往下拉會慢。不動手，老舵會開。' : 'A、D 掌舵，W、S 快慢。不動手，老舵會開。') : `離下錨處 ${Math.max(10, Math.round(off / 10) * 10)} 公尺`);
    ui.action(V.night > 1 && !S.hail && S.clock > 3 ? '睡到下錨' : null);
  }
  async function customs() {
    S.hail = { t: 0 }; launch.visible = true; snd.play('bell'); far('helm', '關船。紙要寫，人要數。', 3.4); await wait(5.6); S.phase = 'sign'; ui.say('off', '關員', '停一下。船上幾個人？', (v) => officer.bones.head.getWorldPosition(v).add(V3(0, 0.5, 0)), 4);
    const form = make('dl', 's-form'), row = (k, v) => { const d = make('div'); d.append(make('dt', '', k), typeof v === 'string' ? make('dd', '', v) : v); form.append(d); }; row('船名', '半日閒'); row('上岸人數', '〇');
    const step = make('dd', 's-step'), less = make('button', '', '−'), out = make('output', '', '5'), more = make('button', '', '+'); less.type = more.type = 'button'; less.setAttribute('aria-label', '少一人'); more.setAttribute('aria-label', '多一人'); let n = 5; const set = (d) => { n = clamp(n + d, 4, 8); out.textContent = n; snd.play('knock'); }; less.onclick = () => set(-1); more.onclick = () => set(1); step.append(less, out, more); row('在船人數', step);
    await ui.card({ title: '出入境登記', text: ['甲板上看得見五個：灶姐、老舵、網仔、燈婆、阿默。'], body: form, buttons: [{ label: '簽名', value: 1, main: true }] });
    V.sign(n); snd.play('stamp'); ui.stamp('已登記'); await wait(1.1); ui.say('off', '關員', `${many(V.register)}。晚上自己數一次，對得上再睡。`, (v) => officer.bones.head.getWorldPosition(v).add(V3(0, 0.5, 0)), 3.6); S.phase = 'sail'; S.hail.leave = true; S.meet = 9e9; await wait(5); S.hail = null; await wait(4); launch.visible = false;
  }
  function launchMove(dt) { if (!launch.visible) return; const side = V3(2.8 * BIG + 2.1, 0, 0.5), from = V3(34, 0, 46), h = S.hail; S.near = S.near ?? 0; S.near += ((h && !h.leave ? 1 : 0) - S.near) * Math.min(1, dt * (h && !h.leave ? 0.75 : 0.35)); const k = S.near, p = from.multiplyScalar(1 - k).add(side.multiplyScalar(k)); p.applyAxisAngle(V3(0, 1, 0), hull.h); launch.position.set(hull.x + p.x, 0, hull.z + p.z); launch.position.y = seaAt(launch.position.x, launch.position.z, S.t) * 0.7; launch.rotation.set(0, hull.h + Math.PI * (h && !h.leave ? 1 : 1) + (1 - k) * 0.5, seaAt(launch.position.x + 1, launch.position.z, S.t) * 0.12, 'YXZ'); }

  // --- at anchor, by day ---
  async function arrive() {
    await wipe(() => { S.phase = 'day'; S.clock = 0; S.mode = 'walk'; S.called = null; level(2); crew.forEach((c) => { c.on = true; c.p.group.visible = true; stand(c, POSTS[c.i], DAY[c.i]); }); Object.assign(me, { x: SPOT.fish[0] + 0.75, z: 0.5, yaw: -1.5, pitch: 0.02, eye: 1.5 }); S.lit = [0, 0, 0, 0]; S.fishEnd = 0; S.bottle = 'none'; S.hush = false; });
    fx.splash(...shipToWorld(-2 * BIG, M.WATER, 7 * BIG).toArray(), 2.4); snd.play('splash'); ui.shout('噗通', 0.7, 0.55, '#8fd6d6'); ui.note(`${V.place.name}。${V.place.line}`, 5.5); if (V.night === 1) ui.call('chum', CALLS.day, 7);
  }
  const TO = { fish: '釣竿', stove: '灶', call: '喊話筒', bell: '鐘', table: '桌' };
  function wants() { // the next thing worth doing, never a must
    const d = V.day; if (d.dish) return ['bell', '找人說話，或敲鐘收一天。']; if (d.hold) return ['stove', `把${d.hold.name}拿去灶台。`]; if (S.called === null && S.fishEnd) return ['call', V.place.ask + '，岸上會送菜。']; return ['fish', '今天還沒有菜。去釣。'];
  }
  function targets() {
    const list = [], d = V.day, P = AIM, add = (id, x, z, r, label, run, h = 1) => list.push({ id, x, z, r, label, run, h });
    if (S.phase === 'day') {
      if (!d.dish) { if (!d.hold) add('fish', ...P.fish, 1.5, '下鉤', fishing); else add('stove', ...P.stove, 1.6, '下鍋', cooking); }
      if (S.called === null) add('call', ...P.call, 1.25, V.place.ask, calling); add('bell', ...P.bell, 1.1, '敲鐘收工', () => dusk()); add('paper', ...P.paper, 1, '看名冊', () => book());
      if (S.bottle === 'float') add('jar', ...P.jar, 1.4, '撈起瓶子', letter);
      for (const c of crew) { const h = due(c.i); add('c' + c.i, c.x, c.z, 1.55, !h ? `跟${who(c.i)}說話` : !V.errand.held ? `聽${who(c.i)}說` : h.kind === 'thing' ? `把${h.item}交給${who(c.i)}` : `替${who(h.from)}傳話`, () => (!h ? chat(c) : V.errand.held ? pass(c) : take(c)), 1.3); if (h) list.at(-1).due = true; }
    } else if (S.phase === 'night' && !S.end) {
      const all = guest ? [...crew, guest] : crew; for (const c of all) if (c.on && c.count) add('c' + c.i + (c.guest ? 'g' : ''), c.x, c.z, 2.3, S.pointing ? '多的是這個' : urged(c) ? `聽${CREW[c.i].name}說` : V.asks > 0 ? `問${CREW[c.i].name}一句` : null, () => (S.pointing ? verdict('more', c.guest ? 'guest' : c.i) : ask(c)), 1.3);
    }
    return list;
  }
  function choose() { const fx_ = Math.sin(me.yaw), fz = Math.cos(me.yaw); let best = null, score = 9; for (const t of targets()) { if (!t.label) continue; const dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz); if (d > t.r) continue; const dot = (dx * fx_ + dz * fz) / (d || 1); if (dot < 0.45 && d > 0.5) continue; const s = d / t.r - dot * 1.2 + (S.phase === 'day' && t.id[0] === 'c' && t.id !== 'call' ? (t.due ? 0.15 : 0.9) : 0); if (s < score) { score = s; best = t; } } return best; }
  function press() {
    if (S.busy || ui.veil) return; if (S.phase === 'sail') { if (V.night > 1 && !S.hail && S.clock > 3) arrive(); return; }
    if (S.mode === 'fish') { const L = S.line; if (L.strike()) { snd.play('bite'); ui.shout('中！', 0.42, 0.44); ui.unpin('bite'); } else if (L.state === 'wait') { ui.note('還沒。等浮標沉下去。', 1.8); } return; }
    if (S.mode === 'cook') return dishUp(); if (S.mode === 'walk' && target) target.run();
  }
  function chat(c) { const r = V.talk(c.i), id = CREW[c.i].id; c.look = 5; if (id === 'mute') snd.play('knock'); say(c.i, r.line, 4.2); if (r.first) { ui.note(habitOf(CREW[c.i], tales.told), 3); } }

  // errands: one person asks, another gets it, and passes you the next
  const due = (i) => { const h = S.hush ? null : V.errand.hop; return h && i === (V.errand.held ? h.to : h.from) ? h : null; };
  const wish = () => { const h = S.hush || S.phase !== 'day' ? null : V.errand.hop; return !h ? null : !V.errand.held ? `${who(h.from)}有事託你。` : h.kind === 'thing' ? `把${h.item}拿給${who(h.to)}。` : `替${who(h.from)}帶句話給${who(h.to)}。`; };
  function hoist() { drop(flags); flags = put(M.bunting(V.errand.ties, V.errand.mine), ship); }
  function holdUp() { const h = !S.hush && V.errand.held && V.errand.hop?.kind === 'thing' ? V.errand.hop : null, key = h?.item ?? null; if (S.inHand === key) return; S.inHand = key; drop(parcel); parcel = h ? put(M.handParcel(h.shape, h.color), hand) : null; }
  function take(c) { const h = V.errand.offer(c.i); if (!h) return; c.look = 8; say(c.i, h.ask, longer(h.ask)); ui.note(h.kind === 'thing' ? `接過${h.item}。給${who(h.to)}。` : `記住了。帶給${who(h.to)}。`, 3.4); }
  async function pass(c) {
    const h = V.errand.hop; let way_ = 0; if (!h) return;
    if (h.kind === 'word') { way_ = await ui.card({ title: `替${who(h.from)}跟${who(c.i)}說`, text: [`${who(h.from)}：${h.ask}`, '·怎麼說？'], stack: true, buttons: [...h.say.map((t, k) => ({ label: t.text, value: k })), { label: '等一下再說', value: null }], cancel: null }); if (way_ === null || S.phase !== 'day') return; }
    const r = V.deliver(c.i, way_); if (!r) return; S.hush = true; c.look = 9; ui.san(V.san); say(c.i, r.text, longer(r.text)); snd.play('tie', V.errand.tied); if (r.first) { hoist(); ui.note(`${who(h.from)}和${who(c.i)}，打了一個結。`, 3); }
    const day = V.night, here = () => V.night === day && S.phase === 'day'; await wait(Math.min(4.6, longer(r.text)));
    if (r.next && here()) { c.look = 8; say(c.i, r.next.ask, longer(r.next.ask)); } S.hush = false; if (!r.end || !here()) return;
    if (r.next) { await wait(2.4); hoist(); } if (!here()) return; snd.play('right'); ui.shout('結', 0.5, 0.36, '#f2a9b4'); ui.note(r.end, 5.5); if (r.full) { await wait(5.8); if (here()) ui.note('十條線都打了結。每一條，都從你手上過。', 6); }
  }

  // a letter from outside, or one of the crew's own
  async function letter() {
    snd.play('splash'); fx.splash(flask.position.x, 0.1, flask.position.z, 1);
    if (!calm) { S.bottle = 'haul'; S.haul = 0; S.busy = true; await wait(0.7); S.busy = false; } S.bottle = 'read'; flask.visible = false; snd.play('bowl');
    const b = pickBottle(mail.list, V.letters, V.night), box = make('div'), page_ = make('blockquote', 's-letter', b.text), a = make('a', '', '寫一封，放進海裡（到 GitHub，會公開）'); page_.append(make('cite', '', b.crew ? `${who(b.who)}，就在這艘船上` : b.from || '沒有署名')); a.href = WRITE_URL; a.target = '_blank'; a.rel = 'noopener noreferrer';
    box.append(page_, make('p', 'fine', b.crew ? (mail.ok ? '這封是船上的人寫的。海裡還沒有別人的信。' : '這封是船上的人寫的。外面的信這次沒漂到。') : '別的玩家寫的，層主看過才放進海裡。'), a, make('p', 'fine', '會開新分頁，要登入 GitHub。你的信和帳號會公開，看過才會漂進來。'));
    const r = await ui.card({ title: '漂流瓶', mid: true, body: box, buttons: [{ label: '唸給大家聽', value: 1, main: true }, { label: '放回海裡', value: 0 }], cancel: 0 }); V.read(b.n);
    if (r) { V.feel(TUNE.bottle); ui.san(V.san); const [i, t] = HEARD[(V.night - 1) % HEARD.length]; crew[i].look = 6; ui.note(`${who(i)}：${t}`, 4.4); snd.play('talk', i * 0.6); } else { snd.play('splash'); fx.splash(...shipToWorld(3.6 + RAIL, M.WATER, 4.2).toArray(), 1.4); }
  }
  function drift(dt, real) { // it comes alongside once a day, to port, far enough out to be seen over the rail
    if (S.bottle === 'none' && S.clock > 16 && S.mode === 'walk' && !S.busy) { S.bottle = 'float'; S.adrift = 0; flask.visible = true; ui.note('靠外海那邊，漂來一個瓶子。', 3); }
    if (S.bottle === 'haul') { const k = Math.min(1, (S.haul += real) / 0.7); ui.unpin('jar'); flask.position.lerpVectors(S.from, cam.localToWorld(V3(0, -0.16, -0.8)), k * k * (3 - 2 * k)); flask.position.y += 1.1 * k * (1 - k) * 4 * 0.5; flask.rotation.set(0.4 * (1 - k), 1 + k * 2, 0.9 * (1 - k)); flask.scale.setScalar(1.7 - 1.1 * k); return; }
    if (S.bottle !== 'float') { ui.unpin('jar'); return; } if (!ui.pins.some((p) => p.key === 'jar')) ui.pin('s-way mint', (v) => v.copy(flask.position).add(V3(0, 0.5, 0)), { text: '瓶子', key: 'jar' }); S.adrift += dt; const k = 1 - sm(S.adrift, 0, 7), x = 8.3 + RAIL + k * 6, z = 4.3 + k * 11; flask.position.set(x, seaAt(x, z, S.t, 0.6) + 0.06, z); flask.rotation.set(0.5 + 0.2 * Math.sin(S.t * 1.1), S.t * 0.13, 0.9 + 0.16 * Math.sin(S.t * 1.7)); flask.scale.setScalar(1.7); if (S.tick && S.beat % 22 === 0) fx.put(2, x, 0.06, z, 1.1, 1.1, 0xe8f6f2); S.from = flask.position.clone();
  }

  // fishing
  function fishing() { S.mode = 'fish'; Object.assign(me, { x: SPOT.fish[0], z: SPOT.fish[1] }); S.line = new Line(rand); S.line.cast(); S.cast = { x: -9 - RAIL, z: 0.6, pull: 0 }; snd.play('cast'); setTimeout(() => snd.play('splash'), 520); rod.visible = true; }
  function fishTick(dt, I) {
    const L = S.line, pull = I.y < -0.55, hold = I.hold || pull; if (L.state === 'bite' && pull && !S.pulled) press(); S.pulled = pull; // S, or the stick drawn back, is the same as the button
    const ev = L.update(dt, L.state === 'fight' ? I.lean : 0, hold && L.state !== 'bite' && L.state !== 'wait'), c = S.cast; ui.leanOn(ui.touch && L.state === 'fight', -L.pull);
    const fight = L.state === 'fight'; c.pull += ((fight ? L.pull : 0) - c.pull) * dt * 3; c.x = -5 - RAIL - 4.6 * (L.left ?? 1) * (L.state === 'landed' ? 0.2 : 1) + (fight ? Math.sin(S.t * 3) * 0.3 : 0); c.z = 0.6 - c.pull * 2.6 + Math.sin(S.t * 0.7) * 0.2; // pulling right = towards +z seen from the starboard rail is left
    const w = shipToWorld(c.x, 0, c.z), y = seaAt(w.x, w.z, S.t, 0.6) + (L.state === 'bite' ? -0.22 + 0.1 * Math.sin(S.t * 17) : 0.02); bob.visible = true; bob.position.set(w.x, y, w.z); bob.rotation.z = fight ? c.pull * 0.9 : 0.1 * Math.sin(S.t);
    if ((fight || L.state === 'bite') && S.beat % 4 === 0 && S.tick) fx.put(2, w.x, 0.08, w.z, 1.5, 0.7, 0xe8f6f2); if (fight && S.beat % 7 === 0 && S.tick) fx.splash(w.x, 0, w.z, 0.9); if (L.state === 'tired' && hold && S.beat % 3 === 0 && S.tick) snd.play('reel');
    if (ev === 'bite') { snd.play('bite'); ui.shout('咚', 0.5, 0.4, '#ffd25a'); fx.splash(w.x, 0, w.z, 1); } if (ev === 'tired') { snd.play('count', 3); ui.note('牠累了。按住收線。', 2.2); }
    if (ev === 'again') ui.note('又醒了。再撐一下。', 1.8); if (ev === 'missed') { ui.note('跑了。餌還在，下一條會等久一點。', 2.4); L.cast(); } if (ev === 'slipped') { snd.play('snap'); ui.shout('溜', 0.5, 0.42, '#f2795a'); ui.note('線溜出去一段，魚還在。換邊頂。', 2.8); }
    if (ev === 'landed') return land(L.fish);
    S.strain = L.strain; const side = L.pull > 0 ? '右' : '左', anti = L.pull > 0 ? '左' : '右'; if (fight && !S.told) { S.told = true; ui.note('一直按住也釣得到。往反方向頂，比較快。', 4); }
    ui.goal(L.state === 'wait' ? '等浮標沉下去。' : L.state === 'bite' ? (ui.touch ? '沉了。點一下畫面。' : '沉了。按 E。') : fight ? `魚往${side}跑，往${anti}頂。` : '按住收線。'); ui.action(fight ? '撐住' : L.state === 'tired' ? '收線' : '提竿', fight || L.state === 'tired' ? '按住' : ''); ui.gauge(fight || L.state === 'tired' ? L.strain : null, L.strain > 0.7); ui.side([{ label: '收竿不釣', key: 'Q', run: endFish }]);
  }
  function endFish() { S.mode = 'walk'; S.line = null; rod.visible = wire.visible = bob.visible = false; ui.leanOn(false); ui.gauge(null); S.fishEnd = 1; }
  async function land(f) {
    V.caught(f); endFish(); S.busy = true; snd.play('land'); ui.shout('上船', 0.5, 0.36, '#ffd25a'); fx.splash(...shipToWorld(-3.4 - RAIL, M.WATER, 0.6).toArray(), 2); tint.uniforms.uTint.value.setRGB(...rgb(f.color)); meat.visible = true; S.leap = 0;
    await wait(1.5); meat.visible = false; S.leap = null; S.busy = false; ui.note(`${f.name}。今晚有菜了。`, 2.8); const c = 4; say(c, '（他敲了兩下船舷。）', 2.6); snd.play('knock');
  }

  // a colour, or an exhibit, is an address
  async function calling() {
    const spots = V.place.spots, i = await ui.card({ title: V.place.id === 'sheko' ? '喊哪一個顏色？' : '點哪一件展品？', text: [V.place.id === 'sheko' ? '岸上的人認顏色，不認名字。' : '被點到的那一件，燈會亮。'], buttons: [...spots.map((s, k) => ({ label: s.name, sub: s.gives, color: s.color, value: k })), { label: '不喊了', value: -1 }], cancel: -1, onFocus: (k) => { S.peek = k; } });
    S.peek = -1; if (i < 0) return; S.called = i; S.lit = [0, 1, 2, 3].map((k) => (k === i ? 1 : 0)); snd.play('call'); ui.shout(`${spots[i].name}——`, 0.5, 0.34, spots[i].color); await wait(1.3); ui.shout('喂——', 0.5, 0.3, '#f3e8cf', 5); ui.note('岸上有人應。舢舨出來了。', 3); const treat = V.treat(i); S.trade = { t: 0, i, step: 'come', treat }; if (treat && !sweet) sweet = put(M.bananaBoat(), trader); if (sweet) sweet.visible = treat; plain.visible = !treat; rower.group.position.y = treat ? 0.42 : 0.08; trader.visible = true;
  }
  function trading(dt) {
    const T = S.trade; if (!T) return; T.t += dt; const a = V3(-SHORE + 21, 0, 4 + (T.i - 1.5) * 9), b = V3((T.treat ? -6.1 : -4.35) - 2.8 * (BIG - 1), 0, T.treat ? -1.5 : -2.5), L = 15, k = T.step === 'come' ? Math.min(1, T.t / L) : T.step === 'wait' ? 1 : Math.max(0, 1 - T.t / L), e = k * k * (3 - 2 * k), z0 = a.z, p = a.lerp(b, e); p.z = z0 + (b.z - z0) * Math.min(1, sm(e, 0, 0.62)); /* round the fishing line */ trader.position.set(p.x, seaAt(p.x, p.z, S.t, 0.6) + 0.02, p.z);
    const turn = T.step === 'go' ? -1.5 + Math.min(1, T.t / 2) * 0 : 1.5 - sm(k, 0.86, 1) * 1.5; trader.rotation.set(0, turn, Math.sin(S.t * 1.3) * 0.05, 'YXZ'); if (S.tick && S.beat % 8 === 0 && T.step !== 'wait') fx.put(2, p.x, 0.07, p.z, 2.2, 0.9, 0xe8f6f2);
    if (T.step === 'come' && k >= 1) { Object.assign(T, { step: 'wait', t: 0 }); const s = V.place.spots[T.i], used = !V.day.dish; V.basket(T.i); ui.say('row', '划船的', T.treat ? `${s.gives}。你們那艘是巧克力，我就划香蕉來配。` : `${s.gives}，${s.name}叫我送來的。`, (v) => rower.bones.head.getWorldPosition(v).add(V3(0, 0.5, 0)), 4); snd.play('talk', 2); if (T.treat) { V.feel(TUNE.treat); ui.san(V.san); ui.shout('香蕉船', 0.5, 0.3, '#f7d552'); } if (used) ui.note(`收到${s.gives}。${V.day.hold ? V.dishName + '，可以下鍋了。' : '等一條魚。'}`, 3.4); }
    if (T.step === 'wait' && T.t > 5.5) Object.assign(T, { step: 'go', t: 0 }); if (T.step === 'go' && T.t > L) { S.trade = null; trader.visible = false; }
  }
  const sm = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // cooking: the fish, the smoke and the sound are the timer
  const STEPS = [[0, null], [0.6, [0.93, 0.78, 0.5]], [0.92, [0.9, 0.58, 0.2]], [1.15, [0.5, 0.27, 0.12]], [1.45, [0.1, 0.08, 0.08]]];
  function cooking() { S.mode = 'cook'; Object.assign(me, { x: SPOT.stove[0], z: SPOT.stove[1] }); S.cook = { d: 0, name: V.dishName, raw: rgb(V.day.hold.color), said: 0 }; meat.visible = true; meat.position.set(...WOK); meat.rotation.set(0, 0.5, 0); ui.shout('滋——', 0.56, 0.42, '#ffd25a'); S.fire = fx.put(5, 0, 0, 0, 0.42, -0.9, 0xf06a22); }
  function cookTick(dt) {
    const C = S.cook; C.d += dt * TUNE.cook; const d = C.d; let a = STEPS[0], b = STEPS[1]; for (let i = 0; i < STEPS.length - 1; i++) if (d >= STEPS[i][0]) { a = STEPS[i]; b = STEPS[i + 1]; } const k = clamp((d - a[0]) / (b[0] - a[0]), 0, 1), ca = a[1] ?? C.raw; tint.uniforms.uTint.value.setRGB(...ca.map((v, i) => v + (b[1][i] - v) * k)); meat.position.y = WOK[1] + Math.abs(Math.sin(S.t * 9)) * 0.012;
    const w = shipToWorld(WOK[0] - 0.44, 0.36, WOK[2]); S.fire.x = w.x; S.fire.y = w.y; S.fire.z = w.z; snd.fry = 0.35 + Math.min(1, d) * 0.6; const g = d < 0.8 ? 0xf4ead6 : d < 1.03 ? 0xe2c07a : 0x35313c; if (S.tick && S.beat % (d > 1 ? 3 : 6) === 0) { const s = shipToWorld(WOK[0] + (rand() - 0.5) * 0.3, 1.1, WOK[2] + (rand() - 0.5) * 0.25); fx.put(1, s.x, s.y, s.z, 0.26, 1.5, g, { v: [0.12, 0.55, 0.1], grow: 0.35, alpha: 0.9 }); }
    const hint = (n, at_, t) => { if (d > at_ && C.said < n) { C.said = n; say(0, t, 2.2); } }; if (V.night < 3) { hint(1, 0.3, '看顏色。聽聲音。'); hint(2, 0.84, '現在。'); } hint(3, 1.08, '你在等什麼？');
    ui.goal(`${C.name}。金黃就起鍋。`); ui.action('起鍋'); ui.side([]); if (d > 1.6) dishUp();
  }
  async function dishUp() {
    const C = S.cook, taste = tasteOf(C.d); if (!C) return; S.mode = 'wait'; snd.fry = 0; fx.drop(S.fire); snd.play('bowl'); ui.shout(taste.q >= 1 ? '香' : taste.q > 0.3 ? '好了' : taste.id === 'raw' ? '生' : '焦', 0.55, 0.4, taste.q >= 0.6 ? '#ffd25a' : '#9fb0b4'); V.serve(C.d); ui.san(V.san); S.cook = null; meat.visible = false; ui.note(`${C.name}。${taste.text}。${V.day.fresh ? '食譜多了一頁。' : ''}`, V.day.fresh ? 3.6 : 2.6); ui.action(null); await wait(1.5); meal();
  }
  async function meal() {
    await wipe(() => { S.phase = 'eat'; S.mode = 'eat'; ui.clearPins(); crew.forEach((c, i) => stand(c, SEATS[i], 'eat')); Object.assign(me, { x: SPOT.eat[0], z: SPOT.eat[1], yaw: 0.02, pitch: -0.2, eye: 1.04 }); meat.visible = true; meat.position.set(THING.table[0] * BIG, 0.6, THING.table[1] * BIG); S.lit = V.day.spot === null ? S.lit : S.lit; }); ui.goal('開飯。'); ui.action(null); ui.side([]); let skip = false; ui.side([{ label: '先吃完', key: 'Q', run: () => { skip = true; } }]);
    for (const [i, t] of mealTalk(V)) { if (skip) break; snd.play('bowl'); say(i, t, 3.4); await wait(1.9); } await wait(skip ? 0.1 : 1.9);
    await wipe(() => { S.phase = 'day'; S.mode = 'walk'; ui.clearPins(); ui.side([]); meat.visible = false; crew.forEach((c) => stand(c, POSTS[c.i], DAY[c.i])); Object.assign(me, { x: -0.7, z: 2.7, yaw: -1.2, pitch: 0, eye: 1.5 }); S.clock = Math.max(S.clock, TUNE.day * 0.66); }); ui.san(V.san); ui.note('吃飽了，人就穩一點。', 2.6);
  }

  // --- night ---
  const nightPose = (i, [x]) => (i === 2 && Math.abs(x) < 1.3 * BIG ? 'mend' : Math.abs(x) > 1.8 * BIG ? 'rail' : 'stand');
  async function dusk() {
    if (S.busy || S.phase !== 'day') return; S.busy = true; if (S.mode === 'fish') endFish(); if (S.mode === 'cook') { snd.fry = 0; fx.drop(S.fire); S.cook = null; meat.visible = false; } S.mode = 'wait'; ui.action(null); ui.side([]); for (let i = 0; i < 3; i++) { snd.play('bell'); ui.shout('噹', 0.4 + i * 0.1, 0.34 + 0.05 * (i % 2), '#ffd25a', -12 + i * 10); await wait(0.62); }
    await wipe(() => {
      S.phase = 'night'; S.mode = 'walk'; S.clock = 0; S.counted = 0; S.pointing = false; S.end = false; S.asked = false; level(2); hours.to('night', 1); const plan = V.startNight(), { crew: posts, extra } = deal(plan, rand); S.lit = V.place.id === 'sheko' ? [0.9, 0.9, 0.9, 0.9] : [1, 0, 0, 0];
      crew.forEach((c, i) => { c.on = V.present[i]; c.p.group.visible = c.on; stand(c, posts[i], nightPose(i, posts[i])); }); if (guest) { L2.remove(guest.p.group); guest = null; } melt.uniforms.uMelt.value = 0;
      if (extra) { const p = body(CREW[plan.who].id, melt, null); L2.add(p.group); guest = { i: plan.who, p, guest: true, on: true, look: 0, k: 9 }; stand(guest, extra, 'stand'); } moored.visible = plan.kind !== 'ashore'; lamp.visible = true; Object.assign(me, { x: -0.65, z: 2.5, yaw: 0.15, pitch: -0.05, eye: 1.5 });
    });
    ui.san(V.san); ui.note(V.night === 1 ? `名冊上${many(V.register)}人。提燈，走近，照到臉才算。` : `第 ${V.night} 夜。點名。`, 4.6); if (V.night === 1) ui.call('chum', CALLS.night, 6);
  }
  function see(dt) { // count by light: near, in frame, nothing in between
    const half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect);
    for (const c of guest ? [...crew, guest] : crew) { if (!c.on || c.count) continue; const ok = lit(me.x, me.z, c.x, c.z) && faced(me, c.x, c.z, half);
      c.seen = ok ? c.seen + dt : Math.max(0, c.seen - dt); if (c.seen < 0.5) continue; c.count = ++S.counted; c.look = 3; const n = c.count; snd.play('count', n); if (CREW[c.i].id === 'mute' && !c.guest) snd.play('knock'); ui.pin('s-num', head(c.p), { text: NUM[n], key: 'n' + n }); const id = CREW[c.i].id; ui.say('r' + n, CREW[c.i].name, tales.reply(id, !!c.guest), (v) => head(c.p)(v).add(V3(0, 0.26, 0)), tales.done(id) ? 2.8 : 2); }
  }

  // stories: the count itself opens them (97), at most one a night
  const tonight = (ok = false) => ({ night: V.night, dish: !!V.day.dish, fish: !!V.day.fish, helm: S.steered > 0.6, asked: S.asked, counted: S.counted, lit: crew.filter((c) => c.on && c.count).map((c) => CREW[c.i].id), odd: ['guest', 'ashore'].includes(V.plan?.kind) ? CREW[V.plan.who]?.id : null, ok });
  const urged = (c) => !!S.urge && !c.guest && CREW[c.i].id === S.urge;
  const pose1 = (id, beats) => ui.pics.get(id, 'full', beats[0].mood ?? ''); // have the first picture taken before the page opens
  function urge() {
    const id = S.phase === 'night' && !S.end && !S.pointing && S.mode === 'walk' ? tales.next(tonight(), S.urge) : null; if (S.urge === id) return; S.urge = id; ui.unpin('urge'); if (!id) return; pose1(id, taleOf(id).parts[0].beats);
    const c = crew.find((p) => CREW[p.i].id === id); ui.pin('s-way rose', (v) => head(c.p)(v).add(V3(0, 0.14, 0)), { text: '有話說', edge: true, low: true, key: 'urge' }); if (S.urgedOn !== V.night) { S.urgedOn = V.night; ui.note(`${CREW[c.i].name}好像有話要說。`, 3); }
  }
  // Told tonight, finished in the morning: what it leaves is there when you wake up.
  async function tell(id) {
    const t = taleOf(id); S.wrote = null; if (!await ui.tale({ id, title: t.title, parts: t.parts, card: tales.card, last: '記住了' })) return false;
    tales.tell(id, V.night); if (S.wrote) tales.card = S.wrote; keepTales(); return true;
  }
  async function reread(id) { const t = taleOf(id); S.wrote = null; if (await ui.tale({ id, title: t.title, parts: [...t.parts, { hour: 'dawn', beats: t.coda }], card: tales.card, last: '闔上' }) && S.wrote && tales.has(id)) { tales.card = S.wrote; keepTales(); } }
  async function hail() { // channel six calls you
    snd.play('static'); pose1('chum', taleOf('chum').parts[0].beats); if (await ui.card({ title: '第六頻道在叫你。', text: ['BIG CHUM 還沒睡。她說，只耽誤你一下。'], buttons: [{ label: '接起來', sub: '約\u00a02\u00a0分\u2060鐘', value: 1, main: true }, { label: '明天再說', value: 0 }], cancel: 0 })) await tell('chum');
  }
  async function morning(night) { // the rest of it, then what has changed
    const ids = [...tales.due]; for (const id of ids) { const t = taleOf(id); await ui.tale({ id, title: t.title, parts: [{ hour: 'dawn', beats: t.coda }], card: tales.card, last: '早安' }); } if (!ids.length) return ids;
    tales.dawn(night); keepTales(); if (ids.includes('net')) { coat = 'six'; Object.assign(net, { story: true, skin: 'six' }); if (!dry) storageSet(net, CREW_SAVE_KEY); }
    for (const c of crew) { const id = CREW[c.i].id; if (!ids.includes('lamp') && !(ids.includes('net') && id === 'net') && !(ids.includes('chum') && id === 'helm')) continue; const old = c.p; c.p = body(id); c.p.group.position.copy(old.group.position); c.p.group.rotation.copy(old.group.rotation); L2.add(c.p.group); drop(old.group); old.body.skeleton.dispose(); ui.pics.forget(id); }
    leave(); return ids;
  }
  async function ask(c) {
    const id = CREW[c.i].id, more = urged(c), oil = V.asks > 0;
    c.look = 9; const key = await ui.card({ title: more ? `${CREW[c.i].name}有話說` : `問${CREW[c.i].name}`, text: [oil ? `燈油還夠問 ${V.asks} 句。白天發生的事，在場的人才答得對。` : '燈油用完了。聽人說話不用燈油。'], stack: true, buttons: [...(more ? [{ label: `坐下來，聽${ta(id)}說`, sub: '一段故事，約 2 分鐘，不用燈油', value: 'tale', main: true }] : []), ...(oil ? Object.entries(FACTS).map(([k, f]) => ({ label: f.q, value: k })) : []), { label: more && !oil ? '等一下' : '不問了', value: null }], cancel: null }); if (!key) return;
    if (key === 'tale') { if (await tell(id)) ui.note(`「${taleOf(id).title}」，記住了。`, 3.4); return; }
    S.asked = true; const t = V.ask(c.i, key, !!c.guest); ui.say('c' + c.i + !!c.guest, CREW[c.i].name, t, (v) => head(c.p)(v).add(V3(0, 0.26, 0)), 5); snd.play('talk', c.i * 0.6);
  }
  async function write() {
    if (S.busy || ui.veil || S.end) return; if (S.counted < 3) { ui.note(`你才數到${many(S.counted)}。再走一圈。`, 2.4); return; }
    const a = await ui.card({ title: `你數到${many(S.counted)}。名冊上寫${many(V.register)}。`, text: [V.night === 1 ? '船上的人，都數到了嗎？' : '今晚怎麼寫？'], buttons: [{ label: '齊', value: 'even' }, { label: '多', value: 'more' }, { label: '少', value: 'less' }, { label: '再看一次', value: null }], cancel: null }); if (!a) return;
    if (a === 'more') { S.pointing = true; ui.note('多的是哪一個？走過去指。', 3.4); return; } verdict(a, null);
  }
  async function verdict(answer, who) {
    const r = V.judge(answer, who), k = V.plan.who; if (CREW[who]) r.text = r.text.replace(CREW[who].reply, tales.reply(CREW[who].id)); S.pointing = false; snd.play(r.ok ? 'right' : r.end ? 'wrong' : 'page'); ui.san(V.san); if (!r.end) { ui.note(r.text, 4.2); return; }
    S.end = true; ui.action(null); ui.side([]); ui.goal(''); S.mode = 'wait';
    if (V.plan.kind === 'guest' && guest) { snd.play('guest'); S.melt = 0; const s = shipToWorld(guest.x, 0.05, guest.z); for (let i = 0; i < 3; i++) fx.put(2, s.x, s.y, s.z, 1.3, 0.9, 0x8fd6d6, { wait: i * 0.4 }); if (r.ok) { me.yaw = Math.atan2(guest.x - me.x, guest.z - me.z); ui.shout('嘩', 0.5, 0.45, '#8fd6d6'); } }
    if (V.plan.kind === 'ashore' && r.ok) { S.trade = null; S.back = { t: 0, k }; moored.visible = true; }
    ui.note(r.text, 6); await wait(r.ok ? 5 : 5.4); if (tales.calls(tonight(r.ok))) await hail(); dawn();
  }
  async function dawn() {
    for (const id of tales.due) pose1(id, taleOf(id).coda); let e; await wipe(() => { S.phase = 'dawn'; S.mode = 'wait'; level(2); hours.to('dawn', 1); if (guest) { L2.remove(guest.p.group); guest = null; } S.back = null; crew.forEach((c) => { c.on = true; c.p.group.visible = true; stand(c, POSTS[c.i], DAY[c.i]); }); bowl.visible = V.plan?.kind === 'guest' && !V.done?.ok; Object.assign(me, { x: 0.35 * BIG, z: 4.4 * BIG, yaw: Math.PI + 0.12, pitch: 0, eye: 1.55 }); ui.place(`第${V.night}夜過了 ${V.place.name}外海`); e = V.dawn(); storageSet(V.save(), SHIP_SAVE_KEY); });
    snd.play('dawn'); ui.san(V.san); ui.goal(''); await wait(0.5); const new_ = await morning(e.night); await ui.card({ title: `第 ${e.night} 夜，${e.place}`, text: [e.note + '。', `晚飯：${e.dish ?? '沒開飯'}。`, ...(e.ring ? ['託付：走完一圈。'] : V.errand.held ? [`託付：${V.errand.hop.kind === 'thing' ? V.errand.hop.item : who(V.errand.hop.from) + '的話'}還在你口袋裡，今天再送。`] : []), ...new_.map((id) => `${taleOf(id).left}`), '·已經記進名冊。下次開船會從這裡接著走。'], buttons: [{ label: `起錨，往${placeOf(V.night).name}`, value: 1, main: true }] }); await wipe(() => { hours.to('day', 1); sail(); });
  }
  async function book() {
    if (S.busy || ui.veil) return; const ul = make('ul', 's-log'); for (const e of [...V.log].reverse().slice(0, 12)) { const li = make('li', e.ok ? '' : 'no'); li.append(make('b', '', `第 ${e.night} 夜，${e.place}：${e.note}`), e.dish ?? '沒開飯'); ul.append(li); } if (!V.log.length) ul.append(make('li', '', '還沒有寫過。'));
    const E = V.errand, all = E.tied === PAIRS.length, box = make('div'); box.append(knots(CREW.map((c) => c.name), PAIRS, E.ties, all ? '你' : null, `打了 ${E.tied} 個結，共 ${PAIRS.length} 個`), make('p', 'fine', all ? '十條線，中間那個人是你。' : `替人送到一次，兩個人之間就打一個結。現在 ${E.tied}／${PAIRS.length}。`), ul);
    const r = await ui.card({ title: `名冊：在冊${V.register ? NUM[V.register] : '未登記'}${V.register ? '人' : ''}`, mid: true, text: [`今天：${V.day.fish ? '釣到' + V.day.fish.name : '沒釣到魚'}，${V.day.dish ? '吃' + V.day.dish : '還沒開飯'}。`, ui.touch ? '·左下拖曳走路，右邊拖曳看四周，紅色按鈕做事。釣魚時點畫面提竿，按住紅色按鈕就會收上來。' : '·WASD 走路，拖曳或左右鍵看四周，E 做事，Q 次要，M 靜音，L 名冊。釣魚：E 提竿，按住 E 或 S 收線，A、D 頂魚。'], body: box, buttons: [{ label: '闔上', value: 0, main: true }, { label: '看網仔', value: 2 }, { label: '複製診斷', value: 1 }], cancel: 0 }); if (r === 2) { const p = new URLSearchParams(location.search); p.delete('radio'); p.set('region', 'crew'); location.search = p; return; } if (r === 1) { const d = await copyDiagnostics(); ui.note(d.ok ? '診斷已複製。' : '這個瀏覽器不讓複製。', 2.4); }
  }

  // --- walking ---
  function walk(dt, I) {
    me.yaw -= I.dx * 0.0052 * (S.tall ? 1.25 : 1) + I.turn * dt * 1.9; me.pitch = clamp(me.pitch - I.dy * 0.0042, -1.1, 0.9); const s = Math.sin(me.yaw), c = Math.cos(me.yaw), l = Math.hypot(I.x, I.y), k = l > 1 ? 1 / l : 1, ox = me.x, oz = me.z; let x = me.x + (s * I.y - c * I.x) * k * WALK * dt, z = me.z + (c * I.y + s * I.x) * k * WALK * dt;
    const [nx, nz] = slide(x, z, (guest ? [...crew, guest] : crew).filter((p) => p.on).map((p) => [p.x, p.z]));
    const lim = Math.max(0.1, inner(nz) - 0.3); if (x < -lim && l > 0.5 && s < -0.6 && S.phase === 'day') { S.push = (S.push ?? 0) + dt; if (S.push > 1.3 && S.clock > (S.pushNext ?? 0)) { S.pushNext = S.clock + 30; ui.note('岸在那裡。我們不過去。', 3); } } else S.push = 0; me.x = nx; me.z = nz;
    const v = Math.hypot(me.x - ox, me.z - oz) / Math.max(dt, 1e-3); S.foot += v * dt; if (S.foot > 0.95) { S.foot = 0; snd.play('step'); } me.bob += (Math.min(1, v / 2.4) - me.bob) * Math.min(1, dt * 8);
  }
  function face(x, z, y, k) { const dx = x - me.x, dz = z - me.z, yaw = Math.atan2(dx, dz), d = Math.atan2(Math.sin(yaw - me.yaw), Math.cos(yaw - me.yaw)); me.yaw += d * k; me.pitch += (Math.atan2(y - me.eye, Math.hypot(dx, dz)) - me.pitch) * k; }

  // --- frame ---
  const qa = V3(), lampC = [[1.35, 0.8, 0.36], [1.5, 0.78, 0.32], [1.1, 0.68, 0.34], [1.36, 0.92, 0.54]];
  function tick(dt) {
    S.t += dt; const b = Math.floor(S.t * 12); S.tick = b !== S.beat; S.beat = b; rig.uBeat.value = b; for (let i = timers.length - 1; i >= 0; i--) { timers[i][0] -= dt; if (timers[i][0] <= 0) timers.splice(i, 1)[0][1](); }
    S.wipe += clamp(S.wipeTo - S.wipe, -dt * 2.7, dt * 2.2); page.u.uWipe.value = calm ? (S.wipe > 0.02 ? 1 : 0) : S.wipe;
    const I = ui.read(), paused = !!ui.veil || S.busy, anchored = L2.visible; if (!paused || S.phase === 'title') S.clock += dt * (S.mode === 'fish' || S.mode === 'cook' ? 0.45 : 1);
    // hull on the water
    if (S.phase === 'title') { hull.update(dt, wind, 0, 1); if (hull.z > 260) hull.z -= 260; } else if (!anchored) { if (S.phase === 'sail') sailing(dt, I); else hull.update(dt, wind, 0, 0.05); launchMove(dt); }
    const ca = anchored ? 0.6 : 1, h = (x, z) => seaAt(x, z, S.t, ca), sn = Math.sin(hull.h), cs = Math.cos(hull.h), fa = 5 * BIG, ab = 2.2 * BIG, f = h(hull.x + sn * fa, hull.z + cs * fa), a = h(hull.x - sn * fa, hull.z - cs * fa), l = h(hull.x + cs * ab, hull.z - sn * ab), r = h(hull.x - cs * ab, hull.z + sn * ab), soft = calm ? 0.25 : 1;
    ship.position.set(hull.x, LIFT + (f + a + l + r) / 4 * 0.8 * soft, hull.z); ship.rotation.set(-(f - a) / (fa * 2) * 0.75 * soft, hull.h, ((l - r) / (ab * 2) * 0.5 - hull.rudder * hull.v * 0.008) * soft + (anchored ? Math.sin(S.t * 0.6) * 0.008 * soft : -0.03), 'YXZ'); ship.updateMatrixWorld(true); snd.speed = anchored ? 0 : hull.v / 11;
    // people are drawn on twos
    if (S.tick && anchored) for (const c of guest ? [...crew, guest] : crew) { if (!c.on) continue; M.pose(c.p, c.guest ? 'stand' : c.look > 0 && S.phase === 'night' && c.look < 3.1 && c.count ? 'answer' : c.kind, b / 12, c.k); c.look -= 1 / 12; const want = c.look > 0 && S.phase !== 'eat' ? Math.atan2(me.x - c.x, me.z - c.z) : c.f, g = c.p.group.rotation; g.y += Math.atan2(Math.sin(want - g.y), Math.cos(want - g.y)) * 0.3; if (c.guest && b % 11 === 0) { const s = shipToWorld(c.x + 0.16, 0.95, c.z); fx.put(4, s.x, s.y, s.z, 0.05, 0.4, 0x9fe0e6, { g: 7 }); } }
    if (S.tick) { if (launch.visible) M.pose(officer, 'write', b / 12, 3); if (trader.visible) M.pose(rower, S.trade?.step === 'wait' ? 'stand' : 'row', b / 12, 4); }
    if (anchored) {
      if (S.phase === 'day' && !paused) { if (S.mode === 'walk') walk(dt, I); if (S.clock > TUNE.day && S.mode !== 'wait') dusk(); } if (S.phase === 'night' && !paused && S.mode === 'walk') { walk(dt, I); see(dt); } if (S.mode === 'eat') { me.yaw = clamp(me.yaw - I.dx * 0.004, -0.9, 0.9); me.pitch = clamp(me.pitch - I.dy * 0.003, -0.6, 0.3); }
      if (S.mode === 'fish') { face(-9, S.cast.z * 0.4, 0.15, Math.min(1, dt * 4)); if (!paused) fishTick(dt, I); } if (S.mode === 'cook') { face(WOK[0], WOK[2], WOK[1] + 0.12, Math.min(1, dt * 5)); if (!paused) cookTick(dt); } trading(dt);
      if (S.back) { S.back.t += dt; const k = sm(S.back.t, 0, 4.4); moored.position.set(DINGHY[0] - (1 - k) * 22, M.WATER, DINGHY[2] + (1 - k) * 26); moored.rotation.y = 0.08 - (1 - k) * 2.4; } else moored.position.set(DINGHY[0], M.WATER + h(DINGHY[0], DINGHY[2]) * 0.3, DINGHY[2]);
      if (S.melt >= 0 && guest) { S.melt += dt * 0.5; melt.uniforms.uMelt.value = Math.min(1, S.melt); if (S.melt > 1.1) { guest.on = false; guest.p.group.visible = false; S.melt = -1; } } if (S.leap != null) { S.leap += dt; const k = Math.min(1, S.leap / 0.9); meat.position.set(-3.3 - RAIL + k * 2.1, 0.4 + Math.sin(k * 2.6) * 1.5, 0.5 + k * 0.1); meat.rotation.set(k * 5, 0.6, k * 7); meat.scale.setScalar(2.1); } else meat.scale.setScalar(S.mode === 'cook' ? 1.15 : 1);
    } else { goalSea(); }
    if (anchored && S.phase === 'day') { if (!paused || S.bottle !== 'none') drift(paused ? 0 : dt, dt); } else flask.visible = false; holdUp(); if (parcel) parcel.visible = S.phase === 'day' && S.mode === 'walk'; task(anchored && S.phase === 'day' && S.mode === 'walk' && !paused); ui.errand(anchored ? wish() : null, V.errand.held ? (V.errand.hop?.kind === 'thing' ? '物' : '話') : '託');
    if (anchored && !paused) urge(); if (!paused) teach(dt, I); prompt(paused); camera(dt); light(dt); sea.position.set(cam.position.x, 0, cam.position.z); sea.material.uniforms.uT.value = S.t; sea.material.uniforms.uCalm.value = ca; sea.material.uniforms.uFlow.value = anchored ? 1 : 0; sea.material.uniforms.uShip.value.set(hull.x, hull.z, hull.h, clamp(hull.v / 8, 0, 1)); fx.update(dt);
    if (S.mode === 'fish') wireUp(); else wire.visible = false; if (!calm && S.tick && b % 90 === 0) snd.play('creak', rand());
    // words
    if (S.phase !== 'title' && S.phase !== 'dawn') ui.place(`第${V.night}天 ${where()}`); if (anchored && !paused && S.mode === 'walk') { target = choose(); ui.action(target?.label ?? null); if (S.phase === 'day') { const [id, t] = wants(); ui.goal(t); ui.side([]); way(target?.id === id ? null : id); } else if (S.phase === 'night' && !S.end) { way(null); ui.goal(S.pointing ? '多的是哪一個？走過去指。' : `數到${many(S.counted)}。名冊${many(V.register)}。`); ui.side(S.pointing ? [{ label: '是我，我沒算自己', key: 'Q', run: () => verdict('more', SELF) }, { label: '再想想', run: () => { S.pointing = false; } }] : [{ label: '寫名冊', key: 'Q', run: write }]); } } else if (anchored) { target = null; way(null); if (S.phase !== 'day' || paused) ui.action(null); } else if (S.phase === 'sign') ui.action(null);
    snd.update(); ui.update(dt, cam);
  }
  function goalSea() { isles.position.set(hull.x * 0.86, 0, hull.z * 0.86); const v = hull.v; if (S.tick && S.beat % 5 === 0 && v > 3) { const p = shipToWorld((S.beat % 2 ? 1 : -1) * 0.7 * BIG, M.WATER, 7.8 * BIG); fx.put(0, p.x, 0.35, p.z, 1 + v * 0.07, 0.6, 0xe8f6f2, { v: [Math.cos(hull.h) * (S.beat % 2 ? 1 : -1), 0, -Math.sin(hull.h) * (S.beat % 2 ? 1 : -1)] }); } if (S.tick && S.beat % 40 === 0 && fx.list.filter((e) => e.kind === 6).length < 4) fx.put(6, hull.x + rand() * 60 - 30, 12 + rand() * 8, hull.z + 30 + rand() * 40, 2, 9, 0xf3ead2, { v: [2 - rand() * 4, 0.1, 3 + rand() * 3] }); }
  function way(id) { const key = id && S.phase === 'day' ? id : null; if (S.way === key) return; S.way = key; ui.unpin('way'); if (!key) return; const [px, pz] = AIM[key], P = [px, { fish: 1.5, stove: 1.45, call: 1.5, bell: 2.15 }[key], pz]; ui.pin('s-way', at(...P), { text: TO[key], edge: true, key: 'way' }); }
  function task(on) { const h = on && !S.hush ? V.errand.hop : null, c = h && crew[V.errand.held ? h.to : h.from], key = c && target?.id !== 'c' + c.i ? c.i + (V.errand.held ? 'b' : 'a') : null; if (S.task === key) return; S.task = key; ui.unpin('task'); if (key) ui.pin('s-way rose', (v) => head(c.p)(v).add(V3(0, 0.14, 0)), { text: V.errand.held ? `給${who(c.i)}` : `${who(c.i)}找你`, edge: true, low: true, key: 'task' }); }
  function wireUp() { const tip = rod.localToWorld(V3(...M.ROD_TIP)), end = bob.position, p = wire.geometry.attributes.position, sag = (1 - (S.strain ?? 0)) * (S.line?.state === 'wait' ? 0.7 : 0.35); for (let i = 0; i <= 12; i++) { const k = i / 12; p.setXYZ(i, tip.x + (end.x - tip.x) * k, tip.y + (end.y + 0.2 - tip.y) * k - sag * 4 * k * (1 - k), tip.z + (end.z - tip.z) * k); } p.needsUpdate = true; wire.visible = true; }
  function camera(dt) {
    if (L2.visible) {
      const sway = calm ? 0 : 1, y = me.eye + me.bob * 0.035 * Math.abs(Math.sin(S.t * 7.2)) * sway; qa.set(me.x, y, me.z); ship.localToWorld(qa); cam.position.copy(qa); cam.rotation.set(me.pitch + ship.rotation.x * 0.5 * -Math.cos(me.yaw), me.yaw + Math.PI, ship.rotation.z * 0.7 * -Math.cos(me.yaw) + ship.rotation.x * 0.7 * Math.sin(me.yaw));
      if (parcel) { parcel.position.set(S.tall ? -0.26 : -0.56, S.tall ? 0.08 : 0.06, 0); parcel.scale.setScalar(S.tall ? 0.8 : 1); parcel.rotation.set(0.12, 0.16, Math.sin(S.t * 1.6) * 0.02); }
      if (lamp) lamp.position.set(S.tall ? -0.27 : 0, S.tall ? 0.16 : 0.13, 0); // left hand on a tall screen: the buttons are on the right
      hand.position.set(S.tall ? 0.15 : 0.34, -0.33 + Math.sin(S.t * 1.6) * 0.006 - me.bob * 0.014 * Math.abs(Math.sin(S.t * 7.2)), -0.62); if (rod) { const L = S.line, s = L ? L.strain : 0; rod.rotation.set(0.06 - s * 0.28 + (L?.state === 'bite' ? -0.07 * Math.sin(S.t * 20) : 0), 0.05, -(S.cast?.pull ?? 0) * 0.34 + 0.12); lamp.rotation.set(0.05, -0.12, Math.sin(S.t * 1.9) * 0.05 + me.bob * 0.06 * Math.sin(S.t * 7.2)); }
    } else {
      const t = S.phase === 'title', ang = t ? 0.62 + Math.sin(S.t * 0.07) * 0.14 + (S.tall ? -0.1 : 0) : S.orbit + Math.PI - 0.3, d = t ? (S.tall ? 27 : 23) : S.tall ? 26 : 18.5, e = t ? 0.2 : S.tilt + 0.1, yaw = hull.h + ang, px = hull.x + Math.sin(yaw) * Math.cos(e) * d, pz = hull.z + Math.cos(yaw) * Math.cos(e) * d, py = 2.6 + Math.sin(e) * d; cam.position.set(px, Math.max(1.2, py), pz);
      const side = t && !S.tall ? 7 : 0, aim = qa.set(hull.x - Math.cos(yaw) * side, t ? (S.tall ? 2.9 : 5.6) : 5, hull.z + Math.sin(yaw) * side); if (!t) { aim.x += sn(hull.h) * 7; aim.z += Math.cos(hull.h) * 7; } cam.lookAt(aim);
    } cam.updateMatrixWorld(true);
  }
  const sn = Math.sin;
  function light(dt) {
    const p = S.clock / TUNE.day, want = S.phase === 'day' || S.phase === 'eat' ? (p < 0.55 ? 'day' : 'dusk') : S.phase === 'night' ? 'night' : S.phase === 'dawn' ? 'dawn' : 'day'; hours.to(want, Math.min(1, dt * 0.16)); const fl = 0.94 + 0.06 * Math.sin(S.beat * 1.7) * Math.sin(S.beat * 0.9), san = V.san / 100, tired = clamp(1 - san * 1.25, 0, 1) * (S.phase === 'night' ? 1 : 0.55);
    rig.uInk.value = 1.2 - tired * 0.95; rig.uDots.value = hours.dots * (0.8 + tired * 0.5); page.u.uTired.value += (tired - page.u.uTired.value) * Math.min(1, dt * 2); page.u.uMis.value = 0.35 + tired * 3.4;
    const P = rig.uLampP.value, C = rig.uLampC.value, n = hours.lamp; for (let i = 0; i < 3; i++) { const w = L2.visible || L0.visible ? shipToWorld(...M.LAMPS[i]) : qa; const k = (i === 1 && S.cook ? Math.max(n, 0.6) : n) * fl * (S.phase === 'night' ? 0.62 : 0.8); P[i].set(w.x, w.y, w.z, S.phase === 'night' ? 4.9 : 6); C[i].setRGB(...lampC[i].map((v) => v * k)); }
    if (lamp?.visible) { lamp.localToWorld(qa.set(0, -0.2, -0.33)); P[3].set(qa.x, qa.y, qa.z, 6.2); C[3].setRGB(...lampC[3].map((v) => v * (0.72 + 0.28 * fl) * (S.end && V.done?.ok ? 1.25 : 0.9))); } else C[3].setRGB(0, 0, 0);
    const g = rig.uAddr.value, one = V.place.id === 'mawan' && S.phase === 'night' ? Math.floor(S.t / 4) % 4 : -1, sh = sea.material.uniforms; for (let i = 0; i < 4; i++) { const t = S.peek === i ? 1 : one >= 0 ? (one === i ? 1 : 0.05) : S.lit[i] * (S.trade?.i === i ? 0.75 + 0.25 * Math.sin(S.t * 5) : 1), now = g.getComponent(i), v = now + (Math.max(t, hours.lamp * 0.45 * (one >= 0 ? 0 : 1)) - now) * Math.min(1, dt * 5); g.setComponent(i, v); sh.uShoreP.value[i].set(spotAt[i].x, 5, spotAt[i].z, v * hours.lamp); const c = V.place.id === 'sheko' ? rgb(parseInt(V.place.spots[i].color.slice(1), 16)) : [1, 0.76, 0.42]; sh.uShoreC.value[i].setRGB(...c); }
  }
  let dead = false; function frame(now) {
    if (dead) return; requestAnimationFrame(frame); const dt = clamp((now - last) / 1000, 0, 0.25); last = now; noteFrame(now); for (let left = dt; left > 0; left -= 0.05) tick(Math.min(0.05, left)); // a slow phone drops frames, not time
    if (!ui.covered || !frames) page.draw(scene, cam); ui.pics.work(); S.calls = page.calls; S.tris = page.tris; if (++frames === 1) markMilestone('firstFrame');
    if (!document.hidden && now > 8000) { slow = slow * 0.97 + (dt > 0.03 ? 0.03 : 0); if (slow > 0.72 && S.ease < 2) { S.ease++; slow = 0; size(); } }
  }
  gl.info.autoReset = true; setDiagProviders({ quality: () => `ship-${tier}-${S.ease}`, render: () => ({ calls: S.calls, triangles: S.tris }) });
  const info = () => ({ phase: S.phase, mode: S.mode, night: V.night, san: V.san, register: V.register, plan: V.plan && { kind: V.plan.kind, who: V.plan.who }, counted: S.counted, seen: V.plan ? V.seen : null, me: { ...me }, line: S.line?.state ?? null, pull: S.line?.pull ?? 0, cook: S.cook?.d ?? null, day: { fish: V.day.fish?.name ?? null, dish: V.day.dish, spot: V.day.spot }, trade: S.trade?.step ?? null, treat: !!S.trade?.treat, errand: { ...V.errand.save(), rest: V.errand.rest, tied: V.errand.tied, mine: V.errand.mine, hop: V.errand.hop && { kind: V.errand.hop.kind, from: V.errand.hop.from, to: V.errand.hop.to, item: V.errand.hop.item } }, hush: S.hush, bottle: S.bottle, letters: mail.list.length, tales: { told: { ...tales.told }, due: [...tales.due], card: tales.card, urge: S.urge ?? null, open: ui.store.get().tale?.id ?? null, steered: S.steered ?? 0 }, adrift: S.adrift ?? 0, target: target?.id ?? null, busy: S.busy, card: !!ui.veil, level: L2.visible ? 2 : 0, calls: S.calls, triangles: S.tris, dpr, clock: S.clock, people: [...crew, ...(guest ? [guest] : [])].filter((c) => c.on).map((c) => ({ i: c.i, x: c.x, z: c.z, guest: !!c.guest, count: c.count || 0 })) });
  window.__townplaceShip = Object.freeze({ info }); // read-only, for measuring

  // ?phase=day|night&night=N opens a page of the book for a screenshot; &ring=N with N rings of errands done
  const jump = q.get('phase'); if (jump) { for (let n = Math.min(12, parseInt(q.get('ring'), 10) || 0), E = V.errand; n > 0; n--) { while (E.hop) { E.offer(E.hop.from); E.give(E.hop.to, 1); } E.newDay(); } if (q.get('night')) V.night = Math.max(1, parseInt(q.get('night'), 10) || 1); V.register ||= 6; ui.show(true); ui.san(V.san); S.phase = 'day'; if (jump === 'sail') sail(); else if (jump === 'night') { arrive().then(() => dusk()); } else arrive(); } else title();
  requestAnimationFrame(frame); markMilestone('controllable');
}
