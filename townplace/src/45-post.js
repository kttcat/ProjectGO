// 45-post: renderer/post settings shell (gfx side).
//
// Dynamic resolution (2026-12-18 coast optimisation): the measured
// bottleneck is full-screen fill (DPR2 buffer + DOF passes), not
// coastal geometry, so quality scales by sustained frame time
// instead of a fixed pixel-ratio cap. Tiers step the pixel ratio
// down (cap -> 1.75 -> 1.5 -> 1.25 -> 1) and switch DOF to its eco
// setting (samples 2, 16-tap gather) from the 1.5 tier; sustained
// headroom steps back up one tier at a time. Rollback:
// ?nodynres=1 pins the old fixed cap; ?pr=N pins a fixed cap;
// ?dofeco=1 forces DOF eco from the start.
export function pixelRatioCap(search = location.search) {
  const pr = parseFloat(new URLSearchParams(search).get('pr') || '');
  return Number.isFinite(pr) && pr > 0 ? Math.min(pr, 2) : 2;
}

export function applyPost(renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, pixelRatioCap()));
  return renderer;
}

const TIER_CAPS = [2, 1.75, 1.5, 1.25, 1];

export function createDynamicResolution(renderer, { onChange = () => {}, search = location.search } = {}) {
  const params = new URLSearchParams(search);
  const cap = Math.min(devicePixelRatio || 1, pixelRatioCap(search));
  const fixed = params.get('nodynres') === '1' || params.has('pr');
  const tiers = TIER_CAPS.filter((t) => t <= cap + 1e-9);
  if (!tiers.length || tiers[0] < cap) tiers.unshift(cap);
  const stats = {
    on: !fixed, tier: 0, pixelRatio: cap, dofEco: params.get('dofeco') === '1',
    emaMs: 0, changes: 0,
  };
  let last = null;
  let warmup = 30; // ignore startup jank (generation, first uploads)
  let windowFrames = 0;
  let windowMs = 0;
  let badWindows = 0;
  let goodWindows = 0;
  let cooldown = 0;

  function applyTier(tier) {
    stats.tier = tier;
    stats.pixelRatio = Math.min(cap, tiers[tier]);
    stats.dofEco = params.get('dofeco') === '1' || stats.pixelRatio <= 1.5;
    stats.changes++;
    renderer.setPixelRatio(stats.pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
    onChange(stats);
  }

  return {
    stats,
    frame(now) {
      if (fixed) return;
      if (last === null) { last = now; return; }
      const dtMs = now - last;
      last = now;
      if (dtMs <= 0 || dtMs > 5000) return; // tab switch / debugger pause
      // Cap (not drop) very slow frames: a device at 4fps is exactly
      // who must step down, and one capped gap cannot fake a window.
      const cappedMs = Math.min(dtMs, 100);
      stats.emaMs = stats.emaMs ? stats.emaMs * 0.95 + cappedMs * 0.05 : cappedMs;
      if (warmup > 0) { warmup--; return; }
      if (cooldown > 0) cooldown--;
      windowFrames++;
      windowMs += cappedMs;
      if (windowFrames < 60) return;
      const avg = windowMs / windowFrames;
      windowFrames = 0;
      windowMs = 0;
      if (cooldown > 0) return;
      // Down fast (2 bad windows ~2s at 60fps), up slow (4 good
      // windows) so a 60Hz display hovering at vsync does not
      // oscillate tiers.
      if (avg > 20 && stats.tier < tiers.length - 1) {
        goodWindows = 0;
        if (++badWindows >= 2) { badWindows = 0; cooldown = 180; applyTier(stats.tier + 1); }
      } else if (avg < 17.2 && stats.tier > 0) {
        badWindows = 0;
        if (++goodWindows >= 4) { goodWindows = 0; cooldown = 180; applyTier(stats.tier - 1); }
      } else {
        badWindows = 0;
        goodWindows = 0;
      }
    },
  };
}
