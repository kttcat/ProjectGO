// 05-state: world assembly (pure logic).
import { createIsland } from './10-island.js';
import { createEcon } from './20-econ.js';
import { createVillagers } from './30-ai.js';

export function createWorld(seed, villagerCount = 5) {
  const island = createIsland(seed);
  const villagers = createVillagers(villagerCount, island.center);
  const econ = createEcon(villagers.length, island);
  return { island, villagers, econ };
}
