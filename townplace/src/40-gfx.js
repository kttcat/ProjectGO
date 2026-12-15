// 40-gfx: minimal Three.js r160 shell over the pure-logic core.
import * as THREE from 'three';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { createWorld } from './05-state.js';
import { createIsland } from './10-island.js';
import { createEcon } from './20-econ.js';
import { createVillagers } from './30-ai.js';
import { SHRINE_ISLAND_CARD, createRegionIsland, regionSeedFor, initVisit, purificationRite, claimShrineReward, shrineReward, mikoLine, SHRINE_REWARD_KEY } from './15-region.js';
import { stepEcon, contentBuildings, orderBuild, unlockExpansion, facilities, upgradeRoad, BUILD_COSTS, FACILITY_PREREQS, acceptCommission, commissionReady, buildCost, ROAD_COSTS, MAX_FARMS, MAX_HOUSES } from './20-econ.js';
import { serializeGame, applySave } from './55-save.js';
import { stepWorld } from './30-ai.js';
import { defaultSave, resolveDoll, cyclePart, cycleColor } from './35-doll.js';
import { applyPost } from './45-post.js';
import { hudParts } from './60-ui.js';
import { parseHealthInput, applyHealth, isHealthActive, healthLine, HEALTH_STORAGE_KEY, HEALTH_PARAM } from './25-health.js';

// Local save storage: wrapped so a blocked localStorage never throws
// into the frame (this was the "storageGet is not defined" crash).
// Saves are per region: main island 'townplace_save', shrine island
// 'townplace_save_shrine-island' (draft §4.2).
const SAVE_KEY = 'townplace_save';
const SHRINE_SAVE_KEY = 'townplace_save_shrine-island';
function storageGet(key = SAVE_KEY) { try { return localStorage.getItem(key); } catch { return null; } }
function storageSet(v, key = SAVE_KEY) { try { localStorage.setItem(key, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch { return false; } }
// Health input storage (local only, same wrapper; see 25-health).
function healthGet() { try { return localStorage.getItem(HEALTH_STORAGE_KEY); } catch { return null; } }
function healthSet(v) { try { localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify(v)); return true; } catch { return false; } }

export function start(seed, regionId = 'main') {
  const isIsland = regionId === 'shrine-island';
  // Shrine-island entry gate: the main island shrine must be built (draft
  // §4.3). The gate reads the main save; without it, no game starts.
  if (isIsland) {
    let gateOk = false;
    try {
      const raw = storageGet(SAVE_KEY);
      const save = raw ? JSON.parse(raw) : null;
      gateOk = !!(save && save.econ && save.econ.built && save.econ.built.shrine);
    } catch { /* malformed main save: gate stays closed */ }
    if (!gateOk) {
      const hud = document.getElementById('hud-goal') || document.getElementById('hud');
      hud.textContent = '需先在主島蓋神社（G 鍵，前置營火）才能前往神道島。';
      return;
    }
  }
  const effectiveSeed = isIsland ? regionSeedFor(SHRINE_ISLAND_CARD, seed) : seed;
  const saveKey = isIsland ? SHRINE_SAVE_KEY : SAVE_KEY;
  let island, villagers, econ;
  if (isIsland) {
    island = createRegionIsland(SHRINE_ISLAND_CARD, effectiveSeed);
    // Visit crew is 3, not 5: with 5 the island starves before the first
    // 180s boundary (food 0 at ~170s, blessing stuck at 0); with 3, rites
    // on schedule reach blessing 100 at ~720s with food to spare.
    villagers = createVillagers(3, island.center);
    econ = createEcon(villagers.length, island);
    initVisit(econ);
  } else {
    ({ island, villagers, econ } = createWorld(seed));
  }
  // A fulfilled shrine visit brings back trust +1 (draft §5): claim it
  // once on the main island and clear the stored reward.
  let rewardClaimed = false;
  if (!isIsland) {
    try {
      const raw = localStorage.getItem(SHRINE_REWARD_KEY);
      if (raw && claimShrineReward(econ, JSON.parse(raw))) { localStorage.removeItem(SHRINE_REWARD_KEY); rewardClaimed = true; }
    } catch { /* ignore malformed reward */ }
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  applyPost(renderer);
  renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5d6);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
  camera.position.set(0, 26, 22);
  camera.lookAt(0, 0, 0);

  // Player operation ticket: orbit camera (drag rotate, wheel/pinch zoom,
  // right-drag pan), click to inspect, Space pause, 1/2/3 speed.
  const controls = new OrbitControls(camera, renderer.domElement);
  // Keep the island clear of the bottom console: shift the rendered view
  // up by the resident row height + margin (CSS px, scaled by pixel
  // ratio). Pure 2D shift — camera math, raycast and controls are
  // unaffected. Lift is based on the resident row only, not the drawer
  // (transient overlay, opened deliberately).
  function applyConsoleOffset() {
    const resident = document.getElementById('console-resident');
    const rowH = resident ? resident.getBoundingClientRect().height : 0;
    const liftCss = (rowH > 0 ? rowH : 44) + 20;
    const dpr = renderer.getPixelRatio();
    camera.setViewOffset(
      Math.round(innerWidth * dpr), Math.round(innerHeight * dpr),
      0, Math.round(liftCss * dpr),
      Math.round(innerWidth * dpr), Math.round(innerHeight * dpr));
  }
  applyConsoleOffset();
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 6;
  controls.maxDistance = 80;
  let paused = false;
  let speed = 1;

  // Proof cameras (perf-budget spec, teaching item 13 trial):
  // ?proof=overview|street|landmark|hud fixes position/target/FOV in
  // config (no hand-framing), pauses the sim, disables controls, and
  // after stabilising (30 frames AND 500ms, whichever is later)
  // reports calls/tris/geometries + frame median/p95 (up to 300
  // frames) in an overlay line and window.__townplace.proof.
  // Pair with ?seed=1 for a fixed world; screenshot file name is
  // proof-<cam>-<yyyymmdd>.png. No proof param = zero behaviour change.
  const PROOF_CAMS = {
    overview: { pos: [0, 26, 22], target: [0, 0, 0], fov: 50 },
    street: { pos: [-7, 1.6, 9], target: [0, 1.2, 0], fov: 50 },
    landmark: { pos: null, target: null, fov: 50 }, // monument-relative, below
    hud: { pos: [0, 18, 26], target: [0, 0, 0], fov: 50 },
  };
  const proofName = new URLSearchParams(location.search).get('proof');
  const proofCam = proofName ? PROOF_CAMS[proofName] : null;
  const proof = proofCam ? { cam: proofName, ready: false, frames: 0, times: [], startAt: performance.now(), stats: null, line: '' } : null;
  let proofEl = null;
  if (proof) {
    if (proofName === 'landmark') {
      const sx = island.monument ? island.monument.x : 0, sz = island.monument ? island.monument.z : 0;
      proofCam.target = [sx, 1.0, sz];
      proofCam.pos = [sx + 1.9, 1.6, sz + 2.0]; // ~2.8m from target
    }
    camera.fov = proofCam.fov;
    camera.position.set(...proofCam.pos);
    camera.lookAt(...proofCam.target);
    camera.updateProjectionMatrix();
    controls.target.set(...proofCam.target);
    controls.enabled = false;
    paused = true;
    proofEl = document.createElement('div');
    proofEl.id = 'proof-line';
    proofEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;background:rgba(0,0,0,.65);color:#fff;font:12px monospace;padding:4px 8px;border-radius:4px';
    proofEl.textContent = 'proof ' + proofName + ' stabilising...';
    document.body.appendChild(proofEl);
  }
  function proofFrame(now) {
    if (!proof || proof.ready) return;
    proof.frames++;
    if (proof.lastAt) proof.times.push(now - proof.lastAt);
    proof.lastAt = now;
    const elapsed = now - proof.startAt;
    if (proof.frames < 30 || elapsed < 500) return;
    if (proof.times.length < 300 && elapsed < 10000) return; // collect up to 300 frames, cap 10s
    const sorted = [...proof.times].sort((a, b) => a - b);
    const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const d = new Date();
    const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    proof.stats = {
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      medianMs: +pick(0.5).toFixed(2),
      p95Ms: +pick(0.95).toFixed(2),
      frames: proof.times.length,
    };
    proof.line = 'proof-' + proofName + '-' + ymd + '.png calls=' + proof.stats.calls +
      ' tris=' + proof.stats.tris + ' geo=' + proof.stats.geometries +
      ' median=' + proof.stats.medianMs + 'ms p95=' + proof.stats.p95Ms + 'ms frames=' + proof.stats.frames;
    proof.ready = true;
    if (proofEl) proofEl.textContent = proof.line;
  }
  // Planet mode (presentation only): a world-space vertex bend curves
  // the island into a small-planet dome. Logic stays flat — positions,
  // camera, tasks and scene state are untouched; only the rendered
  // vertices drop by A*(1-exp(-d^2/(2*sigma^2))) with A=9, sigma=16,
  // so the island rim (r=13.5) drops ~2.7m, the sea rim (r=60) and the
  // Shenzhen Bay distant silhouettes (z=-46..-74) saturate at ~9m and
  // sink together with the horizon instead of disconnecting from it.
  // ?planet=1 starts in planet mode (measure harness / rollback check).
  const planetUniform = { value: 0 };
  let planetOn = new URLSearchParams(location.search).get('planet') === '1';
  let planetBend = planetOn ? 1 : 0; // 0 flat .. 1 planet, eased below
  function togglePlanet() {
    planetOn = !planetOn;
    say(planetOn ? '星球模式' : '平面模式');
  }
  let selected = '';
  let selectedVi = -1;
  // First-run hints + action feedback: one transient line in the HUD.
  // say() stamps wall-clock expiry so the line shows even while paused.
  let feedback = '';
  let feedbackUntil = 0;
  function say(text) { feedback = text; feedbackUntil = performance.now() + 4000; }
  if (rewardClaimed) say('滿願帶回：信任 +1');
  // Health input (optional, local only): an iOS Shortcut opens the page
  // with ?health=<url-encoded JSON>; the page validates it, stores it in
  // localStorage, and applies today's bonuses. No server is involved.
  // The ?health= param is stripped from the URL afterwards (other params
  // such as ?seed= are kept) so a refresh does not re-apply it.
  (function loadHealth() {
    let parsed = null;
    try {
      const raw = new URLSearchParams(location.search).get(HEALTH_PARAM);
      if (raw) {
        parsed = parseHealthInput(decodeURIComponent(raw));
        if (!parsed) { try { parsed = parseHealthInput(JSON.parse(atob(raw))); } catch { /* not base64 */ } }
      }
    } catch { /* ignore malformed input */ }
    if (!parsed) {
      const stored = healthGet();
      if (stored) parsed = parseHealthInput(stored);
    }
    if (parsed && applyHealth(econ, parsed)) {
      healthSet(parsed);
      say('已同步今日健康：' + (healthLine(econ) || '無加成'));
      try {
        const params = new URLSearchParams(location.search);
        if (params.has(HEALTH_PARAM)) {
          params.delete(HEALTH_PARAM);
          const rest = params.toString();
          history.replaceState(null, '', location.pathname + (rest ? '?' + rest : ''));
        }
      } catch { /* ignore */ }
    }
  })();
  const consoleEl = document.getElementById('console');
  // P0-1: bottom drawer. Resident row holds the 4 always-visible actions
  // (+ the drawer toggle); the drawer holds the rest in three groups.
  // If the new structure is missing (old cached HTML), parents fall back
  // to the flat #console list, so the game still works.
  const residentEl = document.getElementById('console-resident');
  const drawerEl = document.getElementById('console-drawer');
  const groupOrderEl = document.getElementById('console-group-order');
  const groupBuildEl = document.getElementById('console-group-build');
  const groupSystemEl = document.getElementById('console-group-system');
  const groupDollWrapEl = document.getElementById('console-group-doll-wrap');
  const groupDollEl = document.getElementById('console-group-doll');
  // Drawer open state: session only, never saved (proposal P0-1).
  let drawerOpen = false;
  const moreBtn = document.createElement('button');
  moreBtn.textContent = '更多 ▸';
  moreBtn.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    if (drawerEl) drawerEl.hidden = !drawerOpen;
    moreBtn.textContent = drawerOpen ? '收合 ▾' : '更多 ▸';
  });
  const CONSOLE_BUILDS = [['market', '市集'], ['well', '水井'], ['shed', '倉庫'], ['farm', '農田'], ['house', '住宅'], ['woodshop', '木工'], ['metal', '鐵工'], ['water', '水工'], ['fire', '營火'], ['earth', '土木'], ['shrine', '神社']];
  function buildReason(type) {
    if (econ.outcome) return '已結算';
    if (econ.buildOrder) return '施工中';
    if (type === 'farm' && (econ.farms || 0) >= MAX_FARMS) return '已達上限';
    if (type === 'house' && (econ.houses ?? 1) >= MAX_HOUSES) return '已達上限';
    if (type !== 'farm' && type !== 'house' && contentBuildings(econ)[type]) return '已建';
    if (FACILITY_PREREQS[type] && facilities(econ)[type]) return '已建';
    const pre = FACILITY_PREREQS[type];
    if (pre) {
      const missing = pre.filter((pp) => !(econ.built && econ.built[pp]));
      if (missing.length) return `前置未滿足（需${missing.map((pp) => ({ woodshop: '木工', metal: '鐵工', water: '水工', fire: '營火', earth: '土木' }[pp] ?? pp)).join('＋')}）`;
    }
    const cost = buildCost(econ, type);
    if (econ.wood < cost) return `木材不足（需${cost}）`;
    return '';
  }
  function roadReason() {
    if (econ.outcome) return '已結算';
    if (!facilities(econ).earth) return '需土木工程（U 鍵，需鐵工＋水工）';
    const level = econ.roadLevel || 0;
    if (level >= ROAD_COSTS.length) return '已滿級';
    if (econ.wood < ROAD_COSTS[level]) return `木材不足（需${ROAD_COSTS[level]}）`;
    return '';
  }
  const BUILD_LABELS = { market: '市集', well: '水井', shed: '倉庫', farm: '農田', house: '住宅', woodshop: '木工坊', metal: '鐵工坊', water: '水工坊', fire: '營火', earth: '土木工程', shrine: '神社' };
  function tryBuild(type) {
    if (orderBuild(econ, type)) { say(`已下令建造${BUILD_LABELS[type] ?? type}（施工中）`); return; }
    const reason = buildReason(type);
    say(reason ? `${BUILD_LABELS[type] ?? type}：${reason}` : `${BUILD_LABELS[type] ?? type}：現在無法建造`);
  }
  function expansionsLeft() { return (island.expansions || []).some((e) => e.items.some((i) => i.locked)); }
  function tryExpand() {
    if (unlockExpansion(econ, island)) { say('已擴張新地塊：+6樹3灌木；成熟率分母 +9'); return; }
    say(econ.outcome ? '擴張：已結算' : !expansionsLeft() ? '擴張：兩塊地都已開完' : econ.wood < 25 ? '擴張：木材不足（需25）' : '擴張：現在無法擴張');
  }
  function tryRoad() {
    if (upgradeRoad(econ)) { say(econ.roadLevel >= 2 ? '道路已升到 Lv2：橋通了，對岸樹林可砍' : '道路已升到 Lv1（容量 +1）'); return; }
    const reason = roadReason();
    say(reason ? `道路升級：${reason}` : '道路升級：現在無法升級');
  }
  function tryCommission(type) {
    const label = type === 'harbor' ? '港邊早市' : '山腳木工坊';
    if (acceptCommission(econ, type)) { say(type === 'harbor' ? '已選港邊早市：糧食 +18、信任 +1' : '已選山腳木工坊：紀念碑木效×1.5'); return; }
    const reason = commissionReady(econ, type);
    say(reason ? `${label}：${reason}` : `${label}：現在無法選擇`);
  }
  function tryOrder(order, label) {
    if (econ.outcome) { say('已結算'); return; }
    econ.order = order;
    say(`指令：${label}`);
  }
  function tryRite() {
    if (purificationRite(econ)) { say(econ.visitOutcome === 'fulfilled' ? '淨化祭：滿願！祝福度 100' : '淨化祭：負倍率已拉回，祝福度 +25'); return; }
    say(econ.outcome ? '已結算' : econ.riteUsed ? '淨化祭：本週期已舉行過' : '淨化祭：現在無法舉行');
  }
  // Region travel (draft §4.2): same-page ?region= switch, seed kept.
  // Main -> island needs the main shrine built (draft §4.3).
  function goRegion(target) {
    const params = new URLSearchParams(location.search);
    if (target === 'shrine-island') params.set('region', 'shrine-island');
    else params.delete('region');
    params.set('seed', String(seed));
    location.href = location.pathname + '?' + params.toString();
  }
  const consoleButtons = new Map();
  function consoleButton(key, fn, parent) {
    let b = consoleButtons.get(key);
    if (!b) {
      b = document.createElement('button');
      b.addEventListener('click', () => {
        if (frameFailed) return;
        // P0-2: blocked buttons stay clickable and explain themselves via
        // the feedback row instead of being dead grey buttons.
        const blocked = b.dataset.blocked;
        if (blocked) { say(blocked); return; }
        fn();
      });
      consoleButtons.set(key, b);
      (parent || consoleEl).appendChild(b);
    }
    return b;
  }
  function setButton(key, label, reason, fn, parent) {
    const b = consoleButton(key, fn, parent);
    // P0-2: short label only; the reason moves to the feedback row on press.
    if (b.textContent !== label) b.textContent = label;
    const blocked = reason ? `${label}：${reason}` : '';
    if (b.dataset.blocked !== blocked) b.dataset.blocked = blocked;
    const isBlocked = !!reason;
    if (b.classList.contains('blocked') !== isBlocked) b.classList.toggle('blocked', isBlocked);
  }
  function refreshConsole() {
    if (!consoleEl) return;
    // P0-1 resident row: 採糧／採木／建造／暫停 (island: 淨化祭／暫停).
    // The island has no building gameplay (draft §3.2): orders, builds,
    // expansion, roads and commissions stay on the main island.
    if (!isIsland) {
      setButton('order-food', '採糧', econ.outcome ? '已結算' : '', () => tryOrder('food', '採糧'), residentEl);
      setButton('order-wood', '採木', econ.outcome ? '已結算' : '', () => tryOrder('wood', '採木'), residentEl);
      setButton('order-build', '建造', econ.outcome ? '已結算' : '', () => tryOrder('build', '建造'), residentEl);
    } else {
      setButton('rite', '淨化祭 (G)', econ.outcome ? '已結算' : (econ.riteUsed ? '本週期已舉行' : ''), () => tryRite(), residentEl);
    }
    setButton('pause', paused ? '繼續' : '暫停', '', () => { paused = !paused; }, residentEl);
    // Keep the drawer toggle last in the resident row.
    if (residentEl) residentEl.appendChild(moreBtn);
    // Drawer group 指令：無指令／速度.
    setButton('speed', `速度 ${speed}x`, '', () => { speed = speed === 1 ? 1.5 : speed === 1.5 ? 3 : 1; }, groupOrderEl);
    if (!isIsland) {
      setButton('order-none', '無指令', econ.outcome ? '已結算' : '', () => tryOrder('none', '無指令'), groupOrderEl);
      // Drawer group 建造：11 顆，照現有 CONSOLE_BUILDS 順序.
      for (const [type, label] of CONSOLE_BUILDS) setButton('build-' + type, `${label} ${buildCost(econ, type)}木`, buildReason(type), () => tryBuild(type), groupBuildEl);
      // Drawer group 系統：擴張／道路／委託／區域／健康／存檔／讀檔.
      const roadLevel = econ.roadLevel || 0;
      const roadLabel = roadLevel >= ROAD_COSTS.length ? '道路升級 Lv2' : `道路升級 Lv${roadLevel}→${roadLevel + 1}（${ROAD_COSTS[roadLevel]}木${roadLevel === 1 ? '，通橋' : ''}）`;
      setButton('expand', '擴張 25木', econ.outcome ? '已結算' : !expansionsLeft() ? '已開完' : econ.wood < 25 ? '木材不足（需25）' : '', () => tryExpand(), groupSystemEl);
      setButton('road', roadLabel, roadReason(), () => tryRoad(), groupSystemEl);
      const foodGain = Math.min(18, Math.max(0, econ.foodCap - econ.food));
      setButton('comm-harbor', `港邊早市 15木→糧+${foodGain.toFixed(0)}`, commissionReady(econ, 'harbor'), () => tryCommission('harbor'), groupSystemEl);
      setButton('comm-workshop', `山腳木工坊 5木→紀念碑木效×1.5`, commissionReady(econ, 'workshop'), () => tryCommission('workshop'), groupSystemEl);
    }
    // Region travel: main -> island needs the shrine built.
    setButton('region', isIsland ? '返回主島' : '前往神道島', isIsland ? '' : (facilities(econ).shrine ? '' : '需先蓋神社'), () => goRegion(isIsland ? 'main' : 'shrine-island'), groupSystemEl);
    // Planet mode toggle: presentation only, logic plane untouched.
    setButton('planet', planetOn ? '平面模式' : '星球模式', '', () => togglePlanet(), groupSystemEl);
    // Health sync: re-applies today's stored input (synced by the iOS
    // Shortcut via ?health=). The button itself never reads Health data.
    setButton('health', isHealthActive(econ.health) ? '同步健康（今日已同步）' : '同步健康', '', () => {
      const stored = healthGet();
      const parsed = stored ? parseHealthInput(stored) : null;
      if (parsed && applyHealth(econ, parsed)) say('已同步今日健康：' + (healthLine(econ) || '無加成'));
      else say('尚未同步健康：用 iOS 捷徑開 ?health= 連結同步');
    }, groupSystemEl);
    setButton('save', '存檔', '', () => { if (storageSet(serializeGame(effectiveSeed, island, econ, villagers), saveKey)) say('已存檔'); else { selected = '存檔失敗'; say('存檔失敗'); } }, groupSystemEl);
    const savedRaw = storageGet(saveKey);
    setButton('load', '讀檔', savedRaw ? '' : '無存檔', () => { try { const raw = storageGet(saveKey); if (!raw || !applySave(JSON.parse(raw), island, econ, villagers, effectiveSeed)) { selected = '讀檔失敗'; say('讀檔失敗'); } else { say('已讀檔'); villagers.forEach((v, i) => { dollSaves[i] = v.doll; if (villagerMeshes[i]) rebuildVillager(i); else addVillagerMesh(i); }); } } catch { selected = '讀檔失敗'; say('讀檔失敗'); } }, groupSystemEl);
    // Doll outfit: cycle the selected villager's part or color.
    // (P2-2 floating bar is out of scope; the group is hidden when no
    // villager is selected so the drawer stays short.)
    if (groupDollWrapEl) groupDollWrapEl.hidden = selectedVi < 0;
    if (selectedVi >= 0) {
      for (const [slot, label] of [['hair', '換髮型'], ['top', '換上衣'], ['bottom', '換下裝'], ['shoes', '換鞋']]) {
        setButton('doll-' + slot, label, '', () => { dollSaves[selectedVi] = cyclePart(dollSaves[selectedVi], slot); villagers[selectedVi].doll = dollSaves[selectedVi]; rebuildVillager(selectedVi); say(`村民 ${selectedVi + 1}：已${label}`); }, groupDollEl);
      }
      setButton('doll-color', '換顏色', '', () => { dollSaves[selectedVi] = cycleColor(dollSaves[selectedVi], 'top'); villagers[selectedVi].doll = dollSaves[selectedVi]; rebuildVillager(selectedVi); say(`村民 ${selectedVi + 1}：已換顏色`); }, groupDollEl);
    }
  }
  let consoleTimer = 0;
  addEventListener('keydown', (e) => {
    if (frameFailed) return;
    if (e.code === 'Space') { paused = !paused; e.preventDefault(); }
    if (e.key === '1') speed = 1;
    if (e.key === '2') speed = 1.5;
    if (e.key === '3') speed = 3;
    if (e.code === 'KeyF') tryOrder('food', '採糧');
    if (e.code === 'KeyW') tryOrder('wood', '採木');
    if (e.code === 'KeyB') tryOrder('build', '建造');
    if (e.code === 'KeyN') tryOrder('none', '無指令');
    if (econ.outcome) return;
    // Shrine island: no build keys; G is the purification rite.
    if (isIsland) {
      if (e.code === 'KeyG') tryRite();
      return;
    }
    if (e.code === 'Digit4') tryBuild('market');
    if (e.code === 'Digit5') tryBuild('well');
    if (e.code === 'Digit6') tryBuild('shed');
    if (e.code === 'Digit7') tryExpand();
    if (e.code === 'Digit8') tryBuild('farm');
    if (e.code === 'Digit9') tryBuild('house');
    if (e.code === 'KeyE') tryBuild('woodshop');
    if (e.code === 'KeyQ') tryBuild('metal');
    if (e.code === 'KeyT') tryBuild('water');
    if (e.code === 'KeyY') tryBuild('fire');
    if (e.code === 'KeyU') { if (facilities(econ).earth) tryRoad(); else tryBuild('earth'); }
    if (e.code === 'KeyG') tryBuild('shrine');
    if (e.key === 'r' || e.key === 'R') {
      for (const t of island.trees) { const g = treeMeshes.get(t.id); g.userData.fall = t.alive ? 0 : 1; }
      for (const b of island.bushes) { if (b.farm) continue; const m = bushMeshes.get(b.id); const s = b.food > 0 ? 1 : 0.35; m.scale.set(s, s, s); }
    }
  });

  // Paper-sculpture art direction (Townplace transition layer): flat
  // shading, soft pastels, warm light, layered paper forms. Art only —
  // logic and acceptance untouched.
  // T2 Toon 3-step: 3px grayscale gradient map, nearest sampling
  // (r160: LuminanceFormat removed, use RedFormat).
  const toonMap = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
  toonMap.minFilter = THREE.NearestFilter;
  toonMap.magFilter = THREE.NearestFilter;
  toonMap.needsUpdate = true;
  // flatShading kept: the faceted paper-cut look is existing art direction,
  // T2 only changes the shading model to 3-step toon.
  // Planet bend injection: every paper() material shares one uniform.
  // Bend is applied in world space at project_vertex so rotated/scaled
  // meshes (sea disc, falling trees) curve correctly; flatShading
  // derives normals from screen-space derivatives, so toon lighting
  // follows the bend with no normal fix-up. Draw calls unchanged.
  function applyPlanetBend(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPlanetBend = planetUniform;
      shader.vertexShader = 'uniform float uPlanetBend;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vec4 planetWorld = modelMatrix * mvPosition;
        float planetD2 = dot( planetWorld.xz, planetWorld.xz );
        planetWorld.y -= uPlanetBend * 9.0 * ( 1.0 - exp( -planetD2 / 512.0 ) );
        mvPosition = viewMatrix * planetWorld;
        gl_Position = projectionMatrix * mvPosition;`);
    };
    material.customProgramCacheKey = () => 'planet-bend';
    return material;
  }
  const paper = (color) => applyPlanetBend(new THREE.MeshToonMaterial({ color, gradientMap: toonMap, flatShading: true }));
  // 60-30-10 palette (stylization queue, final item). Roles by screen
  // area at the overview viewpoint, measured by screenshot pixels:
  //   60 dominant cool sea + warm-cream sky/fog (calm ground plane)
  //   30 island green + cream walls/rim (the lived-in middle)
  //   10 warm accents: roofs, torii, stalls, blossom (focal pops)
  // Warm sun / cool shadow stays: hemisphere sky 0xfff4dc over ground
  // 0x6f859c, sun 0xffe8c0. Season tints below shift within these roles,
  // never across them.
  const PALETTE = {
    sky: 0xfdf3e3, fog: 0xfdf3e3, sea: 0x93cfe6, ripple: 0x7fbfe0,
    ground: 0x9ccc7e, groundIsland: 0xadd79b, rim: 0xf2e3c6,
    wall: 0xf7ead1, roof: 0xf28482, accent: 0xef476f, wood: 0xc9a17a,
  };
  scene.background = new THREE.Color(PALETTE.sky);
  // Vegetation materials registered for the season transition (below):
  // { mat, role } — role keys into SEASON_PALETTES. Registration only;
  // colours are driven by applySeason(p), never edited per-mesh.
  const seasonVegMats = [];
  scene.fog = new THREE.Fog(PALETTE.fog, 45, 180);
  scene.add(new THREE.HemisphereLight(0xfff4dc, 0x6f859c, 1.05));
  const sun = new THREE.DirectionalLight(0xffe8c0, 1.4);
  sun.position.set(12, 20, 8);
  scene.add(sun);

  // heightAt single source (baker/heightAt teaching, shrine-island
  // ticket): ONE function owns the island surface height. Terrain
  // geometry, every object landing point and the fake-shadow discs
  // all read it, so a future terrain change moves the ground, the
  // buildings and their shadows together instead of drifting apart
  // through scattered y constants. Spec (fixed, values unchanged
  // from the pre-heightAt scene — this ticket is a same-source
  // refactor, not a terrain change):
  //   r <= 13.5        island top, y = undulation (step 2, below);
  //                    village core r<6 stays flat y = 0
  //   13.5 < r < 15    side slope, linear 0 -> -1.2 (ground skirt)
  //   r >= 15          sea level, y = -1.25
  // LIFT: anti-z-fight offsets above the surface, one table instead
  // of literals at each call site. Order matters: shadow discs sit
  // lowest so paths draw over them; approach rides over the river.
  const TERRAIN = { topR: 13.5, baseR: 15, topY: 0, depth: 1.2, seaY: -1.25 };
  const LIFT = { shadow: 0.015, road: 0.025, plaza: 0.03, river: 0.03, ring: 0.04, approach: 0.055 };
  // Terrain undulation (heightAt step 2): restrained rises on the
  // island top only, same-source through heightAt so terrain mesh,
  // object landings, villager feet and shadow discs move together.
  // Spec (fixed): amplitude 0.18 max, rises only (never below the old
  // flat top, so nothing built for y=0 sinks), wavelength ~9 (two
  // harmonics), radial envelope 0 inside r=6 (village core: houses
  // r=3.2, facilities r=4.8, shrine (3.5,4), farm z=5.5, island
  // office (5,2) all stay flat), full by r=8.5, fading out
  // r=11.5..13.5 to meet the rim. Flat protections (smoothstep
  // corridors, height forced toward 0): approach path, river band,
  // east/west road arms — flat ribbons must not float or bury.
  // Rollback: ?noundulation=1 (amplitude 0, flat top as before).
  const UND = { amp: 0.18, wave: 9, innerR: 6, innerFade: 8.5, outerFade: 11.5 };
  const noUndulation = new URLSearchParams(location.search).get('noundulation') === '1';
  const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  function undulation(x, z) {
    if (noUndulation) return 0;
    const r = Math.hypot(x, z);
    let env = smooth01((r - UND.innerR) / (UND.innerFade - UND.innerR))
      * (1 - smooth01((r - UND.outerFade) / (TERRAIN.topR - UND.outerFade)));
    if (env <= 0) return 0;
    // Approach corridor: main x=3.5 z>3.5, shrine island x=0 z>-1.5.
    const ax = isIsland ? 0 : 3.5, az = isIsland ? -1.5 : 3.5;
    if (z > az) env *= smooth01((Math.abs(x - ax) - 0.9) / 0.9);
    // East/west road arms (main island): |z| small, |x| < 9.5.
    if (!isIsland && Math.abs(x) < 9.5) env *= smooth01((Math.abs(z) - 0.7) / 0.7);
    // River band: distance to the river polyline (main island only;
    // shrine island river is not an array).
    if (Array.isArray(island.river)) {
      let d = Infinity;
      for (let i = 0; i + 1 < island.river.length; i++) {
        const a = island.river[i], b = island.river[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        d = Math.min(d, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
      }
      env *= smooth01((d - 0.9) / 0.9);
    }
    if (env <= 0) return 0;
    const k = (Math.PI * 2) / UND.wave;
    const w1 = 0.5 + 0.5 * Math.sin(k * (x * 0.8 + z * 0.6) + 1.3);
    const w2 = 0.5 + 0.5 * Math.sin(k * 1.7 * (x * -0.45 + z * 0.89) + 4.1);
    return UND.amp * env * (0.65 * w1 + 0.35 * w2);
  }
  function heightAt(x, z) {
    const r = Math.hypot(x, z);
    if (r <= TERRAIN.topR) return TERRAIN.topY + undulation(x, z);
    if (r >= TERRAIN.baseR) return TERRAIN.seaY;
    const t = (r - TERRAIN.topR) / (TERRAIN.baseR - TERRAIN.topR);
    return TERRAIN.topY + t * (-TERRAIN.depth - TERRAIN.topY);
  }
  const groundY = (x, z, lift = 0) => heightAt(x, z) + lift;

  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(TERRAIN.topR, TERRAIN.baseR, TERRAIN.depth, 40),
    paper(isIsland ? PALETTE.groundIsland : PALETTE.ground) // shrine island: paler green ground
  );
  // Skirt cylinder sits 0.02 low: its flat cap must not poke through
  // undulation dips; the displaced top disc below is the real surface.
  ground.position.y = TERRAIN.topY - TERRAIN.depth / 2 - 0.02;
  scene.add(ground);
  // Island top surface: ring-segmented disc displaced by heightAt
  // itself (same source as every landing point). flatShading derives
  // facet normals in-shader, so the rises read as paper facets.
  // Planet bend is in paper(), so the disc bends with the dome.
  const topGeo = new THREE.RingGeometry(0.01, TERRAIN.topR, 72, 28);
  topGeo.rotateX(-Math.PI / 2);
  {
    const pos = topGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    topGeo.computeVertexNormals();
  }
  const groundTop = new THREE.Mesh(topGeo, paper(isIsland ? PALETTE.groundIsland : PALETTE.ground));
  scene.add(groundTop);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(14.2, 14.6, 0.35, 40),
    paper(PALETTE.rim)
  );
  rim.position.y = TERRAIN.seaY + 0.2;
  scene.add(rim);
  // RingGeometry with radial segments (not a centre-fan circle) so the
  // planet bend curves the sea smoothly and the shore ripples stay on
  // its surface instead of sinking under a linear fan interpolation.
  const sea = new THREE.Mesh(
    new THREE.RingGeometry(0.01, 60, 48, 20),
    paper(PALETTE.sea)
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = TERRAIN.seaY;
  scene.add(sea);
  // Gentle shore ripples: two thin flat rings so the near sea reads as
  // water, not empty background. Far water stays calm (遠水無波).
  const ripple1 = new THREE.Mesh(new THREE.RingGeometry(16.8, 17.8, 48), paper(PALETTE.ripple));
  ripple1.rotation.x = -Math.PI / 2;
  ripple1.position.y = TERRAIN.seaY + 0.05;
  scene.add(ripple1);
  const ripple2 = new THREE.Mesh(new THREE.RingGeometry(20.5, 21.3, 48), paper(0x9fd2e8));
  ripple2.rotation.x = -Math.PI / 2;
  ripple2.position.y = TERRAIN.seaY + 0.05;
  scene.add(ripple2);

  // Shenzhen Bay distant view (Townplace 平遠, replaces L3): procedural
  // paper-cut silhouettes beyond the sea — low Nanshan ridge (SZ1),
  // Houhai skyline (SZ2), Shenzhen Bay Bridge (SZ3); the freighter is
  // kept, moved behind the bridge. Concept (uyu 2026-12-10): Yuen Long /
  // Lau Fau Shan looking across Deep Bay — main island is a Yuen Long
  // wetland village, far shore is the Shenzhen Bay Bridge + Houhai skyline
  // in pale blue-grey. No textures, no GLTFLoader (Townplace has no .glb
  // path — 40-gfx.js imports only three + OrbitControls); flat paper()
  // materials, colours muted to survive the fog. Fog(0xfdf3e3, 45, 180)
  // washes the sea and dissolves the silhouette bases.
  // Rollback: ?nodistant=1 skips the group entirely (baseline render).
  // Fog far 180 so the ridge stays visible at max zoom-out (camera
  // (0,45,65), ridge ~132m); camera far 200 untouched. Measured, see
  // landscape-l3-fogfar and landscape-shenzhen.
  const noDistant = new URLSearchParams(location.search).get('nodistant') === '1';
  let distantGroup = null;
  if (!noDistant) {
    distantGroup = new THREE.Group();
    distantGroup.name = 'distant-view';
    // SZ1: Nanshan — two flattened paper ridges behind the skyline,
    // deliberately asymmetric (stylization queue, 2026-12-15): the
    // back ridge (z=-78) is taller and paler, the front ridge
    // (z=-68, still behind the skyline at z=-62) is lower and a
    // shade deeper, so the two silhouettes interleave instead of
    // reading as one row of matching cones. Peak x-spacing, heights,
    // widths, yaw and colour step are all irregular on purpose —
    // no mirrored pair, no even rhythm. Spec fixed in the tables
    // below; bases dissolve into the fog. paper() carries the
    // planet bend, so both ridges sink with the horizon together.
    const mountains = new THREE.Group();
    mountains.name = 'mountains';
    mountains.position.set(0, TERRAIN.seaY, -74);
    const ridges = [
      // Back ridge, dz=-4 (z=-78): tallest peak left of centre.
      // x, dz, height, radius, scaleX, scaleZ, yaw, color
      [-44, -4, 12.5, 20, 2.1, 0.70, 0.20, 0xd6dee3],
      [-4, -6, 15.5, 23, 1.7, 0.75, 0.55, 0xccd8df],
      [38, -3, 9.5, 17, 2.3, 0.62, 0.10, 0xdde3e5],
      // Front ridge, dz=+6 (z=-68): lower, deeper colour step,
      // peaks offset into the back ridge's gaps.
      [-54, 6, 6.5, 15, 1.9, 0.60, 0.45, 0xc3d0d9],
      [-21, 8, 8.2, 16, 1.6, 0.68, 0.15, 0xbccbd6],
      [14, 5, 5.8, 14, 2.2, 0.58, 0.65, 0xc8d4dc],
      [49, 7, 7.4, 15, 1.75, 0.64, 0.30, 0xc0ced8],
    ];
    for (const [px, pz, h, r, sx, sz, yaw, c] of ridges) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), paper(c));
      peak.scale.set(sx, 1, sz);
      peak.rotation.y = yaw;
      peak.position.set(px, h / 2, pz);
      mountains.add(peak);
    }
    distantGroup.add(mountains);
    // SZ2: Houhai / Shenzhen Bay far-shore skyline (z=-62) — slim pale
    // grey-blue towers of staggered heights + one tapered "bamboo shoot"
    // (Chun Sun) tower right of centre. Low contrast, washed into the
    // fog; no detail, per 遠山無皴.
    const skyline = new THREE.Group();
    skyline.name = 'skyline';
    skyline.position.set(6, TERRAIN.seaY, -62);
    const towers = [
      // x, width, height, depth, color
      [-26, 2.2, 6.5, 2.0, 0xd2dbe2],
      [-21, 1.8, 9.0, 1.8, 0xc8d4dd],
      [-14, 2.6, 5.5, 2.2, 0xd6dfe5],
      [-6, 2.0, 8.2, 2.0, 0xcbd6df],
      [2, 2.4, 11.5, 2.2, 0xc2d0db],
      [14, 2.2, 7.0, 2.0, 0xd0dae1],
      [20, 1.8, 9.5, 1.8, 0xc7d3dc],
      [28, 2.5, 5.8, 2.0, 0xd8e0e6],
    ];
    for (const [tx, w, h, d, c] of towers) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), paper(c));
      b.position.set(tx, h / 2, 0);
      skyline.add(b);
    }
    // "Bamboo shoot" tapered tower, right of centre.
    const bamboo = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.35, 15.5, 6), paper(0xbdccd8));
    bamboo.position.set(8, 7.75, -1);
    skyline.add(bamboo);
    distantGroup.add(skyline);
    // SZ3: Shenzhen Bay Bridge silhouette (z=-46) — one thin deck across
    // the bay, piers, and a single slightly tilted cable-stayed pylon
    // left of centre (balances the bamboo shoot on the right).
    const bridge = new THREE.Group();
    bridge.name = 'bridge';
    bridge.position.set(0, TERRAIN.seaY, -46);
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(96, 0.35, 0.9), paper(0xd8d5ce));
    bridgeDeck.position.set(0, 1.6, 0);
    bridge.add(bridgeDeck);
    for (let x = -38; x <= 38; x += 12) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.7, 0.6), paper(0xcbc8c0));
      pier.position.set(x, 0.85, 0);
      bridge.add(pier);
    }
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.5, 0.55), paper(0xe6e2da));
    pylon.position.set(-16, 4.25, 0);
    pylon.rotation.z = -0.06;
    bridge.add(pylon);
    distantGroup.add(bridge);
    // Freighter kept (uyu 2026-12-10), moved behind the bridge so the
    // deck does not cut through it: (30,0,-45) -> (28,0,-50). Same
    // z=-45 frame-edge rule still holds (further north = safely out of
    // the default top-down frame); at ~57m from centre it still sits
    // on the sea disc (r=60).
    const ship = new THREE.Group();
    ship.name = 'ship';
    const hull = new THREE.Mesh(new THREE.BoxGeometry(8, 1.2, 2.2), paper(0x5d6d7e));
    hull.position.y = -0.65;
    ship.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 1.8), paper(0x7d8ea0));
    deck.position.y = 0.2;
    ship.add(deck);
    for (let i = 0; i < 3; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 1.7), paper([0xc98a6b, 0x8fae94, 0x7d8ea0][i]));
      box.position.set(-2.4 + i * 2.1, 0.95, 0);
      ship.add(box);
    }
    const shipBridge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 1.9), paper(0xf2e3c6));
    shipBridge.position.set(3.4, 1.15, 0);
    ship.add(shipBridge);
    const funnel = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), paper(0xc98a6b));
    funnel.position.set(2.2, 1.1, 0);
    ship.add(funnel);
    ship.position.set(28, heightAt(28, -50) - TERRAIN.seaY, -50); // hull offsets are sea-relative
    ship.rotation.y = -0.5;
    distantGroup.add(ship);
    // Cut calls, second cut: the distant silhouettes are fully static
    // (never move, never recolour — season tints do not touch them),
    // yet each of the 32 pieces was its own mesh/material/draw call.
    // Merge each subgroup (mountains 7, skyline 9, bridge 9, ship 7)
    // into ONE vertex-coloured mesh: same geometry baked with the
    // same local transforms, same colours (material colour copied
    // into the colour attribute, white base), so tris are identical
    // and only the call count drops. paper() carries the planet
    // bend, so the merged silhouettes sink with the horizon exactly
    // as before. Subgroup names/transforms stay for the fog probe.
    // Trade-off, stated plainly: frustum culling is now per subgroup
    // instead of per piece, so a view that clipped half the skyline
    // draws the whole subgroup — tris can rise in edge views even
    // though total scene tris are unchanged. Rollback:
    // ?nodistantbatch=1 restores per-piece meshes.
    const noDistantBatch = new URLSearchParams(location.search).get('nodistantbatch') === '1';
    if (!noDistantBatch) {
      const mergeStaticGroup = (group) => {
        const pos = [], nor = [], col = [];
        for (const mesh of [...group.children]) {
          if (!mesh.isMesh) continue;
          mesh.updateMatrix();
          const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          geo.applyMatrix4(mesh.matrix);
          const p = geo.attributes.position, n = geo.attributes.normal;
          const c = mesh.material.color;
          for (let i = 0; i < p.count; i++) {
            pos.push(p.getX(i), p.getY(i), p.getZ(i));
            nor.push(n.getX(i), n.getY(i), n.getZ(i));
            col.push(c.r, c.g, c.b);
          }
          group.remove(mesh);
        }
        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        merged.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        merged.computeBoundingSphere();
        const mat = paper(0xffffff);
        mat.vertexColors = true;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.name = group.name + '-merged';
        group.add(mesh);
      };
      mergeStaticGroup(mountains);
      mergeStaticGroup(skyline);
      mergeStaticGroup(bridge);
      mergeStaticGroup(ship);
    }
    scene.add(distantGroup);
  }
  // Debug/measure handle (read-only, for the L3 harness): renderer info,
  // camera/controls for fixed viewpoints, distant subgroups for the fog
  // probe. Adds no draw calls.
  window.__townplace = {
    renderer, scene, camera, controls,
    heightAt, terrain: TERRAIN, lift: LIFT, undulation: UND, proof,
    planet: { toggle: togglePlanet, get on() { return planetOn; }, get bend() { return planetBend; } },
    distant: distantGroup ? {
      group: distantGroup,
      mountains: distantGroup.getObjectByName('mountains'),
      skyline: distantGroup.getObjectByName('skyline'),
      bridge: distantGroup.getObjectByName('bridge'),
      ship: distantGroup.getObjectByName('ship'),
    } : null,
  };

  // Cut calls, first cut (perf budget, proof baseline overview 250):
  // trees (~60 x trunk/crown/crownTop) and bushes were ~200 of the
  // 250 overview draw calls, each with its own geometry + material.
  // They now render as 4 InstancedMesh parts (trunk, crown,
  // crownTop, bush) sharing one geometry + one paper() material per
  // part; planet bend already handles USE_INSTANCING (fake-shadow
  // discs), so the dome curve is unchanged. Per-tree state stays in
  // the old proxy groups (position / userData.fall / visible) that
  // shadows, the R key and click-inspect already read; instance
  // matrices are recomposed from those proxies every frame, so
  // felling topple and bush shrink behave exactly as before.
  // LOD parity: each part has a high set and a low set with the same
  // segment counts the batch-LOD swap used (sphere 4x3, cylinder
  // radial 4); updateLod toggles which set is visible, so near/far
  // triangle counts match the pre-batch scene at both distances —
  // no quality cut. Season colours: the shared crown/crownTop/bush
  // materials register once instead of per tree (same colours).
  // Click-inspect maps InstancedMesh instanceId back to the tree /
  // bush. Rollback: ?novegbatch=1 restores per-mesh trees/bushes.
  // Measured trade-off (proof cams, seed=1): overview calls
  // 250 -> 78, but tris rise in close views (street 14,943 ->
  // 20,039) because one island-wide set loses per-tree frustum
  // culling; a 2x2 quadrant split was tried and reverted (calls
  // +9, tris barely moved — quadrant bounding spheres still
  // intersect close frustums). Absolute tris stay ~20k; whether
  // the calls/tris exchange is accepted is uyu's call (budget
  // spec: over-threshold tris is not silently absorbed).
  const noVegBatch = new URLSearchParams(location.search).get('novegbatch') === '1';
  const treeList = island.trees;
  const bushList = island.bushes.filter((b) => !b.farm);
  const treeMeshes = new Map();
  for (const t of treeList) {
    const g = new THREE.Group();
    g.position.set(t.x, heightAt(t.x, t.z), t.z);
    scene.add(g);
    treeMeshes.set(t.id, g);
  }
  const bushMeshes = new Map();
  for (const b of bushList) {
    const m = new THREE.Object3D();
    m.position.set(b.x, groundY(b.x, b.z, 0.3), b.z);
    scene.add(m);
    bushMeshes.set(b.id, m);
  }
  // part: [highGeo, lowGeo, material, localY, scaleY, count, kind]
  const vegParts = noVegBatch ? null : [
    { name: 'trunk', kind: 'tree', y: 0.35, sy: 1,
      high: new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6),
      low: new THREE.CylinderGeometry(0.09, 0.12, 0.7, 4),
      mat: paper(0xc9a17a) },
    { name: 'crown', kind: 'tree', y: 1.15, sy: 0.75,
      high: new THREE.SphereGeometry(0.62, 7, 5),
      low: new THREE.SphereGeometry(0.62, 4, 3),
      mat: paper(isIsland ? 0x6fae6f : 0x8fce8f) },
    { name: 'crownTop', kind: 'tree', y: 1.5, sy: 0.7,
      high: new THREE.SphereGeometry(0.4, 7, 5),
      low: new THREE.SphereGeometry(0.4, 4, 3),
      mat: paper(isIsland ? 0x9fd89f : 0xb5e3b0) },
    { name: 'bush', kind: 'bush', y: 0, sy: 1,
      high: new THREE.SphereGeometry(0.32, 7, 5),
      low: new THREE.SphereGeometry(0.32, 4, 3),
      mat: paper(0xf4a9b8) },
  ];
  if (vegParts) {
    seasonVegMats.push({ mat: vegParts[1].mat, role: isIsland ? 'crownIsland' : 'crown' });
    seasonVegMats.push({ mat: vegParts[2].mat, role: isIsland ? 'crownTopIsland' : 'crownTop' });
    seasonVegMats.push({ mat: vegParts[3].mat, role: 'bush' });
    for (const part of vegParts) {
      const count = part.kind === 'tree' ? treeList.length : bushList.length;
      part.sets = ['high', 'low'].map((level) => {
        const inst = new THREE.InstancedMesh(part[level], part.mat, count);
        inst.name = 'veg-' + part.name + '-' + level;
        inst.frustumCulled = false; // instances span the island
        inst.visible = level === 'high';
        inst.userData.vegPart = part;
        scene.add(inst);
        return inst;
      });
    }
  } else {
    // Rollback path: original per-mesh trees/bushes as proxy children.
    for (const t of treeList) {
      const g = treeMeshes.get(t.id);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6), paper(0xc9a17a));
      trunk.position.y = 0.35;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.62, 7, 5), paper(isIsland ? 0x6fae6f : 0x8fce8f));
      crown.scale.y = 0.75;
      crown.position.y = 1.15;
      const crownTop = new THREE.Mesh(new THREE.SphereGeometry(0.4, 7, 5), paper(isIsland ? 0x9fd89f : 0xb5e3b0));
      crownTop.scale.y = 0.7;
      crownTop.position.y = 1.5;
      seasonVegMats.push({ mat: crown.material, role: isIsland ? 'crownIsland' : 'crown' });
      seasonVegMats.push({ mat: crownTop.material, role: isIsland ? 'crownTopIsland' : 'crownTop' });
      g.add(trunk, crown, crownTop);
    }
    for (const b of bushList) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 5), paper(0xf4a9b8));
      seasonVegMats.push({ mat: m.material, role: 'bush' });
      m.position.copy(bushMeshes.get(b.id).position);
      scene.add(m);
      bushMeshes.set(b.id, m);
    }
  }
  const vegDummy = new THREE.Object3D();
  function updateVegInstances() {
    if (!vegParts) return;
    for (const part of vegParts) {
      if (part.kind === 'tree') {
        treeList.forEach((t, i) => {
          const g = treeMeshes.get(t.id);
          const fall = g.userData.fall ?? 0;
          const s = g.visible ? 1 : 0;
          const rot = g.rotation.z;
          vegDummy.position.set(
            g.position.x - Math.sin(rot) * part.y,
            g.position.y + Math.cos(rot) * part.y,
            g.position.z);
          vegDummy.rotation.set(0, 0, rot);
          vegDummy.scale.set(s, s * part.sy, s);
          vegDummy.updateMatrix();
          for (const inst of part.sets) inst.setMatrixAt(i, vegDummy.matrix);
        });
      } else {
        bushList.forEach((b, i) => {
          const m = bushMeshes.get(b.id);
          const s = m.visible ? m.scale.x : 0;
          vegDummy.position.copy(m.position);
          vegDummy.rotation.set(0, 0, 0);
          vegDummy.scale.set(s, s, s);
          vegDummy.updateMatrix();
          for (const inst of part.sets) inst.setMatrixAt(i, vegDummy.matrix);
        });
      }
      for (const inst of part.sets) inst.instanceMatrix.needsUpdate = true;
    }
  }
  updateVegInstances();
  if (window.__townplace) {
    window.__townplace.veg = vegParts ? {
      trees: treeList.length, bushes: bushList.length,
      parts: vegParts.map((p) => p.name),
    } : null;
  }
  const monumentMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1, 1.4),
    paper(0xf7ead1)
  );
  monumentMesh.position.set(island.monument.x, groundY(island.monument.x, island.monument.z, 0.1), island.monument.z);
  scene.add(monumentMesh);

  // Doll base model v2: named attach points (head/torso/hips/armL/armR/
  // legL/legR/foot) with separate arm/leg meshes, built from a doll save
  // resolved through the 35-doll catalog. Palette is shared with 35-doll.
  function buildBaseModel(save) {
    const doll = resolveDoll(save);
    const g = new THREE.Group();
    const skin = paper(0xf2c9a4);
    const attach = (name, x, y, z) => {
      const a = new THREE.Group();
      a.name = name;
      a.position.set(x, y, z);
      g.add(a);
      return a;
    };
    const torso = attach('torso', 0, 0.62, 0);
    const topGeo = doll.top.part.id === 'top-vest' ? new THREE.CylinderGeometry(0.13, 0.17, 0.3, 7) : new THREE.CylinderGeometry(0.16, 0.2, 0.42, 7);
    const top = new THREE.Mesh(topGeo, paper(doll.top.color));
    top.name = 'top';
    torso.add(top);
    const hips = attach('hips', 0, 0.34, 0);
    const bottomGeo = doll.bottom.part.id === 'bottom-pants' ? new THREE.CylinderGeometry(0.17, 0.15, 0.34, 7) : new THREE.CylinderGeometry(0.19, 0.16, 0.2, 7);
    const bottom = new THREE.Mesh(bottomGeo, paper(doll.bottom.color));
    bottom.name = 'bottom';
    hips.add(bottom);
    for (const side of [-1, 1]) {
      const arm = attach(side < 0 ? 'armL' : 'armR', side * 0.22, 0.78, 0);
      const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.34, 6), skin);
      armMesh.position.y = -0.17;
      arm.add(armMesh);
      const leg = attach(side < 0 ? 'legL' : 'legR', side * 0.09, 0.26, 0);
      const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.24, 6), skin);
      legMesh.position.y = -0.12;
      leg.add(legMesh);
      const foot = attach('foot', side * 0.09, 0.04, 0.03);
      const shoeGeo = doll.shoes.part.id === 'shoes-boots' ? new THREE.BoxGeometry(0.12, 0.16, 0.22) : new THREE.BoxGeometry(0.11, 0.07, 0.2);
      const shoe = new THREE.Mesh(shoeGeo, paper(doll.shoes.color));
      shoe.name = 'shoes';
      foot.add(shoe);
    }
    const headA = attach('head', 0, 1.02, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 5), skin);
    headA.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), paper(doll.hair.color));
    hair.name = 'hair';
    hair.position.y = 0.03;
    headA.add(hair);
    if (doll.hair.part.id === 'hair-bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), paper(doll.hair.color));
      bun.position.set(0, 0.16, -0.08);
      headA.add(bun);
    }
    if (doll.accessory.part.id === 'accessory-hat') {
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.18, 7), paper(doll.accessory.color));
      hat.name = 'accessory';
      hat.position.y = 0.2;
      headA.add(hat);
    }
    g.userData.limbs = {
      armL: g.getObjectByName('armL'), armR: g.getObjectByName('armR'),
      legL: g.getObjectByName('legL'), legR: g.getObjectByName('legR'),
    };
    return g;
  }

  // Cut calls, third cut: villagers. Each villager was ~11 meshes
  // (top/bottom/2 arms/2 legs/2 shoes/head/hair + bun or hat), so
  // 5 villagers = ~55 of the 73 overview calls. Feasibility check:
  // animation is only group position + arm/leg swing rotation.x
  // (no facing rotation, feet do not swing), outfit variants are
  // 2 geometries per slot, colours come from the doll palette, and
  // population is capped at 15 (3 + MAX_HOUSES 6 x 2). So parts
  // render as 12 InstancedMesh part types (variant pairs included,
  // unused variant scaled 0) with instanceColor for doll colours;
  // matrices are recomposed every frame from the proxy groups
  // (position + limb rotations) that frame/click code already use.
  // LOD parity: high/low sets with the same segment counts the
  // batch-LOD swap used (sphere 4x3, cylinder/cone radial 4),
  // toggled in updateLod like instanced vegetation. Planet bend
  // already handles USE_INSTANCING. The miko stays a per-mesh
  // model (single, shrine island only). Rollback:
  // ?novillagerbatch=1 restores per-mesh villagers.
  const noVillagerBatch = new URLSearchParams(location.search).get('novillagerbatch') === '1';
  const VILLAGER_CAP = 32; // population cap is 15; headroom for loaded saves
  const villagerSkinMat = paper(0xf2c9a4);
  // place(ctx, k) -> [x, y, z, rotX] relative to the villager origin;
  // k is the per-villager instance index (0 = left, 1 = right).
  const villagerParts = noVillagerBatch ? null : [
    { name: 'top', per: 1, slot: 'top', variant: (d) => d.top.part.id !== 'top-vest',
      high: new THREE.CylinderGeometry(0.16, 0.2, 0.42, 7), low: new THREE.CylinderGeometry(0.16, 0.2, 0.42, 4),
      place: () => [0, 0.62, 0, 0] },
    { name: 'topVest', per: 1, slot: 'top', variant: (d) => d.top.part.id === 'top-vest',
      high: new THREE.CylinderGeometry(0.13, 0.17, 0.3, 7), low: new THREE.CylinderGeometry(0.13, 0.17, 0.3, 4),
      place: () => [0, 0.62, 0, 0] },
    { name: 'bottom', per: 1, slot: 'bottom', variant: (d) => d.bottom.part.id !== 'bottom-pants',
      high: new THREE.CylinderGeometry(0.19, 0.16, 0.2, 7), low: new THREE.CylinderGeometry(0.19, 0.16, 0.2, 4),
      place: () => [0, 0.34, 0, 0] },
    { name: 'bottomPants', per: 1, slot: 'bottom', variant: (d) => d.bottom.part.id === 'bottom-pants',
      high: new THREE.CylinderGeometry(0.17, 0.15, 0.34, 7), low: new THREE.CylinderGeometry(0.17, 0.15, 0.34, 4),
      place: () => [0, 0.34, 0, 0] },
    { name: 'arm', per: 2, slot: null,
      high: new THREE.CylinderGeometry(0.05, 0.045, 0.34, 6), low: new THREE.CylinderGeometry(0.05, 0.045, 0.34, 4),
      place: (ctx, k) => { const s = k ? 1 : -1; const t = (k ? ctx.limbs.armR : ctx.limbs.armL).rotation.x;
        return [s * 0.22, 0.78 - 0.17 * Math.cos(t), -0.17 * Math.sin(t), t]; } },
    { name: 'leg', per: 2, slot: null,
      high: new THREE.CylinderGeometry(0.06, 0.05, 0.24, 6), low: new THREE.CylinderGeometry(0.06, 0.05, 0.24, 4),
      place: (ctx, k) => { const s = k ? 1 : -1; const t = (k ? ctx.limbs.legR : ctx.limbs.legL).rotation.x;
        return [s * 0.09, 0.26 - 0.12 * Math.cos(t), -0.12 * Math.sin(t), t]; } },
    { name: 'shoes', per: 2, slot: 'shoes', variant: (d) => d.shoes.part.id !== 'shoes-boots',
      high: new THREE.BoxGeometry(0.11, 0.07, 0.2), low: new THREE.BoxGeometry(0.11, 0.07, 0.2),
      place: (ctx, k) => [(k ? 1 : -1) * 0.09, 0.04, 0.03, 0] },
    { name: 'shoesBoots', per: 2, slot: 'shoes', variant: (d) => d.shoes.part.id === 'shoes-boots',
      high: new THREE.BoxGeometry(0.12, 0.16, 0.22), low: new THREE.BoxGeometry(0.12, 0.16, 0.22),
      place: (ctx, k) => [(k ? 1 : -1) * 0.09, 0.04, 0.03, 0] },
    { name: 'head', per: 1, slot: null,
      high: new THREE.SphereGeometry(0.17, 7, 5), low: new THREE.SphereGeometry(0.17, 4, 3),
      place: () => [0, 1.02, 0, 0] },
    { name: 'hair', per: 1, slot: 'hair',
      high: new THREE.SphereGeometry(0.185, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55),
      low: new THREE.SphereGeometry(0.185, 4, 3, 0, Math.PI * 2, 0, Math.PI * 0.55),
      place: () => [0, 1.05, 0, 0] },
    { name: 'bun', per: 1, slot: 'hair', variant: (d) => d.hair.part.id === 'hair-bun',
      high: new THREE.SphereGeometry(0.08, 6, 5), low: new THREE.SphereGeometry(0.08, 4, 3),
      place: () => [0, 1.18, -0.08, 0] },
    { name: 'hat', per: 1, slot: 'accessory', variant: (d) => d.accessory.part.id === 'accessory-hat',
      high: new THREE.ConeGeometry(0.16, 0.18, 7), low: new THREE.ConeGeometry(0.16, 0.18, 4),
      place: () => [0, 1.22, 0, 0] },
  ];
  const villagerDolls = [];
  const villagerDummy = new THREE.Object3D();
  if (villagerParts) {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);
    for (const part of villagerParts) {
      const mat = part.slot ? paper(0xffffff) : villagerSkinMat;
      part.sets = ['high', 'low'].map((level) => {
        const inst = new THREE.InstancedMesh(part[level], mat, VILLAGER_CAP * part.per);
        inst.name = 'villager-' + part.name + '-' + level;
        // Frustum culling stays on with a per-frame bounding
        // sphere (villagers cluster, unlike island-wide vegetation);
        // radius is padded in update for the planet-bend drop.
        inst.visible = level === 'high';
        inst.userData.villagerPart = part;
        for (let n = 0; n < VILLAGER_CAP * part.per; n++) {
          inst.setMatrixAt(n, zero);
          if (part.slot) inst.setColorAt(n, white);
        }
        scene.add(inst);
        return inst;
      });
    }
  }
  // Doll colours/variants change only on outfit rebuild; cache the
  // resolved doll and push instance colours then, not per frame.
  function refreshVillagerDoll(i) {
    if (!villagerParts || !dollSaves[i]) return;
    const doll = resolveDoll(dollSaves[i]);
    villagerDolls[i] = doll;
    const c = new THREE.Color();
    for (const part of villagerParts) {
      if (!part.slot) continue;
      c.setHex(doll[part.slot].color);
      for (const inst of part.sets) {
        for (let k = 0; k < part.per; k++) inst.setColorAt(i * part.per + k, c);
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    }
  }
  function updateVillagerInstances() {
    if (!villagerParts) return;
    const n = Math.min(villagers.length, VILLAGER_CAP);
    for (let i = 0; i < n; i++) {
      const proxy = villagerMeshes[i];
      if (!proxy || !villagerDolls[i]) continue;
      const ctx = { limbs: proxy.userData.limbs };
      for (const part of villagerParts) {
        const on = !part.variant || part.variant(villagerDolls[i]);
        for (let k = 0; k < part.per; k++) {
          const [x, y, z, rx] = part.place(ctx, k);
          villagerDummy.position.set(proxy.position.x + x, proxy.position.y + y, proxy.position.z + z);
          villagerDummy.rotation.set(rx, 0, 0);
          const s = on ? 1 : 0;
          villagerDummy.scale.set(s, s, s);
          villagerDummy.updateMatrix();
          for (const inst of part.sets) inst.setMatrixAt(i * part.per + k, villagerDummy.matrix);
        }
      }
    }
    for (const part of villagerParts) for (const inst of part.sets) {
      inst.count = n * part.per; // unused capacity slots are not drawn
      inst.computeBoundingSphere();
      if (inst.boundingSphere) inst.boundingSphere.radius += 0.05 + 2.5 * planetBend; // planet-bend drop margin
      inst.instanceMatrix.needsUpdate = true;
    }
  }

  const villagerMeshes = [];
  // Doll outfit interaction: each villager owns a doll save; changing it
  // rebuilds only that villager's model (position is re-applied by frame).
  const dollSaves = [];
  function addVillagerMesh(i) {
    const save = villagers[i].doll || defaultSave(i);
    if (!villagers[i].doll) {
      if (i % 3 === 2) save.selections.hair = 'hair-bun';
      if (i % 4 === 3) save.selections.accessory = 'accessory-hat';
      if (i % 3 === 1) save.selections.top = 'top-vest';
      if (i % 4 === 2) save.selections.bottom = 'bottom-pants';
      if (i % 5 === 4) save.selections.shoes = 'shoes-boots';
      villagers[i].doll = save;
    }
    dollSaves[i] = save;
    if (villagerParts) {
      // Proxy group only: position + limb pivots for frame code;
      // rendering is the instanced parts above.
      const m = new THREE.Group();
      const limbs = {};
      for (const [name, x, y] of [['armL', -0.22, 0.78], ['armR', 0.22, 0.78], ['legL', -0.09, 0.26], ['legR', 0.09, 0.26]]) {
        const a = new THREE.Group();
        a.name = name;
        a.position.set(x, y, 0);
        m.add(a);
        limbs[name] = a;
      }
      m.userData.limbs = limbs;
      scene.add(m);
      villagerMeshes.push(m);
      refreshVillagerDoll(i);
      return;
    }
    const m = buildBaseModel(save);
    scene.add(m);
    villagerMeshes.push(m);
  }
  function rebuildVillager(i) {
    const old = villagerMeshes[i];
    if (!old) return;
    if (villagerParts) { refreshVillagerDoll(i); return; } // proxy + position stay
    scene.remove(old);
    old.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    const m = buildBaseModel(dollSaves[i]);
    m.position.copy(old.position);
    m.rotation.copy(old.rotation);
    scene.add(m);
    villagerMeshes[i] = m;
  }
  villagers.forEach((v, i) => addVillagerMesh(i));

  // Content volume: paper houses appear as the village growth stage rises.
  const houseMeshes = [];
  for (let i = 0; i < 6; i++) {
    const h = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), paper(0xf7ead1));
    walls.position.y = 0.35;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.5, 4), paper(0xf28482));
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.95;
    h.add(walls, roof);
    const ang = (i / 6) * Math.PI * 2;
    const hx = island.center.x + Math.cos(ang) * 3.2, hz = island.center.z + Math.sin(ang) * 3.2;
    h.position.set(hx, heightAt(hx, hz), hz);
    h.visible = false;
    scene.add(h);
    houseMeshes.push(h);
  }

  // Content batch 2 buildings: market (stage 1), well (stage 2), shed
  // (warehouse milestone). Visibility mirrors contentBuildings(econ).
  const marketMesh = new THREE.Group();
  const stall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.8), paper(0xf2c14e));
  stall.position.y = 0.25;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.0), paper(0xef476f));
  canopy.position.y = 0.85;
  marketMesh.add(stall, canopy);
  marketMesh.position.set(2.0, heightAt(2.0, 1.4), 1.4);
  scene.add(marketMesh);
  const wellMesh = new THREE.Group();
  const wellRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.35, 8), paper(0x9db4c0));
  wellRing.position.y = 0.18;
  const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.35, 4), paper(0x6a8eae));
  wellRoof.rotation.y = Math.PI / 4;
  wellRoof.position.y = 0.85;
  wellMesh.add(wellRing, wellRoof);
  wellMesh.position.set(-2.0, heightAt(-2.0, 1.2), 1.2);
  scene.add(wellMesh);
  const shedMesh = new THREE.Group();
  const shedBody = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.9), paper(0xc9a17a));
  shedBody.position.y = 0.4;
  const shedRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.4, 4), paper(0x8a6d4b));
  shedRoof.rotation.y = Math.PI / 4;
  shedRoof.position.y = 1.0;
  shedMesh.add(shedBody, shedRoof);
  shedMesh.position.set(-2.0, heightAt(-2.0, -1.6), -1.6);
  scene.add(shedMesh);
  // Five-element facilities + plaza/roads (road level from the earth
  // skill). Simple paper shapes in element colours around the centre.
  const facilityMeshes = {};
  const facilityDefs = [
    ['woodshop', 0xb07d4f, (g) => { const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.9, 6), paper(0x8a5a33)); log.rotation.z = Math.PI / 2; log.position.y = 0.2; g.add(log); }],
    ['metal', 0x9aa5b1, (g) => { const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.35), paper(0x5d6d7e)); anvil.position.y = 0.3; g.add(anvil); }],
    ['water', 0x6ab0d8, (g) => { const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.7, 8), paper(0x4a90c4)); tank.position.y = 0.35; g.add(tank); }],
    ['fire', 0xf28482, (g) => { const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 6), paper(0xf28482)); flame.position.y = 0.45; g.add(flame); }],
    ['earth', 0xd9b380, (g) => { const mound = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.45, 6), paper(0xb08954)); mound.position.y = 0.22; g.add(mound); }],
  ];
  facilityDefs.forEach(([name, color, build], i) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.9), paper(color));
    base.position.y = 0.12;
    g.add(base);
    build(g);
    const ang = (i / 5) * Math.PI * 2 + 0.4;
    const gx = island.center.x + Math.cos(ang) * 4.8, gz = island.center.z + Math.sin(ang) * 4.8;
    g.position.set(gx, heightAt(gx, gz), gz);
    g.visible = false;
    scene.add(g);
    facilityMeshes[name] = g;
  });
  // Shrine (single facility): paper torii + hall + shimenawa streamers,
  // with a pale ground ring marking the coverage radius (6). Visible
  // once built, like the five-element facility meshes.
  const shrineGroup = new THREE.Group();
  const vermilion = paper(0xd94f3d);
  // 高遠 finish: stone platform + steps raise the hall so the approach
  // reads as an upward axis (參道 → 鳥居 → 本殿), with a stone path and
  // a lantern pair marking the way in. Visual only, no logic change.
  const stone = paper(0xb8c0c8);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.36, 1.5), stone);
  platform.position.set(0, 0.18, -0.1);
  shrineGroup.add(platform);
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.28), stone);
    step.position.set(0, 0.06 + i * 0.12, 0.79 - i * 0.24);
    shrineGroup.add(step);
  }
  for (let i = 0; i < 4; i++) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.5), paper(0xd8d2c4));
    slab.position.set(0, 0.025, 1.35 + i * 0.62);
    shrineGroup.add(slab);
  }
  for (const side of [-1, 1]) {
    const lan = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.16), stone);
    post.position.y = 0.31;
    lan.add(post);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.22, 4), paper(0x6b7a89));
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 0.73;
    lan.add(cap);
    lan.position.set(side * 0.75, 0, 1.7);
    shrineGroup.add(lan);
  }
  const pillarGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.5, 6);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, vermilion);
    pillar.position.set(side * 0.55, 0.75, 0.75);
    shrineGroup.add(pillar);
  }
  const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.14), paper(0x8a2f26));
  lintelTop.position.set(0, 1.55, 0.75);
  shrineGroup.add(lintelTop);
  const lintel2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.12), vermilion);
  lintel2.position.set(0, 1.3, 0.75);
  shrineGroup.add(lintel2);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.8), paper(0xc9a17a));
  hall.position.set(0, 0.66, -0.1);
  shrineGroup.add(hall);
  const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.45, 4), paper(0x5d6d7e));
  hallRoof.rotation.y = Math.PI / 4;
  hallRoof.position.set(0, 1.18, -0.1);
  shrineGroup.add(hallRoof);
  for (let i = 0; i < 3; i++) {
    const shide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.02), paper(0xffffff));
    shide.position.set(-0.3 + i * 0.3, 1.16, 0.75);
    shide.rotation.z = (i - 1) * 0.2;
    shrineGroup.add(shide);
  }
  shrineGroup.position.set(island.shrine.x, heightAt(island.shrine.x, island.shrine.z), island.shrine.z);
  shrineGroup.visible = false;
  scene.add(shrineGroup);
  const shrineRing = new THREE.Mesh(new THREE.RingGeometry(5.7, 6, 40), applyPlanetBend(new THREE.MeshBasicMaterial({ color: 0xf2e3c6, transparent: true, opacity: 0.5, side: THREE.DoubleSide })));
  shrineRing.rotation.x = -Math.PI / 2;
  shrineRing.position.set(island.shrine.x, groundY(island.shrine.x, island.shrine.z, LIFT.ring), island.shrine.z);
  shrineRing.visible = false;
  scene.add(shrineRing);
  // Shrine assembly timeline (teaching #11, assembly-time engineering):
  // one 0..1 progress drives every part; each part has start/duration/
  // travel. Order IS the structure: foundation -> load-bearing -> walls
  // -> beams/floor -> roof -> decoration; decoration never precedes its
  // support. Scale cut to the shrine's own 21 parts sharing the paper
  // materials (no new assets). applyAssembly(p) is a pure function of p,
  // so rewinding is deterministic: same p, same pose, forwards or back.
  // Shadow sync: the fake-shadow disc scales with the landed fraction,
  // so parts still travelling cast nothing (no shadow before landing).
  // Planet bend lives in the paper() material shader; position offsets
  // are bend-compatible. Rollback: ?noassembly=1. Harness: ?assembly=0.5
  // pins progress. Built-on-load shrines start at p=1 (no replay); the
  // animation plays on the unbuilt->built transition, 2.4s.
  const assemblyParams = new URLSearchParams(location.search);
  const noAssembly = assemblyParams.get('noassembly') === '1';
  const assemblyPin = assemblyParams.has('assembly')
    ? Math.min(1, Math.max(0, parseFloat(assemblyParams.get('assembly')) || 0)) : null;
  const ASSEMBLY_MS = 2400;
  const assemblyParts = [];
  {
    const kids = shrineGroup.children;
    // children order: platform, step x3, slab x4, lantern x2, pillar x2,
    // lintelTop, lintel2, hall, hallRoof, shide x3
    const stageOf = new Map();
    const tag = (obj, stage) => stageOf.set(obj, stage);
    tag(kids[0], 0); // platform: foundation
    kids.slice(1, 8).forEach((o) => tag(o, 0)); // steps + approach slabs
    kids.slice(8, 10).forEach((lan) => { tag(lan.children[0], 1); tag(lan.children[1], 4); }); // post load, cap roof
    kids.slice(10, 12).forEach((o) => tag(o, 1)); // torii pillars: load-bearing
    tag(kids[12], 3); tag(kids[13], 3); // lintels: beams/floor layer
    tag(kids[14], 2); // hall walls
    tag(kids[15], 4); // hall roof
    kids.slice(16, 19).forEach((o) => tag(o, 5)); // shide: decoration last
    const perStage = {};
    for (const [obj, stage] of stageOf) {
      const idx = perStage[stage] = (perStage[stage] || 0) + 1;
      assemblyParts.push({
        obj, stage,
        start: stage * 0.13 + (idx - 1) * 0.02,
        duration: 0.28,
        travel: 1.1 + stage * 0.35, // drop-in height, later stages fall further
        homeY: obj.position.y,
      });
    }
  }
  let assemblyProgress = 1;
  let assemblyStartAt = null;
  let shrineWasBuilt = null; // null = first frame, no transition yet
  function applyAssembly(p) {
    assemblyProgress = Math.min(1, Math.max(0, p));
    let landed = 0;
    for (const part of assemblyParts) {
      const local = Math.min(1, Math.max(0, (assemblyProgress - part.start) / part.duration));
      const eased = 1 - Math.pow(1 - local, 3); // easeOutCubic, deterministic
      part.obj.visible = local > 0;
      part.obj.position.y = part.homeY + (1 - eased) * part.travel;
      landed += eased;
    }
    // Shadow only for what has landed: disc grows with landed fraction.
    shrineGroup.userData.shadowScale = assemblyParts.length ? landed / assemblyParts.length : 1;
    shrineRing.material.opacity = 0.5 * assemblyProgress;
  }
  if (window.__townplace) {
    window.__townplace.assembly = {
      get progress() { return assemblyProgress; },
      parts: assemblyParts.length,
      setProgress: (p) => applyAssembly(p),
    };
  }
  // Shrine island (draft §3.2/§6): prebuilt torii, hall, lanterns and
  // office, plus the resident miko. Only on the shrine island.
  let islandHall = null;
  let islandTorii = null;
  let mikoMesh = null;
  if (isIsland) {
    // Torii at the approach south end.
    const torii = new THREE.Group();
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), vermilion);
      pillar.position.set(side * 0.6, 0.65, 0);
      torii.add(pillar);
    }
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.16), paper(0x8a2f26));
    tTop.position.y = 1.35;
    torii.add(tTop);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.11, 0.14), vermilion);
    t2.position.y = 1.08;
    torii.add(t2);
    torii.position.set(island.torii.x, heightAt(island.torii.x, island.torii.z), island.torii.z);
    scene.add(torii);
    islandTorii = torii;
    // Main hall at the shrine anchor (also the wood drop point).
    const hall = new THREE.Group();
    const hallBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.9), paper(0xc9a17a));
    hallBody.position.y = 0.35;
    hall.add(hallBody);
    const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.5, 4), paper(0x5d6d7e));
    hallRoof.rotation.y = Math.PI / 4;
    hallRoof.position.y = 0.95;
    hall.add(hallRoof);
    for (let i = 0; i < 3; i++) {
      const shide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.02), paper(0xffffff));
      shide.position.set(-0.3 + i * 0.3, 0.85, 0.48);
      shide.rotation.z = (i - 1) * 0.2;
      hall.add(shide);
    }
    hall.position.set(island.shrine.x, heightAt(island.shrine.x, island.shrine.z), island.shrine.z);
    scene.add(hall);
    islandHall = hall;
    // Stone lanterns along the approach.
    for (const [lx, lz] of [[-1, 4], [1, 1], [-1, -0.5]]) {
      const lan = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18), paper(0x9aa5b1));
      post.position.y = 0.35;
      lan.add(post);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.25, 4), paper(0x6b7a89));
      cap.rotation.y = Math.PI / 4;
      cap.position.y = 0.82;
      lan.add(cap);
      lan.position.set(lx, heightAt(lx, lz), lz);
      scene.add(lan);
    }
    // Office hut (miko's house) east side.
    const office = new THREE.Group();
    const oBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.8), paper(0xf7ead1));
    oBody.position.y = 0.3;
    office.add(oBody);
    const oRoof = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.4, 4), paper(0x8a6d4b));
    oRoof.rotation.y = Math.PI / 4;
    oRoof.position.y = 0.8;
    office.add(oRoof);
    office.position.set(island.office.x, heightAt(island.office.x, island.office.z), island.office.z);
    scene.add(office);
    // Sacred grove: three oversized dark-green trees west side.
    for (let i = 0; i < 3; i++) {
      const gt = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.0, 6), paper(0x8a5a33));
      trunk.position.y = 0.5;
      gt.add(trunk);
      const gcrown = new THREE.Mesh(new THREE.SphereGeometry(0.9, 7, 5), paper(0x4f7d4f));
      gcrown.scale.y = 0.8;
      gcrown.position.y = 1.6;
      seasonVegMats.push({ mat: gcrown.material, role: 'grove' });
      gt.add(gcrown);
      const tx = island.grove.x + (i % 2) * 1.4 - 0.7, tz = island.grove.z + Math.floor(i / 2) * 1.4 - 0.7;
      gt.position.set(tx, heightAt(tx, tz), tz);
      scene.add(gt);
    }
    // Miko: a villager model in vermilion, standing by the office.
    const mikoSave = defaultSave(0);
    mikoSave.selections.hair = 'hair-bun';
    mikoSave.colors.top = 2; // vermilion
    mikoSave.colors.hair = 7;
    mikoMesh = buildBaseModel(mikoSave);
    mikoMesh.position.set(island.office.x, heightAt(island.office.x, island.office.z + 1.2), island.office.z + 1.2);
    scene.add(mikoMesh);
  }
  const farmPlots = island.bushes.filter((x) => x.farm);
  const farmMeshes = new Map();
  for (const b of island.bushes.filter((x) => x.farm)) {
    const g = new THREE.Group();
    const soil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 1.6), paper(0x9a6b43));
    soil.position.y = 0.06;
    g.add(soil);
    for (let i = 0; i < 4; i++) {
      const crop = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 5), paper(0x7fb069));
      seasonVegMats.push({ mat: crop.material, role: 'crop' });
      crop.position.set((i % 2 - 0.5) * 0.7, 0.3, (Math.floor(i / 2) - 0.5) * 0.7);
      g.add(crop);
    }
    g.position.set(b.x, heightAt(b.x, b.z), b.z);
    g.visible = false;
    scene.add(g);
    farmMeshes.set(b.id, g);
  }
  // Season transition (assembly-timeline shape, teaching #11 applied
  // to colour): ONE 0..1 progress drives every channel; each channel
  // has start/duration like an assembly stage — sky/fog turn first,
  // then sea, then ground, vegetation last (the living layer answers
  // the light, not the other way round). applySeason(p) is a pure
  // function of p given the from-snapshot, so rewinding is
  // deterministic: same p, same colours, forwards or back. This
  // replaces the old exponential per-frame lerp (dt*0.5), whose
  // position depended on frame history and never exactly arrived.
  // Spec (fixed): SEASON_MS 3600; channel windows below; endpoints
  // are the pre-existing season tints for ground/sea/sky/fog (values
  // unchanged), vegetation endpoints added in the same 60-30-10
  // roles (spring = the colours the meshes were built with).
  // Ground channel drives BOTH the skirt and the top disc (the old
  // lerp only tinted the skirt, leaving the visible top spring-green
  // all year). Planet bend is in the paper() shader; colour-only
  // change is bend-compatible. Rollback: ?noseasontrans=1 snaps
  // instantly. Harness: ?seasonfrom=1&seasonto=2&seasonp=0.5 pins
  // progress. Season on load snaps (no replay), like assembly.
  const SEASON_MS = 3600;
  const SEASON_PALETTES = [
    { // 0 spring
      sky: PALETTE.sky, fog: PALETTE.fog, sea: PALETTE.sea, ripple: PALETTE.ripple, ripple2: 0x9fd2e8,
      ground: PALETTE.ground, groundIsland: PALETTE.groundIsland,
      crown: 0x8fce8f, crownTop: 0xb5e3b0, crownIsland: 0x6fae6f, crownTopIsland: 0x9fd89f,
      bush: 0xf4a9b8, crop: 0x7fb069, grove: 0x4f7d4f,
    },
    { // 1 summer
      sky: 0xeaf7ff, fog: 0xe4f1f6, sea: 0x8fd0e8, ripple: 0x74bde0, ripple2: 0x8fcbe8,
      ground: 0x9fd08a, groundIsland: 0xa8d69a,
      crown: 0x6fbf73, crownTop: 0x9ad98f, crownIsland: 0x57995c, crownTopIsland: 0x83c483,
      bush: 0x7fb069, crop: 0x5da85f, grove: 0x3f6d42,
    },
    { // 2 autumn
      sky: 0xffeeda, fog: 0xf6dfd0, sea: 0xa8c8d8, ripple: 0x8fb8cc, ripple2: 0xa4c4d4,
      ground: 0xd9b380, groundIsland: 0xe3c493,
      crown: 0xe08a4e, crownTop: 0xf2b26b, crownIsland: 0xc97a45, crownTopIsland: 0xe3a05f,
      bush: 0xd96a5a, crop: 0xd9a84e, grove: 0x8a6a3f,
    },
    { // 3 winter
      sky: 0xf2f6fa, fog: 0xdce4ec, sea: 0xb8d4e4, ripple: 0xa4c6da, ripple2: 0xb4d0e0,
      ground: 0xe8eef2, groundIsland: 0xeef3f4,
      crown: 0xa8bfb2, crownTop: 0xc8d8ce, crownIsland: 0x8fa89a, crownTopIsland: 0xb2c6ba,
      bush: 0xc4b8bc, crop: 0xcbb98a, grove: 0x5f7263,
    },
  ];
  const SEASON_CHANNELS = [
    { roles: ['sky', 'fog'], start: 0, duration: 0.7 },
    { roles: ['sea', 'ripple', 'ripple2'], start: 0.1, duration: 0.7 },
    { roles: ['ground', 'groundIsland'], start: 0.2, duration: 0.7 },
    { roles: ['crown', 'crownTop', 'crownIsland', 'crownTopIsland', 'bush', 'crop', 'grove'], start: 0.35, duration: 0.65 },
  ];
  const seasonParams = new URLSearchParams(location.search);
  const noSeasonTrans = seasonParams.get('noseasontrans') === '1';
  const seasonPin = seasonParams.has('seasonp')
    ? Math.min(1, Math.max(0, parseFloat(seasonParams.get('seasonp')) || 0)) : null;
  const seasonIdx = (v, dflt) => {
    const n = parseInt(v, 10);
    return Number.isInteger(n) && n >= 0 && n < SEASON_PALETTES.length ? n : dflt;
  };
  // Colour targets per role: scene background / fog are bare Colors,
  // everything else is a material colour. Ground role follows island.
  const seasonTargets = {
    sky: [scene.background], fog: [scene.fog.color],
    sea: [sea.material.color], ripple: [ripple1.material.color], ripple2: [ripple2.material.color],
    ground: isIsland ? [] : [ground.material.color, groundTop.material.color],
    groundIsland: isIsland ? [ground.material.color, groundTop.material.color] : [],
  };
  for (const { mat, role } of seasonVegMats) (seasonTargets[role] ??= []).push(mat.color);
  let seasonFrom = {}; // role -> THREE.Color snapshot at transition start
  let seasonToIdx = seasonIdx(econ.season, 0);
  let seasonProgress = 1;
  let seasonStartAt = null;
  function snapshotSeason() {
    const snap = {};
    for (const [role, targets] of Object.entries(seasonTargets)) {
      if (targets.length) snap[role] = targets[0].clone();
    }
    return snap;
  }
  function applySeason(p) {
    seasonProgress = Math.min(1, Math.max(0, p));
    const to = SEASON_PALETTES[seasonToIdx];
    for (const ch of SEASON_CHANNELS) {
      const local = smooth01((seasonProgress - ch.start) / ch.duration);
      for (const role of ch.roles) {
        const from = seasonFrom[role];
        const targets = seasonTargets[role];
        if (!from || !targets || !targets.length) continue;
        const dest = new THREE.Color(to[role]);
        for (const c of targets) c.copy(from).lerp(dest, local);
      }
    }
  }
  function startSeasonTransition(toIdx, now) {
    seasonFrom = snapshotSeason(); // mid-transition change: no jump back
    seasonToIdx = toIdx;
    if (noSeasonTrans) { applySeason(1); seasonStartAt = null; return; }
    seasonStartAt = now;
    applySeason(0);
  }
  // Initial state: snap to the loaded season (or the harness pin pair).
  if (seasonPin !== null) {
    const fromIdx = seasonIdx(seasonParams.get('seasonfrom'), 0);
    seasonToIdx = seasonIdx(seasonParams.get('seasonto'), (fromIdx + 1) % 4);
    seasonFrom = Object.fromEntries(
      Object.entries(SEASON_PALETTES[fromIdx]).map(([r, hex]) => [r, new THREE.Color(hex)]));
    applySeason(seasonPin);
  } else {
    seasonFrom = snapshotSeason();
    applySeason(1);
  }
  if (window.__townplace) {
    window.__townplace.season = {
      get progress() { return seasonProgress; },
      get to() { return seasonToIdx; },
      ms: SEASON_MS,
      setProgress: (p) => applySeason(p),
      transitionTo: (i) => startSeasonTransition(seasonIdx(i, seasonToIdx), performance.now()),
      colors: () => Object.fromEntries(Object.entries(seasonTargets)
        .filter(([, t]) => t.length).map(([r, t]) => [r, '#' + t[0].getHexString()])),
    };
  }
  // River: paper ribbon segments across the south; bridge at road Lv2.
  for (let i = 0; i + 1 < island.river.length; i++) {
    const a = island.river[i], b = island.river[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 1.1), paper(0x7fc8e8));
    seg.position.set((a.x + b.x) / 2, groundY((a.x + b.x) / 2, (a.z + b.z) / 2, LIFT.river), (a.z + b.z) / 2);
    seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    scene.add(seg);
  }
  const bridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 2.2), paper(0xb08954));
  bridgeMesh.position.set(0, groundY(0, 7.2, 0.1), 7.2);
  bridgeMesh.visible = false;
  scene.add(bridgeMesh);
  const plazaMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.06, 24), paper(0xe8dcc3));
  plazaMesh.position.set(island.center.x, groundY(island.center.x, island.center.z, LIFT.plaza), island.center.z);
  plazaMesh.visible = false;
  scene.add(plazaMesh);
  const roadMeshes = [];
  const mkRoad = (x, z, len, rot) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, len), paper(0xd8c9a3));
    r.position.set(x, groundY(x, z, LIFT.road), z);
    r.rotation.y = rot;
    r.visible = false;
    scene.add(r);
    roadMeshes.push(r);
  };
  mkRoad(0, -1.25, 2.5, 0); // centre -> monument (level 1)
  mkRoad(4.5, 0, 9, Math.PI / 2); // east arm (level 2)
  mkRoad(-4.5, 0, 9, Math.PI / 2); // west arm (level 2)
  // L5 參道 (approach path): a pale stone ribbon marking the shrine
  // sightline on the ground, so the torii -> hall axis reads from the
  // default top-down view as well as from low orbit angles. Visual only:
  // no collision, no gameplay effect. Main island: x=3.5 from the south
  // shore (z=11.5) to the torii (z=4.9); y=0.055 rides over the river
  // ribbon (top 0.055) instead of z-fighting it. Shrine island: x=0
  // from the south shore (z=7.5) to the hall front (z=-1.0); no river.
  // Rollback: delete this block (the corridor in 10-island.js /
  // 15-region.js is independent and stays useful on its own).
  if (!isIsland) {
    const approach = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 6.6), paper(0xe8dcc3));
    approach.position.set(3.5, groundY(3.5, 8.2, LIFT.approach), 8.2);
    scene.add(approach);
  } else {
    const approach = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 8.5), paper(0xe8dcc3));
    approach.position.set(0, groundY(0, 3.25, LIFT.road), 3.25);
    scene.add(approach);
  }

  // Fake contact shadows (floor-041 cats-disc trial): one InstancedMesh
  // of translucent ground discs under buildings and trees, so paper
  // forms sit on the ground without a shadow map. Spec (fixed):
  // disc radius = footprint radius x 1.15 (table below), opacity 0.18,
  // colour 0x2f4f3e (cool green-grey, warm-sun/cool-shadow palette),
  // y = heightAt(disc centre) + LIFT.shadow (0.015) to avoid
  // z-fighting, below
  // roads (top 0.05) so paths draw over shadows. 16-segment circle =
  // 16 tris per disc. Planet bend: applyPlanetBend handles
  // USE_INSTANCING, discs curve with the dome like everything else.
  // Visibility mirrors each owner mesh every frame (hidden building =
  // scale-0 disc; felled tree disc shrinks with the fall). Rollback:
  // ?noshadow=1 skips the mesh entirely (baseline render).
  const shadowEntries = [];
  const addShadow = (obj, rx, rz = rx, dx = 0, dz = 0) => shadowEntries.push({ obj, rx, rz, dx, dz });
  for (const g of treeMeshes.values()) addShadow(g, 0.72); // crown r 0.62
  for (const m of bushMeshes.values()) addShadow(m, 0.4); // bush r 0.32
  for (const h of houseMeshes) addShadow(h, 1.0); // walls 0.9 / roof r 0.85
  addShadow(marketMesh, 0.85, 0.7); // canopy 1.3 x 1.0
  addShadow(wellMesh, 0.65); // roof r 0.55
  addShadow(shedMesh, 0.95); // body 1.0 x 0.9 / roof r 0.85
  for (const g of Object.values(facilityMeshes)) addShadow(g, 0.75); // base 0.9
  addShadow(shrineGroup, 1.15, 1.0, 0, 0.3); // platform 1.7 x 1.5 + steps
  addShadow(monumentMesh, 1.0); // base 1.4 x 1.4
  if (isIsland && islandHall) addShadow(islandHall, 0.95);
  if (isIsland && islandTorii) addShadow(islandTorii, 0.8, 0.45);
  const noShadow = new URLSearchParams(location.search).get('noshadow') === '1';
  let shadowMesh = null;
  const shadowDummy = new THREE.Object3D();
  function updateShadows() {
    if (!shadowMesh) return;
    shadowEntries.forEach((e, i) => {
      const fall = e.obj.userData.fall ?? 0;
      const s = e.obj.visible ? Math.max(0, 1 - fall) * (e.obj.userData.shadowScale ?? 1) : 0;
      const sx = e.obj.position.x + e.dx, sz = e.obj.position.z + e.dz;
      shadowDummy.position.set(sx, groundY(sx, sz, LIFT.shadow), sz);
      shadowDummy.scale.set(e.rx * s, 1, e.rz * s);
      shadowDummy.updateMatrix();
      shadowMesh.setMatrixAt(i, shadowDummy.matrix);
    });
    shadowMesh.instanceMatrix.needsUpdate = true;
  }
  if (!noShadow) {
    const discGeo = new THREE.CircleGeometry(1, 16);
    discGeo.rotateX(-Math.PI / 2);
    shadowMesh = new THREE.InstancedMesh(
      discGeo,
      applyPlanetBend(new THREE.MeshBasicMaterial({ color: 0x2f4f3e, transparent: true, opacity: 0.18, depthWrite: false })),
      shadowEntries.length
    );
    shadowMesh.name = 'fake-shadows';
    shadowMesh.frustumCulled = false;
    shadowMesh.renderOrder = 1;
    updateShadows();
    scene.add(shadowMesh);
  }
  const buildingMeshes = [
    [marketMesh, '市集：商人交易與豐收節收益提高'],
    [wellMesh, '水井：食物消耗 -5%'],
    [shedMesh, '倉庫：食物上限提高'],
    [facilityMeshes.woodshop, '木·木工坊：木材交付 +20%'],
    [facilityMeshes.metal, '金·鐵工坊：採集工作時間 -20%'],
    [facilityMeshes.water, '水·水工：食物交付 +20%'],
    [facilityMeshes.fire, '火·營火：需求信任 +1'],
    [facilityMeshes.earth, '土·土木工程：解鎖道路升級 (U)，Lv2 通橋砍對岸樹林'],
    [shrineGroup, '神社：淨化季節天氣懲罰、覆蓋周邊地塊'],
  ];
  if (isIsland && islandHall) buildingMeshes.push([islandHall, '本殿：淨化中心，G 舉行淨化祭'], [islandTorii, '鳥居：神道島入口']);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    selected = '';
    selectedVi = -1;
    // Miko click (shrine island only): her line, not a villager inspect.
    if (isIsland && mikoMesh) {
      for (const h of hits) {
        let o = h.object;
        while (o) { if (o === mikoMesh) { selected = '巫女：' + mikoLine(econ); break; } o = o.parent; }
        if (selected) break;
      }
      if (selected) return;
    }
    for (const h of hits) {
      const vi = villagerMeshes.findIndex((g) => { let o = h.object; while (o) { if (o === g) return true; o = o.parent; } return false; });
      if (vi >= 0) { selectedVi = vi; selected = `村民 ${vi + 1}：${villagers[vi].state ?? '工作中'}`; break; }
      // Instanced villager parts: instanceId / per = villager index.
      // Only the LOD-active set counts (the hidden set raycasts too).
      const vPart = h.object.userData && h.object.userData.villagerPart;
      if (vPart && h.instanceId !== undefined && h.object === vPart.sets[lodFar ? 1 : 0]) {
        const vIdx = Math.floor(h.instanceId / vPart.per);
        if (vIdx < villagers.length) { selectedVi = vIdx; selected = `村民 ${vIdx + 1}：${villagers[vIdx].state ?? '工作中'}`; break; }
      }
      if (!isIsland && h.object === monumentMesh) { selected = `紀念碑：${econ.monument}/100`; break; }
      let buildingHit = false;
      for (const [g, text] of buildingMeshes) if (g.visible && g.children.includes(h.object)) { selected = text; buildingHit = true; break; }
      if (buildingHit) break;
      let matched = false;
      // Instanced vegetation: instanceId is the tree/bush index.
      // Only the LOD-active set counts (the hidden set raycasts too).
      const vegPart = h.object.userData && h.object.userData.vegPart;
      if (vegPart && h.instanceId !== undefined && h.object === vegPart.sets[lodFar ? 1 : 0]) {
        if (vegPart.kind === 'tree') {
          const t = treeList[h.instanceId];
          if (t) { selected = t.farBank && t.locked ? '樹：對岸樹林，需道路 Lv2 通橋才可砍' : `樹：木材 ${t.alive ? t.wood : 0}`; matched = true; }
        } else {
          const b = bushList[h.instanceId];
          if (b) { selected = `灌木：食物 ${b.food}`; matched = true; }
        }
      }
      if (!matched) for (const t of island.trees) if (treeMeshes.get(t.id) === h.object || treeMeshes.get(t.id).children.includes(h.object)) { selected = t.farBank && t.locked ? '樹：對岸樹林，需道路 Lv2 通橋才可砍' : `樹：木材 ${t.alive ? t.wood : 0}`; matched = true; break; }
      if (matched) break;
      for (const b of island.bushes) if (!b.farm && bushMeshes.get(b.id) === h.object) { selected = `灌木：食物 ${b.food}`; matched = true; break; }
      if (matched) break;
    }
  });

  // P0-3: HUD is split into goal / resources / hint+feedback / details.
  // The old single #hud textContent write would wipe the new structure,
  // so the error handler below also writes to the goal row.
  const hud = document.getElementById('hud-goal') || document.getElementById('hud');
  const hudGoalEl = document.getElementById('hud-goal');
  const hudResEl = document.getElementById('hud-res');
  const hudFeedEl = document.getElementById('hud-feed');
  const hudDetailsEl = document.getElementById('hud-details');
  const hudDetailsToggle = document.getElementById('hud-details-toggle');
  if (hudDetailsToggle && hudDetailsEl) {
    hudDetailsToggle.addEventListener('click', () => {
      hudDetailsEl.hidden = !hudDetailsEl.hidden;
      hudDetailsToggle.textContent = hudDetailsEl.hidden ? '詳情 ▸' : '詳情 ▾';
    });
  }

  // Batch LOD (floor-041 trial 4): small props swap to lower-segment
  // geometry when the camera is far. Spec (written down, not tuned by
  // feel): eligible = Sphere radius<=0.7, Cylinder/Cone max radius
  // <=0.55 and height<=1.6, segment count >=6; low = sphere 4x3,
  // cylinder/cone radial 4. Switch far at camera distance >=34,
  // back near at <=28 (hysteresis, no flicker on the boundary).
  // Planet bend lives in the material shader, so geometry swaps are
  // bend-compatible. InstancedMesh (fake-shadow discs) excluded.
  // Rollback: ?nolod=1.
  const noLod = new URLSearchParams(location.search).get('nolod') === '1';
  const lodRegistry = new Map(); // mesh -> {high, low}
  let lodFar = false;
  let lodFrame = 0;
  function lodLowGeometry(geo) {
    const prm = geo.parameters || {};
    if (geo.type === 'SphereGeometry' && prm.radius <= 0.7 && prm.widthSegments >= 6) {
      return new THREE.SphereGeometry(prm.radius, 4, 3, prm.phiStart, prm.phiLength, prm.thetaStart, prm.thetaLength);
    }
    if (geo.type === 'CylinderGeometry' && Math.max(prm.radiusTop, prm.radiusBottom) <= 0.55 && prm.height <= 1.6 && prm.radialSegments >= 6) {
      return new THREE.CylinderGeometry(prm.radiusTop, prm.radiusBottom, prm.height, 4);
    }
    if (geo.type === 'ConeGeometry' && prm.radius <= 0.55 && prm.height <= 1.6 && prm.radialSegments >= 6) {
      return new THREE.ConeGeometry(prm.radius, prm.height, 4);
    }
    return null;
  }
  function lodScan() {
    scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || lodRegistry.has(o)) return;
      const low = lodLowGeometry(o.geometry);
      if (low) {
        lodRegistry.set(o, { high: o.geometry, low });
        if (lodFar) o.geometry = low;
      }
    });
  }
  function updateLod() {
    if (noLod) return;
    lodFrame++;
    const dist = camera.position.length();
    const wantFar = lodFar ? dist > 28 : dist >= 34;
    if (wantFar !== lodFar) {
      lodFar = wantFar;
      lodScan();
      for (const [mesh, pair] of lodRegistry) mesh.geometry = lodFar ? pair.low : pair.high;
      // Instanced vegetation: same near/far switch, whole-set toggle.
      if (vegParts) for (const part of vegParts) {
        part.sets[0].visible = !lodFar;
        part.sets[1].visible = lodFar;
      }
      if (villagerParts) for (const part of villagerParts) {
        part.sets[0].visible = !lodFar;
        part.sets[1].visible = lodFar;
      }
    } else if (lodFrame % 240 === 0) {
      lodScan(); // catch dynamically added villager meshes
    }
  }
  let last = performance.now();
  let frameFailed = false;
  // Shrine-island visit end: grant the bring-back reward once.
  let rewardGranted = false;
  let visitSaid = false;
  function frame(now) {
    if (frameFailed) return;
    try { frameBody(now); requestAnimationFrame(frame); } catch (err) {
      frameFailed = true;
      hud.textContent = '錯誤：' + err.message;
      console.error(err);
    }
  }
  function frameBody(now) {
    let dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!paused) {
      if (!econ.outcome) stepWorld(island, econ, villagers, dt * speed);
      stepEcon(econ, dt * speed);
    }
    if (!proof) controls.update(); // proof cams stay fixed
    // Ticket A visual feedback: felled trees topple and sink, harvested
    // bushes shrink; R snaps visuals back to the current world state.
    for (const t of island.trees) {
      const g = treeMeshes.get(t.id);
      const target = t.alive ? 0 : 1;
      g.userData.fall = THREE.MathUtils.lerp(g.userData.fall ?? 0, target, Math.min(1, dt * 3));
      g.rotation.z = g.userData.fall * 1.35;
      g.position.y = heightAt(t.x, t.z) - g.userData.fall * 0.5;
      g.visible = g.userData.fall < 0.98;
    }
    for (const b of island.bushes) {
      if (b.farm) continue;
      const m = bushMeshes.get(b.id);
      const target = b.food > 0 ? 1 : 0.35;
      const s = THREE.MathUtils.lerp(m.scale.x, target, Math.min(1, dt * 4));
      m.scale.set(s, s, s);
      m.visible = s > 0.36;
    }
    updateVegInstances(); // instance matrices follow the proxies
    // Season transition: one progress, channel windows (see
    // applySeason). Weather still dims the sun instantly.
    if (seasonPin !== null) applySeason(seasonPin);
    else if (seasonIdx(econ.season, seasonToIdx) !== seasonToIdx) {
      startSeasonTransition(seasonIdx(econ.season, seasonToIdx), now);
    } else if (seasonStartAt !== null) {
      const p = (now - seasonStartAt) / SEASON_MS;
      applySeason(p);
      if (p >= 1) seasonStartAt = null;
    }
    sun.intensity = econ.weather === 1 ? 1.0 : econ.weather === 2 ? 1.2 : 1.4;
    houseMeshes.forEach((hm, i) => { hm.visible = !isIsland && i < (econ.houses ?? 1); });
    bridgeMesh.visible = (econ.roadLevel || 0) >= 2;
    const buildings = contentBuildings(econ);
    marketMesh.visible = !isIsland && buildings.market;
    wellMesh.visible = !isIsland && buildings.well;
    shedMesh.visible = !isIsland && buildings.shed;
    const fac = facilities(econ);
    for (const [name, g] of Object.entries(facilityMeshes)) g.visible = !isIsland && !!fac[name];
    const shrineBuilt = !isIsland && !!fac.shrine;
    if (shrineBuilt && shrineWasBuilt === false && !noAssembly && assemblyPin === null) {
      assemblyStartAt = now; // unbuilt->built transition: play the timeline
    }
    shrineWasBuilt = shrineBuilt;
    if (shrineBuilt) {
      if (assemblyPin !== null) applyAssembly(assemblyPin);
      else if (assemblyStartAt !== null) {
        const p = (now - assemblyStartAt) / ASSEMBLY_MS;
        applyAssembly(p);
        if (p >= 1) assemblyStartAt = null;
      } else if (assemblyProgress !== 1) applyAssembly(1);
    }
    shrineGroup.visible = shrineRing.visible = shrineBuilt;
    for (const b of farmPlots) {
      const g = farmMeshes.get(b.id);
      g.visible = !b.locked;
      const s = b.food > 0 ? 1 : 0.6;
      g.scale.set(s, s, s);
    }
    plazaMesh.visible = (econ.roadLevel || 0) >= 1;
    roadMeshes.forEach((r, i) => { r.visible = (econ.roadLevel || 0) >= (i === 0 ? 1 : 2); });
    updateShadows();
    const h = 0.2 + (econ.monument / 100) * 3.2;
    monumentMesh.visible = !isIsland; // the island hall is the drop point
    monumentMesh.scale.y = h;
    monumentMesh.position.y = heightAt(island.monument.x, island.monument.z) + h / 2;
    while (villagerMeshes.length < villagers.length) addVillagerMesh(villagerMeshes.length);
    villagers.forEach((v, i) => {
      const m = villagerMeshes[i];
      m.position.set(v.x, heightAt(v.x, v.z), v.z);
      const limbs = m.userData.limbs;
      if (limbs && limbs.armL && limbs.armR && limbs.legL && limbs.legR) {
        const moving = v.state === 'toTarget' || v.state === 'toDrop';
        v.walkPhase = (v.walkPhase || 0) + (moving ? dt * 9 : 0);
        const swing = moving ? Math.sin(v.walkPhase) * 0.55 : 0;
        limbs.armL.rotation.x = swing;
        limbs.armR.rotation.x = -swing;
        limbs.legL.rotation.x = -swing;
        limbs.legR.rotation.x = swing;
      }
    });
    updateVillagerInstances();
    consoleTimer -= dt;
    if (consoleTimer <= 0) { consoleTimer = 0.25; refreshConsole(); applyConsoleOffset(); }
    // Shrine island: miko idle bob, and the fulfilled-visit reward.
    if (isIsland && mikoMesh) mikoMesh.position.y = heightAt(mikoMesh.position.x, mikoMesh.position.z) + Math.sin(now / 500) * 0.03;
    if (isIsland && econ.visitOutcome === 'fulfilled' && !rewardGranted) {
      rewardGranted = true;
      try { localStorage.setItem(SHRINE_REWARD_KEY, JSON.stringify(shrineReward())); } catch { /* ignore */ }
      say('滿願！帶回信任 +1（返回主島生效）');
    }
    if (isIsland && econ.visitOutcome === 'ended' && !visitSaid) {
      visitSaid = true;
      say('造訪結束：糧食耗盡，無獎勵');
    }
    const parts = hudParts(seed, econ, { feedback: now >= feedbackUntil ? '' : feedback });
    const feedText = [parts.feed, paused ? '已暫停（空白鍵繼續）' : '', selected].filter(Boolean).join('\n');
    if (hudGoalEl) {
      if (hudGoalEl.textContent !== parts.goal) hudGoalEl.textContent = parts.goal;
      if (hudResEl && hudResEl.textContent !== parts.res) hudResEl.textContent = parts.res;
      if (hudFeedEl && hudFeedEl.textContent !== feedText) hudFeedEl.textContent = feedText;
      if (hudDetailsEl && hudDetailsEl.textContent !== parts.details) hudDetailsEl.textContent = parts.details;
    } else {
      hud.textContent = [parts.goal, parts.res, feedText, parts.details].filter(Boolean).join('\n');
    }
    // Planet bend transition: ease 0<->1 over ~0.8s, smoothstep ends.
    const planetTarget = planetOn ? 1 : 0;
    if (planetBend !== planetTarget) {
      const step = dt * 1.4;
      planetBend = planetTarget > planetBend
        ? Math.min(planetTarget, planetBend + step)
        : Math.max(planetTarget, planetBend - step);
    }
    planetUniform.value = planetBend * planetBend * (3 - 2 * planetBend);
    updateLod();
    renderer.render(scene, camera);
    proofFrame(now);
  }
  requestAnimationFrame(frame);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    applyConsoleOffset();
  });

}
