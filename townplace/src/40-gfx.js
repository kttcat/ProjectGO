// 40-gfx: minimal Three.js r160 shell over the pure-logic core.
import * as THREE from 'three';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';
import { createWorld } from './05-state.js';
import { mulberry32, WorldSeedManager, combineSeed, hashString } from './00-util.js';
import { createIsland } from './10-island.js';
import { createEcon } from './20-econ.js';
import { createVillagers } from './30-ai.js';
import { SHRINE_ISLAND_CARD, createRegionIsland, regionSeedFor, initVisit, claimShrineReward, shrineReward, mikoLine, SHRINE_REWARD_KEY } from './15-region.js';
import { stepEcon, contentBuildings, facilities, MAX_HOUSES, hasBridge } from './20-econ.js';
import { SAVE_KEY, SHRINE_SAVE_KEY, storageGet, healthGet, healthSet } from './55-save.js';
import { setupProof } from './42-proof.js';
import { buildBuildings, weldPosColor } from './41-buildings.js';
import { mergeGeos as mergeParts, foamRing } from './51-geo.js';
import { createDoves } from './43-doves.js';
import { createWfcDecor } from './44-wfc.js';
import { createReefCloud } from './46-reef-cloud.js';
import { createBridgeTraffic } from './47-bridge-traffic.js';
import { createNight } from './48-night.js';
import { createClimate, createHabitat, LAKE, lakeRadiusAt } from './49-habitat.js';
import { createHydro } from './52-hydro.js';
import { createMangrove } from './53-mangrove.js';
import { createLandforms, geomorphH } from './54-landforms.js';
import { createValley } from './63-valley.js';
import { createFish } from './56-fish.js';
import { createHumangeo } from './57-humangeo.js';
import { createSky } from './58-sky.js';
import { createWind } from './59-wind.js';
import { createDiamond, inDiamondClearing } from './62-diamond.js';
import { stepWorld } from './30-ai.js';
import { defaultSave, resolveDoll } from './35-doll.js';
import { applyPost, createDynamicResolution } from './45-post.js';
import { sharedMaterial } from './80-shared-materials.js';
import { PBR, SUN_SHADOW, GLOW, LIGHT, GRADE_GLSL, pbrMaterial, patchFlatNormal, patchLeaves, waterSurface, createSkyLight, hdrType, setupSunShadow, markShadows } from './77-pbr-look.js';
import { FINISH, CORNER_HEAD, CORNER_HALF, CORNER_FULL, aimCorners, corners, pace, patchGrain, setupGrain, stats as finishStats } from './77-finish.js';
import { hudParts, setupConsole, createFeedback } from './60-ui.js';
import { setupHotkeys } from './50-input.js';
import { setupEventBanner } from './65-event-banner.js';
import { markMilestone, markFunnel, noteFrame, setDiagProviders } from './66-diag.js';
import { parseHealthInput, applyHealth, healthLine, HEALTH_PARAM } from './25-health.js';

export function start(seedInput, regionId = 'main') {
  // Unified seed (00-util): numeric seed root = the number itself
  // (legacy streams/saves bit-identical); string seed (?seed=元朗)
  // hashes to a root and keeps its label for sharing/saves. Every
  // downstream use keeps reading the numeric `seed`. Econ LCG does
  // not follow the world seed (balance unchanged, uyu's call).
  const seedMgr = new WorldSeedManager(seedInput);
  const seed = seedMgr.root;
  const seedLabel = seedMgr.label;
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
  markFunnel('spawn'); // diagnostics funnel: first entry only (66-diag)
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

  // P1: arm the guaranteed first event for real player sessions only
  // (a loaded save already past 50s stays unarmed via the crossing
  // check in stepEcon; headless balance never arms it).
  if (!isIsland && econ.time < 50 && !econ.firstEventDone) econ.firstEventArmed = true;
  // Seasonal event banner + villager reaction (65-event-banner).
  const eventBanner = setupEventBanner(econ);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  applyPost(renderer);
  renderer.setSize(innerWidth, innerHeight);
  // Dynamic resolution + DOF eco (45-post): tier changes resize the
  // drawing buffer, so DOF targets and the console offset follow.
  const dynRes = createDynamicResolution(renderer, {
    onChange: (st) => { if (dof) { dof.setEco(st.dofEco); dof.resize(); } applyConsoleOffset(); },
  });
  document.body.appendChild(renderer.domElement);
  // Diagnostics providers (66-diag): live quality + renderer counters.
  setDiagProviders({
    quality: () => `dynres tier${dynRes.stats.tier} pr${dynRes.stats.pixelRatio}${dynRes.stats.dofEco ? ' dof-eco' : ''}${dynRes.stats.on ? '' : ' fixed'}`,
    render: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5d6);
  // Big island (2026-12-18 habitat ticket): visual island x1.35
  // (topR 13.5->18.2, baseR 15->20.25) + E/W coastal range in
  // heightAt; gameplay grid, generation and saves untouched (plots
  // stay r<=11, island rebuilds from seed). Default camera pulls
  // back x1.35 (dist 34.1->46.0) and LOD thresholds scale with it
  // (42/36 -> 57/49, see updateLod) so the opening frame is not the
  // low-segment version again. Main island only — the shrine island
  // keeps its size/camera. Rollback: ?nobigisland=1 (range, camera
  // and LOD all revert; habitat scatter adapts to the smaller ring).
  const urlParams = new URLSearchParams(location.search);
  const BIG_ISLAND = !isIsland && urlParams.get('nobigisland') !== '1';
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
  if (BIG_ISLAND) camera.position.set(0, 35.1, 29.7);
  else camera.position.set(0, 26, 22);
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

  // Proof cameras: config + sampling in 42-proof (split cut 1).
  const { proof, proofFrame } = setupProof({ camera, controls, renderer, island });
  if (proof) paused = true;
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
  const feedbackBox = createFeedback();
  function say(text, opts) { feedbackBox.say(text, performance.now(), opts); }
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
  // Drawer + hotkeys live in 60-ui/50-input (split cut 2); ctx is the
  // only bridge back into this closure. doll()/veg() defer to call
  // time because those maps are built further down.
  const uiCtx = {
    econ, island, villagers, isIsland, seed, seedLabel, effectiveSeed, regionId, saveKey, proof, renderer, say, togglePlanet,
    get paused() { return paused; }, set paused(v) { paused = v; },
    get speed() { return speed; }, set speed(v) { speed = v; },
    get selected() { return selected; }, set selected(v) { selected = v; },
    get selectedVi() { return selectedVi; },
    get planetOn() { return planetOn; },
    get frameFailed() { return frameFailed; },
    doll: () => ({ dollSaves, villagerMeshes, rebuildVillager, addVillagerMesh }),
    veg: () => ({ treeMeshes, bushMeshes }),
  };
  const { refreshConsole, actions } = setupConsole(uiCtx);
  setupHotkeys(uiCtx, actions);
  let consoleTimer = 0;

  // Paper-sculpture art direction (Townplace transition layer): flat
  // shading, soft pastels, warm light, layered paper forms. Art only —
  // logic and acceptance untouched.
  // T2 Toon 3-step: 3px gradient map, nearest sampling
  // (r160: LuminanceFormat removed, use RedFormat for grayscale).
  // Tinted ramp (soft, 2026-12-18): low step cool blue-grey, mid near
  // neutral, high warm white, so shadow faces shift hue instead of
  // only darkening (warm-sun/cool-shadow strengthened in the ramp
  // itself, not only in the lights). Byte values are raw multipliers
  // (DataTexture is unconverted); Rec.709 luminance matches the old
  // grayscale steps: low (77,94,138) lum 0.367 vs 95/255=0.373, mid
  // (171,176,184) lum 0.688 vs 175/255=0.686, high (255,252,242)
  // lum 0.981 (a tinted step cannot reach 1.0 without clipping a
  // channel, so lit faces sit ~2% under the old white step).
  // r160 toon shader reads gradientMap.r only; applyPlanetBend below
  // patches it to .rgb. Rollback: ?noramp=1 restores grayscale.
  const noRamp = new URLSearchParams(location.search).get('noramp') === '1';
  const toonMap = noRamp
    ? new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat)
    : new THREE.DataTexture(new Uint8Array([
        77, 94, 138, 255, 171, 176, 184, 255, 255, 252, 242, 255,
      ]), 3, 1, THREE.RGBAFormat);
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
      if (material.isMeshStandardMaterial) { patchFlatNormal(shader); patchLeaves(shader); }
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
      patchGrain(THREE, material, shader);
      // Tinted ramp: only toon materials have the gradientMap line;
      // basic materials patched for the bend simply do not match.
      if (!noRamp && shader.fragmentShader.includes('gradientMap')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'return vec3( texture2D( gradientMap, coord ).r );',
          'return texture2D( gradientMap, coord ).rgb;');
      }
    };
    material.customProgramCacheKey = () => (noRamp ? 'planet-bend' : 'planet-bend-ramp');
    return material;
  }
  const paper = (color) => {
    if (PBR) return applyPlanetBend(pbrMaterial(THREE, color)); // 77-pbr-look; ?pbr=0 = toon below
    const m = new THREE.MeshToonMaterial({ color, gradientMap: toonMap });
    // MeshToonMaterial has no flatShading constructor property in
    // r160 (setValues warns and drops it, shading stayed smooth);
    // assign after construction so FLAT_SHADED actually compiles.
    m.flatShading = true;
    return applyPlanetBend(m);
  };
  // BufferGeometry prune: every material here is flatShading toon
  // (normals derived from screen-space derivatives in-shader) or
  // unlit basic, and none samples a map — so the normal and uv
  // attributes primitives carry are never read. Measured on main
  // #222 they were 178,356 + 52,376 of 559,364 geometry bytes
  // (41%). Delete before first render so they never upload.
  // Rollback: ?keepattrs=1.
  const keepAttrs = new URLSearchParams(location.search).get('keepattrs') === '1';
  function pruneGeometryAttributes(root) {
    if (keepAttrs) return;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (!mats.every((m) => m && (m.flatShading || m.isMeshBasicMaterial) && !m.map)) return;
      o.geometry.deleteAttribute('normal');
      o.geometry.deleteAttribute('uv');
    });
  }
  // 60-30-10 palette (stylization queue, final item). Roles by screen
  // area at the overview viewpoint, measured by screenshot pixels:
  //   60 dominant cool sea + warm-cream sky/fog (calm ground plane)
  //   30 island green + cream walls/rim (the lived-in middle)
  //   10 warm accents: roofs, torii, stalls, blossom (focal pops)
  // Warm sun / cool shadow stays: hemisphere sky 0xfff4dc over ground
  // 0x6f859c, sun 0xffe8c0. Season tints below shift within these roles,
  // never across them.
  const PALETTE = {
    sky: 0xfdf3e3, fog: 0xfdf3e3, sea: 0x6fc7d9, ripple: 0x54b3cc,
    ground: 0x7fc95e, groundIsland: 0x93d973, rim: 0xf7e7bd,
    wall: 0xf7ead1, roof: 0xf28482, accent: 0xef476f, wood: 0xc9a17a,
  };
  scene.background = new THREE.Color(PALETTE.sky);
  // Vegetation materials registered for the season transition (below):
  // { mat, role } — role keys into SEASON_PALETTES. Registration only;
  // colours are driven by applySeason(p), never edited per-mesh.
  const seasonVegMats = [];
  scene.fog = new THREE.Fog(PALETTE.fog, 45, 180);
  const hemi = new THREE.HemisphereLight(0xfff4dc, 0x6f859c, 1.05 * LIGHT.hemi);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe8c0, 1.4 * LIGHT.sun);
  sun.position.set(12, 20, 8);
  scene.add(sun);
  setupGrain(THREE, renderer);
  const skyLight = PBR ? createSkyLight(THREE, renderer, scene) : null;
  const sunShadow = SUN_SHADOW ? setupSunShadow(THREE, renderer, sun, BIG_ISLAND ? 27 : 19, { small: Math.min(innerWidth, innerHeight) < 600 }) : null;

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
  const TERRAIN = BIG_ISLAND
    ? { topR: 18.2, baseR: 20.25, topY: 0, depth: 1.2, seaY: -1.25 }
    : { topR: 13.5, baseR: 15, topY: 0, depth: 1.2, seaY: -1.25 };
  // Habitat layer flags (49-habitat), main island only like doves /
  // sea stacks. Each piece rolls back independently.
  const habitatFlags = {
    climate: !isIsland && urlParams.get('noclimate') !== '1',
    coastal: !isIsland && urlParams.get('nocoastal') !== '1',
    seabirds: !isIsland && urlParams.get('noseabirds') !== '1',
    lake: BIG_ISLAND && urlParams.get('nolake') !== '1',
    // Diamond Hill concept landmark (62-diamond); flag rides here
    // so habitat scatter exclusion lifts with the rollback.
    diamond: BIG_ISLAND && urlParams.get('nodiamond') !== '1',
  };
  const LIFT = { shadow: 0.015, road: 0.025, plaza: 0.03, river: 0.03, ring: 0.04, approach: 0.055 };
  // Landscape layer flags (52-hydro .. 57-humangeo, 2026-12-18 big
  // ticket). Coordinates are authored for the big island, so the
  // whole layer follows BIG_ISLAND (?nobigisland=1 removes it with
  // the size revert); each piece also rolls back independently.
  const landFlags = {
    hydro: BIG_ISLAND && urlParams.get('nohydro') !== '1',
    mangrove: BIG_ISLAND && urlParams.get('nomangrove') !== '1',
    arches: BIG_ISLAND && urlParams.get('noarches') !== '1',
    tombolo: BIG_ISLAND && urlParams.get('notombolo') !== '1',
    sandspit: BIG_ISLAND && urlParams.get('nosandspit') !== '1',
    platform: BIG_ISLAND && urlParams.get('noplatform') !== '1',
    waterfall: BIG_ISLAND && urlParams.get('nowaterfall') !== '1',
    mist: BIG_ISLAND && urlParams.get('nomist') !== '1',
    valley: BIG_ISLAND && urlParams.get('novalley') !== '1',
    leading: BIG_ISLAND && urlParams.get('noleading') !== '1',
    fish: BIG_ISLAND && urlParams.get('nofish') !== '1',
    humangeo: BIG_ISLAND && urlParams.get('nohumangeo') !== '1',
  };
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
  const UND = { amp: 0.18, wave: 9, innerR: 6, innerFade: 8.5, outerFade: BIG_ISLAND ? 15.5 : 11.5 };
  const noUndulation = new URLSearchParams(location.search).get('noundulation') === '1';
  // Hoisted (external review 2026-12-18): undulation() runs per
  // heightAt call; parsing location.search inside it was pure waste.
  const ridgedOn = new URLSearchParams(location.search).get('ridged') === '1';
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
    if (ridgedOn) {
      const r1 = 1 - Math.abs(Math.sin(k * (x * 0.8 + z * 0.6) + 1.3));
      const r2 = 1 - Math.abs(Math.sin(k * 1.7 * (x * -0.45 + z * 0.89) + 4.1));
      return UND.amp * env * Math.pow(0.65 * r1 + 0.35 * r2, 2);
    }
    const w1 = 0.5 + 0.5 * Math.sin(k * (x * 0.8 + z * 0.6) + 1.3);
    const w2 = 0.5 + 0.5 * Math.sin(k * 1.7 * (x * -0.45 + z * 0.89) + 4.1);
    return UND.amp * env * (0.65 * w1 + 0.35 * w2);
  }
  // Radial falloff prototype (2026-12-18): smoothstep profile
  // (derivative 0 at rim and waterline, reaches seaY exactly, no
  // 0.05 step) + angular shoreline warp so the coast is not a
  // perfect circle. Top (r<=topR-0.6) untouched: gameplay landings
  // unchanged. Rollback: ?nofalloff=1 (linear profile, round coast).
  const noFalloff = new URLSearchParams(location.search).get('nofalloff') === '1';
  const shoreWarp = (x, z) => {
    const th = Math.atan2(z, x);
    const lobe = (c, a) => a * Math.pow(Math.max(0, Math.cos(th - c)), 6);
    return 0.34 * Math.sin(3 * th + 1.7) + 0.2 * Math.sin(5 * th + 0.4) + 0.11 * Math.sin(8 * th + 2.9)
      + lobe(0.7, 0.85) + lobe(3.6, 0.6); // headlands SE + NW
  };
  // Coastal range (big-island prototype): radial band near the rim
  // x angular envelope, E/W flanks only — south stays low (default
  // camera looks from the south; a south range would wall off the
  // village) and north stays open (bay + Shenzhen Bay Bridge).
  // Design decision, reversible. In heightAt same-source, so
  // landings/shadows/habitat scatter sit on the ridge for free;
  // band starts at r=topR-3.6=14.6, beyond the gameplay square
  // (|x|,|z| <= 11), so plots never move. Max ~4.3. ?norange=1.
  const noRange = urlParams.get('norange') === '1';
  // The river leaves through a gap in the range. Its two ends run on in a
  // straight line to the waterline; the old 4.2 m was measured on the small
  // island, so on the big one the river stopped dead in the grass.
  const RIVER_ENDS = (() => {
    const r = island.river;
    if (!BIG_ISLAND || !Array.isArray(r) || r.length < 2) return [];
    return [[r[0], r[1]], [r[r.length - 1], r[r.length - 2]]].map(([a, b]) => {
      const l = Math.hypot(a.x - b.x, a.z - b.z), dx = (a.x - b.x) / l, dz = (a.z - b.z) / l;
      const along = a.x * dx + a.z * dz, out = TERRAIN.baseR + 1.1;
      return { x: a.x, z: a.z, dx, dz, run: -along + Math.sqrt(along * along - a.x * a.x - a.z * a.z + out * out) };
    });
  })();
  function riverMouth(x, z) {
    let open = 1;
    for (const e of RIVER_ENDS) {
      const s = (x - e.x) * e.dx + (z - e.z) * e.dz;
      if (s < -3) continue;
      open = Math.min(open, smooth01((Math.abs((x - e.x) * e.dz - (z - e.z) * e.dx) - 1.1) / 2.6));
    }
    return open;
  }
  function rangeH(x, z) {
    if (!BIG_ISLAND || noRange) return 0;
    const r = Math.hypot(x, z), th = Math.atan2(z, x);
    const band = smooth01((r - (TERRAIN.topR - 3.6)) / 2.0)
      * (1 - smooth01((r - (TERRAIN.topR - 0.2)) / 1.4));
    if (band <= 0) return 0;
    const gap = riverMouth(x, z);
    if (gap <= 0) return 0;
    const flank = Math.pow(Math.abs(Math.cos(th)), 1.6) * gap;
    const jag = 0.72 + 0.28 * Math.sin(th * 9 + 1.3) * Math.sin(th * 23 + 4.0);
    return 4.8 * band * flank * jag;
  }
  // Inland lake bowl (49-habitat LAKE spec): smooth depression so
  // the water disc sits in terrain, not on it. Same-source through
  // heightAt; gameplay positions unchanged, corner plots near the
  // NW shore sit a little lower. ?nolake=1 removes bowl + meshes.
  function lakeH(x, z) {
    if (!habitatFlags.lake) return 0;
    const dx = x - LAKE.x, dz = z - LAKE.z;
    const d = Math.hypot(dx, dz) / lakeRadiusAt(Math.atan2(dz, dx));
    if (d >= 1.25) return 0;
    return -0.38 * smooth01((1.25 - d) / 0.55);
  }
  function heightAtBase(x, z) {
    const r = Math.hypot(x, z);
    if (noFalloff) {
      if (r <= TERRAIN.topR) return TERRAIN.topY + undulation(x, z) + rangeH(x, z) + lakeH(x, z);
      if (r >= TERRAIN.baseR) return TERRAIN.seaY;
      const t = (r - TERRAIN.topR) / (TERRAIN.baseR - TERRAIN.topR);
      return TERRAIN.topY + t * (-TERRAIN.depth - TERRAIN.topY) + rangeH(x, z) * (1 - t);
    }
    const re = r - shoreWarp(x, z) * smooth01((r - (TERRAIN.topR - 2.5)) / 2.5);
    if (re <= TERRAIN.topR) return TERRAIN.topY + undulation(x, z) + rangeH(x, z) + lakeH(x, z);
    if (re >= TERRAIN.baseR) return TERRAIN.seaY;
    const t = (re - TERRAIN.topR) / (TERRAIN.baseR - TERRAIN.topR);
    return TERRAIN.topY + (TERRAIN.seaY - TERRAIN.topY) * smooth01(t) + rangeH(x, z) * (1 - t);
  }
  // Tombolo/sandspit/platform ridge fields (54-landforms) join the
  // same heightAt source: terrain patch, landings and scatter agree
  // offshore too. Rollback flags remove them from height and mesh
  // together.
  function heightAt(x, z) {
    const y = heightAtBase(x, z);
    if (!landFlags.tombolo && !landFlags.sandspit && !landFlags.platform) return y;
    const g = geomorphH(x, z, landFlags);
    return g > y ? g : y;
  }
  const groundY = (x, z, lift = 0) => heightAt(x, z) + lift;
  const water = (mat, opts) => waterSurface(THREE, mat, { time: seaTime, ...opts }); // lake, streams, pools
  // Microclimate field (49-habitat): generation-time bake for ground
  // tint below + habitat scatter. Always built (scatter needs c.h
  // even under ?noclimate=1); tint/scatter zoning gate on the flag.
  const climateField = createClimate({ heightAt, topR: TERRAIN.topR });
  // Shared wind field + dapple/glitter (59-wind, 2026-12-18):
  // one scrolling gust map drives grass/miscanthus/crown bend,
  // wind trails and (CPU mirror) trail advection; shelter baked
  // per instance from heightAt. Main island only. Rollbacks:
  // ?nowind=1 (field+trails+consumers off), ?nodapple=1.
  const wind = (!isIsland && urlParams.get('nowind') !== '1')
    ? createWind({ rand: seedMgr.stream('wind'), heightAt, seaY: TERRAIN.seaY,
        baseR: TERRAIN.baseR, planetUniform, applyPlanetBend,
        dappleOn: urlParams.get('nodapple') !== '1' })
    : null;
  if (wind) scene.add(wind.group);

  // Skirt ring displaced by heightAt itself (falloff prototype):
  // the old linear cone could not follow the smooth warped profile.
  const skirtGeo = new THREE.RingGeometry(TERRAIN.topR - 0.7, TERRAIN.baseR + 0.9, BIG_ISLAND ? 128 : 96, BIG_ISLAND ? 10 : 7);
  skirtGeo.rotateX(-Math.PI / 2);
  {
    const sp = skirtGeo.attributes.position, scol2 = [];
    const gCol = new THREE.Color(isIsland ? PALETTE.groundIsland : PALETTE.ground);
    const sCol = new THREE.Color(0xf2e3c6);
    // Range height bands + intertidal zonation (coastal prototype):
    // dry grass -> rock -> pale peak up the ridge; splash-zone
    // barnacle rock / wet algae / subtidal algae / sand down the
    // shore. Absolute colours (skirt material is white vertexColour).
    const dryCol = new THREE.Color(0xa9b96a), rockCol = new THREE.Color(0x8a8d84);
    const peakCol = new THREE.Color(0xb9bcb2), splashCol = new THREE.Color(0x8a7a5c);
    const algaeCol = new THREE.Color(0x4a5d43), subtidalCol = new THREE.Color(0x6d7a52);
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i), z = sp.getZ(i);
      const y = heightAt(x, z);
      // Under the top disc the skirt steps down a little further: both follow
      // heightAt with different triangles and used to poke through each other.
      sp.setY(i, y - 0.02 - 0.22 * smooth01((TERRAIN.topR - 0.1 - Math.hypot(x, z)) / 0.3));
      let c;
      if (y > 0.5) {
        c = gCol.clone().lerp(dryCol, smooth01((y - 0.5) / 1.0))
          .lerp(rockCol, smooth01((y - 1.4) / 1.2));
        if (y > 2.9) c.lerp(peakCol, smooth01((y - 2.9) / 1.0));
      } else if (habitatFlags.coastal && y < 0.45) {
        c = splashCol.clone()
          .lerp(algaeCol, smooth01((0.12 - y) / 0.3))
          .lerp(subtidalCol, smooth01((-0.18 - y) / 0.37))
          .lerp(sCol, smooth01((-0.75 - y) / 0.45));
      } else {
        c = gCol.clone().lerp(sCol, smooth01((-y - 0.75) / 0.45)); // green holds longer down the slope
      }
      scol2.push(c.r, c.g, c.b);
    }
    skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(scol2, 3));
  }
  const skirtMat = paper(0xffffff); skirtMat.vertexColors = true;
  scene.add(new THREE.Mesh(skirtGeo, skirtMat));
  // Island top surface: ring-segmented disc displaced by heightAt
  // itself (same source as every landing point). flatShading derives
  // facet normals in-shader, so the rises read as paper facets.
  // Planet bend is in paper(), so the disc bends with the dome.
  const topGeo = new THREE.RingGeometry(0.01, TERRAIN.topR, BIG_ISLAND ? 96 : 72, BIG_ISLAND ? 40 : 28); // segment density kept on the bigger disc
  topGeo.rotateX(-Math.PI / 2);
  // Ground vertex colour = noise patches (fBm, ?nonoise=1 rollback)
  // multiplied by slope/height sand blending toward the shore band
  // (?noshore=1 rollback, season-aware: sand fades out in winter so
  // snow is not dyed yellow). One colour attribute, heightAt and
  // collision untouched.
  const noNoise = new URLSearchParams(location.search).get('nonoise') === '1';
  const noShore = new URLSearchParams(location.search).get('noshore') === '1';
  const hash2 = (ix, iz) => {
    let h = (ix * 374761393 + iz * 668265263 + effectiveSeed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const valueNoise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };
  const fbm = (x, z) => 0.55 * valueNoise(x, z)
    + 0.30 * valueNoise(x * 2.1 + 13.7, z * 2.1 + 7.3)
    + 0.15 * valueNoise(x * 4.3 + 31.1, z * 4.3 + 17.9);
  const sandAmt = new Float32Array(topGeo.attributes.position.count);
  const noiseCol = new Float32Array(topGeo.attributes.position.count * 3);
  const sandCol = new Float32Array(topGeo.attributes.position.count * 3);
  {
    const pos = topGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, heightAt(x, z));
      const r = Math.hypot(x, z);
      const sandStart = TERRAIN.topR - 2.1; // 11.4 on the old island
      const t = Math.min(1, Math.max(0, (r - sandStart) / (TERRAIN.topR - sandStart))); // sand blend starts later (fix: tan apron too wide)
      sandAmt[i] = noShore ? 0 : t * t * (3 - 2 * t) * 0.55;
      const n = noNoise ? 0.5 : fbm(x * 0.28, z * 0.28);
      const m = 0.85 + 0.17 * n;
      // Microclimate + range tint as a multiplier over the palette
      // ground colour (season/night roles keep driving the base):
      // dry leeward gold, lush windward deep green, rock/peak grey
      // up the ridge. Fades in outside the village core (r>8).
      let tr = 1, tg = 1, tb = 1;
      if (habitatFlags.climate) {
        const c = climateField.climate(x, z);
        const dryK = smooth01((0.45 - c.moisture) / 0.45);
        const lushK = smooth01((c.moisture - 0.58) / 0.42);
        tr *= 1 + 0.10 * dryK - 0.34 * lushK;
        tg *= 1 - 0.02 * dryK - 0.08 * lushK;
        tb *= 1 - 0.38 * dryK - 0.36 * lushK;
        const hh = pos.getY(i);
        if (hh > 0.5) {
          const rk = smooth01((hh - 0.5) / 1.6);
          tr += (0.72 - tr) * rk; tg += (0.74 - tg) * rk; tb += (0.76 - tb) * rk;
          if (hh > 2.9) {
            const pk = smooth01((hh - 2.9) / 1.0);
            tr += (0.95 - tr) * pk; tg += (0.97 - tg) * pk; tb += (1.0 - tb) * pk;
          }
        }
        const fadeK = smooth01((r - 8) / 3);
        tr = 1 + (tr - 1) * fadeK; tg = 1 + (tg - 1) * fadeK; tb = 1 + (tb - 1) * fadeK;
      }
      noiseCol[i * 3] = Math.min(1, m * (1 + 0.05 * (n - 0.5)) * tr);
      noiseCol[i * 3 + 1] = Math.min(1, m * tg);
      noiseCol[i * 3 + 2] = Math.min(1, m * (1 - 0.07 * (n - 0.5)) * tb);
    }
    // No computeVertexNormals: flatShading derives facet normals.
  }
  topGeo.setAttribute('color', new THREE.BufferAttribute(sandCol, 3));
  function updateSandColors(k) {
    for (let i = 0; i < sandAmt.length; i++) {
      const a = sandAmt[i] * k;
      sandCol[i * 3] = noiseCol[i * 3] * (1 + 0.45 * a);
      sandCol[i * 3 + 1] = noiseCol[i * 3 + 1] * (1 + 0.22 * a);
      sandCol[i * 3 + 2] = noiseCol[i * 3 + 2] * (1 - 0.38 * a);
    }
    topGeo.attributes.color.needsUpdate = true;
  }
  updateSandColors(1);
  const groundTopMat = paper(isIsland ? PALETTE.groundIsland : PALETTE.ground);
  groundTopMat.vertexColors = true; sharedMaterial(groundTopMat, 'grass');
  const groundTop = new THREE.Mesh(topGeo, groundTopMat);
  const waveTimePin = (() => { const v = new URLSearchParams(location.search).get('wavetime'); return v === null ? null : parseFloat(v); })();
  scene.add(groundTop);
  const seaTime = { value: 0 };
  // Shore band (uyu 2026-12-18 岸邊優化): the old cream rim cylinder
  // sat inside the green skirt slope and was invisible — grass ran
  // straight into the sea with a hard waterline. Replace it with a
  // wet-sand ring that follows the slope (same heightAt source, lifted
  // 0.02 to avoid z-fight), vertex-coloured dry sand at the top edge
  // darkening to wet mudflat at the waterline, plus a thin foam ring
  // just offshore. Paper() materials, so planet bend applies and the
  // shore hugs the dome. Rollback: ?noshore=1 restores the bare slope.
  if (new URLSearchParams(location.search).get('noshore') !== '1') {
    const shoreGeo = new THREE.RingGeometry(TERRAIN.baseR - 0.2, TERRAIN.baseR + 0.5, 96, 6); // narrowed from 14.05-15.75 on the old island
    shoreGeo.rotateX(-Math.PI / 2);
    const dry = new THREE.Color(PALETTE.rim), wet = new THREE.Color(0xd6bd92);
    const spos = shoreGeo.attributes.position, scol = [];
    for (let i = 0; i < spos.count; i++) {
      const x = spos.getX(i), z = spos.getZ(i), r = Math.hypot(x, z);
      const hh = heightAt(x, z);
      spos.setY(i, Math.max(hh, TERRAIN.seaY) + 0.02);
      const c = dry.clone().lerp(wet, smooth01((-hh - 0.55) / 0.65));
      // Intertidal wet-algae band at the waterline (coastal set).
      if (habitatFlags.coastal) {
        const band = smooth01((0.15 - hh) / 0.3) * (1 - smooth01((-0.5 - hh) / 0.3));
        c.lerp(new THREE.Color(0x4a5d43), band * 0.75);
      }
      scol.push(c.r, c.g, c.b);
    }
    shoreGeo.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3));
    shoreGeo.computeVertexNormals();
    const shoreMat = paper(0xffffff); shoreMat.vertexColors = true;
    scene.add(new THREE.Mesh(shoreGeo, shoreMat));
    // Animated shoreline foam (2026-12-18): two lapping bands with
    // angular breakup, shared seaTime uniform, planet bend replicated.
    // ?nofoam=1 restores the static foam ring.
    if (new URLSearchParams(location.search).get('nofoam') === '1') {
      const foam = new THREE.Mesh(new THREE.RingGeometry(TERRAIN.baseR + 0.28, TERRAIN.baseR + 0.62, 72), paper(0xfdf6e9));
      foam.rotation.x = -Math.PI / 2;
      foam.position.y = TERRAIN.seaY + 0.03;
      scene.add(foam);
    } else {
      const foamMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uTime: seaTime, uPlanetBend: planetUniform },
        vertexShader: `
          uniform float uPlanetBend;
          varying vec3 vW;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            float d2 = dot(wp.xz, wp.xz);
            wp.y -= uPlanetBend * 9.0 * (1.0 - exp(-d2 / 512.0));
            vW = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `
          uniform float uTime;
          varying vec3 vW;
          float warp(float th) {
            return 0.34 * sin(3.0 * th + 1.7) + 0.2 * sin(5.0 * th + 0.4) + 0.11 * sin(8.0 * th + 2.9)
              + 0.85 * pow(max(0.0, cos(th - 0.7)), 6.0) + 0.6 * pow(max(0.0, cos(th - 3.6)), 6.0);
          }
          void main() {
            float r = length(vW.xz);
            float th = atan(vW.z, vW.x);
            float d = r - warp(th) - ${TERRAIN.baseR.toFixed(2)}; // signed distance past waterline
            float lap = sin(uTime * 0.9 + sin(th * 3.0) * 1.2) * 0.16;
            float band1 = smoothstep(0.42, 0.05, abs(d - 0.12 - lap));
            float band2 = smoothstep(0.3, 0.04, abs(d - 0.75 - lap * 1.6)) * 0.55;
            float breakup = 0.55 + 0.45 * sin(th * 23.0 + sin(th * 7.0) * 3.0 + uTime * 0.35);
            float a = clamp((band1 + band2) * breakup, 0.0, 1.0) * 0.85;
            a *= smoothstep(-0.55, -0.1, d) * (1.0 - smoothstep(1.1, 1.6, d));
            gl_FragColor = vec4(vec3(1.0, 0.99, 0.95), a);
          }`,
      });
      const foam = new THREE.Mesh(new THREE.RingGeometry(TERRAIN.baseR - 0.7, TERRAIN.baseR + 1.8, 80, 3), foamMat);
      foam.rotation.x = -Math.PI / 2;
      foam.position.y = TERRAIN.seaY + 0.045;
      foam.renderOrder = 3;
      scene.add(foam);
    }
  }
  // RingGeometry with radial segments (not a centre-fan circle) so the
  // planet bend curves the sea smoothly and the shore ripples stay on
  // its surface instead of sinking under a linear fan interpolation.
  // Beer-Lambert water depth (2026-12-18): shallow shore bright,
  // deep water absorbs red first. Coefficient halved vs prototype.
  // Rollback: ?nobeer=1.
  // (Lagoon sea band tried 2026-12-18, removed same day per uyu:
  // #2bb8b0 lives in the inland lake instead, 49-habitat; the sea
  // keeps this Beer banding unmodified.)
  const seaMat = paper(PALETTE.sea);
  if (!PBR && urlParams.get('nobeer') !== '1') { // PBR water has its own depth colour
    const prevBeer = seaMat.onBeforeCompile;
    seaMat.onBeforeCompile = (shader) => {
      prevBeer(shader);
      shader.vertexShader = 'varying vec3 vBeerW;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvBeerW = (modelMatrix * vec4(position,1.0)).xyz;');
      shader.fragmentShader = 'varying vec3 vBeerW;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float beerDepth = clamp((length(vBeerW.xz) - ${(TERRAIN.baseR - 0.5).toFixed(2)}) / 20.0, 0.0, 1.0);
         vec3 beerAbsorb = exp(-vec3(1.5, 0.55, 0.28) * beerDepth * 0.85);
         diffuseColor.rgb *= mix(vec3(1.07, 1.045, 1.01), beerAbsorb * 1.09, beerDepth);`);
    };
    seaMat.customProgramCacheKey = () => 'planet-bend-beer';
  }
  // Gerstner vertex-displaced ocean (2026-12-18 prototype): 3 waves,
  // horizontal+vertical displacement in the vertex shader, amplitude
  // faded at the shore (foam ring stays put) and into the far calm.
  // Flat-shading derivative normals facet the crests = paper-cut water.
  // Crest tint in fragment. ?nogerstner=1 rollback (orig geometry too),
  // ?waveamp=N amplitude scale, ?wavetime=T pins seaTime for shots.
  const gerstnerOn = new URLSearchParams(location.search).get('nogerstner') !== '1';
  const waveAmp = parseFloat(new URLSearchParams(location.search).get('waveamp') ?? '1.8') || 1.8; // amp 1.8 default (2026-12-18: amp 1 too subtle for +12% tris)
  if (gerstnerOn) {
    const prevG = seaMat.onBeforeCompile;
    seaMat.onBeforeCompile = (shader) => {
      prevG(shader);
      shader.uniforms.uSeaTime = seaTime;
      shader.uniforms.uWaveAmp = { value: waveAmp };
      shader.vertexShader = 'uniform float uSeaTime; uniform float uWaveAmp; varying float vCrest;\n'
        + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 wp = vec2(position.x, -position.y); // local ring -> world xz
          float rr = length(wp);
          float fade = smoothstep(${(TERRAIN.baseR + 0.8).toFixed(2)}, ${(TERRAIN.baseR + 6).toFixed(2)}, rr) * (1.0 - smoothstep(42.0, 58.0, rr));
          vec2 disp = vec2(0.0); float h = 0.0;
          // 3 Gerstner waves: dir, steepness Q, wavelength, speed, amp
          #define GWAVE(dx, dy, q, lam, spd, a) { vec2 d = normalize(vec2(dx, dy)); float k = 6.28318 / lam; float f = k * (dot(d, wp) - spd * uSeaTime); disp += q * a * d * cos(f); h += a * sin(f); }
          GWAVE(1.0, 0.35, 0.55, 9.0, 1.15, 0.075)
          GWAVE(-0.6, 1.0, 0.45, 5.2, 1.5, 0.045)
          GWAVE(0.8, -0.9, 0.35, 2.9, 1.9, 0.022)
          float amp = fade * uWaveAmp;
          transformed.x += disp.x * amp;
          transformed.y -= disp.y * amp; // world z -> local -y
          transformed.z += h * amp;
          vCrest = clamp(h / 0.142, -1.0, 1.0) * fade;
        }`);
      shader.fragmentShader = 'varying float vCrest;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.99, 1.0), smoothstep(0.55, 1.0, vCrest) * ${PBR ? '0.06' : '0.35'});`); // one triangle is 2 m wide out here: a strong tint shows as a grey shard
    };
    seaMat.customProgramCacheKey = () => 'planet-bend-beer-gerstner';
  }
  waterSurface(THREE, seaMat, { time: seaTime, scale: 1.25, lean: 0.34, rough: 0.2, key: 'sea',
    sea: { from: TERRAIN.baseR - 0.5, over: 15, tint: PALETTE.sea } });
  const sea = new THREE.Mesh(
    gerstnerOn ? new THREE.RingGeometry(0.01, 60, 96, 30) /* coast-opt 128x36->96x30 */
               : new THREE.RingGeometry(0.01, 60, 48, 20),
    seaMat
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = TERRAIN.seaY;
  sea.userData.flat = true; // water takes shadows, throws none
  scene.add(sea);
  // Gentle shore ripples: two thin flat rings so the near sea reads as
  // water, not empty background. Far water stays calm (遠水無波).
  const ripple1 = new THREE.Mesh(new THREE.RingGeometry(TERRAIN.baseR + 1.8, TERRAIN.baseR + 2.8, 48), paper(PALETTE.ripple));
  ripple1.rotation.x = -Math.PI / 2;
  ripple1.position.y = TERRAIN.seaY + 0.05;
  if (!PBR) scene.add(ripple1); // the brush marks do this now
  const ripple2 = new THREE.Mesh(new THREE.RingGeometry(TERRAIN.baseR + 5.5, TERRAIN.baseR + 6.3, 48), paper(0x9fd2e8));
  ripple2.rotation.x = -Math.PI / 2;
  ripple2.position.y = TERRAIN.seaY + 0.05;
  if (!PBR) scene.add(ripple2);
  const causticsDay = { value: 1 }; // sunlight through water: it goes out with the sun
  // Sine-interference caustics on the shallow ring (2026-12-18):
  // subtle light web, planet bend replicated, one shared time
  // uniform. Voronoi variant rejected (read as ice). ?nocaustics=1.
  if (new URLSearchParams(location.search).get('nocaustics') !== '1') {
    const causticsMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: seaTime, uPlanetBend: planetUniform, uDay: causticsDay },
      vertexShader: `
        uniform float uPlanetBend;
        varying vec3 vW;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float d2 = dot(wp.xz, wp.xz);
          // Ride at crest height, or every wave cuts a dark hole in the web.
          wp.y += ${(gerstnerOn ? 0.142 * waveAmp : 0).toFixed(3)} * smoothstep(${(TERRAIN.baseR + 0.8).toFixed(2)}, ${(TERRAIN.baseR + 6).toFixed(2)}, sqrt(d2));
          wp.y -= uPlanetBend * 9.0 * (1.0 - exp(-d2 / 512.0));
          vW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime, uDay;
        varying vec3 vW;
        float web(vec2 p, float t) {
          float n = sin(p.x * 3.1 + t * 0.9) * sin(p.y * 2.7 - t * 0.7)
                  + sin((p.x + p.y) * 2.3 - t * 1.15)
                  + sin(length(p - vec2(sin(t * 0.31), cos(t * 0.23)) * 2.0) * 4.0 - t * 0.8);
          return pow(clamp(1.0 - abs(n) * 0.34, 0.0, 1.0), 7.0);
        }
        void main() {
          float r = length(vW.xz);
          float fade = smoothstep(${(TERRAIN.baseR + 0.1).toFixed(2)}, ${(TERRAIN.baseR + 1.4).toFixed(2)}, r) * (1.0 - smoothstep(${(TERRAIN.baseR + 4.5).toFixed(2)}, ${(TERRAIN.baseR + 9).toFixed(2)}, r));
          vec2 p = vW.xz * 0.55;
          vec2 warp = vec2(sin(p.y * 1.8 + uTime * 0.5), cos(p.x * 1.6 - uTime * 0.4)) * 0.35;
          float c = web(p + warp, uTime) * 0.75 + web(p * 1.9 - warp, uTime * 1.3) * 0.45;
          gl_FragColor = vec4(vec3(1.0, 0.97, 0.88), clamp(c, 0.0, 1.0) * fade * 0.45 * uDay);
        }`,
    });
    const caustics = new THREE.Mesh(new THREE.RingGeometry(TERRAIN.baseR + 0.1, TERRAIN.baseR + 9, 64, 10) /* coast-opt */, causticsMat);
    caustics.rotation.x = -Math.PI / 2;
    caustics.position.y = TERRAIN.seaY + 0.07;
    caustics.renderOrder = 2;
    scene.add(caustics);
  }
  // WFC ground decor prototype (44-wfc): outer-ring flower/stone/grass
  // scatter by adjacency rules, decor only. ?nowfc=1 rollback.
  if (!isIsland && new URLSearchParams(location.search).get('nowfc') !== '1') {
    const wfc = createWfcDecor({ THREE, paper, groundY, island, seed, diamond: habitatFlags.diamond });
    scene.add(wfc.group);
    if (window.__townplace) window.__townplace.wfc = wfc.stats;
  }

  // Tropical grass tufts (2026-12-18): instanced paper blades on the
  // outer ring, deterministic scatter, +1 draw call. ?nograss=1.
  if (!isIsland && new URLSearchParams(location.search).get('nograss') !== '1') {
    const blade = new THREE.ConeGeometry(0.09, 0.55, 4);
    blade.translate(0, 0.27, 0);
    const tuftMat = paper(0x5dbb4a);
    if (wind) wind.inject(tuftMat, { bend: 0.16, height: 0.55, waveTint: 0.34, key: 'wind-grass' });
    const tuftPts = [];
    const N = 420;
    const tufts = new THREE.InstancedMesh(blade, tuftMat, N);
    const dummy = new THREE.Object3D();
    let placed = 0, guard = 0;
    const trand = mulberry32(effectiveSeed * 7919 + 13);
    while (placed < N && guard++ < N * 30) {
      const th = trand() * Math.PI * 2;
      const rr = 6.5 + trand() * 6.2;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      if (Array.isArray(island.river) && Math.abs(z - 7.2) < 1.4) continue;
      if (Math.abs(z) < 0.9 && Math.abs(x) < 9.5) continue; // road arms
      if (Math.abs(x - 3.5) < 0.9 && z > 3.5) continue; // approach
      if (habitatFlags.diamond && inDiamondClearing(x, z)) continue; // 62-diamond clearing
      dummy.position.set(x, heightAt(x, z), z);
      dummy.rotation.set((trand() - 0.5) * 0.5, trand() * Math.PI, (trand() - 0.5) * 0.5);
      const sc = 0.7 + trand() * 0.9;
      dummy.scale.set(sc, sc * (0.8 + trand() * 0.7), sc);
      dummy.updateMatrix();
      tuftPts.push({ x, z });
      tufts.setMatrixAt(placed++, dummy.matrix);
    }
    if (wind) wind.bakeShelter(blade, tuftPts);
    tufts.count = placed;
    tufts.instanceMatrix.needsUpdate = true;
    scene.add(tufts);
  }

  // Volcanic rock coast cliff (2026-12-18 prototype): dark basalt
  // strata blocks along the west/northwest arc, following the warped
  // shoreline, paper layers. One InstancedMesh, +1 draw call.
  // ?nocliff=1 rollback.
  if (!isIsland && new URLSearchParams(location.search).get('nocliff') !== '1') {
    const block = new THREE.BoxGeometry(1, 1, 1);
    const cliffMat = sharedMaterial(paper(0xffffff), 'rock'); // instance colours carry the basalt tone (dark mat x dark instance = black)
    const layers = 4, segs = 26;
    const cliff = new THREE.InstancedMesh(block, cliffMat, layers * segs);
    const dummy = new THREE.Object3D();
    const crand = mulberry32(effectiveSeed * 104729 + 7);
    const col = new THREE.Color();
    let ci = 0;
    for (let i = 0; i < segs; i++) {
      const th = Math.PI * 0.52 + (i / (segs - 1)) * Math.PI * 0.66; // S..SW..W..NW arc
      const warp = shoreWarp(Math.cos(th), Math.sin(th));
      const baseR = TERRAIN.baseR - 0.45 + warp; // 14.55 on the old island
      const hgt = (1.5 + Math.sin((i / (segs - 1)) * Math.PI) * 1.7 + crand() * 0.5) * (BIG_ISLAND ? 0.55 : 1); // range rises behind it now; cliff stays a shore step, not a second wall
      const pocket = (i >= 7 && i <= 9) || (i >= 17 && i <= 18); // pocket beaches between cliffs
      for (let l = 0; l < layers; l++) {
        if (pocket) { dummy.position.set(0, -50, 0); dummy.scale.set(0.001, 0.001, 0.001); dummy.rotation.set(0,0,0); dummy.updateMatrix(); cliff.setMatrixAt(ci, dummy.matrix); col.setHSL(0.75,0.1,0.34); cliff.setColorAt(ci, col); ci++; continue; }
        const f = l / layers;
        const rr = baseR - f * 0.85;
        dummy.position.set(Math.cos(th) * rr, TERRAIN.seaY + (hgt * (l + 0.5)) / layers, Math.sin(th) * rr);
        dummy.rotation.set(0, -th + Math.PI / 2 + (crand() - 0.5) * 0.14, 0);
        dummy.scale.set(1.45 + crand() * 0.7, hgt / layers + 0.04, 1.15 - f * 0.35); // varied segment width
        dummy.updateMatrix();
        cliff.setMatrixAt(ci, dummy.matrix);
        col.setHSL(0.75, 0.1, (PBR ? 0.26 : 0.34) + f * 0.1 + crand() * 0.04); // lifted one step from near-black; the sky light lifts it again
        cliff.setColorAt(ci, col);
        ci++;
      }
    }
    cliff.instanceMatrix.needsUpdate = true;
    if (cliff.instanceColor) cliff.instanceColor.needsUpdate = true;
    scene.add(cliff);
  }

  // Shore/cliff shrubs + miscanthus 芒草 (2026-12-18): instanced,
  // chunk-seeded scatter (scatterVegetationOnChunk pattern: per-chunk
  // deterministic hash, single InstancedMesh so calls stay flat).
  // Miscanthus sways via onBeforeCompile vertex shader (mc-sway
  // concept), phase from instance position, one shared uniform.
  if (!isIsland && new URLSearchParams(location.search).get('noshrub') !== '1') {
    const shrubGeo = new THREE.IcosahedronGeometry(0.34, 0);
    shrubGeo.scale(1, 0.72, 1); shrubGeo.translate(0, 0.22, 0);
    const shrubMat = paper(0x4e9e57);
    if (wind) wind.inject(shrubMat, { bend: 0.05, height: 0.46, waveTint: 0.15, key: 'wind-shrub' });
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 160);
    const shrubPts = [];
    const dummy = new THREE.Object3D(); const col = new THREE.Color();
    let placed = 0;
    for (let cx = -2; cx <= 2 && placed < 160; cx++) for (let cz = -2; cz <= 2 && placed < 160; cz++) {
      const rand = mulberry32((effectiveSeed * 31 + (cx + 8) * 131 + (cz + 8) * 17) | 0);
      for (let i = 0; i < 14 && placed < 160; i++) {
        const x = cx * 6 + (rand() * 2 - 1) * 3, z = cz * 6 + (rand() * 2 - 1) * 3;
        const r = Math.hypot(x, z);
        if (r < 8 || r > 13.1) continue;
        if (Math.abs(z - 7.2) < 1.5 || (Math.abs(z) < 0.9 && Math.abs(x) < 9.5)) continue;
        if (habitatFlags.diamond && inDiamondClearing(x, z)) continue; // 62-diamond clearing
        dummy.position.set(x, heightAt(x, z), z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        const sc = 0.7 + rand() * 0.9; dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix(); shrubs.setMatrixAt(placed, dummy.matrix); shrubPts.push({ x, z });
        col.setHSL(0.33 + rand() * 0.05, 0.42, 0.3 + rand() * 0.14);
        shrubs.setColorAt(placed, col); placed++;
      }
    }
    if (wind) wind.bakeShelter(shrubGeo, shrubPts);
    shrubs.count = placed; shrubs.instanceMatrix.needsUpdate = true;
    if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
    scene.add(shrubs);
    // Miscanthus: pale plumes on thin stems, outer ring + cliff top edge
    const plume = new THREE.ConeGeometry(0.05, 0.62, 5); // smaller (fix: read as wooden stakes)
    plume.translate(0, 0.52, 0);
    const miscMat = paper(0xd8c9a3);
    if (wind) wind.inject(miscMat, { bend: 0.18, height: 0.83, waveTint: 0.22, key: 'wind-miscanthus' });
    const prevMisc = wind ? null : miscMat.onBeforeCompile;
    if (!wind) miscMat.onBeforeCompile = (shader) => {
      prevMisc(shader);
      shader.uniforms.uSwayTime = seaTime;
      shader.vertexShader = 'uniform float uSwayTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec2 ipos = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
           float swayPh = ipos.x * 1.7 + ipos.y * 2.3;
           float swayW = pow(clamp(position.y / 1.15, 0.0, 1.0), 2.0);
           transformed.x += sin(uSwayTime * 1.6 + swayPh) * 0.09 * swayW;
           transformed.z += cos(uSwayTime * 1.25 + swayPh * 1.3) * 0.06 * swayW;
         #endif`);
    };
    if (!wind) miscMat.customProgramCacheKey = () => 'planet-bend-miscanthus';
    const miscPts = [];
    const misc = new THREE.InstancedMesh(plume, miscMat, 150); // halved from 300 (too dense)
    let mp = 0; const mrand = mulberry32(effectiveSeed * 31337 + 5);
    let guard = 0;
    while (mp < 150 && guard++ < 9000) {
      const th = mrand() * Math.PI * 2, rr = 9 + mrand() * 4.1;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      if (Math.abs(z - 7.2) < 1.4 || (Math.abs(z) < 0.9 && Math.abs(x) < 9.5)) continue;
      if (habitatFlags.diamond && inDiamondClearing(x, z)) continue; // 62-diamond clearing
      dummy.position.set(x, heightAt(x, z), z);
      dummy.rotation.set((mrand() - 0.5) * 0.35, mrand() * Math.PI, (mrand() - 0.5) * 0.35);
      const sc = 0.65 + mrand() * 0.55; dummy.scale.set(sc, sc, sc);
      miscPts.push({ x, z });
      dummy.updateMatrix(); misc.setMatrixAt(mp++, dummy.matrix);
    }
    if (wind) wind.bakeShelter(plume, miscPts);
    misc.count = mp; misc.instanceMatrix.needsUpdate = true;
    scene.add(misc);
  }

  // Sky + cloudscape (58-sky, 2026-12-18): multi-stop dome +
  // cumulus/cumulonimbus replace the flat day background, the
  // 48-night dome and the metaball clouds. Main island only (shrine
  // island sky unchanged). Rollback: ?nosky=1 restores all three.
  const skyOn = !isIsland && urlParams.get('nosky') !== '1';
  // Reef rocks (dual contouring) + metaball clouds (46-reef-cloud):
  // iso-surface ambient props, +2 draw calls. ?noreefcloud=1 rollback.
  // With sky on, only the reef half builds (clouds:false).
  let reefCloud = null;
  if (!isIsland && new URLSearchParams(location.search).get('noreefcloud') !== '1') {
    reefCloud = createReefCloud({ THREE, paper, seaY: TERRAIN.seaY, shoreR: TERRAIN.baseR,
      // Seed ticket: reef/cloud noise follows the world seed now
      // (was unseeded, same shapes every world). ?noseednoise=1.
      seedOff: urlParams.get('noseednoise') === '1' ? 0
        : combineSeed(effectiveSeed, hashString('reef-cloud')) | 0,
      clouds: !skyOn });
    scene.add(reefCloud.group);
  }

  // Sea stacks (2026-12-18, voronoi2d prototype): five hexagonal
  // columns (Hong Kong columnar-jointing echo) offshore outside the
  // north bay mouth, west of the bridge axis so the Shenzhen Bay
  // view stays open. One InstancedMesh (vertex-colour strata, wet
  // dark base, grey-tuned to the paper palette instead of the
  // prototype's warm brown) + one instanced grass cap + one merged
  // foam-ring mesh = +3 draw calls. Main island only, like the
  // reef rocks. Rollback: ?nostacks=1.
  let seaStacks = null;
  const stackTops = []; // perch points for habitat seabirds (49-habitat)
  if (!isIsland && new URLSearchParams(location.search).get('nostacks') !== '1') {
    const stackRnd = mulberry32(20261218);
    // Non-indexed with per-face band colours: indexed vertex colours
    // interpolate across rows and the strata smear into a gradient.
    const stackGeo = new THREE.CylinderGeometry(0.68, 1, 1, 6, 6).toNonIndexed();
    {
      const pp = stackGeo.attributes.position, col = [];
      const bands = [[0.3, 0x3a4145], [0.52, 0x64686a], [0.74, 0x8b8d88], [1.01, 0xa8a79b]];
      for (let i = 0; i < pp.count; i += 3) {
        const y = (pp.getY(i) + pp.getY(i + 1) + pp.getY(i + 2)) / 3 + 0.5;
        const c = new THREE.Color(bands.find((b) => y < b[0])[1]);
        for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
      }
      stackGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    }
    // x, z, height above sea, base radius
    const STACKS = [
      [-19, -26, 5.2, 2.0], [-24.5, -20.5, 3.6, 1.5], [-15.5, -31.5, 6.2, 2.4],
      [-27.5, -28, 2.6, 1.2], [-12, -24, 2.0, 1.0],
    ];
    const stackMat = paper(0xffffff);
    stackMat.vertexColors = true;
    const stackMesh = new THREE.InstancedMesh(stackGeo, stackMat, STACKS.length);
    stackMesh.name = 'sea-stacks';
    const capGeo = new THREE.CylinderGeometry(0.72, 0.8, 0.3, 6);
    const capMesh = new THREE.InstancedMesh(capGeo, paper(0x7fae5f), STACKS.length);
    capMesh.name = 'sea-stack-caps';
    const foamRings = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    STACKS.forEach(([x, z, h, r], i) => {
      stackTops.push({ x, y: TERRAIN.seaY + h + 0.2, z }); // cap top
      const totalH = h + 1.6; // sunk below the waterline
      e.set((stackRnd() - 0.5) * 0.06, stackRnd() * Math.PI, (stackRnd() - 0.5) * 0.06);
      q.setFromEuler(e);
      m4.compose(
        new THREE.Vector3(x, TERRAIN.seaY + h - totalH / 2, z), q,
        new THREE.Vector3(r, totalH, r));
      stackMesh.setMatrixAt(i, m4);
      // Grass cap follows the same tilt, sitting on the column top.
      const top = new THREE.Vector3(0, totalH / 2 + 0.05, 0).applyQuaternion(q);
      m4.compose(
        new THREE.Vector3(x + top.x, TERRAIN.seaY + h - totalH / 2 + top.y, z + top.z),
        q, new THREE.Vector3(r, 1, r));
      capMesh.setMatrixAt(i, m4);
      foamRings.push(foamRing(x, TERRAIN.seaY + 0.04, z, r * 0.9, r * 1.42));
    });
    const foamMesh = new THREE.Mesh(
      mergeParts(foamRings),
      applyPlanetBend(new THREE.MeshBasicMaterial({
        color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false,
      })));
    foamMesh.name = 'sea-stack-foam';
    seaStacks = new THREE.Group();
    seaStacks.name = 'sea-stacks-group';
    seaStacks.add(stackMesh, capMesh, foamMesh);
    scene.add(seaStacks);
  }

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
  let bridgeTraffic = null;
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
    // Mountain ring (uyu 2026-12-18): Townplace is an offshore
    // exploration point sunk in the sea, ringed at a distance by
    // mountains across the water — not attached to land. Two paper
    // layers (near deeper blue-green, far pale fog-washed) wrap the
    // east/south/west; the north sector stays open as the bay mouth
    // toward the Shenzhen Bay bridge/skyline above, shoulders tapering
    // down at the gap edges so the opening reads. Peaks are flattened
    // tangentially (paper-cut), feet sunk 1.5m below sea level so the
    // ring sits in the water. Added to the mountains group so the
    // static merge below keeps draw calls unchanged.
    // Rollback: ?nomountains=1 skips the ring only.
    if (new URLSearchParams(location.search).get('nomountains') !== '1') {
      const GAP = 0.66; // half-angle of the north bay opening (rad)
      const layers = [
        // radius, step, baseH, varH, coneR, colors
        { r: 58, step: 0.235, h: 10.5, vh: 4.5, cr: 14, cols: PBR ? [0xa9b6cc, 0xb6bdd2, 0x9dafc6] : [0x7fa38f, 0x8cae97, 0x74957f] }, // PBR: 潮間's blue-mauve distance
        { r: 88, step: 0.30, h: 18, vh: 7, cr: 23, cols: PBR ? [0xd3cfe0, 0xdcd6e4, 0xc8c8dc] : [0xb9cdd2, 0xc7d6da, 0xaec4cc] },
      ];
      for (const [li, L] of layers.entries()) {
        let i = 0;
        for (let th = GAP + li * 0.13; th <= Math.PI * 2 - GAP; th += L.step, i++) {
          const edge = Math.min(th - GAP, Math.PI * 2 - GAP - th);
          const taper = Math.min(1, 0.35 + edge / 0.55); // shoulders
          const v = 0.5 + 0.5 * Math.sin(i * 12.9898 + li * 78.233);
          const h = (L.h + v * L.vh) * taper;
          const wx = L.r * Math.sin(th), wz = -L.r * Math.cos(th);
          const peak = new THREE.Mesh(
            new THREE.ConeGeometry(L.cr * (0.85 + v * 0.4), h, 5),
            paper(L.cols[i % L.cols.length]));
          peak.scale.set(1.65, 1, 0.55);
          peak.rotation.y = -th;
          // mountains group sits at (0, seaY, -74): convert to local.
          peak.position.set(wx, h / 2 - 1.5, wz + 74);
          mountains.add(peak);
        }
      }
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
        const pos = [], col = [];
        for (const mesh of [...group.children]) {
          if (!mesh.isMesh) continue;
          mesh.updateMatrix();
          const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          geo.applyMatrix4(mesh.matrix);
          const p = geo.attributes.position;
          const c = mesh.material.color;
          for (let i = 0; i < p.count; i++) {
            pos.push(p.getX(i), p.getY(i), p.getZ(i));
            col.push(c.r, c.g, c.b);
          }
          group.remove(mesh);
        }
        const merged = weldPosColor(pos, col);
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
    // Decorative traffic on the Shenzhen Bay Bridge deck (uyu
    // 2026-12-18): InstancedMesh paper cars, both directions, lamp
    // dots, 20 Hz matrix writes (+2 draw calls). Added after the
    // static merge so mergeStaticGroup never bakes the instances.
    // Rollback: ?notraffic=1 (or ?nodistant=1 for the whole view).
    if (new URLSearchParams(location.search).get('notraffic') !== '1') {
      bridgeTraffic = createBridgeTraffic({ paper });
      bridgeTraffic.group.position.set(0, TERRAIN.seaY, -46);
      distantGroup.add(bridgeTraffic.group);
    }
    scene.add(distantGroup);
  }
  // Debug/measure handle (read-only, for the L3 harness): renderer info,
  // camera/controls for fixed viewpoints, distant subgroups for the fog
  // probe. Adds no draw calls.
  window.__townplace = {
    renderer, scene, camera, controls,
    heightAt, terrain: TERRAIN, lift: LIFT, undulation: UND, proof,
    eventBanner: eventBanner.state, econ,
    reefCloud: reefCloud ? reefCloud.stats : null,
    bridgeTraffic: bridgeTraffic ? bridgeTraffic.stats : null,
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
  // Detailed vegetation (uyu 2026-12-18): same instanced parts,
  // richer merged geometry per part — branched trunk with root
  // flare, layered crown lobes, clustered bush — plus per-instance
  // tint/rotation/scale variants, so draw calls do not rise for
  // the detail. Fruit is one extra InstancedMesh (+1 call): red
  // berries on the food bushes, visible only while bush.food > 0
  // and shrinking away as the harvested bush shrinks, back when
  // it regrows — harvest state readable at a glance, not decor.
  // (Trees yield wood, bushes yield food, so fruit sits on bushes.)
  const mergeGeos = (list) => {
    let total = 0;
    const baked = list.map(({ geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 }) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const m = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(rx, ry, rz))
        .premultiply(new THREE.Matrix4().makeTranslation(x, y, z))
        .multiply(new THREE.Matrix4().makeScale(s, s, s));
      g.applyMatrix4(m);
      total += g.attributes.position.count;
      return g;
    });
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    let off = 0;
    for (const g of baked) {
      pos.set(g.attributes.position.array, off * 3);
      nor.set(g.attributes.normal.array, off * 3);
      off += g.attributes.position.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return out;
  };
  // L-system fractal branches, deterministic, baked once into the
  // shared trunk geometry: depth 2 (1+2+4 segments), 3-sided open
  // prisms (6 tris each) so the fractal costs ~18 tris/tree over
  // the old single cylinder. Crown lobes sit at branch-tip height;
  // lobes are icosahedra (20 tris), main spheres drop a segment
  // ring to pay for them. Depth 3 was rejected: 15 segments and
  // tip lobes would roughly double vegetation tris for detail
  // hidden inside the crown.
  // Turtle stepper: explicit state stack (position/heading/length/
  // radius/depth) emitting tapered-prism vertices directly in the
  // turtle frame. Same segment tree, vertex order and normals as
  // the previous CylinderGeometry+Matrix4 merge, but no temporary
  // geometries, Euler or Matrix4 allocations per segment.
  const trunkGeo = (seg) => {
    const pos = [], nor = [];
    const emit = (x, y, angle, len, rBot, rTop, sides) => {
      const dx = Math.sin(angle), dy = Math.cos(angle);
      const ux = Math.cos(angle), uy = -Math.sin(angle);
      const slope = (rBot - rTop) / len;
      const ring = (t, r, th) => {
        const s = Math.sin(th), c = Math.cos(th);
        const inv = 1 / Math.hypot(s, slope, c);
        return [
          x + dx * len * t + r * s * ux,
          y + dy * len * t + r * s * uy,
          r * c,
          (s * ux + slope * dx) * inv,
          (s * uy + slope * dy) * inv,
          c * inv,
        ];
      };
      for (let i = 0; i < sides; i++) {
        const th0 = i / sides * Math.PI * 2;
        const th1 = (i + 1) / sides * Math.PI * 2;
        const a = ring(1, rTop, th0), b = ring(0, rBot, th0);
        const c = ring(0, rBot, th1), d = ring(1, rTop, th1);
        for (const v of [a, b, d, b, c, d]) {
          pos.push(v[0], v[1], v[2]);
          nor.push(v[3], v[4], v[5]);
        }
      }
    };
    emit(0, -0.41, 0, 0.14, 0.22, 0.16, seg); // root flare
    const stack = [{ x: 0, y: -0.39, angle: 0, len: 0.55, radius: 0.12, depth: 2 }];
    while (stack.length) {
      const s = stack.pop();
      emit(s.x, s.y, s.angle, s.len, s.radius, s.radius * 0.72, 3);
      if (s.depth === 0) continue;
      const tx = s.x + Math.sin(s.angle) * s.len;
      const ty = s.y + Math.cos(s.angle) * s.len;
      // Push right first so left pops first: same preorder as before.
      stack.push({ x: tx, y: ty, angle: s.angle + 0.52, len: s.len * 0.62, radius: s.radius * 0.64, depth: s.depth - 1 });
      stack.push({ x: tx, y: ty, angle: s.angle - 0.58, len: s.len * 0.66, radius: s.radius * 0.68, depth: s.depth - 1 });
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  };
  const lobe = (r, low) => low
    ? new THREE.TetrahedronGeometry(r * 1.25)
    : new THREE.IcosahedronGeometry(r, 0);
  const crownGeo = (w, h, low) => mergeGeos([
    { geo: new THREE.SphereGeometry(0.62, w, h) },
    { geo: lobe(0.4, low), x: 0.44, y: -0.24, z: 0.12 },
    { geo: lobe(0.36, low), x: -0.42, y: -0.2, z: -0.14 },
  ]);
  const crownTopGeo = (w, h, low) => mergeGeos([
    { geo: new THREE.SphereGeometry(0.4, w, h) },
    { geo: lobe(0.26, true), x: 0.3, y: -0.14, z: -0.08 },
  ]);
  const bushGeo = (w, h, low) => mergeGeos([
    { geo: new THREE.SphereGeometry(0.32, w, h), y: 0.1 },
    { geo: lobe(0.22, low), x: 0.27, y: 0.02, z: 0.1 },
    { geo: lobe(0.2, low), x: -0.26, y: 0.05, z: -0.08 },
  ]);
  const fruitGeo = (low) => mergeGeos(
    [[0.32, 0.3, 0.16], [-0.34, 0.24, 0.12], [0.08, 0.5, -0.18],
     [-0.12, 0.42, 0.3], [0.44, 0.1, -0.1]]
      .map(([x, y, z]) => ({ geo: lobe(0.075, low), x, y, z })));
  // part: [highGeo, lowGeo, material, localY, scaleY, count, kind]
  // Vertical vertex gradient (2026-12-18): canopy/bush geometries get
  // a neutral dark-base -> full-top vertex-colour factor baked once;
  // material colour (season tint) and instance tint multiply on top,
  // so seasons still drive hue. Same-source with the building
  // gradient in 41-buildings bakeParts and kept mild (base 0.8) so it
  // does not stack with the fake-shadow discs into black.
  // Rollback: ?nogradient=1 (no colour attribute, vertexColors off).
  const noGradient = new URLSearchParams(location.search).get('nogradient') === '1';
  const paintGradient = (geo, y0, y1, base) => {
    if (noGradient) return geo;
    const pp = geo.attributes.position, col = [];
    for (let i = 0; i < pp.count; i++) {
      const t = Math.min(1, Math.max(0, (pp.getY(i) - y0) / (y1 - y0)));
      const f = base + (1 - base) * t * t * (3 - 2 * t);
      col.push(f, f, f);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  };
  const vegParts = noVegBatch ? null : [
    { name: 'trunk', kind: 'tree', y: 0.35, sy: 1,
      high: trunkGeo(6), low: trunkGeo(4),
      mat: sharedMaterial(paper(0xc9a17a), 'wood') },
    { name: 'crown', kind: 'tree', y: 1.15, sy: 0.75,
      high: paintGradient(crownGeo(6, 4, false), -0.62, 0.62, 0.8),
      low: paintGradient(crownGeo(4, 3, true), -0.62, 0.62, 0.8),
      mat: paper(isIsland ? 0x6fae6f : 0x8fce8f) },
    { name: 'crownTop', kind: 'tree', y: 1.5, sy: 0.7,
      high: paintGradient(crownTopGeo(6, 4, false), -0.4, 0.4, 0.82),
      low: paintGradient(crownTopGeo(4, 3, true), -0.4, 0.4, 0.82),
      mat: paper(isIsland ? 0x9fd89f : 0xb5e3b0) },
    { name: 'bush', kind: 'bush', y: 0, sy: 1,
      high: paintGradient(bushGeo(6, 4, false), -0.3, 0.42, 0.82),
      low: paintGradient(bushGeo(4, 3, true), -0.3, 0.42, 0.82),
      mat: paper(0xf4a9b8) },
    { name: 'fruit', kind: 'fruit', y: 0, sy: 1,
      high: fruitGeo(true), low: fruitGeo(true), // tetra berries: 4 tris each
      mat: paper(0xd94f4f) },
  ];
  if (vegParts) {
    if (!noGradient) for (const part of vegParts.slice(1, 4)) part.mat.vertexColors = true;
    seasonVegMats.push({ mat: vegParts[1].mat, role: isIsland ? 'crownIsland' : 'crown' });
    seasonVegMats.push({ mat: vegParts[2].mat, role: isIsland ? 'crownTopIsland' : 'crownTop' });
    seasonVegMats.push({ mat: vegParts[3].mat, role: 'bush' });
    if (wind) {
      // Crown sway + grass-wave tint from the shared gust field;
      // shelter baked per tree/bush from heightAt (59-wind).
      wind.inject(vegParts[1].mat, { bend: 0.07, height: 0.62, waveTint: 0.18, key: 'wind-crown' });
      wind.inject(vegParts[2].mat, { bend: 0.09, height: 0.4, waveTint: 0.18, key: 'wind-crowntop' });
      wind.inject(vegParts[3].mat, { bend: 0.04, height: 0.42, waveTint: 0.15, key: 'wind-bush' });
      for (const part of [vegParts[1], vegParts[2]]) {
        wind.bakeShelter(part.high, treeList);
        wind.bakeShelter(part.low, treeList);
      }
      wind.bakeShelter(vegParts[3].high, bushList);
      wind.bakeShelter(vegParts[3].low, bushList);
      wind.buildDapple(treeList);
    }
    const vegTints = [[1, 1, 1], [0.9, 1.04, 0.88], [1.06, 0.97, 0.84], [0.95, 1, 1.05]];
    for (const part of vegParts) {
      const count = part.kind === 'tree' ? treeList.length : bushList.length;
      part.sets = ['high', 'low'].map((level) => {
        const inst = new THREE.InstancedMesh(part[level], part.mat, count);
        inst.name = 'veg-' + part.name + '-' + level;
        inst.frustumCulled = false; // instances span the island
        inst.visible = level === 'high';
        inst.userData.vegPart = part;
        // 3-4 tint variants per instance, deterministic by index;
        // season colour still drives the shared material.
        if (part.name !== 'trunk' && part.name !== 'fruit') {
          const c = new THREE.Color();
          for (let i = 0; i < count; i++) {
            const t = vegTints[(i * 7 + part.name.length) % vegTints.length];
            inst.setColorAt(i, c.setRGB(t[0], t[1], t[2]));
          }
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        }
        scene.add(inst);
        return inst;
      });
    }
  } else {
    // Rollback path: original per-mesh trees/bushes as proxy children.
    for (const t of treeList) {
      const g = treeMeshes.get(t.id);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6), sharedMaterial(paper(0xc9a17a), 'wood'));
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
          // Deterministic per-tree variant: facing + size, same for
          // every part so trunk/crown stay joined while felling.
          const ts = 0.88 + ((i * 37) % 5) * 0.06;
          const s = g.visible ? ts : 0;
          const rot = g.rotation.z;
          vegDummy.position.set(
            g.position.x - Math.sin(rot) * part.y * ts,
            g.position.y + Math.cos(rot) * part.y * ts,
            g.position.z);
          vegDummy.rotation.set(0, i * 2.399, rot);
          vegDummy.scale.set(s, s * part.sy, s);
          vegDummy.updateMatrix();
          for (const inst of part.sets) inst.setMatrixAt(i, vegDummy.matrix);
        });
      } else {
        bushList.forEach((b, i) => {
          const m = bushMeshes.get(b.id);
          // Fruit tracks harvest state: full size while food > 0,
          // shrinking with the bush after harvest (proxy scale
          // 1 -> 0.35), gone when picked, back on regrow.
          const fruitS = b.food > 0
            ? Math.max(0, Math.min(1, (m.scale.x - 0.35) / 0.65)) : 0;
          const s = !m.visible ? 0
            : part.kind === 'fruit' ? fruitS : m.scale.x;
          vegDummy.position.copy(m.position);
          vegDummy.rotation.set(0, i * 1.7, 0);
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
  const noVillagerPose = urlParams.get('novillagerpose') === '1'; // heading + working pose rollback
  const VILLAGER_CAP = 32; // population cap is 15; headroom for loaded saves
  const villagerSkinMat = paper(0xf2c9a4);
  // Working lean: rotate an upper-body point around the hips pivot
  // (y=0.34) by ctx.lean. Returns [y', z'].
  const leanPt = (y, z, lean) => [
    0.34 + (y - 0.34) * Math.cos(lean),
    z * Math.cos(lean) + (y - 0.34) * Math.sin(lean),
  ];
  // place(ctx, k) -> [x, y, z, rotX] relative to the villager origin;
  // k is the per-villager instance index (0 = left, 1 = right).
  const villagerParts = noVillagerBatch ? null : [
    { name: 'top', per: 1, slot: 'top', variant: (d) => d.top.part.id !== 'top-vest',
      high: new THREE.CylinderGeometry(0.16, 0.2, 0.42, 7), low: new THREE.CylinderGeometry(0.16, 0.2, 0.42, 4),
      place: (ctx) => { const [y, z] = leanPt(0.62, 0, ctx.lean || 0); return [0, y, z, ctx.lean || 0]; } },
    { name: 'topVest', per: 1, slot: 'top', variant: (d) => d.top.part.id === 'top-vest',
      high: new THREE.CylinderGeometry(0.13, 0.17, 0.3, 7), low: new THREE.CylinderGeometry(0.13, 0.17, 0.3, 4),
      place: (ctx) => { const [y, z] = leanPt(0.62, 0, ctx.lean || 0); return [0, y, z, ctx.lean || 0]; } },
    { name: 'bottom', per: 1, slot: 'bottom', variant: (d) => d.bottom.part.id !== 'bottom-pants',
      high: new THREE.CylinderGeometry(0.19, 0.16, 0.2, 7), low: new THREE.CylinderGeometry(0.19, 0.16, 0.2, 4),
      place: () => [0, 0.34, 0, 0] },
    { name: 'bottomPants', per: 1, slot: 'bottom', variant: (d) => d.bottom.part.id === 'bottom-pants',
      high: new THREE.CylinderGeometry(0.17, 0.15, 0.34, 7), low: new THREE.CylinderGeometry(0.17, 0.15, 0.34, 4),
      place: () => [0, 0.34, 0, 0] },
    { name: 'arm', per: 2, slot: null,
      high: new THREE.CylinderGeometry(0.05, 0.045, 0.34, 6), low: new THREE.CylinderGeometry(0.05, 0.045, 0.34, 4),
      place: (ctx, k) => { const s = k ? 1 : -1; const t = (k ? ctx.limbs.armR : ctx.limbs.armL).rotation.x;
        const lean = ctx.lean || 0; const [sy, sz] = leanPt(0.78, 0, lean); const a = t + lean;
        return [s * 0.22, sy - 0.17 * Math.cos(a), sz - 0.17 * Math.sin(a), a]; } },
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
      place: (ctx) => { const [y, z] = leanPt(1.02, 0, ctx.lean || 0); return [0, y, z, ctx.lean || 0]; } },
    { name: 'hair', per: 1, slot: 'hair',
      high: new THREE.SphereGeometry(0.185, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55),
      low: new THREE.SphereGeometry(0.185, 4, 3, 0, Math.PI * 2, 0, Math.PI * 0.55),
      place: (ctx) => { const [y, z] = leanPt(1.05, 0, ctx.lean || 0); return [0, y, z, ctx.lean || 0]; } },
    { name: 'bun', per: 1, slot: 'hair', variant: (d) => d.hair.part.id === 'hair-bun',
      high: new THREE.SphereGeometry(0.08, 6, 5), low: new THREE.SphereGeometry(0.08, 4, 3),
      place: (ctx) => { const [y, z] = leanPt(1.18, -0.08, ctx.lean || 0); return [0, y, z, ctx.lean || 0]; } },
    { name: 'hat', per: 1, slot: 'accessory', variant: (d) => d.accessory.part.id === 'accessory-hat',
      high: new THREE.ConeGeometry(0.16, 0.18, 7), low: new THREE.ConeGeometry(0.16, 0.18, 4),
      place: (ctx) => { const [y, z] = leanPt(1.22, 0, ctx.lean || 0); return [0, y, z, ctx.lean || 0]; } },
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
  let villagerInstN = -1;
  function updateVillagerInstances(eventActive = false) {
    if (!villagerParts) return;
    const n = Math.min(villagers.length, VILLAGER_CAP);
    // Paused: positions/limbs frozen, skip the full matrix rewrite +
    // ~30KB instanceMatrix re-upload per frame (bench 2026-12-18).
    // Event hop still animates via `now`, so it forces the update.
    if (paused && !eventActive && n === villagerInstN) return;
    villagerInstN = n;
    for (let i = 0; i < n; i++) {
      const proxy = villagerMeshes[i];
      if (!proxy || !villagerDolls[i]) continue;
      const ctx = { limbs: proxy.userData.limbs, lean: proxy.userData.lean || 0 };
      const heading = proxy.userData.heading || 0;
      const cosH = Math.cos(heading), sinH = Math.sin(heading);
      for (const part of villagerParts) {
        const on = !part.variant || part.variant(villagerDolls[i]);
        for (let k = 0; k < part.per; k++) {
          const [x, y, z, rx] = part.place(ctx, k);
          // Heading yaw: rotate the local offset into world space and
          // yaw the part itself (YXZ so limb pitch stays local).
          villagerDummy.position.set(
            proxy.position.x + x * cosH + z * sinH,
            proxy.position.y + y,
            proxy.position.z - x * sinH + z * cosH);
          villagerDummy.rotation.order = 'YXZ';
          villagerDummy.rotation.set(rx, heading, 0);
          const s = on ? 1 : 0;
          villagerDummy.scale.set(s, s, s);
          villagerDummy.updateMatrix();
          for (const inst of part.sets) inst.setMatrixAt(i * part.per + k, villagerDummy.matrix);
        }
      }
    }
    for (const part of villagerParts) for (const inst of part.sets) {
      inst.count = n * part.per; // unused capacity slots are not drawn
      // Static island-wide sphere set once: per-frame
      // computeBoundingSphere over 24 sets cost ~49us/frame and the
      // radius grew every frame it was re-added to a cached sphere.
      if (!inst.userData.staticSphere) {
        inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 18);
        inst.userData.staticSphere = true;
      }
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
    pruneGeometryAttributes(m);
    m.position.copy(old.position);
    m.rotation.copy(old.rotation);
    scene.add(m);
    villagerMeshes[i] = m;
  }
  villagers.forEach((v, i) => addVillagerMesh(i));

  // Buildings live in 41-buildings (split cut 3); ctx is the only
  // bridge into this closure, meshes/assembly state come back.
  const { houseMeshes, marketMesh, wellMesh, shedMesh, facilityMeshes, bridgeMesh,
    shrineGroup, shrineRing, islandHall, islandTorii, mikoMesh,
    farmPlots, farmMeshes, assembly } = buildBuildings({
    scene, paper, applyPlanetBend, heightAt, island, isIsland,
    seasonVegMats, buildBaseModel, groundY, LIFT,
  });
  // Spotted doves (43-doves): ambient life, ground pecking + roof/tree
  // perches + short flights. Main island only; ?nodoves=1 rollback.
  let doves = null;
  let doveHouseSpots = [];
  const noDoveHabit = urlParams.get('nodovehabit') === '1'; // night roost + startle rollback
  if (!isIsland && new URLSearchParams(location.search).get('nodoves') !== '1') {
    const spots = [];
    // Ground spots spread village-wide (was 6 spots within r<=3.3 of
    // centre, so all 9 doves clustered at the plaza): 10 spots on a
    // golden-angle spiral out to r=8.6, 6 doves share them.
    for (let i = 0; i < 10; i++) {
      const ang = i * 2.39996 + 0.5, r = 2.2 + (i % 5) * 1.6;
      const gx = island.center.x + Math.cos(ang) * r, gz = island.center.z + Math.sin(ang) * r;
      spots.push({ x: gx, y: heightAt(gx, gz), z: gz, kind: 'ground' });
    }
    for (const h of houseMeshes) {
      const spot = { x: h.position.x, y: h.position.y + 1.18, z: h.position.z, kind: 'perch', active: false };
      spot.house = h;
      spots.push(spot);
    }
    doveHouseSpots = spots.filter((s) => s.house);
    // Perch trees sampled across the island, not the first 4 (which
    // sit together); stride keeps it deterministic per seed.
    const treeStride = Math.max(1, Math.floor(island.trees.length / 6));
    for (let i = 0; i < island.trees.length; i += treeStride) {
      const t = island.trees[i];
      spots.push({ x: t.x, y: heightAt(t.x, t.z) + 1.35, z: t.z, kind: 'perch' });
    }
    doves = createDoves({ paper, spots, count: 6, scale: 1.0 }); // scale up from 0.8 (silhouette report)
    scene.add(doves.group);
  }
  // Habitat layer (49-habitat): climate-zone outer-ring vegetation,
  // coastal ecology set, black kites + little egrets. Main island
  // only; flags in habitatFlags. Visual only, seed-deterministic.
  let habitat = null;
  if (!isIsland) {
    habitat = createHabitat({
      paper, water, riverMouth, heightAt, terrain: TERRAIN, climate: climateField,
      seed: effectiveSeed, stackTops, island, flags: habitatFlags,
    });
    scene.add(habitat.group);
    if (window.__townplace) window.__townplace.habitat = habitat.stats;
  }
  // Landscape layer (52-57): hydrology field, mangrove estuary,
  // arch/cave + tombolo/spit/platform/waterfall, valley mist +
  // stream + leading axis, fish schools, gated human geography.
  // Visual-only, seed-deterministic via named streams, main big
  // island only. Flags in landFlags.
  let hydro = null, mangroveSet = null, valleySet = null, fishSet = null, humangeoSet = null, diamond = null;
  if (BIG_ISLAND) {
    const big6 = {};
    if (landFlags.hydro) {
      hydro = createHydro({ paper, water, riverMouth, heightAt, seedMgr, seaY: TERRAIN.seaY,
        tidePin: urlParams.has('tide') ? Math.min(1, Math.max(-1, parseFloat(urlParams.get('tide')) || 0)) : null,
        floodOn: urlParams.get('flood') === '1' });
      scene.add(hydro.group); big6.hydro = hydro.stats;
    }
    if (landFlags.mangrove) {
      mangroveSet = createMangrove({ paper, heightAt, seedMgr, seaY: TERRAIN.seaY });
      scene.add(mangroveSet.group); big6.mangrove = mangroveSet.stats;
    }
    const landforms = createLandforms({ paper, water, heightAt, seedMgr, flags: landFlags, seaY: TERRAIN.seaY });
    scene.add(landforms.group); big6.landforms = landforms.stats;
    if (landFlags.mist || landFlags.valley || landFlags.leading) {
      valleySet = createValley({ paper, heightAt, seedMgr, seaY: TERRAIN.seaY, flags: landFlags,
        timeUniform: seaTime, planetUniform,
        mistPin: urlParams.has('mist') ? Math.min(1, Math.max(0, parseFloat(urlParams.get('mist')) || 0)) : null });
      scene.add(valleySet.group); big6.valley = valleySet.stats;
    }
    if (landFlags.fish) {
      fishSet = createFish({ paper, seedMgr, seaY: TERRAIN.seaY, timeUniform: seaTime });
      scene.add(fishSet.group); big6.fish = fishSet.stats;
    }
    if (landFlags.humangeo) {
      humangeoSet = createHumangeo({ paper, heightAt, seedMgr, seaY: TERRAIN.seaY,
        stagePin: urlParams.has('humangeo')
          ? Math.min(3, Math.max(0, parseInt(urlParams.get('humangeo'), 10) || 0)) : null });
      scene.add(humangeoSet.group); big6.humangeo = humangeoSet.stats;
    }
    // Diamond Hill concept landmark (62-diamond, uyu siting B
    // 2026-12-18). ?nodiamond=1 rollback (scatter exclusion too).
    if (habitatFlags.diamond) {
      diamond = createDiamond({ paper, heightAt, seedMgr, planetUniform });
      scene.add(diamond.group); big6.diamond = diamond.stats;
    }
    if (window.__townplace) window.__townplace.big6 = big6;
  }
  // Night mode (uyu 2026-12-18): factor n 0=day..1=night follows
  // econ.time on a 480s cycle (day to 264s, dusk to 312s, night to
  // 432s, dawn to 480s) — design decision, reversible: ?night=0..1
  // pins the factor, ?nonight=1 is the rollback (no layer at all,
  // day scene byte-identical). Palette/lights blend from the season
  // day colours (snapshot in applySeason) toward night roles; the
  // 48-night dome/stars/windows and bridge lamps read the same n.
  // Paper style stays readable: hemi floor 0.6, sun->moonlight at
  // 55% cool, never a black screen.
  const nightParams = new URLSearchParams(location.search);
  const noNight = nightParams.get('nonight') === '1';
  const nightPin = nightParams.has('night')
    ? Math.min(1, Math.max(0, parseFloat(nightParams.get('night')) || 0)) : null;
  // Golden hour (uyu 2026-12-18): warm low sun before sunset and
  // after sunrise, bell peaks at dusk start (264s) and dawn mid
  // (456s) on the same 480s cycle. ?golden=0..1 pins, ?nogolden=1
  // rollback. Long-shadow feel: sun drops toward the bay horizon.
  const noGolden = nightParams.get('nogolden') === '1';
  const goldenPin = nightParams.has('golden')
    ? Math.min(1, Math.max(0, parseFloat(nightParams.get('golden')) || 0)) : null;
  const night = noNight ? null
    : createNight({ houseMeshes: isIsland ? [] : houseMeshes, applyPlanetBend, villageLights: !isIsland, externalSky: skyOn });
  // Sky dome + clouds read the same night/golden factors in
  // applyNight; cloud scatter is a named seed stream (legacy
  // streams untouched). ?nonight=1 still gets the day/dusk dome.
  const sky = skyOn ? createSky({ rand: seedMgr.stream('sky-clouds') }) : null;
  if (sky) scene.add(sky.group);
  if (night) { scene.add(night.group); scene.add(night.lights); } // lights resident: constant light count, no dusk program recompile
  const NIGHT_ROLES = { // role: [night hex, blend strength]
    sky: [0x14263f, 1], fog: [0x1b3049, 1], sea: [0x1d4e68, 0.9],
    ripple: [0x2e6b8a, 0.9], ripple2: [0x3a7ca0, 0.9],
    ground: [0x47755c, 0.8], groundIsland: [0x47755c, 0.8],
    crown: [0x2f5d46, 0.8], crownTop: [0x47755c, 0.8],
    crownIsland: [0x2a5440, 0.8], crownTopIsland: [0x3f6b52, 0.8],
    bush: [0x6b4a63, 0.8], crop: [0x3f6b4a, 0.8], grove: [0x274435, 0.8],
  };
  const NIGHT_DEST = Object.fromEntries(Object.entries(NIGHT_ROLES)
    .map(([r, [hex, k]]) => [r, { color: new THREE.Color(hex), k }]));
  const LIGHT_DAY = { hemiSky: new THREE.Color(0xfff4dc), hemiGround: new THREE.Color(0x6f859c), sun: new THREE.Color(0xffe8c0) };
  const LIGHT_NIGHT = { hemiSky: new THREE.Color(0x9db8e8), hemiGround: new THREE.Color(0x33455c), sun: new THREE.Color(0xbdd2ff) };
  const GOLDEN_ROLES = {
    sky: [0xffd9a3, 0.85], fog: [0xf7c489, 0.8], sea: [0x4fa8b5, 0.45],
    ripple: [0x7fc4bd, 0.5], ripple2: [0xa8d8c8, 0.5],
    ground: [0x9db86a, 0.45], groundIsland: [0x9db86a, 0.45],
    crown: [0x7fae56, 0.4], crownTop: [0xa8c46a, 0.4],
    crownIsland: [0x7fae56, 0.4], crownTopIsland: [0xa8c46a, 0.4],
    bush: [0xc47a8a, 0.4], crop: [0xa8c46a, 0.4], grove: [0x6f9e52, 0.4],
  };
  const GOLDEN_DEST = Object.fromEntries(Object.entries(GOLDEN_ROLES)
    .map(([r, [hex, k]]) => [r, { color: new THREE.Color(hex), k }]));
  const LIGHT_GOLDEN = { hemiSky: new THREE.Color(0xffe3b3), hemiGround: new THREE.Color(0x8a7a5c), sun: new THREE.Color(0xffb347) };
  let nightFactor = 0, goldenFactor = 0, nightManual = null, goldenManual = null, dayColors = null;
  const bell = (ph, a, peak, b) => ph < a || ph > b ? 0
    : ph < peak ? smooth01((ph - a) / (peak - a)) : 1 - smooth01((ph - peak) / (b - peak));
  const goldenCycle = (time) => {
    const ph = ((time % 480) + 480) % 480;
    return Math.max(bell(ph, 216, 264, 312), bell(ph, 408, 456, 504), bell(ph + 480, 408, 456, 504));
  };
  const nightCycle = (time) => {
    const ph = ((time % 480) + 480) % 480;
    if (ph < 264) return 0;
    if (ph < 312) return smooth01((ph - 264) / 48);
    if (ph < 432) return 1;
    return 1 - smooth01((ph - 432) / 48);
  };
  function applyNight(n, g = goldenFactor) {
    nightFactor = n; goldenFactor = g;
    if (dayColors) {
      for (const [role, targets] of Object.entries(seasonTargets)) {
        const dest = NIGHT_DEST[role], gold = GOLDEN_DEST[role], from = dayColors[role];
        if (!from || !targets.length) continue;
        for (const c of targets) {
          c.copy(from);
          if (gold) c.lerp(gold.color, g * gold.k);
          if (dest) c.lerp(dest.color, n * dest.k);
        }
      }
    }
    hemi.intensity = (1.05 - 0.45 * n + 0.08 * g * (1 - n)) * LIGHT.hemi;
    hemi.color.copy(LIGHT_DAY.hemiSky).lerp(LIGHT_GOLDEN.hemiSky, g).lerp(LIGHT_NIGHT.hemiSky, n);
    hemi.groundColor.copy(LIGHT_DAY.hemiGround).lerp(LIGHT_GOLDEN.hemiGround, g).lerp(LIGHT_NIGHT.hemiGround, n);
    sun.color.copy(LIGHT_DAY.sun).lerp(LIGHT_GOLDEN.sun, g).lerp(LIGHT_NIGHT.sun, n);
    // Low sun toward the bay (-z): longer shading falloff at golden.
    sun.position.set(12 - 24 * g, 20 - 11 * g, 8 - 2 * g);
    if (PBR) sun.position.multiplyScalar(1.9); // direction unchanged; the shadow camera needs to stand outside the island
    const weatherSun = econ.weather === 1 ? 1.0 : econ.weather === 2 ? 1.2 : 1.4;
    sun.intensity = weatherSun * (1 - 0.45 * n) * (1 + 0.22 * g * (1 - n)) * LIGHT.sun * (1 - LIGHT.moon * n);
    if (night) night.setFactor(n, econ.houses ?? 1, g);
    if (sky) sky.setPhase(n, g);
    if (skyLight) skyLight.set(Math.min(2, Math.max(0, g * (1 - n) + 2 * n)), sun.position);
    if (bridgeTraffic) bridgeTraffic.setNight(n);
    if (diamond) diamond.setNight(n);
    if (wind) wind.setLight(n, g);
    if (PBR) causticsDay.value = 1 - 0.82 * n;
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
    ground: isIsland ? [] : [groundTop.material.color], // skirt vertex colours carry sand, not season-tinted
    groundIsland: isIsland ? [groundTop.material.color] : [],
  };
  for (const { mat, role } of seasonVegMats) (seasonTargets[role] ??= []).push(mat.color);
  let seasonFrom = {}; // role -> THREE.Color snapshot at transition start
  let seasonToIdx = seasonIdx(econ.season, 0);
  let seasonFromIdx = seasonToIdx;
  let seasonProgress = 1;
  let seasonStartAt = null;
  function snapshotSeason() {
    const snap = {};
    for (const [role, targets] of Object.entries(seasonTargets)) {
      if (targets.length) snap[role] = targets[0].clone();
    }
    return snap;
  }
  // Destination colours precomputed once per palette: applySeason ran
  // `new THREE.Color(hex)` per role per frame (~14 x 216 frames per
  // transition, and every frame forever under the seasonPin harness).
  const SEASON_DEST = SEASON_PALETTES.map((pal) =>
    Object.fromEntries(Object.entries(pal).map(([r, hex]) => [r, new THREE.Color(hex)])));
  let lastSeasonApply = null; // {p, toIdx, from} — skip identical re-apply
  function applySeason(p) {
    seasonProgress = Math.min(1, Math.max(0, p));
    if (lastSeasonApply && lastSeasonApply.p === seasonProgress
      && lastSeasonApply.toIdx === seasonToIdx && lastSeasonApply.from === seasonFrom) return;
    lastSeasonApply = { p: seasonProgress, toIdx: seasonToIdx, from: seasonFrom };
    const to = SEASON_DEST[seasonToIdx];
    for (const ch of SEASON_CHANNELS) {
      const local = smooth01((seasonProgress - ch.start) / ch.duration);
      for (const role of ch.roles) {
        const from = seasonFrom[role];
        const targets = seasonTargets[role];
        if (!from || !targets || !targets.length) continue;
        for (const c of targets) c.copy(from).lerp(to[role], local);
      }
    }
    // Sand blending fades out as winter arrives (season-aware).
    const groundLocal = smooth01((seasonProgress - 0.2) / 0.7);
    const winterness = (seasonFromIdx === 3 ? 1 : 0) * (1 - groundLocal)
      + (seasonToIdx === 3 ? 1 : 0) * groundLocal;
    updateSandColors(1 - winterness);
    dayColors = snapshotSeason(); // season day colours, pre-night
    if (nightFactor > 0 || goldenFactor > 0) applyNight(nightFactor, goldenFactor);
  }
  function startSeasonTransition(toIdx, now) {
    seasonFromIdx = seasonToIdx;
    seasonFrom = snapshotSeason(); // mid-transition change: no jump back
    seasonToIdx = toIdx;
    if (noSeasonTrans) { applySeason(1); seasonStartAt = null; return; }
    seasonStartAt = now;
    applySeason(0);
  }
  // Initial state: snap to the loaded season (or the harness pin pair).
  if (seasonPin !== null) {
    const fromIdx = seasonIdx(seasonParams.get('seasonfrom'), 0);
    seasonFromIdx = fromIdx;
    seasonToIdx = seasonIdx(seasonParams.get('seasonto'), (fromIdx + 1) % 4);
    seasonFrom = Object.fromEntries(
      Object.entries(SEASON_PALETTES[fromIdx]).map(([r, hex]) => [r, new THREE.Color(hex)]));
    applySeason(seasonPin);
  } else {
    seasonFrom = snapshotSeason();
    applySeason(1);
  }
  if (PBR) applyNight(0, 0); // a day start never crossed a night value, so nothing had baked the sky light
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
  if (window.__townplace) {
    window.__townplace.night = {
      get factor() { return nightFactor; },
      mode: noNight ? 'off' : nightPin !== null ? 'pin' : 'auto-480s',
      cycleAt: nightCycle,
      goldenCycleAt: goldenCycle,
      get golden() { return goldenFactor; },
      setFactor: (n, g) => { nightManual = Math.min(1, Math.max(0, n)); if (g !== undefined) goldenManual = Math.min(1, Math.max(0, g)); applyNight(nightManual, goldenManual ?? goldenFactor); },
      stats: night ? night.stats : null,
    };
    window.__townplace.sky = sky ? sky.stats : null;
    window.__townplace.wind = wind ? wind.stats : null;
  }
  // River: paper ribbon segments across the south; bridge is an extra build.
  // Length segments (~1m) are load-bearing in planet mode: the bend is
  // per-vertex, so an unsegmented 8m box is a chord that sinks up to
  // 0.25m below the curved terrain mid-segment and the river vanishes
  // under the ground (uyu 2026-12-18). Segmented, it rides the dome.
  // River body (uyu 2026-12-18): the old three flat boxes ended
  // mid-grass at x=+-12 with hard green/blue edges and no flow.
  // Now one terrain-hugging ribbon: wet-sand bank underlay (matches
  // the shore band colour), vertex-colour water (pale centre sheen,
  // deeper edges), ends extended down the skirt into the sea, and
  // 16 instanced flow dashes drifting downstream (1 draw call).
  // Sampled every ~0.5m so the planet bend stays glued (#216).
  // Rollback: ?noriverfx=1 restores the three boxes.
  const noRiverFx = new URLSearchParams(location.search).get('noriverfx') === '1';
  let updateRiverFlow = () => {};
  if (noRiverFx || !Array.isArray(island.river) || island.river.length < 2) {
    for (let i = 0; i + 1 < island.river.length; i++) {
      const a = island.river[i], b = island.river[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 1.1, Math.ceil(len), 1, 1), paper(0x7fc8e8));
      seg.position.set((a.x + b.x) / 2, groundY((a.x + b.x) / 2, (a.z + b.z) / 2, LIFT.river), (a.z + b.z) / 2);
      seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      scene.add(seg);
    }
  } else {
    const pts = island.river.map((q) => ({ x: q.x, z: q.z }));
    const ext = (a, b, run = 4.2) => { const dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz); return { x: a.x + dx / l * run, z: a.z + dz / l * run }; };
    const path = [ext(pts[0], pts[1], RIVER_ENDS[0]?.run), ...pts, ext(pts[pts.length - 1], pts[pts.length - 2], RIVER_ENDS[1]?.run)];
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const total = cum[cum.length - 1];
    const at = (s) => {
      s = Math.min(total, Math.max(0, s));
      let i = 1; while (cum[i] < s) i++;
      const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
      const a = path[i - 1], b = path[i];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      return { x: a.x + dx * t, z: a.z + dz * t, tx: dx / l, tz: dz / l };
    };
    const ribbon = (halfW, lift, cols, code) => {
      const offs = cols.length === 3 ? [-halfW, 0, halfW] : [-halfW, halfW];
      const pos = [], col = [], idx = [], c = cols.map((h) => new THREE.Color(h));
      const steps = Math.ceil(total / 0.5);
      for (let k = 0; k <= steps; k++) {
        const q = at(total * k / steps);
        offs.forEach((o, j) => {
          const x = q.x - q.tz * o, z = q.z + q.tx * o;
          // Down the beach the ground is made of bigger triangles than the
          // river and came through it in slivers: ride a little higher there.
          // Out at sea the bank goes under and only the water runs on.
          const gy = heightAt(x, z), sunk = code === 'sand' && gy < TERRAIN.seaY + 0.01;
          const slope = BIG_ISLAND ? 0.09 * smooth01((Math.hypot(x, z) - TERRAIN.topR) / 0.8) : 0;
          const bed = code === 'sand' && o === 0 ? 0.1 : 0; // the bank spans the river: in a dip its flat middle showed through
          pos.push(x, sunk ? TERRAIN.seaY - 0.12 : Math.max(gy + lift + slope - bed, TERRAIN.seaY + 0.03 - bed), z);
          col.push(c[j].r, c[j].g, c[j].b);
        });
        if (k < steps) for (let j = 0; j + 1 < offs.length; j++) {
          const a0 = k * offs.length + j, b0 = a0 + offs.length;
          idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = sharedMaterial(paper(0xffffff), code); m.vertexColors = true; m.side = THREE.DoubleSide;
      return new THREE.Mesh(g, m);
    };
    scene.add(ribbon(0.85, LIFT.river - 0.012, [0xd6bd92, 0xd6bd92, 0xd6bd92], 'sand')); // wet bank
    const riverWater = ribbon(0.55, LIFT.river + 0.008, PBR ? [0x5fb3ae, 0x3f93a0, 0x5fb3ae] : [0x6fb9dd, 0x9fd8f2, 0x6fb9dd]); // water
    waterSurface(THREE, riverWater.material, { time: seaTime, scale: 0.34, lean: 0.3, rough: 0.16, key: 'river' });
    scene.add(riverWater);
    const DASHES = 16;
    const flow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.02, 0.09), paper(0xffffff), DASHES);
    flow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(flow);
    const dummy = new THREE.Object3D();
    updateRiverFlow = () => {
      for (let i = 0; i < DASHES; i++) {
        const s = ((econ.time * 0.7 + i * total / DASHES) % total + total) % total;
        const q = at(s), lat = (i % 2 ? 0.22 : -0.22);
        const x = q.x - q.tz * lat, z = q.z + q.tx * lat;
        const edge = Math.min(1, Math.min(s, total - s) / 2.5); // fade into the sea
        dummy.position.set(x, groundY(x, z, LIFT.river + 0.03), z);
        dummy.rotation.set(0, -Math.atan2(q.tz, q.tx), 0);
        dummy.scale.setScalar(Math.max(0.001, edge));
        dummy.updateMatrix(); flow.setMatrixAt(i, dummy.matrix);
      }
      flow.instanceMatrix.needsUpdate = true;
    };
    updateRiverFlow();
  }
  // Bridge mesh built in 41-buildings (baked parts); visible once built.
  const plazaMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.06, 24), sharedMaterial(paper(0xe8dcc3), 'paving_stones'));
  plazaMesh.position.set(island.center.x, groundY(island.center.x, island.center.z, LIFT.plaza), island.center.z);
  plazaMesh.visible = false;
  scene.add(plazaMesh);
  const roadMeshes = [];
  const mkRoad = (x, z, len, rot) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, len, 1, 1, Math.ceil(len)), paper(0xd8c9a3)); // segmented: planet bend, see river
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
    const approach = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 6.6, 1, 1, 7), sharedMaterial(paper(0xe8dcc3), 'paving_stones')); // segmented: planet bend, see river
    approach.position.set(3.5, groundY(3.5, 8.2, LIFT.approach), 8.2);
    scene.add(approach);
  } else {
    const approach = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 8.5, 1, 1, 9), sharedMaterial(paper(0xe8dcc3), 'paving_stones')); // segmented: planet bend, see river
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
    // Dirty check: entries are static buildings/trees; only fall or
    // visibility changes move a disc. Unchanged frame skips the
    // 79-entry rewrite + 5KB re-upload.
    let dirty = false;
    shadowEntries.forEach((e, i) => {
      const fall = e.obj.userData.fall ?? 0;
      const s = e.obj.visible ? Math.max(0, 1 - fall) * (e.obj.userData.shadowScale ?? 1) : 0;
      const sx = e.obj.position.x + e.dx, sz = e.obj.position.z + e.dz;
      if (e._rs === s && e._rx === sx && e._rz === sz) return;
      e._rs = s; e._rx = sx; e._rz = sz; dirty = true;
      shadowDummy.position.set(sx, groundY(sx, sz, LIFT.shadow), sz);
      shadowDummy.scale.set(e.rx * s, 1, e.rz * s);
      shadowDummy.updateMatrix();
      shadowMesh.setMatrixAt(i, shadowDummy.matrix);
    });
    if (dirty) { shadowMesh.instanceMatrix.needsUpdate = true; if (sunShadow) sunShadow.touch(); }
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
    updateRiverFlow();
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
    [facilityMeshes.earth, '土·土木工程：解鎖道路升級 (U)'],
    [shrineGroup, '神社：淨化季節天氣懲罰、覆蓋周邊地塊'],
  ];
  if (diamond) buildingMeshes.push([diamond.group,
    '鑽石山（概念地標，非真地理）：西山脈坡腳的晶體山，夜間礦脈發光']);
  if (isIsland && islandHall) buildingMeshes.push([islandHall, '本殿：淨化中心，G 舉行淨化祭'], [islandTorii, '鳥居：神道島入口']);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    // Coarse filter: only objects the handler below can select. The old
    // whole-scene recursive raycast tested every mesh/instance (terrain,
    // water, shadows, decor) on each click; non-selectable hits were
    // skipped by the loop anyway, so filtering preserves the result.
    const pickTargets = [];
    for (const [g] of buildingMeshes) if (g) pickTargets.push(g);
    if (monumentMesh) pickTargets.push(monumentMesh);
    if (mikoMesh) pickTargets.push(mikoMesh);
    for (const g of villagerMeshes) pickTargets.push(g);
    if (villagerParts) for (const part of villagerParts) for (const inst of part.sets) pickTargets.push(inst);
    if (vegParts) for (const part of vegParts) for (const inst of part.sets) pickTargets.push(inst);
    for (const g of treeMeshes.values()) pickTargets.push(g);
    for (const g of bushMeshes.values()) pickTargets.push(g);
    const hits = raycaster.intersectObjects(pickTargets, true);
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
      for (const [g, text] of buildingMeshes) if (g.visible && (g === h.object || g.children.includes(h.object))) { selected = text; buildingHit = true; break; }
      if (buildingHit) break;
      let matched = false;
      // Instanced vegetation: instanceId is the tree/bush index.
      // Only the LOD-active set counts (the hidden set raycasts too).
      const vegPart = h.object.userData && h.object.userData.vegPart;
      if (vegPart && h.instanceId !== undefined && h.object === vegPart.sets[lodFar ? 1 : 0]) {
        if (vegPart.kind === 'tree') {
          const t = treeList[h.instanceId];
          if (t) { selected = t.farBank && t.locked ? '樹：對岸樹林，需建橋擴大到對岸才可砍' : `樹：木材 ${t.alive ? t.wood : 0}`; matched = true; }
        } else {
          const b = bushList[h.instanceId];
          if (b) { selected = `灌木：食物 ${b.food}`; matched = true; }
        }
      }
      if (!matched) for (const t of island.trees) if (treeMeshes.get(t.id) === h.object || treeMeshes.get(t.id).children.includes(h.object)) { selected = t.farBank && t.locked ? '樹：對岸樹林，需建橋擴大到對岸才可砍' : `樹：木材 ${t.alive ? t.wood : 0}`; matched = true; break; }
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
  // cylinder/cone radial 4. Switch far at camera distance >=42,
  // back near at <=36 (default camera dist 34.1 stays high; hysteresis,
  // no flicker on the boundary). Threshold raised 34/28 -> 42/36
  // (2026-12-18): default camera sat just past 34, opening frame was
  // the low-segment version. Big island: camera x1.35 (dist 46.0),
  // thresholds x1.35 -> 57/49 for the same opening-frame guarantee.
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
  // Frame-budget geometry queue (uyu 2026-12-18: don't build many
  // geometries in one frame). Jobs run in frameBody, max 3 or 2ms
  // per frame; a 60-geo LOD burst (~0.88ms bench) spreads over ~20
  // frames at ~27us each instead of one peak frame.
  const geoJobs = [];
  function processGeoJobs() {
    const t0 = performance.now();
    let done = 0;
    while (geoJobs.length && done < 3 && performance.now() - t0 < 2) {
      geoJobs.shift()(); done++;
    }
  }
  function lodEligible(geo) {
    const prm = geo.parameters || {};
    return (geo.type === 'SphereGeometry' && prm.radius <= 0.7 && prm.widthSegments >= 6)
      || (geo.type === 'CylinderGeometry' && Math.max(prm.radiusTop, prm.radiusBottom) <= 0.55 && prm.height <= 1.6 && prm.radialSegments >= 6)
      || (geo.type === 'ConeGeometry' && prm.radius <= 0.55 && prm.height <= 1.6 && prm.radialSegments >= 6);
  }
  function lodScan() {
    scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || lodRegistry.has(o)) return;
      if (!lodEligible(o.geometry)) return;
      const pair = { high: o.geometry, low: null };
      lodRegistry.set(o, pair); // reserve now, build via queue
      geoJobs.push(() => {
        const low = lodLowGeometry(pair.high);
        if (!low) return;
        pruneGeometryAttributes(o); // high geo, in case it was dynamic
        if (!keepAttrs) { low.deleteAttribute('normal'); low.deleteAttribute('uv'); }
        pair.low = low;
        if (lodFar) o.geometry = low;
      });
    });
  }
  function updateLod() {
    if (noLod) return;
    lodFrame++;
    const dist = camera.position.length();
    const wantFar = lodFar ? dist > (BIG_ISLAND ? 49 : 36) : dist >= (BIG_ISLAND ? 57 : 42);
    if (wantFar !== lodFar) {
      lodFar = wantFar;
      lodScan();
      for (const [mesh, pair] of lodRegistry) if (pair.low) mesh.geometry = lodFar ? pair.low : pair.high;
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
  // TP03: granted flag lives in econ (serialized), not a closure, so a
  // reload/re-apply cannot re-grant. Old saves default false (55-save).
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
    // Never negative: after a slow start the first frame's timestamp can lie
    // before `last`. exp(+) then threw every tree to fall = -5.9, which blew
    // their shadow discs up to seven times the size until they eased back.
    let dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
    last = now;
    if (!paused) {
      if (!econ.outcome) stepWorld(island, econ, villagers, dt * speed);
      stepEcon(econ, dt * speed);
    }
    const eventActive = eventBanner.frame(now);
    if (!proof) controls.update(); // proof cams stay fixed
    // Ticket A visual feedback: felled trees topple and sink, harvested
    // bushes shrink; R snaps visuals back to the current world state.
    // Frame-independent damp: alpha = 1-exp(-k*dt) converges identically
    // at any frame rate (old alpha=min(1,dt*k) spread 0.008 over
    // 24-240fps after 1s, and jumped 0.40 in one clamped 0.1s frame).
    // Paused freezes the feedback with the sim (doves already gate on
    // paused); speed scales it like stepWorld. Epsilon snap lets the
    // value actually arrive, so settled vegetation skips the instance
    // rewrite (436 setMatrixAt + full buffer re-upload per frame,
    // seed 1) until a fall/scale/visible value really changes — the
    // rendered-value comparison also catches the R-key snap.
    const vegDt = paused ? 0 : dt * speed;
    const fallAlpha = 1 - Math.exp(-3 * vegDt);
    const bushAlpha = 1 - Math.exp(-4 * vegDt);
    let vegDirty = false;
    for (const t of island.trees) {
      const g = treeMeshes.get(t.id);
      const target = t.alive ? 0 : 1;
      let fall = g.userData.fall ?? 0;
      fall += (target - fall) * fallAlpha;
      if (Math.abs(target - fall) < 0.001) fall = target;
      g.userData.fall = fall;
      g.rotation.z = fall * 1.35;
      g.position.y = (g.userData.baseY ??= heightAt(t.x, t.z)) - fall * 0.5;
      g.visible = fall < 0.98;
      if (g.userData.renderedFall !== fall || g.userData.renderedVisible !== g.visible) {
        g.userData.renderedFall = fall;
        g.userData.renderedVisible = g.visible;
        vegDirty = true;
      }
    }
    for (const b of island.bushes) {
      if (b.farm) continue;
      const m = bushMeshes.get(b.id);
      const target = b.food > 0 ? 1 : 0.35;
      let s = m.scale.x + (target - m.scale.x) * bushAlpha;
      if (Math.abs(target - s) < 0.001) s = target;
      m.scale.set(s, s, s);
      m.visible = s > 0.36;
      if (m.userData.renderedScale !== s || m.userData.renderedVisible !== m.visible) {
        m.userData.renderedScale = s;
        m.userData.renderedVisible = m.visible;
        vegDirty = true;
      }
    }
    if (vegDirty) updateVegInstances(); // instance matrices follow the proxies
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
    const nTarget = noNight ? 0
      : nightManual !== null ? nightManual
      : nightPin !== null ? nightPin : nightCycle(econ.time);
    const gTarget = noGolden || noNight ? 0
      : goldenManual !== null ? goldenManual
      : goldenPin !== null ? goldenPin : goldenCycle(econ.time);
    if (Math.abs(nTarget - nightFactor) > 0.0005 || Math.abs(gTarget - goldenFactor) > 0.0005 || !dayColors) applyNight(nTarget, gTarget);
    else { // weather can change under a steady night factor
      const weatherSun = econ.weather === 1 ? 1.0 : econ.weather === 2 ? 1.2 : 1.4;
      sun.intensity = weatherSun * (1 - 0.45 * nightFactor) * (1 + 0.22 * goldenFactor * (1 - nightFactor)) * LIGHT.sun * (1 - LIGHT.moon * nightFactor);
    }
    houseMeshes.forEach((hm, i) => { hm.visible = !isIsland && i < (econ.houses ?? 1); });
    bridgeMesh.visible = hasBridge(econ);
    const buildings = contentBuildings(econ);
    marketMesh.visible = !isIsland && buildings.market;
    wellMesh.visible = !isIsland && buildings.well;
    shedMesh.visible = !isIsland && buildings.shed;
    const fac = facilities(econ);
    for (const [name, g] of Object.entries(facilityMeshes)) g.visible = !isIsland && !!fac[name];
    const shrineBuilt = !isIsland && !!fac.shrine;
    if (shrineBuilt && assembly.wasBuilt === false && !assembly.noAssembly && assembly.pin === null) {
      assembly.startAt = now; // unbuilt->built transition: play the timeline
    }
    assembly.wasBuilt = shrineBuilt;
    if (shrineBuilt) {
      if (assembly.pin !== null) assembly.apply(assembly.pin);
      else if (assembly.startAt !== null) {
        const p = (now - assembly.startAt) / assembly.MS;
        assembly.apply(p);
        if (p >= 1) assembly.startAt = null;
      } else if (assembly.progress !== 1) assembly.apply(1);
    }
    shrineGroup.visible = shrineRing.visible = shrineBuilt;
    for (const b of farmPlots) {
      const g = farmMeshes.get(b.id);
      g.visible = !b.locked;
      // Growth stage reads on the crop half only (soil/props stay
      // put): ready = full height, regrowing = sprout-to-tall by
      // time left until regrowAt (farm regrow is 30-45s).
      const s = b.food > 0 ? 1
        : Number.isFinite(b.regrowAt) ? Math.min(0.9, Math.max(0.18, 1 - (b.regrowAt - econ.time) / 45))
        : 0.3;
      const crops = g.userData.crops;
      if (crops) crops.scale.set(0.65 + 0.35 * s, s, 0.65 + 0.35 * s);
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
      // Heading + working pose (silhouette report): villagers used
      // to walk sideways/backwards (no facing rotation, mean error
      // 90deg) and working read as idle standing. Heading lerps
      // toward velocity direction (k=8/s, <5deg in ~0.4s); working
      // gets a chop cycle — torso lean 0.15..0.65 rad at 0.8 Hz,
      // both arms swinging in phase — through the existing limb
      // pivots + instanced-part lean. Zero new draw calls.
      // Rollback: ?novillagerpose=1.
      if (!noVillagerPose) {
        const ud = m.userData;
        const dx = v.x - (ud.prevX ?? v.x), dz = v.z - (ud.prevZ ?? v.z);
        ud.prevX = v.x; ud.prevZ = v.z;
        if (!paused && dx * dx + dz * dz > 1e-8) {
          const target = Math.atan2(dx, dz); // model faces +z
          let d = target - (ud.heading || 0);
          d = Math.atan2(Math.sin(d), Math.cos(d));
          ud.heading = (ud.heading || 0) + d * (1 - Math.exp(-8 * dt * speed));
        }
        const working = v.state === 'working' && !eventActive;
        const chop = working ? Math.sin(now / 1000 * Math.PI * 2 * 0.8 + i * 1.7) : 0;
        const leanTarget = working ? 0.4 + 0.25 * chop : 0;
        ud.lean = (ud.lean || 0) + (leanTarget - (ud.lean || 0))
          * (1 - Math.exp(-10 * (paused ? 0 : dt)));
        ud.chop = working ? chop : null;
        if (!villagerParts) { // per-mesh rollback path
          m.rotation.y = ud.heading || 0;
          m.rotation.x = (ud.lean || 0) * 0.6;
        }
      }
      if (limbs && limbs.armL && limbs.armR && limbs.legL && limbs.legR) {
        const moving = v.state === 'toTarget' || v.state === 'toDrop';
        v.walkPhase = (v.walkPhase || 0) + (moving && !paused ? dt * speed * 9 : 0);
        const swing = moving ? Math.sin(v.walkPhase) * 0.55 : 0;
        limbs.armL.rotation.x = swing;
        limbs.armR.rotation.x = -swing;
        limbs.legL.rotation.x = -swing;
        limbs.legR.rotation.x = swing;
        if (!noVillagerPose && m.userData.chop !== null && m.userData.chop !== undefined) {
          const chopArm = -0.7 + 0.65 * m.userData.chop;
          limbs.armL.rotation.x = chopArm;
          limbs.armR.rotation.x = chopArm;
        }
        // Event reaction: arms up + small hop while the banner shows.
        // Join banner: the newcomer (lastJoin.count - 1) hops higher
        // (0.18 vs 0.09) so the eye finds who just walked in.
        if (eventActive) {
          limbs.armL.rotation.x = -2.6;
          limbs.armR.rotation.x = -2.6;
          const newcomer = eventBanner.state.kind === 'join' && i === (econ.lastJoin?.count ?? 0) - 1;
          m.position.y += Math.abs(Math.sin(now / 180 + i)) * (newcomer ? 0.18 : 0.09);
        }
      }
    });
    updateVillagerInstances(eventActive);
    if (reefCloud && !paused) reefCloud.update(now);
    if (sky && !paused) sky.update(now);
    if (wind && !paused) wind.update(now, nightFactor, goldenFactor);
    if (bridgeTraffic && !paused) bridgeTraffic.update(now);
    if (doves && !paused) {
      for (const s of doveHouseSpots) s.active = s.house.visible;
      doves.update(now, noDoveHabit ? null : { night: nightFactor, villagers });
    }
    if (habitat && !paused) habitat.update(now, nightFactor);
    if (hydro && !paused) hydro.update(now);
    if (mangroveSet && !paused) mangroveSet.update(now, nightFactor);
    if (fishSet && !paused) fishSet.update(now, nightFactor);
    if (valleySet) valleySet.update(goldenFactor, nightFactor);
    if (humangeoSet) humangeoSet.update(econ, goldenFactor, nightFactor);
    consoleTimer -= dt;
    if (consoleTimer <= 0) { consoleTimer = 0.25; refreshConsole(); applyConsoleOffset(); }
    // Shrine island: miko idle bob, and the fulfilled-visit reward.
    if (isIsland && mikoMesh) mikoMesh.position.y = heightAt(mikoMesh.position.x, mikoMesh.position.z) + Math.sin(now / 500) * 0.03;
    if (isIsland && econ.visitOutcome === 'fulfilled' && !econ.shrineRewardGranted) {
      econ.shrineRewardGranted = true;
      try { if (!localStorage.getItem(SHRINE_REWARD_KEY)) localStorage.setItem(SHRINE_REWARD_KEY, JSON.stringify(shrineReward())); } catch { /* ignore */ }
      say('滿願！帶回信任 +1（返回主島生效）');
    }
    if (isIsland && econ.visitOutcome === 'ended' && !visitSaid) {
      visitSaid = true;
      say('造訪結束：糧食耗盡，無獎勵');
    }
    const parts = hudParts(seed, econ, { feedback: feedbackBox.current(now) });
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
    planetUniform.value = planetBend * planetBend * (3 - 2 * planetBend); seaTime.value = window.__waveTimePin ?? waveTimePin ?? performance.now() / 1000;
    updateLod();
    processGeoJobs();
    if (!proof) dynRes.frame(now);
    noteFrame(now);
    if (sunShadow) sunShadow.frame();
    pace(dynRes.stats, dof);
    renderFrame();
    markMilestone('firstFrame');
    proofFrame(now);
  }

  // Subtle depth of field (2026-12-18, dof prototype): miniature
  // paper-model softening only — island stays sharp, distant
  // ridges/bridge and near foreground soften. Focus follows the
  // camera-to-controls.target distance every frame; aperture/maxblur
  // ease from the overview values (0.35/0.006, near-invisible in
  // gameplay view) to the low-camera values (0.55/0.008) as the
  // polar angle drops toward the horizon. Scene renders into a
  // full-res WebGL2 target with samples=4 (restores the canvas MSAA
  // lost by rendering to texture) plus a DepthTexture (no depth
  // prepass); the 32-tap gather runs at half resolution and a
  // full-res composite mixes sharp/blurred by circle of confusion,
  // so in-focus pixels never pass through the half-res buffer.
  // Cost: +2 draw calls, +1 program (shared by both quad passes via
  // uMode), RT memory ~2.25x the drawing buffer. Rollback:
  // ?nodof=1 renders straight to canvas as before.
  const noDof = new URLSearchParams(location.search).get('nodof') === '1';
  let dof = null;
  if (!noDof || PBR) { // PBR always needs the last pass (tone curve); ?nodof=1 then only drops the blur
    const hdr = hdrType(THREE, renderer);
    const dbSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    const colorRT = new THREE.WebGLRenderTarget(dbSize.x, dbSize.y, { samples: dynRes.stats.dofEco ? 2 : 4, type: hdr });
    colorRT.depthTexture = new THREE.DepthTexture(dbSize.x, dbSize.y);
    const blurRT = new THREE.WebGLRenderTarget(
      Math.max(1, dbSize.x >> 1), Math.max(1, dbSize.y >> 1),
      { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: hdr });
    // Glow: what is brighter than white, at a quarter size, spread by the
    // target's own mip chain. +1 draw call, no blur passes.
    const glowRT = GLOW && hdr === THREE.HalfFloatType ? new THREE.WebGLRenderTarget(
      Math.max(1, dbSize.x >> 2), Math.max(1, dbSize.y >> 2),
      { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, type: hdr, depthBuffer: false }) : null;
    const quadScene = new THREE.Scene();
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const dofMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: colorRT.texture },
        tBlur: { value: blurRT.texture },
        tDepth: { value: colorRT.depthTexture },
        uFocus: { value: 34 }, uAperture: { value: 0.35 },
        uMaxBlur: { value: 0.006 }, uTaps: { value: dynRes.stats.dofEco ? 16 : 32 }, uNear: { value: camera.near },
        uFar: { value: camera.far }, uAspect: { value: dbSize.x / dbSize.y },
        uMode: { value: 0 }, tGlow: { value: glowRT ? glowRT.texture : null }, uGlow: { value: glowRT ? 1 : 0 }, uExposure: { value: 1 }, ...(FINISH ? corners : {}),
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tColor, tBlur, tDepth;
        uniform float uFocus, uAperture, uMaxBlur, uTaps, uNear, uFar, uAspect, uMode, uGlow, uExposure;
        uniform sampler2D tGlow;
        ${PBR ? GRADE_GLSL : ''}
        float viewZ(float d){ return (uNear * uFar) / ((uFar - uNear) * d - uFar); }
        float cocAt(vec2 uv){
          float dist = -viewZ(texture2D(tDepth, uv).x);
          return clamp(abs(dist - uFocus) / uFocus * uAperture, 0.0, 1.0);
        }${CORNER_HEAD}
        void main(){
          float coc = cocAt(vUv);
          if (uMode < 0.5) {
            // Half-res gather: poisson disc scaled by CoC (32 taps,
            // 16 in DOF eco tier).
            float r = coc * uMaxBlur;
            vec3 col = texture2D(tColor, vUv).rgb;
            if (r > 0.0004) {
              vec3 acc = col;
              for (int i = 0; i < 32; i++) {
                float fi = float(i);
                if (fi >= uTaps) break;
                float ang = fi * 2.39996;
                float rad = sqrt((fi + 0.5) / uTaps);
                vec2 off = vec2(cos(ang), sin(ang) / uAspect) * rad * r;
                acc += texture2D(tColor, vUv + off).rgb;
              }
              col = acc / (uTaps + 1.0);
            }
            gl_FragColor = vec4(col, 1.0);${CORNER_HALF}
          } else if (uMode > 1.5) {
            vec3 c = min(texture2D(tColor, vUv).rgb, 8.0);
            gl_FragColor = vec4(c * smoothstep(0.95, 1.8, max(c.r, max(c.g, c.b))), 1.0);
          } else {
            // Full-res composite: sharp where in focus.
            vec3 sharp = texture2D(tColor, vUv).rgb;
            vec3 blurred = texture2D(tBlur, vUv).rgb;
            vec3 seen = mix(sharp, blurred, smoothstep(0.05, 0.85, coc));
            ${CORNER_FULL}
            ${PBR ? `vec3 glow = vec3(0.0);
            if (uGlow > 0.0) glow = (textureLod(tGlow, vUv, 1.0).rgb * 0.5 + textureLod(tGlow, vUv, 2.5).rgb * 0.3 + textureLod(tGlow, vUv, 4.0).rgb * 0.2) * 0.35 * uGlow;
            seen = grade(seen, glow, uExposure);` : ''}
            gl_FragColor = vec4(seen, 1.0);
            #include <colorspace_fragment>
          }
        }`,
    });
    quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dofMat));
    dof = {
      stats: { on: true, focus: 34, aperture: 0.35, maxblur: 0.006,
        samples: dynRes.stats.dofEco ? 2 : 4, eco: dynRes.stats.dofEco },
      setEco(eco) {
        if (dof.stats.eco === eco) return;
        dof.stats.eco = eco;
        dof.stats.samples = eco ? 2 : 4;
        colorRT.samples = dof.stats.samples;
        colorRT.dispose(); // reallocates at the new sample count
        dofMat.uniforms.uTaps.value = eco ? 16 : 32;
      },
      resize() {
        const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
        colorRT.setSize(sz.x, sz.y);
        blurRT.setSize(Math.max(1, sz.x >> 1), Math.max(1, sz.y >> 1));
        if (glowRT) glowRT.setSize(Math.max(1, sz.x >> 2), Math.max(1, sz.y >> 2));
        dofMat.uniforms.uAspect.value = sz.x / sz.y;
      },
      render() {
        const focus = camera.position.distanceTo(controls.target);
        const polar = controls.getPolarAngle();
        const lowT = smooth01((polar - 0.8) / 0.45); // overview -> low cam
        const aperture = noDof ? 0 : 0.35 + 0.2 * lowT;
        const maxblur = 0.006 + 0.002 * lowT;
        dofMat.uniforms.uFocus.value = focus;
        dofMat.uniforms.uAperture.value = aperture;
        dofMat.uniforms.uMaxBlur.value = maxblur;
        dof.stats.focus = focus;
        dof.stats.aperture = aperture;
        dof.stats.maxblur = maxblur;
        if (FINISH) aimCorners(THREE, camera, blurRT);
        renderer.setRenderTarget(colorRT);
        renderer.render(scene, camera);
        dofMat.uniforms.uMode.value = 0;
        // tBlur must not stay bound while blurRT is the framebuffer:
        // GL feedback loop (draw dropped, blur buffer stays black,
        // sky composites to black). Point it at the colour texture
        // for the gather pass; the branch never samples it there.
        dofMat.uniforms.tBlur.value = colorRT.texture;
        renderer.setRenderTarget(blurRT);
        renderer.render(quadScene, quadCam);
        if (glowRT) {
          dofMat.uniforms.tGlow.value = null; // same feedback rule as tBlur
          dofMat.uniforms.uMode.value = 2;
          renderer.setRenderTarget(glowRT);
          renderer.render(quadScene, quadCam);
          dofMat.uniforms.tGlow.value = glowRT.texture;
        }
        dofMat.uniforms.uExposure.value = 1.04 + 0.26 * goldenFactor + 0.5 * nightFactor;
        dofMat.uniforms.tBlur.value = blurRT.texture;
        dofMat.uniforms.uMode.value = 1;
        renderer.setRenderTarget(null);
        renderer.render(quadScene, quadCam);
      },
    };
    if (window.__townplace) { window.__townplace.dof = dof.stats; window.__townplace.dynRes = dynRes.stats; }
  }
  if (sunShadow) markShadows(scene, new Set([distantGroup, sky && sky.group, night && night.group].filter(Boolean)));
  if (PBR && window.__townplace) window.__townplace.pbr = { finish: finishStats, sky: skyLight.stats, shadow: sunShadow ? sunShadow.stats : null, glow: GLOW };
  // info.autoReset off + manual reset per frame: with the DOF passes
  // the default per-render reset would leave diagnostics/proof
  // reading only the final composite quad (1 call).
  renderer.info.autoReset = false;
  function renderFrame() {
    renderer.info.reset();
    if (dof) dof.render();
    else renderer.render(scene, camera);
  }
  pruneGeometryAttributes(scene); // before first render: no upload
  markMilestone('controllable'); // scene built, main button clickable
  requestAnimationFrame(frame);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    if (dof) dof.resize();
    applyConsoleOffset();
  });

}
