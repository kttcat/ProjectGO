// Ten-tile streaming trial (?tiles=1, default off): hides the
// current city and streams the 11-SW-4B/5A/4D/5C + 11-SW-5B/
// 11-SE-1A/11-NW-25D/11-NE-21C (Whampoa) + 11-NW-25C/11-NW-24D atlas4096 ETC1S
// tiles from R2 around the player. Rect distance <=120m loads,
// >200m unloads (80m hysteresis band); a resident tile pinned by a
// resident seam-neighbour stays within a 320m band so cross-seam
// buildings never vanish whole. Prototype verified locally
// 2026-12-22 (boundary three trips, zero reload churn); this is the
// in-demo trial wiring, not the formal expansion: playable bounds + AABB collision cover all ten tiles (1,962 buildings);
// ground height still comes from the hidden city, INFRA layer is
// absent from the tiles. Default off = zero download, unchanged.
// Tile frame = raw frame (x=E-835625, z=817700-N; manifest bounds
// match the 4B+4D column), so the tile group takes the same
// -modelCenter offset as the city model. Map data: HKSAR Lands
// Department 3D-BIT00 via CSDI (credit line already in index.html).
import * as THREE from 'three';
import { scene, loader, params, isMobile, liteProfile, setCityVisible, expandPlayableBounds, setTileCollisionBoxes } from './engine.js';
import { model, modelCenter, charPos, fetchJsonWithTimeout } from './state.js';
import { R2_BASE } from './config.js';
import { disposeGroup } from './dispose.js';

const TILES = {
  '4B': { file: '4b-atlas4096-etc1s.glb', bytes: 26140740, rect: [-375, -300, 375, 300] },
  '5A': { file: '5a-atlas4096-etc1s.glb', bytes: 18739448, rect: [375, -300, 1125, 300] },
  '4D': { file: '4d-atlas4096-etc1s.glb', bytes: 8198704, rect: [-375, 300, 375, 900] },
  '5C': { file: '5c-atlas4096-etc1s.glb', bytes: 2326212, rect: [375, 300, 1125, 900] },
  '5B': { file: '5b-atlas4096-etc1s.glb', bytes: 5135120, rect: [1125, -300, 1875, 300] },
  '1A': { file: '1a-atlas4096-etc1s.glb', bytes: 136308, rect: [1875, -300, 2625, 300] },
  '25D': { file: '25d-atlas4096-etc1s.glb', bytes: 30141496, rect: [1125, -900, 1875, -300] },
  '21C': { file: '21c-atlas4096-etc1s.glb', bytes: 19491348, rect: [1875, -900, 2625, -300] },
  '25C': { file: '25c-atlas4096-etc1s.glb', bytes: 19206308, rect: [375, -900, 1125, -300] },
  '24D': { file: '24d-atlas4096-etc1s.glb', bytes: 29345836, rect: [-375, -900, 375, -300] },
};
// North row complete 2026-12-22: 24D/25C fill the cells north of
// 4B/5A (6+4 ten-tile block, Jordan/Yau Ma Tei to Whampoa).
const NEIGHBORS = {
  '4B': ['5A', '4D', '24D'], '5A': ['4B', '5C', '5B', '25C'], '4D': ['4B', '5C'],
  '5C': ['5A', '4D'], '5B': ['5A', '1A', '25D'], '1A': ['5B', '21C'],
  '25D': ['5B', '21C', '25C'], '21C': ['25D', '1A'],
  '25C': ['5A', '25D', '24D'], '24D': ['4B', '25C'],
};
// P0-3: lite 1/2 縮載入半徑（120→90→60m），卸載保持 80m 遲滯帶。
const LOAD_R = liteProfile ? liteProfile.tileLoadRadius : 120, UNLOAD_R = LOAD_R + 80, PIN_R = UNLOAD_R + 120;
const distToRect = (x, z, [x0, z0, x1, z1]) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

const resident = new Map(); // name -> THREE.Group
const loading = new Set();
// #272: cap concurrent tile downloads at 2 (nearest first) so a
// boundary crossing cannot fire every want tile at once; failed
// loads back off exponentially instead of retrying every 500ms tick.
const MAX_CONCURRENT = liteProfile ? liteProfile.tileConcurrency : 2;
let currentWant = new Set(); // tiles within LOAD_R at last step()
const queue = []; // pending names, nearest first
const retry = new Map(); // name -> { attempts, nextAt }
let loadEvents = 0, unloadEvents = 0;
const residentBytes = () => [...resident.keys()].reduce((s, n) => s + TILES[n].bytes, 0);

// --- preheat overlay: minimap tiles light up, silk threads, bar;
// pointer-events none except the skip button (skippable, never
// blocks play), fades 1.5s after the FIRST batch finishes and
// never reappears: later streaming loads/unloads are silent
// (2026-12-23: updateOverlay used to strip .done on every
// load/unload, so the panel popped back forever while walking,
// and the invisible skip button stayed clickable). ---
let overlay = null, skipped = false, hideTimer = null, preheatDone = false;
function finishPreheat() {
  preheatDone = true;
  clearTimeout(hideTimer);
  if (overlay) overlay.classList.add('done');
}
function buildOverlay() {
  const style = document.createElement('style');
  style.textContent = `
#tiles-preheat{position:fixed;right:16px;bottom:16px;width:min(300px,80vw);padding:12px;
 background:rgba(10,14,20,.78);color:#f2ead8;font:13px monospace;border:3px solid #f2ead8;
 z-index:40;pointer-events:none;transition:opacity .6s,visibility 0s .6s}
#tiles-preheat.done{opacity:0;visibility:hidden}
#tiles-preheat.done #tiles-skip{pointer-events:none}
#tiles-preheat .title{font-weight:bold;letter-spacing:.08em;margin-bottom:8px}
#tiles-minimap{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-bottom:8px}
#tiles-minimap .tile{height:34px;font-size:11px;border:2px solid #555;display:flex;align-items:center;
 justify-content:center;color:#888;background:#1a2028;transition:all .5s}
#tiles-minimap .tile.loading{border-color:#e8c832;color:#e8c832;animation:tiles-pulse .8s infinite alternate}
#tiles-minimap .tile.on{border-color:#f2ead8;color:#111;background:#e8c832}
#tiles-minimap .tile.gap{border-style:dashed;color:#555;background:transparent}
@keyframes tiles-pulse{from{opacity:.45}to{opacity:1}}
#tiles-barwrap{height:6px;background:#333;margin-bottom:6px}
#tiles-bar{height:100%;width:0;background:#e8c832;transition:width .4s}
#tiles-silk{width:100%;height:22px;display:block}
#tiles-skip{pointer-events:auto;float:right;background:none;border:2px solid #f2ead8;
 color:#f2ead8;font:12px monospace;padding:4px 10px;cursor:pointer}`;
  document.head.appendChild(style);
  overlay = document.createElement('div');
  overlay.id = 'tiles-preheat';
  overlay.innerHTML = `
 <div class="title">地圖預熱中 <button id="tiles-skip">跳過</button></div>
 <div id="tiles-minimap">
  <div class="tile" data-tile="24D">24D</div><div class="tile" data-tile="25C">25C</div>
  <div class="tile" data-tile="25D">25D</div><div class="tile" data-tile="21C">21C</div>
  <div class="tile" data-tile="4B">4B</div><div class="tile" data-tile="5A">5A</div>
  <div class="tile" data-tile="5B">5B</div><div class="tile" data-tile="1A">1A</div>
  <div class="tile" data-tile="4D">4D</div><div class="tile" data-tile="5C">5C</div>
  <div class="tile gap">—</div><div class="tile gap">—</div>
 </div>
 <canvas id="tiles-silk" width="276" height="22"></canvas>
 <div id="tiles-barwrap"><div id="tiles-bar"></div></div>
 <div id="tiles-ptext">準備中…</div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#tiles-skip').onclick = () => {
    skipped = true;
    finishPreheat();
  };
  const silk = overlay.querySelector('#tiles-silk').getContext('2d');
  let t = 0;
  (function drawSilk() {
    if (skipped || preheatDone) return;
    silk.clearRect(0, 0, 276, 22);
    silk.strokeStyle = '#e8c832'; silk.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      silk.beginPath();
      for (let x = 0; x <= 276; x += 6) {
        const y = 11 + Math.sin(x / 28 + t + i * 2.1) * (4 + i * 2);
        x ? silk.lineTo(x, y) : silk.moveTo(x, y);
      }
      silk.stroke();
    }
    t += 0.12;
    requestAnimationFrame(drawSilk);
  })();
}
function updateOverlay(phase) {
  if (!overlay || skipped || preheatDone) return;
  for (const el of overlay.querySelectorAll('.tile')) {
    const n = el.dataset.tile;
    el.className = 'tile' + (resident.has(n) ? ' on' : loading.has(n) ? ' loading' : '');
  }
  // Denominator is the current want set (<=120m), not all ten
  // tiles: standing still only ever loads the nearby subset, so
  // resident/10 read as stuck at 1/10 forever (#272).
  const total = currentWant.size;
  const done = [...currentWant].filter((n) => resident.has(n)).length;
  overlay.querySelector('#tiles-bar').style.width =
    (total ? done / total * 100 : 0) + '%';
  overlay.querySelector('#tiles-ptext').textContent =
    phase || `已預熱 ${done}/${total} 磚 · 常駐 ${(residentBytes() / 1048576).toFixed(1)} MB`;
  clearTimeout(hideTimer);
  if (loading.size === 0 && queue.length === 0 && total > 0 && done === total) {
    hideTimer = setTimeout(finishPreheat, 1500);
  }
}

function pumpQueue() {
  while (loading.size < MAX_CONCURRENT && queue.length) {
    const name = queue.shift();
    if (!currentWant.has(name) || resident.has(name) || loading.has(name)) continue;
    loadTile(name);
  }
}
async function loadTile(name) {
  if (resident.has(name) || loading.has(name)) return;
  loading.add(name);
  updateOverlay(`載入 ${name}…`);
  try {
    const gltf = await loader.loadAsync(R2_BASE + '/tst/tiles/' + TILES[name].file);
    const root = gltf.scene;
    // City frame y = raw y + model.position.y (frameModel shift,
    // -box.min.y = +3.679m): player, trees and road heights live
    // there. Tiles at y=0 sat 3.68m low, so Nathan Road fell
    // below the walked ground and roadside trees floated
    // (2026-12-22 phone shot, root cause per uyu).
    root.position.set(-modelCenter.x, model ? model.position.y : 0, -modelCenter.z);
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      // Blank podium/side walls in the source tiles are untextured
      // near-white and blow out at street level (2026-12-22 phone
      // shot). Materials are already double-sided, so this is not
      // backface culling: grade tile materials warm-grey and cut
      // env reflection so blank walls read as concrete. Textured
      // facades darken slightly too, acceptable trial-wide.
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!m || m.userData.tileGraded) continue;
        m.userData.tileGraded = true;
        // Textured facades were reading near-black in the 2026-12-23
        // browser test while untextured podium walls still blow out:
        // grade by texture presence instead of one blanket cut.
        const textured = !!m.map;
        if (m.color) m.color.multiply(new (m.color.constructor)(
          ...(textured ? [0.94, 0.93, 0.91] : [0.78, 0.76, 0.72])));
        if ('envMapIntensity' in m) m.envMapIntensity = textured ? 0.8 : 0.45;
        if ('roughness' in m) m.roughness = Math.max(m.roughness ?? 1, 0.92);
      }
    });
    if (isMobile) { // same no-mipmap strip as the city load (iOS memory)
      const seen = new Set();
      root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (!m) continue;
          for (const k of Object.keys(m)) {
            const v = m[k];
            if (v && v.isTexture && !seen.has(v)) {
              seen.add(v);
              v.minFilter = THREE.LinearFilter;
              v.generateMipmaps = false;
              v.needsUpdate = true;
            }
          }
        }
      });
    }
    scene.add(root);
    resident.set(name, root);
    retry.delete(name);
    loadEvents++;
  } catch (err) {
    // Degrade quietly: trial keeps running without this tile; the
    // next streaming tick retries while the player stays in range.
    const attempts = (retry.get(name)?.attempts || 0) + 1;
    const delay = Math.min(2000 * 2 ** (attempts - 1), 30000);
    retry.set(name, { attempts, nextAt: Date.now() + delay });
    console.warn('[tiles] load failed', name, 'retry in', delay, 'ms', err);
  } finally {
    loading.delete(name);
    pumpQueue();
    updateOverlay();
  }
}
function unloadTile(name) {
  const obj = resident.get(name);
  if (!obj) return;
  scene.remove(obj);
  disposeGroup(obj);
  resident.delete(name);
  unloadEvents++;
  updateOverlay();
}

// Playable area = ten-tile union (raw x -375..2625, z -900..900),
// margin 15m like the city bounds. South-east cells under 5B/1A
// have no tiles (water); ground height clamps to the hidden-city
// heightfield edge there -- trial limitation.
const PLAYABLE_RAW = { minX: -360, maxX: 2610, minZ: -885, maxZ: 885 };
let aabbLoaded = false, aabbRetryAt = 0, groundBase = null;
function ensureGroundBase() {
  if (groundBase) return;
  // GENERIC ground has decimate holes (sky-through at street level,
  // worst east of the old city where no terrain mesh covers). A
  // base plane under the ten-tile union fills the holes; tile
  // roads/ground sit above it.
  groundBase = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 1800),
    new THREE.MeshStandardMaterial({ color: 0x4a5a5e, roughness: 1 }));
  groundBase.rotation.x = -Math.PI / 2;
  groundBase.position.set(1125 - modelCenter.x,
    (model ? model.position.y : 0) + 1.5, -modelCenter.z);
  groundBase.receiveShadow = true;
  scene.add(groundBase);
}
function loadTileCollision() {
  if (aabbLoaded || Date.now() < aabbRetryAt) return;
  aabbLoaded = true;
  // Timeout + !ok (via helper): a stalled/404 AABB fetch must fail
  // into the catch below instead of hanging with aabbLoaded stuck
  // true (collision silently off for the whole trial session).
  fetchJsonWithTimeout('./tiles-aabb.json').then((j) => {
    const out = [];
    for (const b of j.boxes) {
      // Ground-band boxes only; skip >150m complex AABBs whose box
      // would block streets through the complex (footGrid still
      // covers the old city area precisely).
      if (b[1] > 8 || b[3] - b[0] > 150 || b[5] - b[2] > 150) continue;
      out.push(b[0] - modelCenter.x, b[1], b[2] - modelCenter.z,
        b[3] - modelCenter.x, b[4], b[5] - modelCenter.z);
    }
    setTileCollisionBoxes(new Float32Array(out));
    window.__tilesCollisionBoxes = out.length / 6;
  }).catch((e) => {
    console.warn('[tiles] aabb load failed', e);
    // step() runs every 500ms: back off before retrying so a dead
    // endpoint is not hammered, but do retry -- one transient
    // failure must not disable tile collision for the session.
    aabbLoaded = false;
    aabbRetryAt = Date.now() + 15000;
  });
}

// One streaming evaluation at the player's raw-frame position.
function step() {
  setCityVisible(false); // atlas/silhouette may land after us; keep hiding
  expandPlayableBounds({
    minX: PLAYABLE_RAW.minX - modelCenter.x, maxX: PLAYABLE_RAW.maxX - modelCenter.x,
    minZ: PLAYABLE_RAW.minZ - modelCenter.z, maxZ: PLAYABLE_RAW.maxZ - modelCenter.z,
  });
  loadTileCollision();
  ensureGroundBase();
  const x = charPos.x + modelCenter.x, z = charPos.z + modelCenter.z;
  const want = new Set(), pinned = new Set();
  const wantByDist = [];
  for (const [n, t] of Object.entries(TILES)) {
    const d = distToRect(x, z, t.rect);
    if (d <= LOAD_R) { want.add(n); wantByDist.push([d, n]); }
  }
  wantByDist.sort((a, b) => a[0] - b[0]); // nearest tile first
  currentWant = want;
  for (const n of resident.keys()) {
    if (distToRect(x, z, TILES[n].rect) <= UNLOAD_R) pinned.add(n);
    else if (NEIGHBORS[n].some((m) => resident.has(m) &&
        distToRect(x, z, TILES[m].rect) <= UNLOAD_R) &&
        distToRect(x, z, TILES[n].rect) <= PIN_R) pinned.add(n);
  }
  for (const n of [...resident.keys()]) {
    if (!want.has(n) && !pinned.has(n)) unloadTile(n);
  }
  // Rebuild queue each tick: drop tiles no longer wanted, honour
  // retry backoff, keep nearest-first order, cap concurrency.
  queue.length = 0;
  const now = Date.now();
  for (const [, n] of wantByDist) {
    if (resident.has(n) || loading.has(n)) continue;
    if ((retry.get(n)?.nextAt || 0) > now) continue;
    queue.push(n);
  }
  pumpQueue();
  updateOverlay();
}

export function initTiles() {
  if (params.get('tiles') !== '1') return;
  buildOverlay();
  // Wait for the city terrain: modelCenter/spawn/ground come from
  // that load, and starting tile decodes beside it would compete
  // for the same CPU/memory budget (same rule as ?tile5a=1).
  const t0 = performance.now();
  const timer = setInterval(() => {
    if (!model) {
      if (performance.now() - t0 > 120000) clearInterval(timer);
      return;
    }
    clearInterval(timer);
    setCityVisible(false);
    step();
    setInterval(step, 500);
    window.__tiles = {
      get resident() { return [...resident.keys()].sort(); },
      get loadEvents() { return loadEvents; },
      get unloadEvents() { return unloadEvents; },
      get residentMB() { return +(residentBytes() / 1048576).toFixed(2); },
    };
  }, 500);
}
