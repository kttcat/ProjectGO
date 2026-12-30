import { facilities } from './20-econ.js';
// 50-input: URL/seed/region input shell + keyboard hotkeys (split
// cut 2: hotkeys moved out of 40-gfx; actions from 60-ui drawer).
export function readSeed() {
  // Numeric seeds stay numeric (legacy root, saves/balance unchanged);
  // anything else is a string seed label (?seed=元朗) hashed by
  // WorldSeedManager in 40-gfx. The old Number() path turned
  // ?seed=abc into NaN -> island seed 0 and a null save seed.
  const raw = new URLSearchParams(location.search).get('seed');
  if (raw === null || raw === '') return 1;
  return /^-?\d+$/.test(raw.trim()) ? Number(raw) : raw;
}

// Region switch: ?region=shrine-island loads the shrine island, no param
// or ?region=main loads the main island. An unknown region id is an
// error, never a silent fallback to the main island (draft §2.4).
export function readRegion() {
  const r = new URLSearchParams(location.search).get('region') || 'main';
  if (r !== 'main' && r !== 'shrine-island') throw new Error('未知區域：' + r);
  return r;
}

// Keyboard hotkeys. ctx: econ/island/isIsland refs, live accessors for
// paused/speed/frameFailed, veg() for the tree/bush proxy maps built
// later in 40-gfx (R key only, pressed after they exist).
export function setupHotkeys(ctx, actions) {
  const { econ, island, isIsland } = ctx;
  const { tryOrder, tryBuild, tryExpand, tryRoad, tryRite } = actions;
  addEventListener('keydown', (e) => {
    if (ctx.frameFailed) return;
    // Every hotkey here is one-shot: holding Space must not flip
    // pause at key-repeat rate (release state would depend on
    // repeat parity), and holding an order/build key must not
    // spam tryOrder/tryBuild. Same guard as TST compass/player.
    if (e.repeat) return;
    // Cmd/Ctrl/Alt combos (R reload, F find, W close…) are the
    // browser's, never game hotkeys; typing in a field likewise.
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.code === 'Space') { ctx.paused = !ctx.paused; e.preventDefault(); }
    if (e.key === '1') ctx.speed = 1;
    if (e.key === '2') ctx.speed = 1.5;
    if (e.key === '3') ctx.speed = 3;
    if (e.code === 'KeyF') tryOrder('food', '採糧');
    if (e.code === 'KeyW') tryOrder('wood', '採木');
    if (e.code === 'KeyB') tryOrder('build', '建造');
    if (e.code === 'KeyN') tryOrder('none', '無指令');
    if (e.code === 'KeyH' && actions.tryHelp) actions.tryHelp();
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
      for (const t of island.trees) { const g = ctx.veg().treeMeshes.get(t.id); g.userData.fall = t.alive ? 0 : 1; }
      for (const b of island.bushes) { if (b.farm) continue; const m = ctx.veg().bushMeshes.get(b.id); const s = b.food > 0 ? 1 : 0.35; m.scale.set(s, s, s); }
    }
  });
}
