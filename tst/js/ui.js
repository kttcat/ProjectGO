// UI group peeled out of main.js (split ticket 6/7): toast, nav HUD,
// combat-button grouping, UI collapse, pause menu, settings screen,
// pinch-zoom lock, touch controls, the contextual interaction button,
// the single prompt bar, and the waterfront event card. Moved
// verbatim from main.js; the only code changes are the export
// keywords, the injected getters/setter below, and the eval-time
// initialisers that read injected deps (firstGoalDone / EVENT_ENABLED
// / eventDone / eventStage via lsGet / params) plus the set-reset
// listener moving into initUi() — main.js eval is synchronous and
// initUi runs before animate(), so the delay is unobservable.
// Lighting/solar and spawnCharacter stay in main.js for ticket 7.
//
// Convention (split tickets 2-5): shared mutable state lives in
// ./state.js; engine-owned consts/functions are injected once via
// initUi() from main.js, so this module never imports main.js (no
// circular imports). Main-owned reassigned lets (flying, isMobile,
// bryce, shadowsOn) arrive as getters; shadowsUserSet as a setter.
// UI state (pauseOpen, settingsOpen, uiCollapsed, eventCardOpen,
// touchRun, ...) are exported lets: importers read the live value.
import * as THREE from 'three';
import {
  model, modelCenter, charPos, charYaw, carState, bikeState,
  lightingAuto, setLightingAuto, nightMode,
} from './state.js';
import { pierDeck } from './world.js';
import { initQuest, updateQuest, questHint, questAdvance, questStep, questSkip, updateCheckins, checkinState, checkinCount, CHECKIN_POIS } from './quest.js';
import { sfx, isSoundEnabled, setSoundEnabled } from './sound.js';
import { setTrainActive } from './train.js';
import { markFunnel, copyDiagnostics } from './diag.js';
import { BUILD_VERSION } from './config.js';
document.getElementById('build-version').textContent = BUILD_VERSION;
import { nearestTalkNpc, talkToNpc } from './npc.js';
import {
  bench, sitState, SIT_RANGE, toggleSit, car, CAR_RANGE, toggleCar,
  stall, EAT_RANGE, eatFood, bed, sleepState, sleepClipPath,
  SLEEP_RANGE, trySleep, bike, BIKE_RANGE, tryBike,
} from './vehicles.js';
import {
  WARDROBE_RANGE, inRoom, roomBed, roomWardrobe, dressupMenuEl,
  openDressUp, syncDressUpUI, syncRoomButton,
} from './room.js';

// Injected by main.js (see initUi call there, before animate()).
let scene, keys, fileInput, params;
let lsGet, lsSet, lsDel;
let returnToGround, streetGroundY, terrainHeight, startAction;
let setShadows, setNightMode, applySolarLighting, resetView;
let getFlying, getIsMobile, getBryce, getShadowsOn, setShadowsUserSet;
let getCamYaw;
export function initUi(deps) {
  ({ scene, keys, fileInput, params, lsGet, lsSet, lsDel,
     returnToGround, streetGroundY, terrainHeight, startAction,
     setShadows, setNightMode, applySolarLighting, resetView,
     getFlying, getIsMobile, getBryce, getShadowsOn,
     setShadowsUserSet, getCamYaw } = deps);
  EVENT_ENABLED = params.get('event') !== '0';
  initQuest({
    lsGet, lsSet, showToast, sfx,
    onAdvance: (id) => {
      markFunnel(id === 'pier' ? 'pier_done' : 'quest_' + id);
      if (id === 'bench') markFunnel('quest_done');
    },
    eventEnabled: EVENT_ENABLED,
    getPos: () => charPos,
    rawToScene: (raw) => ({ x: raw[0] - modelCenter.x, z: raw[1] - modelCenter.z }),
    onCheckin: (id, all) => {
      markFunnel('checkin_' + id);
      if (all) markFunnel('checkin_all');
      syncExploreUI();
    },
    targets: {
      pier: () => pierDeck ? pierDeck.entry : null,
      event: () => eventTriggerCentre(),
      // Canton Road: same point as the canton check-in / fast-travel
      // POI (quest.js CHECKIN_POIS, guarded by check_fast_travel.mjs),
      // so the quest target and the teleport can never drift apart.
      // History: [-266, 465] sea; [-258, 190] 1 m from a wall.
      canton: () => {
        const p = CHECKIN_POIS.find((c) => c.id === 'canton');
        return { x: p.raw[0] - modelCenter.x, z: p.raw[1] - modelCenter.z };
      },
      bench: () => bench ? bench.pos : null,
    },
  });
  eventDone = lsGet(EVENT_KEY) === 'reported' || lsGet(EVENT_KEY) === 'investigated';
  eventStage = eventDone ? 'done' : 'idle';
document.getElementById('set-reset').addEventListener('click', resetView);
}

// boundary toast: "the area ahead — explore it later"
const toastEl = document.getElementById('toast');
let toastTimer = null, lastToast = 0;
export function showBoundaryToast() {
  const now = performance.now();
  if (now - lastToast < 8000) return; // at most once per 8s
  lastToast = now;
  toastEl.textContent = '前面的區域，以後再來探索吧！';
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3500);
}

// generic toast (first-time hint): any text, custom duration, no cooldown
export function showToast(text, ms) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms || 3500);
}

// ---------- navigation mode: HUD ----------
// A HUD with speed / heading / area. The blue path ribbon used to be
// here too, but it was removed: draping it over the ground needed 21
// raycasts per frame, and even with prefiltered targets the big podium
// meshes (tens of thousands of faces, bounding spheres covering the
// whole street) made it cost too much. Pure overhead, so it's gone.
export let navMode = true;

// Nav HUD: speed (from actual movement), compass heading, area name
const navHud = document.getElementById('nav-hud');
const navSpeedEl = document.getElementById('nav-speed');
const navNavEl = document.getElementById('nav-nav');
export const _prevPos = new THREE.Vector3();
let smoothKmh = 0;
const COMPASS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
export function updateNavHud(dt) {
  if (!navMode || !model || (carState !== 'driving' && bikeState !== 'riding')) { navHud.style.display = 'none'; return; } // speed readout is vehicle info; walking/room/flying it was permanent clutter (audit U6)
  navHud.style.display = 'block';
  // speed: horizontal distance moved per second -> km/h, smoothed
  // (horizontal only: the old 3D distance counted every ground-height
  // snap as speed)
  const dist = Math.hypot(charPos.x - _prevPos.x, charPos.z - _prevPos.z);
  _prevPos.copy(charPos);
  const kmh = dt > 0 ? (dist / dt) * 3.6 : 0;
  smoothKmh += (kmh - smoothKmh) * Math.min(1, dt * 6);
  navSpeedEl.textContent = Math.round(smoothKmh);
  // heading: north is -Z in this scene (Blender northing -> glTF -Z)
  const headingDeg = (THREE.MathUtils.radToDeg(Math.atan2(Math.sin(charYaw), -Math.cos(charYaw))) + 360) % 360;
  const compass = COMPASS[Math.round(headingDeg / 45) % 8];
  // area: convert back to pre-recenter scene coords (Canton Road is at
  // raw x -266; the south tile / harbourfront is raw z > 300)
  const rawX = charPos.x + modelCenter.x;
  const rawZ = charPos.z + modelCenter.z;
  let area = '尖沙咀';
  if (inRoom) area = '個人房間';
  else if (Math.abs(rawX - (-266)) < 40 && Math.abs(rawZ) < 200) area = '廣東道';
  else if (rawZ > 300) area = '尖沙咀海濱';
  navNavEl.textContent = area + ' · ' + compass;
}

export function setNavMode(on) {
  navMode = on;
}

document.getElementById('punchBtn').addEventListener('click', () => startAction('punch'));
document.getElementById('kickBtn').addEventListener('click', () => startAction('kick'));
document.getElementById('comboBtn').addEventListener('click', () => startAction('combo'));

// C: HUD grouping — combat buttons fold into one group (2x2 when open),
// the stats line folds into its own row. Both start collapsed: normally
// only the most-used controls show.
document.getElementById('combatToggle').addEventListener('click', () => {
  const grid = document.getElementById('combatGrid');
  const open = grid.classList.toggle('open');
  document.getElementById('combatToggle').textContent = open ? '🥊 戰鬥 ▾' : '🥊 戰鬥 ▸';
});
document.getElementById('statsToggle').addEventListener('click', () => {
  const p = document.getElementById('stats');
  const open = p.style.display === 'none';
  p.style.display = open ? '' : 'none';
  document.getElementById('statsToggle').textContent = open ? '統計 ▾' : '統計 ▸';
});

// ---------- UI collapse ----------
// The HUD panel (title, stats, status, combat) and the help line can be
// hidden for a clean view; touch controls, prompts, interact button and
// toast stay. Mobile auto-collapses after load (uyu 2026-12-12 HUD
// convergence — the interact button moved out of #hud, so the old
// 2026-11-23 reason to start expanded no longer applies).
// Collapsing only hides elements — keyboard controls and button handlers
// keep working, and labels update normally while hidden.
export let uiCollapsed = false;
const uiToggleBtn = document.getElementById('uiToggle');
export function setUICollapsed(c) {
  uiCollapsed = c;
  document.body.classList.toggle('ui-collapsed', c);
  uiToggleBtn.textContent = c ? '☰' : '✕';
}
uiToggleBtn.addEventListener('click', () => setUICollapsed(!uiCollapsed));
setUICollapsed(false);

// ---------- in-game menu (Esc / 手機 button) ----------
// v1 does not pause the render loop (the ferry keeps sailing): the
// overlay covers the screen and blocks game input, and with no input
// the character just stands still.
export const pauseMenuEl = document.getElementById('pause-menu');
export let pauseOpen = false;
export function setPauseMenu(open) {
  if (open) {
    for (const k in keys) keys[k] = false; // stop any held movement
  }
  pauseOpen = open;
  pauseMenuEl.style.display = open ? 'flex' : 'none';
  if (open) syncExploreUI();
  setTrainActive(open); // train board polls only while visible
  syncZoomLock();
}
// Second circle: 探索進度 group, built by JS (index.html untouched
// this ticket) reusing the #133 iOS list rows. Inserted before the
// 操作說明 section; rows re-render on menu open and on check-in.
const exploreTitleEl = document.createElement('p');
exploreTitleEl.className = 'menu-section';
const exploreGroupEl = document.createElement('div');
exploreGroupEl.className = 'ios-group';
{
  const panel = pauseMenuEl.querySelector('.panel');
  const controlsTitle = [...panel.querySelectorAll('.menu-section')]
    .find((el) => el.textContent === '操作說明');
  panel.insertBefore(exploreTitleEl, controlsTitle);
  panel.insertBefore(exploreGroupEl, controlsTitle);
}
export function syncExploreUI() {
  exploreTitleEl.textContent = `探索進度 ${checkinCount()}/${CHECKIN_POIS.length}`;
  exploreGroupEl.innerHTML = checkinState().map((poi) =>
    `<div class="ios-static-row"><span>${poi.name}</span>` +
    `<span class="ios-value">${poi.done ? '✓ 已打卡' : '未打卡'}</span></div>`).join('');
}
document.getElementById('pause-resume').addEventListener('click', () => setPauseMenu(false));
document.getElementById('pause-restart').addEventListener('click', () => location.reload());
// Back to the homepage (root index.html): the demo lives under /tst/,
// so a plain relative ../ lands on the homepage with no query string.
// The homepage only forwards to /tst/ when a demo parameter is present,
// so this cannot loop back here.
document.getElementById('pause-home').addEventListener('click', () => { location.href = '../'; });
document.getElementById('menuBtn').addEventListener('click', () => setPauseMenu(!pauseOpen));

// ---------- settings screen ----------
// Opened from the pause menu only (in-game, z 32, above it); the back
// button (or Esc) returns straight to the game (test 11⑧ — returning
// to the pause menu first forced an extra 繼續遊戲 tap every time).
// Pre-game settings were removed 2026-11-23 (user: nothing in here is usable before the game
// starts) — the main menu has no 設定 button any more. The three
// toggles share one state variable each with the HUD buttons (shadowsOn
// / nightMode / navMode): toggling here calls the same setters, so the
// HUD text updates at once; opening the screen re-reads the variables,
// so HUD toggles made while it was closed show up correctly.
export const settingsMenuEl = document.getElementById('settings-menu');
export let settingsOpen = false;
export function syncSettingsUI() {
  document.querySelector('#set-quality .set-val').textContent =
    lsGet('projectgo_quality') === 'full' ? 'Full' : 'Lite';
  document.querySelector('#set-shadow .set-val').textContent = getShadowsOn() ? '開' : '關';
  document.querySelector('#set-night .set-val').textContent = nightMode ? '開' : '關';
  document.querySelector('#set-autolight .set-val').textContent = lightingAuto ? '開' : '關';
  document.querySelector('#set-nav .set-val').textContent = navMode ? '開' : '關';
  document.querySelector('#set-sound .set-val').textContent = isSoundEnabled() ? '開' : '關';
  // iOS toggle pill state mirrors the 開/關 text (CSS draws the pill)
  document.querySelectorAll('.ios-toggle-row').forEach((row) => {
    const v = row.querySelector('.set-val');
    v.classList.toggle('on', v.textContent === '開');
  });
  syncRoomButton();
  syncDressUpUI();
}
export function openSettings() {
  setPauseMenu(false);
  syncSettingsUI();
  settingsOpen = true;
  settingsMenuEl.style.display = 'flex';
  syncZoomLock();
}
export function closeSettings() {
  // straight back to the game: the pause menu is already closed
  // (openSettings closes it), so there is nothing to return to
  settingsOpen = false;
  settingsMenuEl.style.display = 'none';
  syncZoomLock();
}
document.getElementById('pause-settings').addEventListener('click', () => openSettings());
document.getElementById('settings-back').addEventListener('click', closeSettings);
// Quality switch: stored choice, applied by reloading (the entry block
// reads projectgo_quality; ?model= still outranks it).
document.getElementById('set-quality').addEventListener('click', () => {
  lsSet('projectgo_quality', lsGet('projectgo_quality') === 'full' ? 'lite' : 'full');
  location.reload();
});
document.getElementById('set-shadow').addEventListener('click', () => { setShadowsUserSet(true); setShadows(!getShadowsOn()); syncSettingsUI(); });
document.getElementById('set-night').addEventListener('click', () => { setNightMode(!nightMode); syncSettingsUI(); });
document.getElementById('set-autolight').addEventListener('click', () => { setLightingAuto(!lightingAuto); if (lightingAuto) applySolarLighting(); syncSettingsUI(); });
document.getElementById('set-nav').addEventListener('click', () => { setNavMode(!navMode); syncSettingsUI(); });
document.getElementById('set-sound').addEventListener('click', () => { setSoundEnabled(!isSoundEnabled()); syncSettingsUI(); });
document.getElementById('set-pick').addEventListener('click', () => fileInput.click());
// Verification loop: one-tap diagnostics JSON for bug reports.
// Clipboard failure (iOS permissions) falls back to showing the
// JSON in settings so it can be copied by hand.
document.getElementById('set-diag').addEventListener('click', async () => {
  const msg = document.getElementById('diag-msg');
  const pre = document.getElementById('diag-fallback');
  // Feedback FIRST, before any await: a clipboard promise that hangs
  // or rejects slowly on mobile must never leave the tap looking dead
  // (uyu real-device report 2026-12-14: 「按鍵沒反應」).
  msg.textContent = '複製中…';
  msg.style.display = '';
  msg.scrollIntoView({ block: 'nearest' });
  let ok = false, text = '';
  try {
    ({ ok, text } = await copyDiagnostics());
  } catch (e) { /* diagnostics() itself failed: fall to manual text */ }
  if (ok) {
    msg.textContent = '診斷資料已複製，貼給回報對象即可。';
    msg.style.display = '';
    pre.style.display = 'none';
    showToast('診斷資料已複製', 2500);
  } else {
    msg.textContent = '自動複製失敗，請長按下方文字手動複製：';
    msg.style.display = '';
    pre.textContent = text;
    pre.style.display = '';
  }
  msg.scrollIntoView({ block: 'nearest' });
});


// ---------- D: pinch-zoom lock ----------
// In-game the viewport stays locked (maximum-scale=1) so a stray
// pinch never zooms the game away; on any menu screen the lock lifts
// so the player can zoom the text. One function re-reads which
// overlays are visible, called on every open/close transition.
const viewportMeta = document.getElementById('viewport-meta');
const VIEWPORT_LOCKED = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
const VIEWPORT_FREE = 'width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes';
export function syncZoomLock() {
  const anyMenuOpen = [pauseMenuEl, settingsMenuEl, dressupMenuEl]
    .some((el) => el && getComputedStyle(el).display !== 'none');
  viewportMeta.setAttribute('content', anyMenuOpen ? VIEWPORT_FREE : VIEWPORT_LOCKED);
}
syncZoomLock(); // no menu at load: start locked

// ---------- touch controls (mobile) ----------
// Virtual joystick (bottom-left) moves the character; drag anywhere else
// on the screen rotates the camera (the pointer handlers above already
// cover touch). Buttons: hold 跑 to run, 升 to fly up, 降 to descend.
export const joy = { x: 0, y: 0, active: false, id: null };
export let touchRun = false, touchFlyUp = false, touchFlyDown = false;
const joyEl = document.getElementById('joy');
const joyKnob = document.getElementById('joy-knob');
const JOY_RADIUS = 44; // px the knob can travel from centre
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > JOY_RADIUS) { dx *= JOY_RADIUS / len; dy *= JOY_RADIUS / len; }
  joyKnob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
  // dead zone ~15% so a resting thumb doesn't drift the character
  const nx = dx / JOY_RADIUS, ny = dy / JOY_RADIUS;
  if (Math.hypot(nx, ny) < 0.15) { joy.x = 0; joy.y = 0; }
  else { joy.x = nx; joy.y = ny; }
}
function joyEnd(e) {
  if (e.pointerId !== joy.id) return;
  joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
  joyKnob.style.transform = 'translate(-50%, -50%)';
}
joyEl.addEventListener('pointerdown', (e) => {
  if (joy.active) return;
  joy.active = true; joy.id = e.pointerId;
  joyEl.setPointerCapture(e.pointerId);
  joyMove(e);
});
joyEl.addEventListener('pointermove', (e) => { if (joy.active && e.pointerId === joy.id) joyMove(e); });
joyEl.addEventListener('pointerup', joyEnd);
joyEl.addEventListener('pointercancel', joyEnd);

function holdButton(id, set) {
  const el = document.getElementById(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); set(true); el.classList.add('on'); });
  const off = () => { set(false); el.classList.remove('on'); };
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
holdButton('btn-run', (v) => { touchRun = v; });
holdButton('btn-up', (v) => { touchFlyUp = v; });
holdButton('btn-down', (v) => { touchFlyDown = v; });

// 升／降 are the mobile Space/Ctrl (updateWalk reads
// touchFlyUp/touchFlyDown). 回地面 is the mobile G: returnToGround.
// Contextual (uyu 2026-12-12): shown whenever the player is not on
// the ground — flying, roof or podium — and hidden on the ground,
// so it costs no permanent screen space. The show condition mirrors
// returnToGround's own no-op guards exactly (same streetGroundY
// reference, same 0.6m threshold): vehicle / sleep / sit hide it
// because G ignores those states, and the room hides it because
// leaving the room already has its own exit path. 降 likewise only
// exists while flying (it does nothing on the ground), and 跑
// relabels to 加速 in the air (it is the 30->60 flight boost
// there) — the bottom-right cluster stays at most three buttons
// plus 回地面 (audit U12).
const btnLandEl = document.getElementById('btn-land');
const btnDownEl = document.getElementById('btn-down');
const btnRunEl = document.getElementById('btn-run');
btnLandEl.addEventListener('click', () => returnToGround());
let lastFlightUI = null;
let lastLandUI = null;
export function updateFlightUI() {
  const state = getIsMobile() && getFlying() && !inRoom;
  if (state !== lastFlightUI) {
    lastFlightUI = state;
    btnDownEl.style.display = state ? '' : 'none';
    btnRunEl.textContent = state ? '加速' : '跑';
  }
  // Cheap rejects first: on the street charPos.y tracks the terrain,
  // so the streetGroundY raycast only runs when actually elevated
  // (roof/podium/deck) and not flying.
  const land = getIsMobile() && !!model && !inRoom &&
    carState === 'none' && bikeState === 'none' &&
    sleepState === 'awake' && sitState === 'stand' &&
    (getFlying() || (charPos.y - terrainHeight(charPos.x, charPos.z) >= 0.6 &&
      charPos.y - streetGroundY(charPos.x, charPos.z) >= 0.6));
  if (land !== lastLandUI) {
    lastLandUI = land;
    btnLandEl.style.display = land ? '' : 'none';
  }
}

// ---------- one contextual interaction button (2026-11-23) ----------
// The five interaction buttons (eat / sit / sleep / car / bike) are
// merged into one: it shows only the nearest available interaction —
// or the exit action when already sitting / asleep / driving /
// riding — and hides when nothing is in range. Priority mirrors the
// E/F key dispatchers (tryInteract / toggleVehicle): exits first,
// then nearest in range across all five (the ranges never overlap
// in practice, but nearest-wins keeps it deterministic if they do).
// The per-system prompt lines ("按 E 坐下" etc.) stay as keyboard
// hints; this button is the touch/mouse equivalent.
const interactRowEl = document.getElementById('interact-row');
const interactBtnEl = document.getElementById('interactBtn');
let ctxAction = null; // action the button currently offers (null = hidden)
let lastCtxAction = undefined; // last action written to the DOM
const CTX_LABELS = {
  wake: '☀️ 起床 (E)',
  stand: '🧍 站起來 (E)',
  'exit-car': '🚶 下車 (F)',
  'exit-bike': '🚶 下車 (F)',
  sit: '🪑 坐下 (E)',
  eat: '🍜 吃飯 (E)',
  sleep: '🛏️ 睡覺 (E)',
  car: '🚗 上車 (F)',
  bike: '🏍️ 騎車 (F)',
  dressup: '👔 換裝 (E)',
  talk: '💬 交談 (E)'
};
// touch labels carry no keyboard keys (audit U14: phones have no E/F)
const CTX_LABELS_TOUCH = {
  wake: '☀️ 起床', stand: '🧍 站起來',
  'exit-car': '🚶 下車', 'exit-bike': '🚶 下車',
  sit: '🪑 坐下', eat: '🍜 吃飯', sleep: '🛏️ 睡覺',
  car: '🚗 上車', bike: '🏍️ 騎車',
  dressup: '👔 換裝', talk: '💬 交談'
};
export function updateContextButton() {
  let action = null;
  if (inRoom) {
    // A: the room offers its own interactions (bed + wardrobe)
    if (sleepState === 'asleep' && sleepClipPath) action = 'wake';
    else if (!getFlying()) {
      let bestD = Infinity;
      if (roomBed) {
        const d = Math.hypot(charPos.x - roomBed.pos.x, charPos.z - roomBed.pos.z);
        if (d <= SLEEP_RANGE && d < bestD) { action = 'sleep'; bestD = d; }
      }
      if (roomWardrobe) {
        const d = Math.hypot(charPos.x - roomWardrobe.pos.x, charPos.z - roomWardrobe.pos.z);
        if (d <= WARDROBE_RANGE && d < bestD) { action = 'dressup'; bestD = d; }
      }
    }
  } else {
    // exits first (same order as tryInteract / toggleVehicle) — only
    // steady states offer an exit: during a 1s transition ('sitting' /
    // 'standing' / 'entering' / 'exiting' / 'mounting' / 'lying' /
    // 'waking') the handlers silently ignore input, so showing the
    // button then is a lie that makes the user hammer a dead button
    // (test 10). The no-clip sleep fallback also offers no exit — it
    // wakes on its own in ~3.7s.
    if (sleepState === 'asleep' && sleepClipPath) action = 'wake';
    else if (sitState === 'seated') action = 'stand';
    else if (carState === 'driving') action = 'exit-car';
    else if (bikeState === 'riding') action = 'exit-bike';
    else if (!getFlying()) {
      let bestD = Infinity;
      if (bench && getBryce()) {
        const d = Math.hypot(charPos.x - bench.pos.x, charPos.z - bench.pos.z);
        if (d <= SIT_RANGE && d < bestD) { action = 'sit'; bestD = d; }
      }
      if (stall) {
        const d = Math.hypot(charPos.x - stall.pos.x, charPos.z - stall.pos.z);
        if (d <= EAT_RANGE && d < bestD) { action = 'eat'; bestD = d; }
      }
      if (bed) {
        const d = Math.hypot(charPos.x - bed.pos.x, charPos.z - bed.pos.z);
        if (d <= SLEEP_RANGE && d < bestD) { action = 'sleep'; bestD = d; }
      }
      if (car && getBryce() && carState === 'none') {
        const d = Math.hypot(charPos.x - car.pos.x, charPos.z - car.pos.z);
        if (d <= CAR_RANGE && d < bestD) { action = 'car'; bestD = d; }
      }
      if (bike && getBryce() && bikeState === 'none') {
        const d = Math.hypot(charPos.x - bike.pos.x, charPos.z - bike.pos.z);
        if (d <= BIKE_RANGE && d < bestD) { action = 'bike'; bestD = d; }
      }
      const tn = nearestTalkNpc();
      if (tn && tn.d < bestD) { action = 'talk'; bestD = tn.d; }
    }
  }
  ctxAction = action;
  const labelKey = action + '|' + getIsMobile();
  if (labelKey === lastCtxAction) return;
  lastCtxAction = labelKey;
  if (!action) { interactRowEl.style.display = 'none'; return; }
  interactRowEl.style.display = '';
  interactBtnEl.textContent = (getIsMobile() ? CTX_LABELS_TOUCH : CTX_LABELS)[action];
}

function doContextAction() {
  // dispatch on the action the button currently shows; every target
  // re-checks its own range/guards, so a stale label is harmless
  switch (ctxAction) {
    case 'wake': trySleep(); break;
    case 'stand': toggleSit(); break;
    case 'exit-car': toggleCar(); break;
    case 'exit-bike': tryBike(); break;
    case 'sit': toggleSit(); break;
    case 'eat': eatFood(); break;
    case 'sleep': trySleep(); break;
    case 'dressup': openDressUp(); break;
    case 'car': toggleCar(); break;
    case 'bike': tryBike(); break;
    case 'talk': talkToNpc(); break;
  }
}
interactBtnEl.addEventListener('click', doContextAction);

// ---------- single prompt bar (merged 2026-12-10) ----------
// The five fixed prompt lines are merged into one bar showing only the
// nearest available interaction. The bar reads ctxAction — the same
// decision updateContextButton() already computes for the touch button —
// so the bar and the button can never disagree. No queue, no priority
// framework: nearest wins (exits first, same order as tryInteract /
// toggleVehicle). When nothing is in range, the bar shows the first-play
// objective ("往海邊走") until the player reaches the pier deck; the
// hint never shows while flying or inside the room.
const promptBarEl = document.getElementById('prompt-bar');
const promptTextEl = document.getElementById('prompt-text');
const promptSkipEl = document.getElementById('prompt-skip');
// 跳過引導 (uyu 2026-12-22: 新手教學可選、可跳過): the button only
// rides quest-hint text (see updatePromptBar), never interaction
// prompts. Skipping persists in the quest save; the hint is gone
// for good, event card + check-ins stay free exploration.
promptSkipEl.addEventListener('click', () => {
  if (questSkip()) { lastPromptBar = undefined; updatePromptBar(); }
});
const PROMPT_TEXT = {
  wake: '按 E 起床', stand: '按 E 站起來',
  'exit-car': '按 F 下車', 'exit-bike': '按 F 下車',
  sit: '按 E 坐下', eat: '按 E 吃飯', sleep: '按 E 睡覺',
  car: '按 F 上車', bike: '按 F 騎車',
  dressup: '按 E 換裝', talk: '按 E 交談'
};
// touch version: point at the button, never at a keyboard key (U14)
const PROMPT_TEXT_TOUCH = {
  wake: '點「起床」', stand: '點「站起來」',
  'exit-car': '點「下車」', 'exit-bike': '點「下車」',
  sit: '點「坐下」', eat: '點「吃飯」', sleep: '點「睡覺」',
  car: '點「上車」', bike: '點「騎車」',
  dressup: '點「換裝」', talk: '點「交談」'
};
let lastPromptBar = undefined;
// Objective hint with direction + distance (uyu 2026-12-12: "引導不好、
// 碼頭沒具體位置" — the bare label gave no idea where the pier is).
// Arrow is the target bearing relative to the camera heading, 8-way;
// distance is whole metres, "就在附近" under 20m. Reusable for the
// quest chain's later steps: pass any label + target (x, z).
const OBJECTIVE_ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
function objectiveHint(label, tx, tz) {
  const dx = tx - charPos.x, dz = tz - charPos.z;
  const dist = Math.hypot(dx, dz);
  // camera forward (horizontal): camYaw is the offset direction from
  // the character, so forward is its negation (spawn camYaw=PI faces
  // +Z, the harbour). Screen right = forward x up.
  const fx = -Math.sin(getCamYaw()), fz = -Math.cos(getCamYaw());
  const rel = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
  const arrow = OBJECTIVE_ARROWS[((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8];
  return label + ' ' + arrow + ' ' + (dist < 20 ? '就在附近' : Math.round(dist) + 'm');
}
export function updatePromptBar() {
  // first-play goal: step onto the pier deck (its walkable box, +2m
  // margin). The deck is the waterfront the spawn faces (+Z); the plaza
  // interactables are all 55m+ away, so reaching it means the player
  // actually walked to the sea, not just wandered the plaza.
  if (!inRoom) { updateQuest(); updateCheckins(); } // quest + check-in proximity判定 (free-fly counts too)
  let text = '';
  let showSkip = false; // 跳過鈕只跟任務提示，不跟互動提示
  if (ctxAction) text = (getIsMobile() ? PROMPT_TEXT_TOUCH : PROMPT_TEXT)[ctxAction] || '';
  // flying: the bar doubles as the flight-status pill (audit: no
  // state indicator, player doesn't know how to come down) and
  // carries the objective in flight wording. Free-fly (uyu
  // 2026-12-12): reaching the deck by air completes the goal too.
  else if (getFlying() && !inRoom) {
    if (questStep() !== 'done' && eventStage !== 'seek') { text = '飛行中 · ' + questHint(objectiveHint); showSkip = true; }
    else if (eventStage === 'seek') text = '飛行中 · 往觀景點盡頭的光點飛';
    else text = getIsMobile() ? '飛行中 · 按住「降」或點「回地面」' : '飛行中 · 按 G 回到地面';
  }
  // during a 1s transition ('sitting' / 'standing' / 'entering' /
  // 'exiting' / 'mounting' / 'dismounting' / 'lying' / 'waking') no
  // action is offered (test 10): keep the bar blank instead of flashing
  // the objective hint for a second on every enter/exit.
  else if (!inRoom && !getFlying() &&
    !(sitState !== 'stand' && sitState !== 'seated') &&
    !(carState !== 'none' && carState !== 'driving') &&
    !(bikeState !== 'none' && bikeState !== 'riding') &&
    !(sleepState !== 'awake' && sleepState !== 'asleep')) {
    // objectives ride the same bar, in play order: the waterfront
    // event's seek marker (only reachable after the first goal), then
    // the first-play goal itself.
    if (eventStage === 'seek') text = '往觀景點盡頭的光點走';
    else if (questStep() !== 'done') { text = questHint(objectiveHint); showSkip = true; }
  }
  const barState = text + '|' + (showSkip ? 'skip' : '');
  if (barState !== lastPromptBar) {
    lastPromptBar = barState;
    promptTextEl.textContent = text;
    promptSkipEl.style.display = showSkip ? '' : 'none';
    promptBarEl.style.display = text ? 'flex' : 'none';
  }
}

// Pier deck lives in ./world.js (split ticket 2).
// ---------- waterfront event (first-play P2, 2026-12-11) ----------
// One place-bound event, deliberately minimal: existing map + one
// message + two choices, no quest system. It continues the first-play
// line the prompt bar starts — "往海邊走" completes on the pier deck,
// then walking on toward the sea end of the deck (the same 海濱觀景點
// viewpoint as the pier plaza, pushed seaward so the harbour view
// opens before anything happens) delivers an anomaly message tied to
// standing exactly there, facing Victoria Harbour. The player picks
// 回報異常 (report it from the viewpoint) or 去看看 (walk to the light
// at the pier end) and sees a different response on the spot. 先不管
// is the free-explore exit: nothing is stored, and the message
// re-offers next time the player walks back into the zone. Only a
// completed choice is stored (localStorage, 'reported' |
// 'investigated'); the event then never triggers again. The seek
// stage itself is not stored — reloading mid-seek returns to the
// message. ?event=0 disables it (rollback).
let EVENT_ENABLED = true; // set in initUi (params is injected)
const EVENT_KEY = 'projectgo_waterfront_event';
const EVENT_TRIGGER_RADIUS = 16; // generous: walking the deck triggers it naturally
const EVENT_MARKER_RADIUS = 4.5;
let eventDone = false; // loaded in initUi (lsGet is injected)
let eventStage = 'idle'; // idle | card | seek | done (set in initUi)
export let eventCardOpen = false;
let eventCardKind = null; // 'message' | 'response' | 'arrival'
let eventCardActions = [];
let eventSuppressed = false; // dismissed: stay quiet until the player leaves the zone
let eventHudRestore = false; // card collapsed the mobile HUD: expand it back on hide
let eventMarker = null; // { group, ring, orb, until } — until=0 while seeking
const eventCardEl = document.getElementById('event-card');

// Trigger centre: on the pier deck, 10m short of its seaward end.
// Derived from the deck entry (not hardcoded) so it follows the deck
// if the patch ever moves. The deck entry completes the first goal at
// its landward edge, so this is ~20m of walking further toward the sea.
function eventTriggerCentre() {
  if (!pierDeck) return null;
  const e = pierDeck.entry;
  return { x: (e.minX + e.maxX) / 2, z: e.maxZ - 10 };
}
function eventMarkerPos() {
  const e = pierDeck.entry;
  return { x: (e.minX + e.maxX) / 2, z: e.maxZ - 2.5 };
}

function showEventCard(kind, body, buttons) {
  sfx('event');
  eventCardKind = kind;
  eventCardActions = buttons.map((b) => b[1]);
  eventCardOpen = true;
  eventCardEl.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'event-head';
  head.textContent = '📱 ProjectGO · 尖沙咀海濱監測';
  const text = document.createElement('div');
  text.className = 'event-body';
  text.textContent = body;
  const row = document.createElement('div');
  row.className = 'event-btns';
  for (const [label, fn] of buttons) {
    const b = document.createElement('button');
    b.className = 'secondary event-btn';
    b.textContent = label;
    b.addEventListener('click', fn);
    row.appendChild(b);
  }
  eventCardEl.append(head, text, row);
  eventCardEl.style.display = 'block';
  // mobile: the card sits at the top, exactly where the expanded HUD
  // panel lives (measured 218x125px overlap at 390x844) — collapse the
  // information layer while the card is up and restore it on hide.
  // Operation buttons/prompt are outside #hud and stay visible.
  if (getIsMobile() && !uiCollapsed) {
    setUICollapsed(true);
    eventHudRestore = true;
  }
}
function hideEventCard() {
  eventCardOpen = false;
  eventCardKind = null;
  eventCardActions = [];
  eventCardEl.style.display = 'none';
  if (eventHudRestore) {
    eventHudRestore = false;
    if (uiCollapsed) setUICollapsed(false); // user re-expanded meanwhile: leave it
  }
}

function openEventMessage() {
  markFunnel('event_card');
  eventStage = 'card';
  showEventCard('message',
    '異常訊號 — 海濱觀景點一帶，維港水面有規律的干擾脈衝。你正站在訊號最清楚的位置：天星小輪航道旁的觀景點。',
    [['回報異常', chooseReportEvent], ['去看看', chooseSeekEvent], ['先不管', dismissEventCard]]);
}
function chooseReportEvent() {
  completeEvent('reported');
  spawnEventMarker(15000); // show where the report pinned the source
  showEventCard('response',
    '回報已送出。監測站確認：干擾源是航道旁一隻偏移的訊號浮標，已派船處理。你剛才站的位置——尖沙咀海濱、正對維港——是全港訊號最清楚的一點。',
    [['知道了', hideEventCard]]);
}
function chooseSeekEvent() {
  eventStage = 'seek';
  hideEventCard();
  spawnEventMarker(0);
  showToast('光點在觀景點盡頭，往海邊走。', 3500);
}
function arriveEventMarker() {
  completeEvent('investigated');
  removeEventMarker();
  showEventCard('arrival',
    '光點來自觀景點盡頭下方——一隻訊號浮標卡在樁柱旁，燈號一閃一閃，正對著對岸中環的燈火。位置已標記，監測站會來處理。',
    [['知道了', hideEventCard]]);
}
function completeEvent(how) {
  eventDone = true;
  eventStage = 'done';
  lsSet(EVENT_KEY, how);
  questAdvance('event');
}
// Free-explore exit (先不管 button / Esc on the message). On a
// response/arrival card Esc just closes it — completion is stored.
export function dismissEventCard(auto) {
  if (!eventCardOpen) return;
  const kind = eventCardKind;
  hideEventCard();
  if (kind === 'message') {
    eventStage = 'idle';
    eventSuppressed = true;
    // auto = player left the zone (U5); no toast for a choice they
    // didn't make — the message simply re-offers on return
    if (!auto) showToast('先不管，自由探索。訊號還在海濱那邊。', 3500);
  }
}
// Number keys pick a choice while the card is open (1 = first button).
window.addEventListener('keydown', (e) => {
  if (!eventCardOpen || e.repeat) return;
  if (e.code === 'Digit1' && eventCardActions[0]) eventCardActions[0]();
  else if (e.code === 'Digit2' && eventCardActions[1]) eventCardActions[1]();
});

function spawnEventMarker(ttlMs) {
  removeEventMarker();
  if (!pierDeck) return;
  const p = eventMarkerPos();
  const deckTopY = pierDeck.mesh.position.y + 0.25; // box top (0.5 tall)
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.45, 40),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
  orb.position.y = 1.25;
  group.add(ring, orb);
  group.position.set(p.x, deckTopY, p.z);
  scene.add(group);
  eventMarker = { group, ring, orb, until: ttlMs ? performance.now() + ttlMs : 0 };
}
function removeEventMarker() {
  if (!eventMarker) return;
  scene.remove(eventMarker.group);
  eventMarker.ring.geometry.dispose();
  eventMarker.ring.material.dispose();
  eventMarker.orb.geometry.dispose();
  eventMarker.orb.material.dispose();
  eventMarker = null;
}

export function updateEvent() {
  if (!EVENT_ENABLED || !pierDeck) return;
  if (eventMarker) {
    const t = performance.now() / 1000;
    eventMarker.orb.position.y = 1.25 + Math.sin(t * 2.2) * 0.18;
    const s = 1 + Math.sin(t * 2.2) * 0.12;
    eventMarker.ring.scale.set(s, s, 1);
    if (eventMarker.until && performance.now() > eventMarker.until) removeEventMarker();
  }
  const c = eventTriggerCentre();
  const dist = Math.hypot(charPos.x - c.x, charPos.z - c.z);
  // U5: the card must not hang over the screen after leaving (walk /
  // drive / fly away). Message card dismisses as 先不管 (re-offers on
  // return); response/arrival just close. +4m hysteresis so stepping
  // on the boundary doesn't flicker it.
  if (eventCardOpen && dist > EVENT_TRIGGER_RADIUS + 4) {
    if (eventCardKind === 'message') dismissEventCard(true);
    else hideEventCard();
  }
  if (eventDone) return;
  if (dist > EVENT_TRIGGER_RADIUS) { eventSuppressed = false; return; }
  if (eventStage === 'seek') {
    const p = eventMarkerPos();
    if (!inRoom &&
        Math.hypot(charPos.x - p.x, charPos.z - p.z) <= EVENT_MARKER_RADIUS) {
      arriveEventMarker();
    }
    return;
  }
  if (eventStage !== 'idle' || eventSuppressed || eventCardOpen) return;
  // Sequence guard: the event follows the first goal, never pre-empts
  // it. Vehicles/sleep/sit are not the "standing at the viewpoint"
  // moment the message is written for.
  if (questStep() === 'pier') return;
  if (inRoom) return; // free-fly: arriving by air triggers it too
  if (sleepState !== 'awake' || carState !== 'none' || bikeState !== 'none' || sitState !== 'stand') return;
  openEventMessage();
}

if (new URLSearchParams(location.search).get('debug') === '1') {
  // Measurement / debug hook: ?debug=1 only (see engine.js).
  window.__pgEvent = {
    get stage() { return eventStage; },
    get done() { return eventDone; },
    get cardOpen() { return eventCardOpen; },
    get stored() { return lsGet(EVENT_KEY); },
    get centre() { return eventTriggerCentre(); },
    get marker() { return pierDeck ? eventMarkerPos() : null; },
    reset() {
      lsDel(EVENT_KEY);
      eventDone = false;
      eventStage = 'idle';
      eventSuppressed = false;
      hideEventCard();
      removeEventMarker();
    },
  };
}
