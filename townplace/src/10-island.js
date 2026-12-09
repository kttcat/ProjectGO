// 10-island: seeded island generation (pure logic, no DOM).
import { mulberry32 } from './00-util.js';

export const ISLAND_SIZE = 24; // grid units, centred on 0,0

export function nearRiver(island, x, z) {
  const pts = island.river || [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < 2.2) return true;
  }
  return false;
}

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
  // Expansion plots: two locked clusters (east/west). Their trees/bushes
  // sit in the same arrays with locked=true (invisible, unharvestable,
  // excluded from totalPlots) until the player unlocks them.
  // Farm plots: three locked fields south of the centre. They live in
  // bushes (food source) with farm=true; building a farm unlocks one.
  for (let i = 0; i < 3; i++) {
    bushes.push({ id: 'f' + i, x: (i - 1) * 2.2, z: 5.5, food: 0, regrowAt: Infinity, locked: true, farm: true, farmIndex: i });
  }
  // Far-bank forest across the river: locked until the bridge (road Lv2).
  for (let i = 0; i < 6; i++) {
    trees.push({ id: 'fb' + i, x: -5 + i * 2, z: 10.5 + (i % 2), wood: 5, alive: true, locked: true, farBank: true });
  }
  const expansions = [];
  for (let e = 0; e < 2; e++) {
    const cx = e === 0 ? 9.5 : -9.5;
    const items = [];
    for (let i = 0; i < 6; i++) {
      const t = { id: `xt${e}-${i}`, x: cx + (rand() * 2 - 1) * 1.6, z: (rand() * 2 - 1) * 4, wood: 5, alive: false, locked: true, expansion: e };
      trees.push(t); items.push(t);
    }
    for (let i = 0; i < 3; i++) {
      const b = { id: `xb${e}-${i}`, x: cx + (rand() * 2 - 1) * 1.6, z: (rand() * 2 - 1) * 4, food: 0, regrowAt: Infinity, locked: true, expansion: e };
      bushes.push(b); items.push(b);
    }
    expansions.push({ index: e, items });
  }
  // Road grades around the monument site (N/E/S/W), ticket 2:
  // the road toward the town centre is the arterial (grade 2), one seeded
  // side road is local (grade 1), the rest are unbuilt (0).
  // Capacity adds +1 for the road connection back to the town hall.
  const monumentRoadGrades = [0, 0, 2, 0];
  monumentRoadGrades[seed % 2 === 0 ? 1 : 3] = 1;
  return {
    seed,
    size: ISLAND_SIZE,
    center: { x: 0, z: 0 },
    monument: { x: 0, z: -2.5 },
    townHall: { x: 0, z: 0, radius: 8 }, // ticket 1: public-coverage anchor
    shrine: { x: 3.5, z: 4.0, radius: 6 }, // shrine: second coverage anchor once built (south-east of centre, opposite the monument)
    monumentRoadGrades,
    river: [{ x: -12, z: 8 }, { x: -4, z: 6.8 }, { x: 4, z: 7.6 }, { x: 12, z: 6.5 }],
    trees,
    bushes,
    expansions,
  };
}
