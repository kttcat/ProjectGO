// 55-save: local save/load (seed + state delta, versioned).
import { defaultSave, validateSave } from './35-doll.js';
import { HEALTH_STORAGE_KEY } from './25-health.js';
// Local save storage: wrapped so a blocked localStorage never throws
// into the frame (this was the "storageGet is not defined" crash).
// Saves are per region: main island 'townplace_save', shrine island
// 'townplace_save_shrine-island' (draft §4.2). Moved from 40-gfx
// (split cut 1); keys and behaviour unchanged.
export const SAVE_KEY = 'townplace_save';
export const SHRINE_SAVE_KEY = 'townplace_save_shrine-island';
export function storageGet(key = SAVE_KEY) { try { return localStorage.getItem(key); } catch { return null; } }
export function storageSet(v, key = SAVE_KEY) { try { localStorage.setItem(key, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch { return false; } }
// Health input storage (local only, same wrapper; see 25-health).
export function healthGet() { try { return localStorage.getItem(HEALTH_STORAGE_KEY); } catch { return null; } }
export function healthSet(v) { try { localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify(v)); return true; } catch { return false; } }
export const SAVE_VERSION = 2;
// Layout version (external review 2026-12-18): tree/bush ids only
// mean something against the placement algorithm that produced
// them. 2026-12-18 placement changed wholesale (river avoidance,
// spacing, nudge, coverage relocation); saves from before carry
// no layoutVersion. On mismatch applySave restores economy only
// (uyu chose a) and skips tree/bush/villager state rather than
// stamping it onto different positions. Bump when placement
// changes again.
export const LAYOUT_VERSION = 1;
// Migration table: each step upgrades one version. v1 saves predate
// starving (#198); fill defaults instead of rejecting the save, so a
// version bump never throws away player progress. Unknown/future
// versions still reject (no guessing at a format we have not seen).
export const SAVE_MIGRATIONS = {
  1: (save) => {
    const econ = { ...(save.econ || {}) };
    if (econ.starving === undefined) econ.starving = false;
    econ.stats = { starvingTime: 0, ...(econ.stats || {}) };
    return { ...save, version: 2, econ };
  },
};
export function migrateSave(save) {
  if (!save || typeof save !== 'object' || !Number.isInteger(save.version)) return null;
  let cur = save;
  while (cur.version < SAVE_VERSION) {
    const step = SAVE_MIGRATIONS[cur.version];
    if (!step) return null;
    cur = step(cur);
  }
  return cur.version === SAVE_VERSION ? cur : null;
}
export function serializeGame(seed, island, econ, villagers, seedLabel) {
  // econ.island is a live reference for coverage recompute; it must not
  // enter the save (the island is rebuilt from the seed on load).
  // seed stays the numeric root; seedLabel keeps a string seed's
  // original text (?seed=元朗) for sharing. Old saves have no label
  // and load unchanged (applySave matches on the numeric seed).
  const { island: _dropIsland, ...econRest } = econ;
  return JSON.stringify({
    version: SAVE_VERSION,
    layoutVersion: LAYOUT_VERSION,
    seed,
    ...(seedLabel !== undefined && String(seedLabel) !== String(seed) ? { seedLabel: String(seedLabel) } : {}),
    econ: { ...econRest, developedPlots: [...(econ.developedPlots || [])] },
    trees: island.trees.map((t) => ({ id: t.id, alive: t.alive, locked: !!t.locked, regrowAt: t.regrowAt === Infinity ? null : (t.regrowAt ?? 0) })),
    bushes: island.bushes.map((b) => ({ id: b.id, food: b.food, locked: !!b.locked, regrowAt: b.regrowAt === Infinity ? null : b.regrowAt })),
    villagers: villagers.map((v, i) => ({ id: v.id, x: v.x, z: v.z, xp: v.xp || 0, doll: v.doll && validateSave(v.doll) ? v.doll : defaultSave(i) })),
  });
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export function applySave(save, island, econ, villagers, expectedSeed) {
  // Validate everything before mutating: a malformed save must leave
  // the current game untouched (no half-applied state).
  save = migrateSave(save);
  if (!save) return false;
  if (expectedSeed !== undefined && save.seed !== expectedSeed) return false;
  const se = save.econ;
  if (!se || typeof se !== 'object') return false;
  if (!isNum(se.food) || !isNum(se.wood) || !isNum(se.time)) return false;
  // Import tightening (external review 2026-12-18): reject absurd
  // hand-edited values instead of Object.assign-ing them blind.
  if (se.food < 0 || se.wood < 0 || se.time < 0) return false;
  for (const k of ['villagerCount', 'houses', 'farms', 'roadLevel', 'growthStage'])
    if (se[k] !== undefined && !(Number.isInteger(se[k]) && se[k] >= 0 && se[k] <= 64)) return false;
  if (se.built !== undefined && (typeof se.built !== 'object' || se.built === null || Array.isArray(se.built))) return false;
  if (se.stats !== undefined && (typeof se.stats !== 'object' || se.stats === null || Array.isArray(se.stats))) return false;
  // season/weather index SEASONS/WEATHERS directly; an out-of-range
  // hand-edited save would crash chainMultipliers on undefined.
  if (se.season !== undefined && !(Number.isInteger(se.season) && se.season >= 0 && se.season < 4)) return false;
  if (se.weather !== undefined && !(Number.isInteger(se.weather) && se.weather >= 0 && se.weather < 3)) return false;
  if (se.developedPlots !== undefined && (!Array.isArray(se.developedPlots) || se.developedPlots.some((p) => typeof p !== 'string'))) return false;
  if (!Array.isArray(save.trees) || !Array.isArray(save.bushes) || !Array.isArray(save.villagers)) return false;
  if (se.shrineRewardGranted !== undefined && typeof se.shrineRewardGranted !== 'boolean') return false;
  for (const st of save.trees) {
    if (!st || typeof st.id !== 'string') return false;
    if (st.regrowAt !== undefined && st.regrowAt !== null && !(isNum(st.regrowAt) && st.regrowAt >= 0)) return false;
  }
  for (const sb of save.bushes) {
    if (!sb || typeof sb.id !== 'string' || !isNum(sb.food) || sb.food < 0) return false;
    // regrowAt: null = Infinity (locked/farm), else finite >=0.
    // Missing (old saves) normalizes to 0 below, not reject.
    if (sb.regrowAt !== undefined && sb.regrowAt !== null && !(isNum(sb.regrowAt) && sb.regrowAt >= 0)) return false;
  }
  const seenVillager = new Set();
  for (const sv of save.villagers) {
    if (!sv || typeof sv.id !== 'string' || !isNum(sv.x) || !isNum(sv.z)) return false;
    if (sv.xp !== undefined && !(isNum(sv.xp) && sv.xp >= 0)) return false;
    if (seenVillager.has(sv.id)) return false;
    seenVillager.add(sv.id);
  }
  const { island: _foreignIsland, ...seClean } = se; // never import a foreign island ref
  Object.assign(econ, seClean);
  const layoutOk = save.layoutVersion === LAYOUT_VERSION;
  // developedPlots ids are layout-bound too; drop on mismatch.
  econ.developedPlots = new Set(layoutOk ? (se.developedPlots || []) : []);
  econ.shrineRewardGranted = !!se.shrineRewardGranted; // TP03: old saves default false
  if (!layoutOk) return true; // economy only; island rebuilt from seed stands
  // TP06 rebasing: overdue regrowAt -> due-now (econ.time), future kept,
  // null -> Infinity; idempotent. Future cap parked (uyu). Bushes missing
  // regrowAt keeps #311 default 0 (rebases to due-now); #312 proposed
  // Infinity for food>0 -- shape awaiting uyu, not adopted here.
  const rebase = (v, fallback) => (v === null ? Infinity : v === undefined ? fallback : Math.max(v, econ.time));
  for (const st of save.trees) { const t = island.trees.find((x) => x.id === st.id); if (t) { t.alive = !!st.alive; t.locked = !!st.locked; t.regrowAt = rebase(st.regrowAt, st.alive ? Infinity : econ.time); } }
  for (const sb of save.bushes) { const b = island.bushes.find((x) => x.id === sb.id); if (b) { b.food = sb.food; b.locked = !!sb.locked; b.regrowAt = rebase(sb.regrowAt, econ.time); } }
  // Exact set, not grow-only: loading a smaller save must drop
  // extra villagers, else re-apply drifts (P0 B idempotent).
  for (let i = villagers.length - 1; i >= 0; i--)
    if (!seenVillager.has(villagers[i].id)) villagers.splice(i, 1);
  for (const sv of save.villagers) {
    let v = villagers.find((x) => x.id === sv.id);
    if (!v) { v = { id: sv.id, state: 'idle', task: null, target: null, carry: 0, timer: 0 }; villagers.push(v); }
    v.x = sv.x; v.z = sv.z; v.xp = sv.xp || 0; v.state = 'idle'; v.target = null; v.carry = 0;
    v.doll = validateSave(sv.doll) ? sv.doll : defaultSave(villagers.indexOf(v));
  }
  econ.villagerCount = villagers.length;
  econ.starving = !!econ.starving;
  return true;
}

// Export/import: same JSON as localStorage, portable across devices.
export function exportSaveText(seed, island, econ, villagers, seedLabel) {
  return serializeGame(seed, island, econ, villagers, seedLabel);
}
export function importSaveText(text, island, econ, villagers, expectedSeed) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { return false; }
  return applySave(parsed, island, econ, villagers, expectedSeed);
}

// Autosave (2026-12-23): Townplace only had a manual save button, so
// closing the tab mid-run lost everything since the last tap. The
// autosave lives in its OWN slot (manual save/load untouched) and is
// the same save JSON plus an autosavedAt stamp, so applySave, the
// migration table and cross-seed rejection all apply unchanged.
export const AUTOSAVE_INTERVAL_MS = 30000;
// A fresh run must not overwrite the previous session's autosave
// before the player has had a chance to load it: no autosave until
// the run is this old (game seconds).
export const AUTOSAVE_MIN_GAME_TIME = 10;
export function autosaveKeyFor(saveKey = SAVE_KEY) { return saveKey + '_autosave'; }
export function serializeAutosave(seed, island, econ, villagers, seedLabel, nowMs) {
  const save = JSON.parse(serializeGame(seed, island, econ, villagers, seedLabel));
  save.autosavedAt = nowMs;
  return JSON.stringify(save);
}
// Pure gate, clock-injected for test.js. outcome runs still autosave
// (the settlement state is worth restoring); disabled = ?noautosave=1.
export function shouldAutosave({ enabled = true, lastAt = 0, now = 0, gameTime = 0, intervalMs = AUTOSAVE_INTERVAL_MS, bypassMinGameTime = false } = {}) {
  if (!enabled) return false;
  // bypassMinGameTime is only for the explicit pre-reload flush: the
  // current run (even <10 game-seconds) is exactly what the new build
  // must restore, so the fresh-run overwrite guard does not apply.
  if (!bypassMinGameTime && !(gameTime >= AUTOSAVE_MIN_GAME_TIME)) return false;
  return now - lastAt >= intervalMs;
}
// SW update reload -> restore flag. The flag carries the reload
// timestamp and expires: a flag left behind by a load that failed
// before refreshConsole must not restore a stale autosave over later
// progress in the same tab. Legacy '1' flags (pre-timestamp builds)
// have unknown age, so they are treated as expired; the autosave
// itself is kept and stays manually loadable.
export const SW_RESTORE_FLAG_KEY = 'townplace-sw-reload-restore';
export const SW_RESTORE_FLAG_TTL_MS = 5 * 60 * 1000;
// Flag format: "<reloadMs>" (legacy-ish, no owner token) or
// "<reloadMs>:<autosavedAt>" where autosavedAt is the slot stamp THIS
// tab wrote in its pre-reload flush. Two visible windows reloading at
// once both flush the shared slot; the token lets each reloaded page
// restore only its own write instead of the other window's progress.
export function encodeSwRestoreFlag(nowMs, ownSavedAt) {
  return isNum(ownSavedAt) && ownSavedAt > 0 ? `${nowMs}:${ownSavedAt}` : String(nowMs);
}
// Reads and ALWAYS clears the flag (one-shot). Returns
// { fresh, token } — token is the owner autosavedAt or null.
export function consumeSwRestore(storage, nowMs, ttlMs = SW_RESTORE_FLAG_TTL_MS) {
  let raw = null;
  try { raw = storage.getItem(SW_RESTORE_FLAG_KEY); } catch {}
  try { storage.removeItem(SW_RESTORE_FLAG_KEY); } catch {}
  const m = /^(\d+)(?::(\d+))?$/.exec(raw || '');
  if (!m) return { fresh: false, token: null };
  const ts = Number(m[1]);
  const age = nowMs - ts;
  const fresh = ts > 0 && age >= 0 && age <= ttlMs;
  return { fresh, token: fresh && m[2] ? Number(m[2]) : null };
}
export function consumeSwRestoreFlag(storage, nowMs, ttlMs = SW_RESTORE_FLAG_TTL_MS) {
  return consumeSwRestore(storage, nowMs, ttlMs).fresh;
}
// Restore decision after an SW reload. With an owner token the slot
// must still hold exactly that write (another window overwrote it =>
// do not auto-restore someone else's run; the autosave stays manually
// loadable). Without a token (flush skipped / old page) seed match.
export function shouldSwRestore(consumed, meta, seed) {
  if (!consumed || !consumed.fresh || !meta || meta.seed !== seed) return false;
  if (consumed.token == null) return true;
  return meta.savedAt === consumed.token;
}
// Stale-writer guard: a tab still running an old build (SW already
// switched to a newer version, reload deferred while hidden) must not
// write the shared autosave slot — that stamps old-build state over a
// newer tab's progress. It may only write while the slot still holds
// its own last write (or is empty).
export function staleWriteAllowed({ stale = false, slotSavedAt = null, ownLastSavedAt = 0 } = {}) {
  if (!stale) return true;
  if (slotSavedAt == null) return true;
  return slotSavedAt === ownLastSavedAt;
}
// Label data for the load-autosave button; null on anything malformed
// (the button then reads as no autosave instead of throwing).
export function autosaveMeta(raw) {
  try {
    const save = JSON.parse(raw);
    if (!save || typeof save !== 'object') return null;
    if (!isNum(save.autosavedAt) || !isNum(save.seed)) return null;
    if (!save.econ || !isNum(save.econ.time)) return null;
    return { savedAt: save.autosavedAt, seed: save.seed, gameTime: save.econ.time };
  } catch { return null; }
}
