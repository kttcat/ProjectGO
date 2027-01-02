// Thin entry (split ticket 7/7, final): imports, dependency wiring
// for every system, the animate() main loop, and the resize handler.
// Everything else lives in ./engine.js (renderer/loader/lighting/
// collision data), ./player.js (character/camera/movement/Bryce),
// ./world.js, ./npc.js, ./vehicles.js, ./room.js, ./ui.js, with
// shared state in ./state.js and city knobs in ./config.js.
// Wiring order: initEngine/initPlayer first (player creates the
// procedural character and camera listeners there), then the leaf
// systems, then startEntry() begins the map load, then animate().
// All of it runs in one synchronous tick at module eval, as the
// original single-file script did.
import { BUILD_VERSION, applyManifestConfig } from './config.js';
import { loadManifest, loadQuest, getManifestError } from './manifest.js';
import { applyManifestQuest, applyQuestData } from './quest.js';
import { model } from './state.js';
import * as stateMod from './state.js';
import { createDynres } from './dynres.js';
import {
  initEngine, startEntry, applyEnvironment, scene, camera, renderer, loader, gl,
  SPAWN_RAW, lampHeadDimMat, params, fileInput, statsEl,
  lsGet, lsSet, lsDel, isMobile, setIsMobile, computeIsMobile,
  groundHeight, terrainHeight, roadHeight, collideFootprint,
  collideCar, clampCameraToBuildings, clampToBounds,
  resolvePlayerAABB, bounds, footGrid, camBoxes,
  relight, applySolarLighting, setNightMode, setShadows,
  shadowsOn, shadowsUserSet, setShadowsUserSet, throttleLevel,
  updateFpsThrottle, setLastFps, setLastFrameMs, updateShadowFocus,
  roadCollisionState, camCollisionState, gpuName, ktx2DebugInfo, basePixelRatio,
  tilesWanted, setSurfaceProvider, getSunDir,
} from './engine.js';
import {
  initPlayer, charGroup, keys, flying, bryce,
  camYaw, camPitch, camDist, setCamYaw, setCamPitch, setCamDist,
  setCamOverride, spawnCharacter, updateWalkCamera, streetGroundY,
  returnToGround, resetView, startAction, loadBryce,
  resetBryceAttempts, applyRideLean, applyRideIK, playLoco,
  playOneShot, updateWalk, updateHero, snapCamera, showWings, heroReady,
} from './player.js';
import { initWorld, updateFerry, updatePet, setPetLook, setRigidMerge } from './world.js';
import { initNpc, updateNpcs, nearestTalkNpc, talkToNpc, npcs, setNpcReach } from './npc.js';
import { initVehicles, sleepState, setPropLooks } from './vehicles.js';
import {
  initRoom, WARDROBE_RANGE, inRoom, roomBed, roomWardrobe, openDressUp,
} from './room.js';
import { initTrain, updateTrain } from './train.js';
import { initWeather, updateWeather } from './weather.js';
import { initDawn, updateDawn } from './dawn.js';
import { initTile5a } from './tile5a.js';
import { initTiles, updateCityShadow } from './tiles.js';
import { loadTileGround, surface, footGridAdapter } from './tile-ground.js';
import { initLook, updateLook } from './tile-look.js';
import { updatePeople, setStandins } from './tile-people.js';
import { updateTraffic, parkNear } from './tile-traffic.js';
import { updateTileSound } from './tile-sound.js';
import { dressStall, dressCar, dressBed, dressDog } from './tile-props.js';
import { postOn, renderPost, dropPost } from './tile-post.js';
import { updateBatches } from './tile-batch.js';
import { installInkTone } from './ink.js';
import { initOpening, updateOpening } from './opening.js';
import { mergeRigid } from './batch-kit.js';
import { initSubway, updateSubway } from './tile-subway.js';
import { initOsmRoad } from './osm-road.js';
import { initMinimap } from './minimap.js';
import { initSound } from './sound.js';
import { initGamepad, updateGamepad } from './gamepad.js';
import { initPhoto } from './photo.js';
import { initFastTravel } from './fast-travel.js';
import { initCompass } from './compass.js';
import { initProps, applyManifestSigns } from './props.js';
import { markMilestone, noteFps, updateDebugOverlay, setDiagProviders } from './diag.js';
import {
  initUi, showToast, showBoundaryToast, _prevPos, joy, touchRun,
  syncZoomLock, syncSettingsUI, closeSettings, setPauseMenu,
  updateNavHud, updateContextButton, updatePromptBar, updateFlightUI,
  updateEvent,
} from './ui.js';

const clock = { elapsedTime: 0, _last: performance.now() / 1000, getDelta() { const now = performance.now() / 1000; const dt = now - this._last; this._last = now; this.elapsedTime += dt; return dt; } }; // PERF-07: THREE.Clock deprecated in r183
let frames = 0, fpsTime = 0, environmentScheduled = false;

// P0-1 動態解析度：上限 = 既有畫質設定的 pixelRatio（basePixelRatio），
// 既有 FPS 節流 level≥1 時上限壓到 1；?dynres=0 不掛（回滾）。
// basePixelRatio 由 engine.js import（lite 上限感知，#339）；dynres 上限同源。
const DYNRES_ON = new URLSearchParams(location.search).get('dynres') !== '0';
const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
const dynres = DYNRES_ON ? createDynres({
  touch: isTouch || isMobile,
  base: basePixelRatio(),
  apply: (r) => renderer.setPixelRatio(r), // 只改 drawing buffer；CSS 尺寸不變，HUD DOM 不受影響
}) : null;
const _camPrev = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
function cameraMoved() {
  const p = camera.position, qn = camera.quaternion, c = _camPrev;
  const d = Math.abs(p.x - c.x) + Math.abs(p.y - c.y) + Math.abs(p.z - c.z)
    + Math.abs(qn.x - c.qx) + Math.abs(qn.y - c.qy) + Math.abs(qn.z - c.qz) + Math.abs(qn.w - c.qw);
  c.x = p.x; c.y = p.y; c.z = p.z; c.qx = qn.x; c.qy = qn.y; c.qz = qn.z; c.qw = qn.w;
  return d > 1e-4;
}
if (dynres) {
  window.__pg = window.__pg || {};
  window.__pg.dynres = () => dynres.state();
}

let tilesActive = false; // set once the ten-tile ground data is in
function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const frameSeconds = Math.min(rawDt, 5); // PERF-04: FPS/throttle use raw frame time, not the sim-clamped dt
  const frameMs = rawDt * 1000;
  setLastFrameMs(frameMs);

  updateGamepad(dt);
  if (model) updateWalk(dt);
  updateFerry(dt, clock.elapsedTime);
  updateTrain(dt);
  if (bryce && bryce.mixer) bryce.mixer.update(dt);
  applyRideLean(dt); // riding tuck, after the mixer so it isn't overwritten
  applyRideIK(); // riding hands onto the grips, right after the lean
  updateHero(dt); // hair trails the body, after every pose change
  updateOpening(dt, charPos, charYaw); // the first page, and the speed lines
  updateNpcs(dt);
  updatePet(dt);
  updateContextButton();
  updatePromptBar(); // after updateContextButton: reads ctxAction
  updateFlightUI();
  updateEvent(); // waterfront event trigger / marker (after the goal check in updatePromptBar)
  updateShadowFocus();
  updateNavHud(dt);
  updateSubway(!flying && !inRoom && stateMod.carState === 'none' && stateMod.bikeState === 'none');
  updateLook(dt); // sky / water clock
  updatePeople(); // nearest pedestrians
  if (tilesActive) { updateTraffic(dt); updateCityShadow(); updateTileSound(dt); } // moving cars and buses; building shadow past 60 m
  if (tilesActive) updateBatches(); // what the lens can see, at what detail
  updateWeather(dt); // no-op unless ?weather=rain|cloudy
  updateDawn(); // no-op unless ?dawn=
  if (dynres) {
    dynres.setCap(throttleLevel >= 1 ? 1 : Infinity);
    dynres.tick(frameMs, stateMod.moving || cameraMoved());
  }
  if (tilesActive && postOn(throttleLevel)) renderPost(scene, camera);
  else { dropPost(); renderer.render(scene, camera); }
  markMilestone('firstFrame');
  if (!environmentScheduled) {
    environmentScheduled = true;
    // PMREM env lighting deferred past first frame (see engine.js);
    // double rAF so the first frame actually paints before the
    // blocking generation runs. No-op under ?nodefer=1.
    if (!LITE || LITE.environment) requestAnimationFrame(() => requestAnimationFrame(applyEnvironment));
  }

  frames++; fpsTime += frameSeconds;
  if (fpsTime >= 0.5) {
    const fpsWindow = fpsTime;
    const fps = Math.round(frames / fpsTime);
    noteFps(fps);
    updateDebugOverlay(fps);
    setLastFps(fps, fpsWindow * 1000);
    frames = 0; fpsTime = 0;
    updateFpsThrottle(fps, fpsWindow);
    statsEl.textContent = model
      ? 'FPS ' + fps + ' · 三角面 ' + renderer.info.render.triangles.toLocaleString() + ' · Draw Calls ' + renderer.info.render.calls.toLocaleString() + ' · 幾何 ' + renderer.info.memory.geometries.toLocaleString() + ' · 貼圖 ' + renderer.info.memory.textures.toLocaleString() + '\nQA frameMs ' + frameMs.toFixed(1) + ' · GLB ' + ((window.__pg && window.__pg.loadedGlb) || '-') + ' · 碰撞 路 ' + roadCollisionState.status + '/相機 ' + camCollisionState.status + ' · 陰影 ' + (shadowsOn ? '開' : '關') + ' · DPR ' + renderer.getPixelRatio().toFixed(2) + (dynres ? ' · 動態解析度 ' + dynres.ratio.toFixed(2) + '/' + dynres.state().max.toFixed(2) + ' EMA ' + (dynres.ema || 0).toFixed(1) + 'ms' : ' · 動態解析度 關') + '\n顯示卡：' + gpuName + '\n版本 ' + BUILD_VERSION
      : '顯示卡：' + gpuName + '\n版本 ' + BUILD_VERSION;
    if (new URLSearchParams(location.search).get('debug') === '1') {
      const k = ktx2DebugInfo();
      statsEl.textContent += '\nKTX2 支援 ' + k.support + ' · 壓縮貼圖format ' + JSON.stringify(k.compressedFormats)
        + ' · resident ' + (k.tiles ? k.tiles.resident.join(',') + ' ' + k.tiles.residentMB + 'MB' : 'tiles未啟');
    }
  }
}

// Wire engine/player deps into every system before the first frame;
// create* calls happen later, on map load. startEntry() then begins
// the entry load (dual-load / Full / ?model= / OOM recovery).
// Ticket B: manifest first (2s timeout, built-in defaults on
// failure), then the same init sequence as before.
// P0-3 分段開機：每段經 boot-guard stage() 記錄＋量時＋讓出主執行緒
// （進度依實測耗時校正）。段落順序與舊的單 tick 序列完全相同，只是
// 段間 yield；開機期間 boot-guard 遮罩攔截輸入，所以 init 之間不會
// 有半接線的輸入事件。boot-guard 不在（?nobootguard=1 或檔案載入失敗）
// 時退回直接執行。
const BG = window.__pgBootGuard || null;
const LITE = (BG && BG.enabled) ? BG.profile : null;
const stage = (name, fn) => (BG && BG.enabled ? BG.stage(name, fn) : Promise.resolve().then(fn));
// 非必要模組（全部預設關、靠網址開）：lite 1 延到首幀後、lite 2 跳過。
function startOptional() {
  initWeather(); // gated, default off (weather.js)
  initDawn(); // gated ?dawn=, default off (dawn.js)
  initTile5a(); // gated ?tile5a=1, default off (tile5a.js)
}

async function boot() {
  if (BG && !BG.hasWebGL2) return; // boot-guard 已顯示「無法顯示 3D」
  if (BG && BG.enabled) BG.plan(['manifest', 'engine', 'systems', 'ui', 'extras', 'entry', 'loop']);
  const [manifest] = await stage('manifest', async () => {
    const [manifest, questData] = await Promise.all([loadManifest(), loadQuest()]);
    applyManifestConfig(manifest);
    applyManifestQuest(manifest);
    applyQuestData(questData); // quest.yaml wins; null keeps built-in/legacy
    applyManifestSigns(manifest);
    if (manifest && manifest.spawn && Array.isArray(manifest.spawn.raw)) {
      SPAWN_RAW.x = manifest.spawn.raw[0];
      SPAWN_RAW.z = manifest.spawn.raw[1];
    }
    return [manifest];
  });
  await stage('engine', () => {
  initEngine({ spawnCharacter, loadBryce,
               getBryce: () => bryce, resetBryceAttempts, setCamOverride });
  installInkTone(renderer); // before the first material compiles
  initPlayer({ scene, camera, renderer, loader, clock, SPAWN_RAW,
    groundHeight, terrainHeight, clampToBounds, collideFootprint,
    resolvePlayerAABB, clampCameraToBuildings,
    getCamBoxes: () => camBoxes, getFootGrid: () => footGrid,
    getIsMobile: () => isMobile, getSunDir, getShadowsOn: () => shadowsOn });
  });
  await stage('systems', () => {
  initWorld({ scene, clock, SPAWN_RAW, lampHeadDimMat,
              groundHeight, relight, applySolarLighting });
  initNpc({ scene, camera, clock, SPAWN_RAW, groundHeight, showToast,
            getBryce: () => bryce, getSleepState: () => sleepState });
  initVehicles({ scene, camera, loader, charGroup, SPAWN_RAW, WARDROBE_RANGE, clock, clock,
    groundHeight, roadHeight, collideFootprint, collideCar,
    clampCameraToBuildings, showBoundaryToast, showToast, _prevPos,
    gl, keys, joy, openDressUp, applyRideLean, applyRideIK,
    playLoco, playOneShot, nearestTalkNpc, talkToNpc,
    getBryce: () => bryce, getFlying: () => flying, getBounds: () => bounds,
    getCamYaw: () => camYaw, getTouchRun: () => touchRun,
    getInRoom: () => inRoom, getRoomBed: () => roomBed,
    getRoomWardrobe: () => roomWardrobe, getFootGrid: () => footGrid,
    getCamPitch: () => camPitch, getCamDist: () => camDist });

  initRoom({ scene, charGroup, SPAWN_RAW, _prevPos,
    lsGet, lsSet, showToast, syncZoomLock,
    spawnCharacter, updateWalkCamera, closeSettings, setPauseMenu,
    getBryce: () => bryce, getFlying: () => flying,
    getCamYaw: () => camYaw, getCamPitch: () => camPitch,
    getCamDist: () => camDist,
    setCamYaw, setCamPitch, setCamDist });
  });

  await stage('ui', () => {
  initUi({ scene, keys, fileInput, params, lsGet, lsSet, lsDel,
    returnToGround, streetGroundY, terrainHeight, startAction,
    setShadows, setNightMode, applySolarLighting, resetView,
    getFlying: () => flying, getIsMobile: () => isMobile,
    getBryce: () => bryce, getShadowsOn: () => shadowsOn,
    getCamYaw: () => camYaw,
    setShadowsUserSet });

  setDiagProviders({
    version: BUILD_VERSION,
    quality: () => (lsGet('projectgo_quality') === 'full' ? 'full' : 'lite'),
    lite: () => (BG ? { level: BG.level, reason: BG.reason } : null),
    render: () => ({ calls: renderer.info.render.calls,
                     triangles: renderer.info.render.triangles }),
    ktx2: () => ktx2DebugInfo(),
    player: () => stateMod.modelCenter ? { raw: [Math.round((charPos.x+stateMod.modelCenter.x)*10)/10, Math.round((charPos.z+stateMod.modelCenter.z)*10)/10], y: Math.round(charPos.y*10)/10 } : null,
  });
  });
  await stage('extras', () => {
  initSound();
  initPhoto({ renderer, scene, camera, showToast });
  initFastTravel({ showToast, teleport(x, z) {
    charPos.x = x; charPos.z = z; charPos.y = streetGroundY(x, z);
    charGroup.position.copy(charPos); if (bryce) bryce.group.position.copy(charPos);
    _prevPos.copy(charPos); _prevCharPos.copy(charPos);
  } });
  initGamepad({ keys, showToast, getCamYaw: () => camYaw, getCamPitch: () => camPitch, setCamYaw, setCamPitch });
  initCompass({ getCamYaw: () => camYaw, showToast });
  initProps({ scene, groundHeight });
  initOpening({ camera, setCamOverride, snapCamera, showWings, showToast, setPauseMenu, lsGet, lsSet, booted: heroReady,
    onFoot: () => !inRoom && carState === 'none' && bikeState === 'none',
    keyHeld: () => Object.values(keys).some(Boolean) || joy.active,
    ready: () => { const q = window.__tiles; return heroReady() && (!tilesActive || (!!q && q.settled && q.resident.every((n) => q.street[n]))); } });
  });

  await stage('entry', async () => {
  // 十磚預設開：先拿到地面／碰撞資料再進場；失敗或 ?tiles=0 走舊兩磚。
  const tiles = tilesWanted() && await loadTileGround();
  if (tiles) { tilesActive = true; setSurfaceProvider(surface, footGridAdapter()); initLook(); initSubway(); setPetLook(dressDog); setRigidMerge(mergeRigid); setNpcReach(9); setStandins(() => npcs.map((n) => n.group)); setPropLooks({ stall: dressStall, car: dressCar, carSpot: parkNear, bed: dressBed, bike: mergeRigid }); }
  // 路面列車是舊兩磚版的示意，十磚寫實版不放在梳士巴利道上。
  if (!tiles) initTrain({ scene, groundHeight });
  startEntry();
  initTiles(tiles); // ?tiles=0 關；lite 縮半徑/併發
  initOsmRoad(); initMinimap(); // default-on, not lite-skipped
  if (!LITE || !LITE.deferOptional) startOptional();
  });
  await stage('loop', () => {
  animate();
  window.__pgBooted = true;
  if (window.__pgBootTimer) clearTimeout(window.__pgBootTimer);
  });
  if (BG && BG.enabled) BG.ready();
  if (LITE && LITE.deferOptional && !LITE.skipOptional) setTimeout(startOptional, 1500);
  if (BG && BG.level && BG.reason !== 'normal') {
    showToast(BG.reason === 'crash' ? '上次開機未完成，已自動降低畫質' : '低畫質模式 ' + BG.level, 4000);
  }
  if (!manifest) showToast('城市資料載入失敗，使用內建預設', 4000);
}
boot().catch((e) => {
  console.error('boot failed', e);
  // 開機拋錯：直接給繁中錯誤畫面＋重試（不等 20 秒 watchdog）；
  // boot-guard 不在時 watchdog 仍會接手。
  if (BG) BG.fail('boot', e && e.message);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  // 旋轉/縮放：DPR 可能變（拖到另一螢幕），上限跟著更新；dynres 只會降不會超上限。
  // （跨 768px 的 isMobile 變更在下方處理後再呼叫一次。）
  if (dynres) dynres.setBase(basePixelRatio());
  // Re-evaluate the mobile definition (rotate / window resized across
  // the 768px line): layout class, pixel ratio and the shadow default
  // follow the new value. The one-way FPS throttle keeps ownership of
  // anything it has already degraded — raising pixel ratio or shadows
  // back here would oscillate against it. A hand-toggled shadow
  // setting is likewise left alone.
  const nowMobile = computeIsMobile();
  if (nowMobile !== isMobile) {
    setIsMobile(nowMobile);
    document.body.classList.toggle('is-mobile', isMobile);
    document.body.classList.toggle('is-desktop', !isMobile);
    if (throttleLevel === 0 && !dynres) {
      renderer.setPixelRatio(basePixelRatio());
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
    if (throttleLevel < 2 && !shadowsUserSet) {
      setShadows(!isMobile && (!LITE || LITE.shadowsDefault));
      syncSettingsUI();
    }
    if (dynres) dynres.setBase(basePixelRatio());
  }
});

// Measurement test hook: mounts only with ?debug=1 (see engine.js).
// Measurement tooling must add ?debug=1 to the URL.
import { charPos, charYaw, carState, bikeState } from './state.js';
import { sitState } from './vehicles.js';
import { dressupOpen } from './room.js';
import { pauseOpen, settingsOpen, uiCollapsed, eventCardOpen } from './ui.js';
import { _prevCharPos } from './player.js';
if (new URLSearchParams(location.search).get('debug') === '1') {
  window.__test = {
    get flying() { return flying; },
    get pauseOpen() { return pauseOpen; },
    get settingsOpen() { return settingsOpen; },
    get uiCollapsed() { return uiCollapsed; },
    get eventCardOpen() { return eventCardOpen; },
    pos: () => charPos.toArray(),
    teleport(x, z, y) { charPos.x = x; charPos.z = z; if (y !== undefined) charPos.y = y;
      charGroup.position.copy(charPos); if (bryce) bryce.group.position.copy(charPos);
      _prevPos.copy(charPos); _prevCharPos.copy(charPos); },
    groundAt: (x, z, ref = 0) => groundHeight(x, z, ref),
    prompt: () => document.getElementById('prompt-bar').textContent,
    totals() { let meshes = 0, tris = 0;
      scene.traverse((o) => { if (o.isMesh) { meshes++;
        const g = o.geometry;
        let t = (g.index ? g.index.count : g.attributes.position.count) / 3;
        if (o.isInstancedMesh) t *= o.count;
        tris += t; } }); return { meshes, tris: Math.round(tris) }; },
    call: { showToast, setPauseMenu, syncSettingsUI },
  };

  // MEASURE-ONLY extra state (split 7 full-flow)
  window.__test.states = () => ({ carState, bikeState, sitState, sleepState,
    inRoom, dressupOpen, flying });
  window.__test.call.openDressUp = openDressUp;
}
