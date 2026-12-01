// 10-island: seeded island generation (pure logic, no DOM).
import { mulberry32 } from './00-util.js';

export const ISLAND_SIZE = 24; // grid units, centred on 0,0

export function createIsland(seed) {
  const rand = mulberry32(seed);
  const half = ISLAND_SIZE / 2;
  const place = (n, minR) => {
    const out = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 60) {
      const x = (rand() * 2 - 1) * (half - 1);
      const z = (rand() * 2 - 1) * (half - 1);
      if (Math.hypot(x, z) < minR) continue;
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 1.2)) continue;
      out.push({ x, z });
    }
    return out;
  };
  const trees = place(48, 3).map((p, i) => ({ id: 't' + i, ...p, wood: 5, alive: true }));
  const bushes = place(14, 2.5).map((p, i) => ({ id: 'b' + i, ...p, food: 6, regrowAt: 0 }));
  // Road grades around the monument site (N/E/S/W). cap = sum of adjacent grades + 1.
  const monumentRoadGrades = [1, 1, 1, 0];
  return {
    seed,
    size: ISLAND_SIZE,
    center: { x: 0, z: 0 },
    monument: { x: 0, z: -2.5 },
    monumentRoadGrades,
    trees,
    bushes,
  };
}
