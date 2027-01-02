// 76-crew: one crew member, whole (?region=crew). He comes up in a net,
// talks, has one small story, and stands still to be looked at.
// Who he is: 72. Portrait: 73. Figure: 74. Page: 75. Sea, hours, paint
// and deck are the ocean line's (82-84). Own save key; nothing here
// touches the village or the voyage. Nothing is for sale.
// Deep links: &view=haul|talk|story|model|file, &part=ring|count|coat,
// &skin=oil|six (try on, not saved), &tier=lite|high.
import * as THREE from 'three';
import { clamp } from './00-util.js';
import { storageGet, storageSet } from './55-save.js';
import { setDiagProviders, markMilestone, noteFrame } from './66-diag.js';
import { brushTexture, createRig, paintMaterial, inkMaterial } from './82-ship-paint.js';
import { shipNear, embody, WATER, LAMPS } from './83-ship-models.js';
import { Hours, createSky, createSea, Effects, Page, seaAt } from './84-ship-sea.js';
import { ShipSound } from './86-ship-sound.js';
import { CHAT, CREW_SAVE_KEY, FOLK, HAUL, NET, Ring, STORY, parseCrew, voice } from './72-crew-net.js';
import { Portrait, PORTRAIT_W, PORTRAIT_H } from './73-crew-portrait.js';
import { SHEET, corks, exportGLB, haulNet, netFigure, poseNet } from './74-crew-figure.js';
import { CrewUI } from './75-crew-ui.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TINT = { day: [1, 1, 1], dusk: [1.05, 0.93, 0.9], night: [0.5, 0.58, 0.86], dawn: [1.04, 0.98, 0.95] }; // how each hour falls on the portrait

export function startCrew() {
  const q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
  const tier = q.get('tier') === 'lite' || (q.get('tier') !== 'high' && coarse && (navigator.hardwareConcurrency || 8) <= 4) ? 'lite' : 'high';
  THREE.ColorManagement.enabled = false; // the painter mixes in display space
  const gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); gl.outputColorSpace = THREE.LinearSRGBColorSpace; // first: without WebGL the loader's message must stay
  document.title = '網仔｜Townplace 在冊六人'; const snd = new ShipSound(), save = parseCrew(storageGet(CREW_SAVE_KEY)), keep = () => storageSet(save, CREW_SAVE_KEY);
  const ui = new CrewUI({ calm, mute: () => snd.toggle(), tab: (id) => go(id), poke: () => poke() }); ui.mute(snd.muted); gl.domElement.className = 'stage'; gl.domElement.setAttribute('aria-label', '網仔，漁船「半日閒」的補網人'); ui.root.prepend(gl.domElement);
  const back = new URLSearchParams(location.search); for (const k of ['view', 'part', 'skin', 'tier', 'res']) back.delete(k); back.set('region', 'ship'); ui.homeB.href = location.pathname + '?' + back; ui.homeB.setAttribute('aria-label', '回到海洋線的船上');

  // --- stage ---
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.06, 1400), rig = createRig(brushTexture(tier === 'lite' ? 512 : 1024)), hours = new Hours(rig), page = new Page(gl, rig, tier === 'lite' ? 2 : 4), paint = paintMaterial(rig), ink = inkMaterial(rig);
  const put = (made, parent = scene) => { const g = new THREE.Group(); g.add(new THREE.Mesh(made.paint, paint), new THREE.Mesh(made.ink, ink)); parent.add(g); return g; };
  const sky = createSky(rig, hours), sea = createSea(rig, hours, tier !== 'lite'), fx = new Effects(rig), ship = new THREE.Group(); ship.position.y = -WATER; scene.add(sky, sea, fx.mesh, ship); put(shipNear(), ship);
  // the portrait: a sheet held in front of the lens, lit by the hour
  const por = new Portrait(undefined, 0.5); por.calm = calm; por.update(0.1); const tex = new THREE.CanvasTexture(por.canvas); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.premultiplyAlpha = true;
  const sheetU = { tP: { value: tex }, uBox: { value: new THREE.Vector4() }, uTint: { value: new THREE.Color(1, 1, 1) }, uBrush: rig.uBrush, uBeat: rig.uBeat, uShow: { value: 0 } };
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: sheetU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'uniform vec4 uBox; varying vec2 vU; void main() { vU = uv; gl_Position = vec4(uBox.xy + uv * uBox.zw, 0., 1.); }',
    fragmentShader: 'uniform sampler2D tP, uBrush; uniform vec3 uTint; uniform float uBeat, uShow; varying vec2 vU; void main() { vec2 w = texture2D(uBrush, vU * .8 + floor(uBeat / 3.) * .37).rg - .5; vec4 c = texture2D(tP, vU + w * .0035); float g = texture2D(uBrush, vU * 1.7).r - .5; c.rgb *= uTint * (1. + g * .16); gl_FragColor = c * uShow; }' })); sheet.frustumCulled = false; sheet.renderOrder = 20; scene.add(sheet);
  let figs = [], net = null, floats = null, beams = null, glb = false;
  const figure = (skin, x, ry) => { const f = embody(netFigure(skin, true), paint, ink); f.group.position.x = x; f.group.rotation.y = ry; scene.add(f.group); return f; }, clear = () => { for (const f of figs) { f.group.traverse((o) => o.geometry?.dispose()); f.group.removeFromParent(); } figs = []; };
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.08, 40), paint); ground.visible = false; scene.add(ground); { const g = ground.geometry, n = g.attributes.position.count, f = (k, v) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * v.length).map((_, i) => v[i % v.length]), v.length)); f('aCol', [0.62, 0.5, 0.5]); f('aFace', [0, 0, 0, 0]); f('aMat', [0, 0, 0, 0]); } const plain = new THREE.Color(0xd6e6de);

  // --- state ---
  const S = { view: '', t: 0, beat: 0, hour: 'dawn', worn: q.get('skin') === 'six' ? 'six' : q.get('skin') === 'oil' ? 'oil' : save.skin, topic: 0, pokes: 0, still: 0, flash: 0, shake: 0, show: 0, want: 0, wipe: 0, wipeTo: 0, dim: 1, turn: 0.35, spin: 0, tilt: 0.1, pose: 'show', three: false, haul: null, token: 0, calls: 0, tris: 0, ease: 0, ring: null, held: false, zoom: 'talk' };
  let F = null, last = performance.now(), frames = 0, slow = 0, dpr = 1; const timers = [], wait = (s) => new Promise((r) => timers.push([s, r]));
  const wear = (s, store = false) => { S.worn = s; por.skin = s; por.sewn = save.story; if (store) { save.skin = s; keep(); } }; wear(S.worn); por.lines = save.story ? 1 : 5;
  const speak = (n, next = null) => { const v = voice(n); act(v.face, v.text); ui.say(NET, v.text, next); }, act = (face, text = '', who = NET) => { por.face = face; por.nod = 0; if (who === NET && text) { por.talk = face === 'asleep' ? 0 : Math.min(2.6, 0.5 + text.length * 0.085); snd.play('talk', 1.2); } S.still = 0; };

  function size() {
    const w = innerWidth, h = innerHeight; F = ui.layout(S.haul ? 'haul' : S.ring ? 'ring' : S.view); dpr = Math.min(devicePixelRatio || 1, tier === 'lite' ? 1.25 : 2) * [1, 0.8, 0.64][S.ease] * (parseFloat(q.get('res')) || 1); gl.setPixelRatio(dpr); gl.setSize(w, h, false); rig.uPx.value = dpr; page.size(Math.round(w * dpr), Math.round(h * dpr));
    page.u.uFrame.value.set(F.x, h - F.y - F.h, w - F.x - F.w, F.y); cam.aspect = F.w / F.h; cam.fov = F.w < F.h ? 58 : 46; cam.setViewOffset(F.w, F.h, -F.x, -F.y, w, h);
    // the sheet is cut by the frame: head and hands when there is room, the face when there is not
    const face = F.h < 330 && !F.side, y0 = face ? 40 : 26, k = face ? F.h / 720 : Math.min(F.h / 1130, F.w / 745), bw = PORTRAIT_W * k, bh = PORTRAIT_H * k, x = F.x + F.w / 2 - bw / 2 + (face ? 0 : bw * 0.01), y = F.y - y0 * k + (face ? 0 : Math.max(0, F.h - (PORTRAIT_H - y0) * k)); sheetU.uBox.value.set(x / w * 2 - 1, 1 - (y + bh) / h * 2, bw / w * 2, bh / h * 2);
    const px = clamp(k * dpr, 0.3, tier === 'lite' ? 0.6 : 0.8); if (Math.abs(px - por.k) > 0.03) { por.resize(px); tex.dispose(); por.draw(); tex.needsUpdate = true; } ui.redraw?.(); if (S.three) lines();
  }
  addEventListener('resize', size);

  // --- views ---
  async function turn(mid) { const me = ++S.token; if (frames > 1) { snd.play('page'); S.wipeTo = 1; await wait(calm ? 0.1 : 0.5); } if (me !== S.token) return false; await mid(); await wait(0.06); S.wipeTo = 0; return me === S.token; }
  function strip() { clear(); ui.over(); ui.count(0); ui.redraw = null; S.ring = null; S.haul = null; S.three = false; for (const g of [net, floats, beams]) if (g) g.visible = false; ground.visible = false; scene.background = null; sky.visible = sea.visible = ship.visible = true; S.dim = 1; rig.uInk.value = 1.1; }
  const HEAD = { talk: '補網的', story: '故事 ' + STORY.version, model: '3D 船員', file: '檔案' };
  function go(id, first = false) { if (S.view === id && !first) return; turn(() => { strip(); S.view = id; ui.sub(HEAD[id]); ui.tab(id); ({ talk, story, model, file })[id](first); size(); }); }

  function talk(first) { S.hour = save.story ? 'day' : 'dusk'; S.want = 1; S.pokes = 0; if (S.keepLine) { S.keepLine = false; speak(2); } else speak(first || !save.met ? 3 : 2); chatButtons(); }
  function chatButtons() { ui.buttons([{ label: '再聊一句', main: true, run: () => { S.pokes = 0; speak(CHAT[S.topic++ % CHAT.length]); } }, { label: S.worn === 'six' ? '換回油布衣' : save.story ? '換上六家衣' : '試穿六家衣', run: () => dress() }, { label: '再撒一次網', run: () => haul() }]); }
  function dress() { wear(S.worn === 'six' ? 'oil' : 'six', save.story); S.flash = calm ? 0 : 0.5; snd.play('tie', 3); speak(S.worn === 'six' ? 15 : 16); chatButtons(); }
  function poke() { if (S.view !== 'talk' || S.haul) return; S.pokes++; if (por.face === 'asleep') speak(7); else speak(S.pokes % 4 === 3 ? 5 : 4); }

  // --- story ---
  function story() { S.hour = 'dusk'; S.want = 1; act('sleepy'); ui.say(null, `「${STORY.title}」。他白天老是在睡，這次去看看他晚上都在做什麼。大約 ${STORY.minutes} 分鐘，走完會多一件衣服。`); ui.buttons([{ label: save.story ? '再走一次' : '開始', main: true, run: () => play(0) }]); }
  async function play(from) { const me = ++S.token; ui.tab(null); ui.buttons([leave()]); por.lines = 5; por.sewn = false; wear('oil'); por.sewn = false; for (const part of STORY.parts.slice(from)) { ui.sub(part.name); if (!await scenePart(part, me)) return; } finish(); }
  const mine = (me) => me === S.token;
  async function scenePart(part, me) {
    if (S.hour !== part.hour && frames > 1) { snd.play('page'); S.wipeTo = 1; await wait(calm ? 0.1 : 0.5); if (!mine(me)) return false; } S.hour = part.hour; hours.to(part.hour, 1); S.dim = 1; S.wipeTo = 0; if (part.id === 'coat') snd.play('dawn');
    if (part.ring) return ringPart(me); if (part.id !== 'asleep') por.lines = 1; for (const b of part.beats) if (!await beat(b, me)) return false; ui.count(0); return true;
  }
  const leave = () => ({ label: '先離開', quiet: true, run: () => { S.view = ''; go('story'); } });
  async function beat(b, me) {
    if (b.skin) { S.flash = calm ? 0 : 0.5; S.worn = por.skin = b.skin; snd.play('tie', 4); } if (b.sewn) { por.sewn = true; snd.play('tie', 7); } S.dim = b.dim ? 0.62 : 1; if (b.count) { ui.count(b.count); snd.play('count', b.count); } if (b.face) act(b.face, b.who === NET ? b.text : '', b.who ?? null); if (b.who != null && b.who !== NET) snd.play(b.who === 4 ? 'knock' : 'talk', b.who * 0.6);
    const pick = await new Promise((done) => { S.done = done; if (b.ask) { ui.say(null, b.ask); ui.buttons(b.picks.map((p, i) => ({ label: p.label, main: i === 0, run: () => done(p) }))); } else { ui.say(b.who ?? null, b.text, () => done(null)); ui.buttons([leave()]); } }); if (!mine(me)) return false; snd.wake(); if (pick) for (const n of pick.then) if (!await beat(n, me)) return false; return true;
  }
  function ringPart(me) {
    return new Promise((done) => { const R = S.ring = new Ring(); S.want = 0; size(); ui.sub('把線分出去'); ui.say(null, '他一個人抓著五條。每個人拉別人一條，也讓別人拉自己一條，六個人繞成一圈。點一個人，再點要接他線的人。拖過去也可以。'); ui.buttons([leave()]);
      ui.ring(R, { moved: (i, k, r, line) => { if (i === null) return ui.say(null, R.hint()); if (k === null) return ui.say(null, `${FOLK[i].name}的線，交給誰？`); snd.play('tie', R.moves); ui.say(k, line + (r.back === null ? '' : `（${FOLK[r.back].name}的線先放回去。）`)); clearTimeout(S.tip); S.tip = setTimeout(() => { if (S.ring === R && !R.done) ui.say(null, R.hint()); }, calm ? 1500 : 2300); }, done: () => { clearTimeout(S.tip); snd.play('right'); ui.say(null, '一圈，六個人。有人鬆手，兩邊的人都會知道。'); ui.buttons([{ label: '綁緊', main: true, run: () => { if (!mine(me)) return; ui.over(); ui.redraw = null; S.ring = null; S.want = 1; por.lines = 1; size(); done(true); } }, leave()]); } }); S.done = null; });
  }
  function finish() { const first = !save.story; save.story = true; save.skin = 'six'; keep(); wear('six'); por.lines = 1; ui.sub(HEAD.story); ui.tab('story'); S.dim = 1; snd.play('land'); act('smile'); ui.say(null, first ? '「六家衣」收下了。以後夜裡點名，他偶爾會睡過頭。' : '故事走完了。'); ui.buttons([{ label: '去跟他說話', main: true, run: () => { S.keepLine = false; go('talk'); } }, { label: '夜裡點名', run: () => { S.hour = 'night'; speak(18); } }]); }

  // --- model ---
  function model() { S.want = 0; S.hour = 'day'; sky.visible = sea.visible = ship.visible = false; scene.background = plain; rig.uInk.value = 0.62; build(); }
  function build() { clear(); const three = S.three; figs = three ? [[-SPAN, 0], [0, 1.571], [SPAN, 3.142]].map(([x, r]) => figure(S.worn, x, r)) : [figure(S.worn, 0, S.turn)]; ground.visible = !three; ground.position.y = -0.045; if (three) for (const f of figs) poseNet(f, 'sheet', 0); ui.over(); ui.say(null, three ? '正面、側面、背面。單位公尺。' : '拖一下可以轉。和船上同一副骨架，所以他在甲板上也會這樣動。'); modelButtons(); size(); if (!calm) S.flash = 0.2; }
  function modelButtons() { const P = [['show', '補網'], ['asleep', '睡著'], ['hello', '招手']], i = P.findIndex((p) => p[0] === S.pose); ui.buttons([{ label: S.three ? '看單獨一個' : '三視圖', main: true, run: () => { S.three = !S.three; build(); } }, { label: S.worn === 'six' ? '油布衣' : '六家衣', run: () => { wear(S.worn === 'six' ? 'oil' : 'six'); build(); } }, { label: `動作：${P[i][1]}`, off: S.three, run: () => { S.pose = P[(i + 1) % 3][0]; modelButtons(); } }, { label: glb ? '匯出中' : '下載 GLB', off: glb, run: save3d }]); }
  async function save3d() { glb = true; modelButtons(); try { const b = new Blob([await exportGLB(S.worn)], { type: 'model/gltf-binary' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `townplace-net-${S.worn}.glb`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); ui.say(null, `下載好了，${Math.round(b.size / 1024)} KB。裡面有骨架和兩段動作；筆觸和墨線是即時畫的，不在檔案裡。`); } catch (e) { console.error(e); ui.say(null, '匯出沒成功。匯出工具要連網下載，請檢查網路再按一次。'); } glb = false; if (S.view === 'model') modelButtons(); }
  function lines() { camera(); const at = (x, y) => { const v = V3(x, y, 0).project(cam); return [(v.x * 0.5 + 0.5) * innerWidth - F.x, (0.5 - v.y * 0.5) * innerHeight - F.y]; }, L = []; for (const [n, x] of [['正面', -SPAN], ['側面', 0], ['背面', SPAN]]) { const p = at(x, -0.06); L.push({ text: n, x: p[0], y: p[1] + 4, v: true }); } for (const [t, y] of [['髮頂 ' + SHEET.hair, SHEET.hair], ['肩 ' + SHEET.shoulder, SHEET.shoulder], ['髖 ' + SHEET.hip, SHEET.hip], ['地 0', 0]]) { const p = at(-1.5, y); L.push({ text: t, x: 6, y: p[1] }); } ui.marks(L); }

  function file() { S.hour = 'day'; S.want = 1; act('sleepy'); ui.buttons([]); const show = () => ui.file({ skin: S.worn, story: save.story, hear: (v) => { act(v.face, v.text); if (v.face === 'asleep') snd.play('creak', 0.3); } }); show(); }

  // --- the haul ---
  function haul() { turn(() => {
    strip(); S.view = 'haul'; S.want = 0; S.hour = 'dawn'; hours.to('dawn', 1); S.lift = 0; rig.uInk.value = 0.85; S.haul = { n: 0, k: 0, y: -2.6, rest: 0, end: false, sink: 0 }; ui.tab(null); ui.sub('撒網');
    if (!net) { net = new THREE.Group(); put(haulNet(), net); scene.add(net); floats = put(corks()); beams = new THREE.Group(); scene.add(beams); [0, 1, 3, 4, 5].forEach((c, i) => { const a = -0.95 + i * 0.475, m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.05, 1, 6, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: FOLK[c].color, fog: false })); m.rotation.set(0.1 * (i % 2 ? 1 : -1), 0, 0); m.userData.a = a; beams.add(m); }); }
    figs = [figure('oil', 0, 0)]; net.add(figs[0].group); figs[0].group.position.set(0.05, -1.78, 0.02); figs[0].group.rotation.y = -1.2; net.visible = floats.visible = true; beams.visible = true; for (const b of beams.children) b.scale.y = 0.001; por.update(0.1); size(); haulSay();
  }); }
  const PULL = ['天亮前。繩子比平常重。', '比魚重。好像還會打呼。', '先浮上來的是線。五條，五種顏色。'];
  function haulSay() { const h = S.haul; ui.say(null, PULL[h.n] + (h.n === 0 ? `網裡只有他一個，機率 ${HAUL.table[0].rate * 100}%，不用錢。按住「拉」，或在畫面上往下拖。` : '')); ui.buttons([{ label: '拉', main: true, id: 'pull', run: (e) => { if (!S.pressed) pull(1); S.pressed = false; } }, { label: save.met ? '跳過' : '直接看他', run: () => land(true) }]); const b = ui.btns.firstChild; b.onpointerdown = (e) => { S.held = true; S.pressed = false; b.setPointerCapture?.(e.pointerId); }; b.onpointerup = b.onpointercancel = () => { S.held = false; }; b.onkeydown = (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); S.held = true; S.pressed = true; } }; b.onkeyup = () => { S.held = false; }; b.onblur = () => { S.held = false; }; if (h.n || document.activeElement === document.body) b.focus({ preventScroll: true }); }
  // one unit of k is one pull; the rope never slips back
  function pull(d) { const h = S.haul; if (!h || h.end || h.rest > 0 || S.wipeTo) return; S.pressed ||= d < 0.5; if (Math.floor(h.k * 5) !== Math.floor((h.k + d) * 5)) snd.play('reel'); h.k += d; if (h.k < 1) return; h.k = 0; h.n++; h.rest = calm ? 0.1 : 0.45; snd.play(h.n === HAUL.pulls ? 'splash' : 'creak', 0.6); fx.put(2, NX, 0.06, NZ, 3.4 + h.n, 1, 0xe8f6f2); S.shake = calm ? 0 : 0.5; if (h.n < HAUL.pulls) haulSay(); else breach(); }
  async function breach() { const h = S.haul, me = S.token; h.end = true; ui.buttons([]); ui.say(null, '上來了。'); S.flash = calm ? 0 : 0.9; if (!calm) ui.fx('嘩！'); for (let i = 0; i < (calm ? 1 : 4); i++) fx.splash(NX + Math.sin(i * 2.1) * 0.9, 0.1, NZ + Math.cos(i * 2.1) * 0.9, 2.6); snd.play('bell', 0.25); await wait(calm ? 1.2 : 2.5); if (mine(me) && S.haul === h) land(false); }
  async function land(skip) {
    if (!await turn(() => { strip(); S.view = 'land'; S.hour = 'dawn'; S.want = 1; S.show = 1; wear(save.skin); act('asleep'); por.update(0.2); ui.sub('補網的'); ui.buttons([]); ui.say(null, '他抱著網，睡得很熟。'); size(); })) return; const me = S.token; await wait(skip ? 0.5 : 1.5); if (!mine(me)) return; snd.play('bell'); speak(1); ui.card(); save.met = true; keep(); S.keepLine = true; ui.buttons([{ label: '跟他說話', main: true, run: () => go('talk') }, { label: '再看一次', run: () => haul() }]);
  }
  const SPAN = 0.68, NX = 4.9, NZ = 3.6;

  // --- hands on the picture ---
  let grab = null; gl.domElement.addEventListener('pointerdown', (e) => { grab = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }; gl.domElement.setPointerCapture?.(e.pointerId); });
  gl.domElement.addEventListener('pointermove', (e) => { if (F) por.look = [clamp((e.clientX - F.x - F.w / 2) / (F.w / 2), -1, 1), clamp(-(e.clientY - F.y - F.h * 0.36) / (F.h / 2), -1, 1)]; S.gaze = 2.5; if (grab?.id !== e.pointerId) return; const dx = e.clientX - grab.x, dy = e.clientY - grab.y; grab.x = e.clientX; grab.y = e.clientY; grab.far += Math.hypot(dx, dy); if (S.view === 'model' && !S.three) { S.turn += dx * 0.011; S.spin = dx * 0.011; S.tilt = clamp(S.tilt + dy * 0.004, -0.1, 0.5); } else if (S.haul && dy > 0) pull(Math.min(0.4, dy / (F.h * 0.34))); });
  const drop = (e) => { if (grab?.id !== e.pointerId) return; if (grab.far < 9 && e.type === 'pointerup') poke(); grab = null; }; gl.domElement.addEventListener('pointerup', drop); gl.domElement.addEventListener('pointercancel', drop);

  // --- frame ---
  const aim = V3(), pos = V3(), lampC = [[1.35, 0.8, 0.36], [1.5, 0.78, 0.32], [1.1, 0.68, 0.34]];
  function tick(dt) {
    S.t += dt; const b = Math.floor(S.t * 12), on2 = b !== S.beat; S.beat = b; rig.uBeat.value = b; for (let i = timers.length - 1; i >= 0; i--) { timers[i][0] -= dt; if (timers[i][0] <= 0) timers.splice(i, 1)[0][1](); }
    S.wipe += clamp(S.wipeTo - S.wipe, -dt * 2.9, dt * 2.4); page.u.uWipe.value = calm ? (S.wipe > 0.02 ? 1 : 0) : S.wipe; S.flash = Math.max(0, S.flash - dt * 3.2); page.u.uFlash.value = S.flash; S.shake = Math.max(0, S.shake - dt * 2); page.u.uMis.value = 0.35 + S.shake * 3;
    hours.to(S.hour, Math.min(1, dt * 1.6)); rig.uDots.value = hours.dots; S.show = S.wipe > 0.9 || S.wipeTo === 0 ? S.want : S.show; sheetU.uShow.value = S.show; sheet.visible = S.show > 0.01; const T = TINT[S.hour], C = sheetU.uTint.value; for (const [i, c] of ['r', 'g', 'b'].entries()) C[c] += (T[i] * S.dim - C[c]) * Math.min(1, dt * 4);
    if (S.gaze > 0) S.gaze -= dt; else { por.look[0] *= 1 - Math.min(1, dt * 2); por.look[1] *= 1 - Math.min(1, dt * 2); }
    // left alone, he dozes off
    if (S.view === 'talk' && S.wipeTo === 0) { S.still += dt; if (S.still > 24 && por.face !== 'asleep') { const v = voice(6); por.face = 'asleep'; por.talk = 0; ui.say(NET, v.text); } else if (S.still > 15 && por.face !== 'asleep') por.nod = 0.5 + 0.5 * Math.sin(S.still * 1.2 - 2); else por.nod = 0; }
    if (S.show > 0 && por.update(dt)) tex.needsUpdate = true;
    const h = S.haul; if (h) {
      if (h.rest > 0) h.rest -= dt; if (S.held) { S.pressed = true; pull(dt / 0.85); } const u = h.n + sm(h.k), want = h.end ? 3.05 : [-2.6, -1.9, -0.9, 3.05][h.n] + (h.n < 2 ? 0.7 : 0.9) * sm(h.k), ease = calm ? 1 : Math.min(1, dt * (h.end ? 4.2 : 6)); h.y += (want - h.y) * ease; const sea0 = seaAt(NX, NZ, S.t, 0.6), sw = calm ? 0 : Math.sin(S.t * 2.1) * (h.end ? 0.1 : 0.03); net.position.set(NX, h.y + 0.1, NZ); net.rotation.set(sw, S.t * (calm ? 0 : 0.12) - 0.4, sw * 0.7); floats.position.set(NX, sea0, NZ); floats.scale.setScalar(1.5 - u * 0.25); floats.rotation.y = u * 0.7; floats.visible = !h.end;
      for (const m of beams.children) { const L = h.n < 2 ? 0.001 : h.end ? 26 : 0.4 + sm(h.k) * 9; m.scale.y += (L - m.scale.y) * (calm ? 1 : Math.min(1, dt * 5)); m.position.set(NX, h.end ? h.y - 1 : -0.2, NZ); m.rotation.set(0, 0, 0); m.rotation.x = m.userData.a * 1.15; m.rotation.z = -0.24; m.visible = m.scale.y > 0.02; }
      if (on2) { poseNet(figs[0], 'asleep', b / 12); if (h.n && b % 7 === 0) fx.put(4, NX + Math.sin(b) * 0.5, h.end ? h.y - 1.5 : 0.1, NZ + Math.cos(b * 1.7) * 0.5, 0.1, 0.6, 0xe8f6f2, { v: [0, h.end ? 0 : 1.4, 0], g: 6 }); }
    } else if (on2 && S.view === 'model' && !S.three && figs[0]) poseNet(figs[0], S.pose, calm ? 1 : b / 12);
    if (S.view === 'model' && !S.three && figs[0]) { if (!grab) { S.spin *= 1 - Math.min(1, dt * 3); S.turn += S.spin * dt * 30 + (calm ? 0 : dt * 0.12); } figs[0].group.rotation.y = Math.round(S.turn * 30) / 30; }
    camera(); const P = rig.uLampP.value, CC = rig.uLampC.value, fl = 0.94 + 0.06 * Math.sin(b * 1.7) * Math.sin(b * 0.9); for (let i = 0; i < 3; i++) { const w = LAMPS[i], k = ship.visible ? hours.lamp * fl * 0.8 : 0; P[i].set(w[0], w[1] - WATER, w[2], 6); CC[i].setRGB(...lampC[i].map((v) => v * k)); }
    if (h) { P[0].set(NX - 1.5, 2.9, NZ - 0.5, 4.6); CC[0].setRGB(...[1.5, 1.12, 0.66].map((v) => v * S.lift * fl)); } // the deck lamp, held out so you can see who it is
    sea.position.set(cam.position.x, 0, cam.position.z); const U = sea.material.uniforms; U.uT.value = S.t; U.uCalm.value = 0.6; U.uFlow.value = 1; U.uShip.value.set(0, 0, 0, 0); fx.update(dt); snd.update();
  }
  function camera() {
    const sway = calm ? 0 : 1, tall = F.w < F.h;
    if (S.view === 'model') { const d = S.three ? (tall ? 15 : 9.4) : tall ? 6.4 : 6, e = S.three ? 0 : S.tilt; cam.fov = S.three ? (tall ? 13.2 : 12) : tall ? 19 : 18; if (S.three) cam.fov = 2 * Math.atan(Math.max(0.98, 1.16 / cam.aspect) / d) * 57.3; cam.position.set(0, 0.76 + Math.sin(e) * d, Math.cos(e) * d); aim.set(0, S.three ? 0.79 : 0.76, 0); }
    else if (S.haul) { const h = S.haul, up = h.end ? 1 : 0; S.lift = (S.lift ?? 0) + (up - (S.lift ?? 0)) * (calm ? 1 : 0.05); cam.fov = tall ? 60 : 48; const j = S.shake * 0.05, L = S.lift; cam.position.set(1.5 + Math.sin(b12() * 9) * j, 3.3 - L * 0.55 + Math.cos(b12() * 7) * j, NZ + 0.25); aim.set(NX, 0.62 + L * (tall ? 1.62 : 1.5), NZ); }
    else { cam.fov = tall ? 58 : 46; cam.position.set(-1.1, 2.9 + Math.sin(S.t * 0.6) * 0.02 * sway, 2.2); aim.set(8, 2.15 + Math.sin(S.t * 0.5) * 0.05 * sway, 7.4); } pos.copy(cam.position); cam.lookAt(aim); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  const b12 = () => S.beat; let dead = false; function frame(now) {
    if (dead) return; requestAnimationFrame(frame); const dt = clamp((now - last) / 1000, 0, 0.25); last = now; noteFrame(now); for (let left = dt; left > 0; left -= 0.05) tick(Math.min(0.05, left));
    page.draw(scene, cam); S.calls = page.calls; S.tris = page.tris; if (++frames === 1) markMilestone('firstFrame'); if (!document.hidden && now > 8000) { slow = slow * 0.97 + (dt > 0.03 ? 0.03 : 0); if (slow > 0.72 && S.ease < 2) { S.ease++; slow = 0; size(); } }
  }
  gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; ui.say(null, '畫面被系統收回了，請重新整理。'); ui.buttons([{ label: '重新整理', main: true, run: () => location.reload() }]); });
  setDiagProviders({ quality: () => `crew-${tier}-${S.ease}`, render: () => ({ calls: S.calls, triangles: S.tris }) });
  window.__townplaceCrew = Object.freeze({ info: () => ({ view: S.view, hour: S.hour, face: por.face, skin: por.skin, sewn: por.sewn, lines: por.lines, haul: S.haul && { n: S.haul.n, end: S.haul.end }, ring: S.ring && { to: [...S.ring.to], done: S.ring.done }, save: { ...save }, calls: S.calls, triangles: S.tris, dpr, portrait: [por.canvas.width, por.canvas.height] }) }); // read-only, for measuring

  const at = q.get('view'), part = STORY.parts.findIndex((p) => p.id === q.get('part')); F = ui.layout('talk'); ui.buttons([]); size();
  if (part >= 0) { strip(); S.view = 'story'; S.want = 1; play(part); size(); } else if (['talk', 'story', 'model', 'file'].includes(at)) go(at, true); else if (at === 'haul' || !save.met) haul(); else go('talk', true);
  requestAnimationFrame(frame); markMilestone('controllable');
}
