// 40-gfx: minimal Three.js r160 shell over the pure-logic core.
import * as THREE from 'three';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { createWorld } from './05-state.js';
import { stepEcon, contentBuildings, orderBuild, unlockExpansion, facilities, upgradeRoad, BUILD_COSTS, FACILITY_PREREQS, acceptCommission, commissionReady, buildCost, ROAD_COSTS, MAX_FARMS, MAX_HOUSES } from './20-econ.js';
import { serializeGame, applySave } from './55-save.js';
import { stepWorld } from './30-ai.js';
import { defaultSave, resolveDoll, cyclePart, cycleColor } from './35-doll.js';
import { applyPost } from './45-post.js';
import { hudText } from './60-ui.js';
import { parseHealthInput, applyHealth, isHealthActive, healthLine, HEALTH_STORAGE_KEY, HEALTH_PARAM } from './25-health.js';

// Local save storage: wrapped so a blocked localStorage never throws
// into the frame (this was the "storageGet is not defined" crash).
const SAVE_KEY = 'townplace_save';
function storageGet() { try { return localStorage.getItem(SAVE_KEY); } catch { return null; } }
function storageSet(v) { try { localStorage.setItem(SAVE_KEY, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch { return false; } }
// Health input storage (local only, same wrapper; see 25-health).
function healthGet() { try { return localStorage.getItem(HEALTH_STORAGE_KEY); } catch { return null; } }
function healthSet(v) { try { localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify(v)); return true; } catch { return false; } }

export function start(seed) {
  const { island, villagers, econ } = createWorld(seed);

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
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 6;
  controls.maxDistance = 80;
  let paused = false;
  let speed = 1;
  let selected = '';
  let selectedVi = -1;
  // First-run hints + action feedback: one transient line in the HUD.
  // say() stamps wall-clock expiry so the line shows even while paused.
  let feedback = '';
  let feedbackUntil = 0;
  function say(text) { feedback = text; feedbackUntil = performance.now() + 4000; }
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
  const consoleButtons = new Map();
  function consoleButton(key, fn) {
    let b = consoleButtons.get(key);
    if (!b) {
      b = document.createElement('button');
      b.addEventListener('click', () => { if (!frameFailed) fn(); });
      consoleButtons.set(key, b);
      consoleEl.appendChild(b);
    }
    return b;
  }
  function setButton(key, label, reason, fn) {
    const b = consoleButton(key, fn);
    const text = reason ? `${label}（${reason}）` : label;
    if (b.textContent !== text) b.textContent = text;
    if (b.disabled !== !!reason) b.disabled = !!reason;
  }
  function refreshConsole() {
    if (!consoleEl) return;
    setButton('pause', paused ? '繼續' : '暫停', '', () => { paused = !paused; });
    setButton('speed', `速度 ${speed}x`, '', () => { speed = speed === 1 ? 1.5 : speed === 1.5 ? 3 : 1; });
    setButton('order-food', '採糧', econ.outcome ? '已結算' : '', () => tryOrder('food', '採糧'));
    setButton('order-wood', '採木', econ.outcome ? '已結算' : '', () => tryOrder('wood', '採木'));
    setButton('order-build', '建造', econ.outcome ? '已結算' : '', () => tryOrder('build', '建造'));
    setButton('order-none', '無指令', econ.outcome ? '已結算' : '', () => tryOrder('none', '無指令'));
    for (const [type, label] of CONSOLE_BUILDS) setButton('build-' + type, `${label} ${buildCost(econ, type)}木`, buildReason(type), () => tryBuild(type));
    const roadLevel = econ.roadLevel || 0;
    const roadLabel = roadLevel >= ROAD_COSTS.length ? '道路升級 Lv2' : `道路升級 Lv${roadLevel}→${roadLevel + 1}（${ROAD_COSTS[roadLevel]}木${roadLevel === 1 ? '，通橋' : ''}）`;
    setButton('expand', '擴張 25木', econ.outcome ? '已結算' : !expansionsLeft() ? '已開完' : econ.wood < 25 ? '木材不足（需25）' : '', () => tryExpand());
    setButton('road', roadLabel, roadReason(), () => tryRoad());
    const foodGain = Math.min(18, Math.max(0, econ.foodCap - econ.food));
    setButton('comm-harbor', `港邊早市 15木→糧+${foodGain.toFixed(0)}`, commissionReady(econ, 'harbor'), () => tryCommission('harbor'));
    setButton('comm-workshop', `山腳木工坊 5木→紀念碑木效×1.5`, commissionReady(econ, 'workshop'), () => tryCommission('workshop'));
    // Health sync: re-applies today's stored input (synced by the iOS
    // Shortcut via ?health=). The button itself never reads Health data.
    setButton('health', isHealthActive(econ.health) ? '同步健康（今日已同步）' : '同步健康', '', () => {
      const stored = healthGet();
      const parsed = stored ? parseHealthInput(stored) : null;
      if (parsed && applyHealth(econ, parsed)) say('已同步今日健康：' + (healthLine(econ) || '無加成'));
      else say('尚未同步健康：用 iOS 捷徑開 ?health= 連結同步');
    });
    setButton('save', '存檔', '', () => { if (storageSet(serializeGame(seed, island, econ, villagers))) say('已存檔'); else { selected = '存檔失敗'; say('存檔失敗'); } });
    const savedRaw = storageGet();
    setButton('load', '讀檔', savedRaw ? '' : '無存檔', () => { try { const raw = storageGet(); if (!raw || !applySave(JSON.parse(raw), island, econ, villagers, seed)) { selected = '讀檔失敗'; say('讀檔失敗'); } else { say('已讀檔'); villagers.forEach((v, i) => { dollSaves[i] = v.doll; if (villagerMeshes[i]) rebuildVillager(i); else addVillagerMesh(i); }); } } catch { selected = '讀檔失敗'; say('讀檔失敗'); } });
    // Doll outfit: cycle the selected villager's part or color.
    if (selectedVi >= 0) {
      for (const [slot, label] of [['hair', '換髮型'], ['top', '換上衣'], ['bottom', '換下裝'], ['shoes', '換鞋']]) {
        setButton('doll-' + slot, label, '', () => { dollSaves[selectedVi] = cyclePart(dollSaves[selectedVi], slot); villagers[selectedVi].doll = dollSaves[selectedVi]; rebuildVillager(selectedVi); say(`村民 ${selectedVi + 1}：已${label}`); });
      }
      setButton('doll-color', '換顏色', '', () => { dollSaves[selectedVi] = cycleColor(dollSaves[selectedVi], 'top'); villagers[selectedVi].doll = dollSaves[selectedVi]; rebuildVillager(selectedVi); say(`村民 ${selectedVi + 1}：已換顏色`); });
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
  const paper = (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1, metalness: 0 });
  scene.background = new THREE.Color(0xfdf3e3);
  scene.fog = new THREE.Fog(0xfdf3e3, 45, 110);
  scene.add(new THREE.HemisphereLight(0xfff6e0, 0xd8c8a8, 1.0));
  const sun = new THREE.DirectionalLight(0xffe8c0, 1.4);
  sun.position.set(12, 20, 8);
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(13.5, 15, 1.2, 40),
    paper(0xa8d5a2)
  );
  ground.position.y = -0.6;
  scene.add(ground);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(14.2, 14.6, 0.35, 40),
    paper(0xf2e3c6)
  );
  rim.position.y = -1.05;
  scene.add(rim);
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(60, 40),
    paper(0xa8d8ea)
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -1.25;
  scene.add(sea);

  const treeMeshes = new Map();
  for (const t of island.trees) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6), paper(0xc9a17a));
    trunk.position.y = 0.35;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.62, 7, 5), paper(0x8fce8f));
    crown.scale.y = 0.75;
    crown.position.y = 1.15;
    const crownTop = new THREE.Mesh(new THREE.SphereGeometry(0.4, 7, 5), paper(0xb5e3b0));
    crownTop.scale.y = 0.7;
    crownTop.position.y = 1.5;
    g.add(trunk, crown, crownTop);
    g.position.set(t.x, 0, t.z);
    scene.add(g);
    treeMeshes.set(t.id, g);
  }
  const bushMeshes = new Map();
  for (const b of island.bushes) {
    if (b.farm) continue;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 5), paper(0xf4a9b8));
    m.position.set(b.x, 0.3, b.z);
    scene.add(m);
    bushMeshes.set(b.id, m);
  }
  const monumentMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1, 1.4),
    paper(0xf7ead1)
  );
  monumentMesh.position.set(island.monument.x, 0.1, island.monument.z);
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
    const m = buildBaseModel(save);
    scene.add(m);
    villagerMeshes.push(m);
  }
  function rebuildVillager(i) {
    const old = villagerMeshes[i];
    if (!old) return;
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
    h.position.set(island.center.x + Math.cos(ang) * 3.2, 0, island.center.z + Math.sin(ang) * 3.2);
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
  marketMesh.position.set(2.0, 0, 1.4);
  scene.add(marketMesh);
  const wellMesh = new THREE.Group();
  const wellRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.35, 8), paper(0x9db4c0));
  wellRing.position.y = 0.18;
  const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.35, 4), paper(0x6a8eae));
  wellRoof.rotation.y = Math.PI / 4;
  wellRoof.position.y = 0.85;
  wellMesh.add(wellRing, wellRoof);
  wellMesh.position.set(-2.0, 0, 1.2);
  scene.add(wellMesh);
  const shedMesh = new THREE.Group();
  const shedBody = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.9), paper(0xc9a17a));
  shedBody.position.y = 0.4;
  const shedRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.4, 4), paper(0x8a6d4b));
  shedRoof.rotation.y = Math.PI / 4;
  shedRoof.position.y = 1.0;
  shedMesh.add(shedBody, shedRoof);
  shedMesh.position.set(-2.0, 0, -1.6);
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
    g.position.set(island.center.x + Math.cos(ang) * 4.8, 0, island.center.z + Math.sin(ang) * 4.8);
    g.visible = false;
    scene.add(g);
    facilityMeshes[name] = g;
  });
  // Shrine (single facility): paper torii + hall + shimenawa streamers,
  // with a pale ground ring marking the coverage radius (6). Visible
  // once built, like the five-element facility meshes.
  const shrineGroup = new THREE.Group();
  const vermilion = paper(0xd94f3d);
  const pillarGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.1, 6);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, vermilion);
    pillar.position.set(side * 0.55, 0.55, 0.75);
    shrineGroup.add(pillar);
  }
  const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.14), paper(0x8a2f26));
  lintelTop.position.set(0, 1.15, 0.75);
  shrineGroup.add(lintelTop);
  const lintel2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.12), vermilion);
  lintel2.position.set(0, 0.92, 0.75);
  shrineGroup.add(lintel2);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.8), paper(0xc9a17a));
  hall.position.set(0, 0.3, -0.1);
  shrineGroup.add(hall);
  const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.45, 4), paper(0x5d6d7e));
  hallRoof.rotation.y = Math.PI / 4;
  hallRoof.position.set(0, 0.82, -0.1);
  shrineGroup.add(hallRoof);
  for (let i = 0; i < 3; i++) {
    const shide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.02), paper(0xffffff));
    shide.position.set(-0.3 + i * 0.3, 0.78, 0.75);
    shide.rotation.z = (i - 1) * 0.2;
    shrineGroup.add(shide);
  }
  shrineGroup.position.set(island.shrine.x, 0, island.shrine.z);
  shrineGroup.visible = false;
  scene.add(shrineGroup);
  const shrineRing = new THREE.Mesh(new THREE.RingGeometry(5.7, 6, 40), new THREE.MeshBasicMaterial({ color: 0xf2e3c6, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  shrineRing.rotation.x = -Math.PI / 2;
  shrineRing.position.set(island.shrine.x, 0.04, island.shrine.z);
  shrineRing.visible = false;
  scene.add(shrineRing);
  const farmPlots = island.bushes.filter((x) => x.farm);
  const SEASON_TINTS = { spring: [0.96, 1.0, 0.92], summer: [1.0, 1.0, 0.9], autumn: [1.0, 0.9, 0.78], winter: [0.9, 0.95, 1.05] };
  const farmMeshes = new Map();
  for (const b of island.bushes.filter((x) => x.farm)) {
    const g = new THREE.Group();
    const soil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 1.6), paper(0x9a6b43));
    soil.position.y = 0.06;
    g.add(soil);
    for (let i = 0; i < 4; i++) {
      const crop = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 5), paper(0x7fb069));
      crop.position.set((i % 2 - 0.5) * 0.7, 0.3, (Math.floor(i / 2) - 0.5) * 0.7);
      g.add(crop);
    }
    g.position.set(b.x, 0, b.z);
    g.visible = false;
    scene.add(g);
    farmMeshes.set(b.id, g);
  }
  // River: paper ribbon segments across the south; bridge at road Lv2.
  for (let i = 0; i + 1 < island.river.length; i++) {
    const a = island.river[i], b = island.river[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 1.1), paper(0x7fc8e8));
    seg.position.set((a.x + b.x) / 2, 0.03, (a.z + b.z) / 2);
    seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    scene.add(seg);
  }
  const bridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 2.2), paper(0xb08954));
  bridgeMesh.position.set(0, 0.1, 7.2);
  bridgeMesh.visible = false;
  scene.add(bridgeMesh);
  const plazaMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.06, 24), paper(0xe8dcc3));
  plazaMesh.position.set(island.center.x, 0.03, island.center.z);
  plazaMesh.visible = false;
  scene.add(plazaMesh);
  const roadMeshes = [];
  const mkRoad = (x, z, len, rot) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, len), paper(0xd8c9a3));
    r.position.set(x, 0.025, z);
    r.rotation.y = rot;
    r.visible = false;
    scene.add(r);
    roadMeshes.push(r);
  };
  mkRoad(0, -1.25, 2.5, 0); // centre -> monument (level 1)
  mkRoad(4.5, 0, 9, Math.PI / 2); // east arm (level 2)
  mkRoad(-4.5, 0, 9, Math.PI / 2); // west arm (level 2)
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

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    selected = '';
    selectedVi = -1;
    for (const h of hits) {
      const vi = villagerMeshes.findIndex((g) => { let o = h.object; while (o) { if (o === g) return true; o = o.parent; } return false; });
      if (vi >= 0) { selectedVi = vi; selected = `村民 ${vi + 1}：${villagers[vi].state ?? '工作中'}`; break; }
      if (h.object === monumentMesh) { selected = `紀念碑：${econ.monument}/100`; break; }
      let buildingHit = false;
      for (const [g, text] of buildingMeshes) if (g.visible && g.children.includes(h.object)) { selected = text; buildingHit = true; break; }
      if (buildingHit) break;
      let matched = false;
      for (const t of island.trees) if (treeMeshes.get(t.id) === h.object || treeMeshes.get(t.id).children.includes(h.object)) { selected = t.farBank && t.locked ? '樹：對岸樹林，需道路 Lv2 通橋才可砍' : `樹：木材 ${t.alive ? t.wood : 0}`; matched = true; break; }
      if (matched) break;
      for (const b of island.bushes) if (!b.farm && bushMeshes.get(b.id) === h.object) { selected = `灌木：食物 ${b.food}`; matched = true; break; }
      if (matched) break;
    }
  });

  const hud = document.getElementById('hud');
  let last = performance.now();
  let frameFailed = false;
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
    controls.update();
    // Ticket A visual feedback: felled trees topple and sink, harvested
    // bushes shrink; R snaps visuals back to the current world state.
    for (const t of island.trees) {
      const g = treeMeshes.get(t.id);
      const target = t.alive ? 0 : 1;
      g.userData.fall = THREE.MathUtils.lerp(g.userData.fall ?? 0, target, Math.min(1, dt * 3));
      g.rotation.z = g.userData.fall * 1.35;
      g.position.y = -g.userData.fall * 0.5;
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
    // Ticket B display: season tints ground/sea/sky, weather dims the sun.
    const seasonTints = [
      { ground: 0xa8d5a2, sea: 0xa8d8ea, sky: 0xfdf3e3 },
      { ground: 0x9fd08a, sea: 0x8fd0e8, sky: 0xeaf7ff },
      { ground: 0xd9b380, sea: 0xa8c8d8, sky: 0xffeeda },
      { ground: 0xe8eef2, sea: 0xb8d4e4, sky: 0xf2f6fa },
    ];
    const tint = seasonTints[econ.season] ?? seasonTints[0];
    ground.material.color.lerp(new THREE.Color(tint.ground), Math.min(1, dt * 0.5));
    sea.material.color.lerp(new THREE.Color(tint.sea), Math.min(1, dt * 0.5));
    scene.background.lerp(new THREE.Color(tint.sky), Math.min(1, dt * 0.5));
    sun.intensity = econ.weather === 1 ? 1.0 : econ.weather === 2 ? 1.2 : 1.4;
    houseMeshes.forEach((hm, i) => { hm.visible = i < (econ.houses ?? 1); });
    bridgeMesh.visible = (econ.roadLevel || 0) >= 2;
    const buildings = contentBuildings(econ);
    marketMesh.visible = buildings.market;
    wellMesh.visible = buildings.well;
    shedMesh.visible = buildings.shed;
    const fac = facilities(econ);
    for (const [name, g] of Object.entries(facilityMeshes)) g.visible = !!fac[name];
    shrineGroup.visible = shrineRing.visible = !!fac.shrine;
    for (const b of farmPlots) {
      const g = farmMeshes.get(b.id);
      g.visible = !b.locked;
      const s = b.food > 0 ? 1 : 0.6;
      g.scale.set(s, s, s);
    }
    plazaMesh.visible = (econ.roadLevel || 0) >= 1;
    roadMeshes.forEach((r, i) => { r.visible = (econ.roadLevel || 0) >= (i === 0 ? 1 : 2); });
    const h = 0.2 + (econ.monument / 100) * 3.2;
    monumentMesh.scale.y = h;
    monumentMesh.position.y = h / 2;
    while (villagerMeshes.length < villagers.length) addVillagerMesh(villagerMeshes.length);
    villagers.forEach((v, i) => {
      const m = villagerMeshes[i];
      m.position.set(v.x, 0, v.z);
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
    consoleTimer -= dt;
    if (consoleTimer <= 0) { consoleTimer = 0.25; refreshConsole(); }
    hud.textContent = hudText(seed, econ, { feedback: now >= feedbackUntil ? '' : feedback }) + (paused ? '\n已暫停（空白鍵繼續）' : '') + (selected ? '\n' + selected : '');
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

}
