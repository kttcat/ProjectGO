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
  const river = [{ x: -12, z: 8 }, { x: -4, z: 6.8 }, { x: 4, z: 7.6 }, { x: 12, z: 6.5 }];
  // Visual river exclusion: ribbon half-width 0.55 + canopy radius 0.62
  // ~= 1.2. nearRiver()'s 2.2 is the irrigation radius, not placement.
  const riverDist = (x, z) => {
    let d = Infinity;
    for (let i = 0; i + 1 < river.length; i++) {
      const a = river[i], b = river[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      d = Math.min(d, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
    }
    return d;
  };
  // Fixed landmark sites placement must not overlap: monument, the three
  // farm plots, shrine hall.
  const reserved = [
    { x: 0, z: -2.5 },
    { x: -2.2, z: 5.5 }, { x: 0, z: 5.5 }, { x: 2.2, z: 5.5 },
    { x: 3.5, z: 4.0 },
  ];
  const clearOf = (x, z, others, spacing = 1.2) =>
    riverDist(x, z) >= 1.2 &&
    reserved.every((p) => Math.hypot(p.x - x, p.z - z) >= 1.2) &&
    others.every((p) => Math.hypot(p.x - x, p.z - z) >= spacing);
  const place = (n, minR, others = []) => {
    const out = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 200) {
      const x = (rand() * 2 - 1) * (half - 1);
      const z = (rand() * 2 - 1) * (half - 1);
      if (Math.hypot(x, z) < minR) continue;
      // Same species keeps 1.2; cross-species (bush vs tree) 0.9 —
      // bush canopy is smaller, and full 1.2 cross-spacing pushed plots
      // so far out that seed 1 public coverage fell under the permit
      // threshold (0.23 < 0.25, timeout).
      if (!clearOf(x, z, out) || !clearOf(x, z, others, 0.9)) continue;
      out.push({ x, z });
    }
    return out;
  };
  const trees = place(48, 3).map((p, i) => ({ id: 't' + i, ...p, wood: 5, alive: true }));
  const bushes = place(14, 2.5, trees).map((p, i) => ({ id: 'b' + i, ...p, food: 6, regrowAt: 0 }));
  // Expansion plots: two locked clusters (east/west). Their trees/bushes
  // sit in the same arrays with locked=true (invisible, unharvestable,
  // excluded from totalPlots) until the player unlocks them.
  // Farm plots: three locked fields south of the centre. They live in
  // bushes (food source) with farm=true; building a farm unlocks one.
  for (let i = 0; i < 3; i++) {
    bushes.push({ id: 'f' + i, x: (i - 1) * 2.2, z: 5.5, food: 0, regrowAt: Infinity, locked: true, farm: true, farmIndex: i });
  }
  // Far-bank forest across the river: locked until the bridge is built
  // (extra build; legacy road-Lv2 saves keep it). Bridge = expansion.
  // L5: the old row (-5..5) put two trees inside the shrine corridor
  // (fb4 (3,10.5), fb5 (5,11.5)); they move just outside the corridor
  // edges (1.3 / 5.7) and nothing else moves, so the late-game wood
  // runs change as little as possible. Same 6 trees, same wood.
  // fb3 x 1 -> 0.3: at x=1 it sat 1.04 from fb4 (1.3, 10.5), inside the
  // 1.2 spacing every other placement keeps; 0.3 gives 1.41 / 1.64.
  const FB_X = [-5, -3, -1, 0.3, 1.3, 5.7];
  for (let i = 0; i < 6; i++) {
    trees.push({ id: 'fb' + i, x: FB_X[i], z: 10.5 + (i % 2), wood: 5, alive: true, locked: true, farBank: true });
  }
  const expansions = [];
  for (let e = 0; e < 2; e++) {
    const cx = e === 0 ? 9.5 : -9.5;
    const items = [];
    // Rejection-sample inside the cluster box with the same 1.2 spacing
    // as main placement, checked against everything already placed
    // (main trees/bushes reach into the cluster zone).
    const scatter = () => {
      const others = trees.concat(bushes);
      const sign = cx > 0 ? 1 : -1; // widen inward, island edge stays 11.1
      for (let guard = 0; guard < 400; guard++) {
        const x = cx + sign * (rand() * 4 - 2.4);
        const z = (rand() * 2 - 1) * 5.5;
        if (clearOf(x, z, others)) return { x, z };
      }
      // Crowded cluster: deterministic grid fallback, first clear cell.
      for (let gx = -2.4; gx <= 1.61; gx += 0.2) {
        for (let gz = -5.5; gz <= 5.51; gz += 0.2) {
          if (clearOf(cx + sign * gx, gz, others)) return { x: cx + sign * gx, z: gz };
        }
      }
      return { x: cx, z: 0 }; // unreachable in 1000-seed scan
    };
    for (let i = 0; i < 6; i++) {
      const t = { id: `xt${e}-${i}`, ...scatter(), wood: 5, alive: false, locked: true, expansion: e };
      trees.push(t); items.push(t);
    }
    for (let i = 0; i < 3; i++) {
      const b = { id: `xb${e}-${i}`, ...scatter(), food: 0, regrowAt: Infinity, locked: true, expansion: e };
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
  // L5 視線走廊：神社參道軸線 (x=3.5, torii z=4.75 -> hall z=3.9) 南側
  // 不得有樹擋住，否則低角度看過去鳥居→本殿全被樹冠蓋掉（L5 量測
  // baseline：shrine-low 視角樹冠佔半幅、本殿完全看不見）。走廊半寬
  // 2.0（鳥居半寬 0.8＋樹冠半徑 0.62，留邊）；只擋樹，灌木低不擋。
  // 做法是事後平移（nudge）不是重抽：重抽會吃掉額外亂數、整島佈局
  // 全部重洗（實測 balance 9/11 -> 7/13）；平移只動落進走廊的樹，
  // 其他樹、灌木、擴張地塊的位置與亂數序列完全不變，木材總量不變。
  // Nudge candidates stay on-island (|x|,|z| <= 11) and clear of the
  // river, landmarks and every other tree/bush — the old last fallback
  // z=12.2 pushed objects off the island edge (half=12), and clear()
  // only checked the same species.
  const nudgeOut = (o) => {
    if (!(Math.abs(o.x - 3.5) < 2.0 && o.z > 4.5 && o.z < 12)) return;
    const east = 5.7, west = 1.3;
    const first = o.x >= 3.5 ? east : west, second = o.x >= 3.5 ? west : east;
    const candidates = [
      [first, o.z], [second, o.z], [o.x, 4.3],
      [first, 4.3], [second, 4.3], [first, 11], [second, 11],
    ];
    for (const [x, z] of candidates) {
      const others = trees.concat(bushes).filter((p) => p !== o);
      if (clearOf(x, z, others)) { o.x = x; o.z = z; return; }
    }
    // Grid fallback: nearest clear spot outside the corridor, on-island.
    const others = trees.concat(bushes).filter((p) => p !== o);
    let best = null, bestD = Infinity;
    for (let gx = -11; gx <= 11.01; gx += 0.4) {
      if (Math.abs(gx - 3.5) < 2.0) continue;
      for (let gz = -11; gz <= 11.01; gz += 0.4) {
        if (!clearOf(gx, gz, others)) continue;
        const d = Math.hypot(gx - o.x, gz - o.z);
        if (d < bestD) { bestD = d; best = { x: gx, z: gz }; }
      }
    }
    if (best) { o.x = best.x; o.z = best.z; }
    // No clear spot anywhere: leave it rather than off-island.
  };
  for (const t of trees) {
    if (t.expansion !== undefined || t.farBank) continue; // fixed rows handled above
    nudgeOut(t);
  }
  for (const b of bushes) {
    if (b.locked) continue; // farm/expansion plots never move
    nudgeOut(b);
  }
  // Permit reachability: public coverage (main plots within townHall
  // radius 8) must clear COVERAGE_THETA 0.25 in 20-econ, or the monument
  // permit can never unlock (seed 1 measured 15/62 = 0.23 after the
  // spacing fixes above, timeout). Guarantee coverage >= 18/62
  // (~0.29, theta 0.25 + margin) by relocating the farthest
  // uncovered plots inside the radius. Ratio, not a hard 18
  // (external review 2026-12-18): plot counts changing must not
  // silently void the guarantee. 62 plots -> ceil(62*18/62)=18.
  {
    const main = trees.concat(bushes).filter((o) => !o.locked);
    const coveredTarget = Math.ceil(main.length * 18 / 62);
    let covered = main.filter((o) => Math.hypot(o.x, o.z) <= 8).length;
    while (covered < coveredTarget) {
      const far = main
        .filter((o) => Math.hypot(o.x, o.z) > 8)
        .sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))[0];
      if (!far) break;
      const others = trees.concat(bushes).filter((p) => p !== far);
      let best = null, bestD = Infinity;
      for (let gx = -8; gx <= 8.01; gx += 0.4) {
        for (let gz = -8; gz <= 8.01; gz += 0.4) {
          if (Math.hypot(gx, gz) > 8 || Math.hypot(gx, gz) < 2.5) continue;
          if (Math.abs(gx - 3.5) < 2.0 && gz > 4.5) continue; // shrine corridor
          if (!clearOf(gx, gz, others)) continue;
          const d = Math.hypot(gx - far.x, gz - far.z);
          if (d < bestD) { bestD = d; best = { x: gx, z: gz }; }
        }
      }
      if (!best) break;
      far.x = best.x; far.z = best.z; covered++;
    }
  }
  return {
    seed,
    size: ISLAND_SIZE,
    center: { x: 0, z: 0 },
    monument: { x: 0, z: -2.5 },
    townHall: { x: 0, z: 0, radius: 8 }, // ticket 1: public-coverage anchor
    shrine: { x: 3.5, z: 4.0, radius: 6 }, // shrine: second coverage anchor once built (south-east of centre, opposite the monument)
    monumentRoadGrades,
    river,
    trees,
    bushes,
    expansions,
  };
}
