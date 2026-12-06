// 55-save: local save/load (seed + state delta, versioned).
export const SAVE_VERSION = 1;
export function serializeGame(seed, island, econ, villagers) {
  return JSON.stringify({
    version: SAVE_VERSION,
    seed,
    econ: { ...econ, developedPlots: [...(econ.developedPlots || [])] },
    trees: island.trees.map((t) => ({ id: t.id, alive: t.alive, locked: !!t.locked })),
    bushes: island.bushes.map((b) => ({ id: b.id, food: b.food, locked: !!b.locked, regrowAt: b.regrowAt === Infinity ? null : b.regrowAt })),
    villagers: villagers.map((v) => ({ id: v.id, x: v.x, z: v.z, xp: v.xp || 0 })),
  });
}
export function applySave(save, island, econ, villagers) {
  if (!save || save.version !== SAVE_VERSION) return false;
  Object.assign(econ, save.econ);
  econ.developedPlots = new Set(save.econ.developedPlots || []);
  for (const st of save.trees) { const t = island.trees.find((x) => x.id === st.id); if (t) { t.alive = st.alive; t.locked = st.locked; } }
  for (const sb of save.bushes) { const b = island.bushes.find((x) => x.id === sb.id); if (b) { b.food = sb.food; b.locked = sb.locked; b.regrowAt = sb.regrowAt === null ? Infinity : sb.regrowAt; } }
  for (const sv of save.villagers) { const v = villagers.find((x) => x.id === sv.id); if (v) { v.x = sv.x; v.z = sv.z; v.xp = sv.xp; v.state = 'idle'; v.target = null; v.carry = 0; } }
  return true;
}
