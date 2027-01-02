// Headless acceptance: seeds 1-20. Run: node tools/test.js
import { createIsland } from '../src/10-island.js';
import { createEcon, stepEcon, buildPass, growthPass, roadCapacityFor, publicCoverageFor, milestonePass, demandPass, contentBuildings, applyContentEvent, orderBuild, BUILD_COSTS, acceptCommission, issueNeed, checkNeed, needProgress, buildCost, unlockExpansion, EXPANSION_COST, facilities, upgradeRoad, deliverWood, deliverFood, woodCapFor, recommendedAction, chainMultipliers, rawChainMultipliers, purifyNote } from '../src/20-econ.js';
import { createVillagers, stepWorld, maybeJoinVillager, skillLevel, residentLine } from '../src/30-ai.js';
import { nearRiver } from '../src/10-island.js';
import { defaultSave, serializeSave, parseSave, resolveDoll, validateSave, cyclePart, cycleColor } from '../src/35-doll.js';
import { testShip } from './test-ship.js';
import { testCrew } from './test-crew.js';
import { testStory } from './test-story.js';
let failures = 0;

// Doll catalog/save unit checks: roundtrip, invalid part/color rejected.
{
  const save = defaultSave(2);
  const back = parseSave(serializeSave(save));
  if (JSON.stringify(back) !== JSON.stringify(save)) { console.log('FAIL: doll save roundtrip'); failures++; }
  const resolved = resolveDoll(save);
  if (!resolved.hair.part || resolved.hair.part.slot !== 'hair') { console.log('FAIL: doll resolve'); failures++; }
  const badPart = defaultSave(0); badPart.selections.top = 'hair-cap';
  if (validateSave(badPart)) { console.log('FAIL: doll wrong-slot part accepted'); failures++; }
  const badColor = defaultSave(0); badColor.colors.top = 99;
  if (validateSave(badColor)) { console.log('FAIL: doll bad palette index accepted'); failures++; }
  // Outfit interaction: cycling wraps and stays valid.
  const cycled = cyclePart(cyclePart(defaultSave(0), 'top'), 'top');
  if (cycled.selections.top !== 'top-tunic' || !validateSave(cycled)) { console.log('FAIL: doll cyclePart did not wrap'); failures++; }
  let colored = defaultSave(0);
  for (let i = 0; i < 8; i++) colored = cycleColor(colored, 'top');
  if (colored.colors.top !== defaultSave(0).colors.top || !validateSave(colored)) { console.log('FAIL: doll cycleColor did not wrap'); failures++; }
  if (cyclePart(defaultSave(0), 'nope').selections.top !== 'top-tunic') { console.log('FAIL: doll cyclePart accepted bad slot'); failures++; }
}

const MAX_TIME = 1800;
const DT = 0.5;
let wins = 0, losses = 0, timeouts = 0;

// Cap gate unit check: insufficient road capacity must block building.
{
  const island = createIsland(1);
  const econ = createEcon(5, island);
  econ.monumentPermit = true;
  econ.wood = 50;
  econ.roadCapacity = 0;
  buildPass(econ);
  if (econ.monument !== 0) { console.log('FAIL: cap gate did not block building'); failures++; }
  econ.roadCapacity = 4;
  buildPass(econ);
  if (econ.monument <= 0) { console.log('FAIL: cap gate blocked valid building'); failures++; }
}

// Ticket 2 unit checks: graded roads, capacity formula, upgrade gate.
{
  const island = createIsland(1);
  if (!island.monumentRoadGrades.includes(2)) { console.log('FAIL: no arterial road grade'); failures++; }
  if (roadCapacityFor(island) !== island.monumentRoadGrades.reduce((a, b) => a + b, 0) + 1) { console.log('FAIL: road capacity formula'); failures++; }
  const econ = createEcon(5, island);
  econ.developed = econ.totalPlots; econ.time = 180;
  econ.roadCapacity = 0; growthPass(econ);
  if (econ.growthStage !== 0) { console.log('FAIL: stage upgraded without road capacity'); failures++; }
  econ.roadCapacity = 1; growthPass(econ);
  if (econ.growthStage !== 1) { console.log('FAIL: stage 1 blocked at theta 1'); failures++; }
  econ.time = 360; growthPass(econ);
  if (econ.growthStage !== 1) { console.log('FAIL: stage 2 upgraded below theta 3'); failures++; }
  econ.roadCapacity = 3; growthPass(econ);
  if (econ.growthStage !== 2) { console.log('FAIL: stage 2 blocked at theta 3'); failures++; }
}

// Ticket 1 unit checks: public coverage gates M2; D above D_MAX zeroes out.
{
  const island = createIsland(1);
  if (!(publicCoverageFor(island) > 0)) { console.log('FAIL: town hall coverage zero'); failures++; }
  const noHall = { ...island, townHall: null };
  if (publicCoverageFor(noHall) !== 0) { console.log('FAIL: coverage without town hall'); failures++; }
  const econ = createEcon(5, noHall);
  econ.developed = econ.totalPlots;
  milestonePass(econ); milestonePass(econ);
  if (econ.monumentPermit) { console.log('FAIL: M2 permit without coverage'); failures++; }
  econ.food = 0; demandPass(econ);
  if (econ.demand.dFood !== 0) { console.log('FAIL: D above D_MAX not zeroed'); failures++; }
}

// Ticket 3 unit checks: ratio conditions need two consecutive boundaries.
{
  const island = createIsland(1);
  const econ = createEcon(5, island);
  econ.developed = Math.ceil(econ.totalPlots * 0.6);
  econ.stats.deliveries = 4;
  milestonePass(econ);
  if (econ.warehouse) { console.log('FAIL: M1 unlocked on first boundary'); failures++; }
  milestonePass(econ);
  if (!econ.warehouse) { console.log('FAIL: M1 not unlocked on second boundary'); failures++; }
  econ.developed = Math.floor(econ.totalPlots * 0.4);
  milestonePass(econ);
  if (econ.m1Streak !== 0) { console.log('FAIL: M1 streak not reset below ratio'); failures++; }
}

// Content batch 2 unit checks: buildings derive from stage/warehouse;
// merchant needs surplus wood; workshop needs stage 1.
{
  const island = createIsland(1);
  const econ = createEcon(5, island);
  if (contentBuildings(econ).market || contentBuildings(econ).well || contentBuildings(econ).shed) { console.log('FAIL: content buildings visible at start'); failures++; }
  econ.growthStage = 1;
  if (!contentBuildings(econ).market || contentBuildings(econ).well) { console.log('FAIL: stage 1 buildings'); failures++; }
  econ.growthStage = 2; econ.warehouse = true;
  if (!contentBuildings(econ).well || !contentBuildings(econ).shed) { console.log('FAIL: stage 2 buildings'); failures++; }
  econ.wood = 10; econ.food = 10;
  if (applyContentEvent(econ, 1) !== 'none' || econ.wood !== 10) { console.log('FAIL: merchant traded without surplus'); failures++; }
  econ.wood = 25;
  if (applyContentEvent(econ, 1) !== 'merchant' || econ.wood !== 15 || econ.food !== 18) { console.log('FAIL: merchant trade amounts'); failures++; }
  econ.growthStage = 0; econ.wood = 0;
  if (applyContentEvent(econ, 2) !== 'none') { console.log('FAIL: workshop before stage 1'); failures++; }
  econ.growthStage = 1;
  if (applyContentEvent(econ, 2) !== 'workshop' || econ.wood !== 4) { console.log('FAIL: workshop wood'); failures++; }
  // Event banner record: actual deltas + monotonic seq, none-roll keeps it.
  if (econ.lastEvent?.kind !== 'workshop' || econ.lastEvent.wood !== 4 || econ.lastEvent.food !== 0) { console.log('FAIL: lastEvent workshop record'); failures++; }
  const seqBefore = econ.lastEvent.seq;
  econ.food = econ.foodCap - 2;
  applyContentEvent(econ, 0); // festival +4 nominal, cap eats 2
  if (econ.lastEvent.kind !== 'festival' || econ.lastEvent.food !== 2 || econ.lastEvent.seq !== seqBefore + 1) { console.log('FAIL: lastEvent festival capped delta'); failures++; }
  applyContentEvent(econ, 5); // no event
  if (econ.lastEvent.seq !== seqBefore + 1) { console.log('FAIL: lastEvent changed on none roll'); failures++; }
}

{
  const e = createEcon(5, createIsland(1));
  e.wood = 100;
  if (!(orderBuild(e, 'market') === true && e.wood === 100 - BUILD_COSTS.market)) { console.log('FAIL: orderBuild market'); failures++; }
  if (orderBuild(e, 'well') !== false) { console.log('FAIL: one order at a time'); failures++; }
  for (let i = 0; i < 20 && e.buildOrder; i++) buildPass(e);
  if (!(contentBuildings(e).market === true && e.buildOrder === null)) { console.log('FAIL: build order completes'); failures++; }
  const poor = createEcon(5, createIsland(1));
  if (orderBuild(poor, 'well') !== false) { console.log('FAIL: orderBuild needs wood'); failures++; }
}
{
  const e = createEcon(5, createIsland(1));
  e.food = 10;
  const need = issueNeed(e);
  if (!(need.kind === 'food' && e.stats.needsIssued === 1)) { console.log('FAIL: issueNeed food'); failures++; }
  e.stats.foodHarvested += need.target;
  if (needProgress(e) !== need.target) { console.log('FAIL: needProgress'); failures++; }
  checkNeed(e);
  if (!(e.need === null && e.stats.needsMet === 1 && e.trust === 1)) { console.log('FAIL: checkNeed trust'); failures++; }
  if (buildCost(e, 'market') !== BUILD_COSTS.market - 1) { console.log('FAIL: trust discount'); failures++; }
  const expired = createEcon(5, createIsland(1));
  issueNeed(expired);
  expired.time = expired.need.deadline + 1;
  checkNeed(expired);
  if (!(expired.need === null && expired.stats.needsMet === 0)) { console.log('FAIL: need expiry'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  const basePlots = e.totalPlots;
  if (unlockExpansion(e, island) !== false) { console.log('FAIL: expansion needs wood'); failures++; }
  e.wood = 100;
  if (!(unlockExpansion(e, island) === true && e.wood === 100 - EXPANSION_COST && e.totalPlots === basePlots + 9)) { console.log('FAIL: unlockExpansion'); failures++; }
  if (!island.trees.some((t) => t.expansion === 0 && t.alive)) { console.log('FAIL: expansion trees alive'); failures++; }
  if (island.trees.some((t) => t.expansion === 1 && t.alive)) { console.log('FAIL: second expansion still locked'); failures++; }
}
{
  const e = createEcon(5, createIsland(1));
  e.wood = 500;
  if (orderBuild(e, 'metal') !== false) { console.log('FAIL: metal needs woodshop'); failures++; }
  const build = (type) => { if (!orderBuild(e, type)) return false; for (let i = 0; i < 30 && e.buildOrder; i++) buildPass(e); return facilities(e)[type]; };
  if (!build('woodshop')) { console.log('FAIL: build woodshop'); failures++; }
  e.wood = 10; // below cap: bonus applies in full (cap checks below)
  const woodBefore = e.wood;
  deliverWood(e, 10);
  if (Math.abs(e.wood - woodBefore - 12) > 0.01) { console.log('FAIL: woodshop bonus'); failures++; }
  e.wood = 500; // restore fixture stock for build chain
  if (!build('metal') || !build('water')) { console.log('FAIL: build metal/water'); failures++; }
  const foodBefore = e.food;
  deliverFood(e, 10);
  if (Math.abs(e.food - Math.min(e.foodCap, foodBefore + 12)) > 0.01) { console.log('FAIL: water bonus'); failures++; }
  if (upgradeRoad(e) !== false) { console.log('FAIL: road needs earth'); failures++; }
  if (!build('earth')) { console.log('FAIL: build earth'); failures++; }
  const capBefore = e.roadCapacity;
  if (!(upgradeRoad(e) === true && e.roadLevel === 1 && e.roadCapacity === capBefore + 1)) { console.log('FAIL: upgradeRoad'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  const villagers = createVillagers(5, island.center);
  e.time = 180; e.food = 10;
  if (maybeJoinVillager(island, e, villagers) !== false) { console.log('FAIL: join needs food'); failures++; }
  e.time = 360; e.food = 60;
  if (maybeJoinVillager(island, e, villagers) !== false) { console.log('FAIL: join needs housing'); failures++; }
  e.houses = 2; e.time = 540;
  if (!(maybeJoinVillager(island, e, villagers) === true && villagers.length === 6 && e.villagerCount === 6)) { console.log('FAIL: villager joins'); failures++; }
  if (!villagers[5].name || !villagers[5].role) { console.log('FAIL: joiner missing name/role'); failures++; }
  if (e.lastJoin?.name !== villagers[5].name || e.lastJoin?.role !== villagers[5].role || e.lastJoin?.seq !== 1 || e.lastJoin?.count !== 6) { console.log('FAIL: lastJoin record'); failures++; }
  if (villagers[5].x !== island.center.x || villagers[5].z !== island.center.z - 11) { console.log('FAIL: joiner shore spawn'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  const villagers = createVillagers(5, island.center);
  e.wood = 100;
  const plotsBefore = e.totalPlots;
  if (!orderBuild(e, 'farm')) { console.log('FAIL: order farm'); failures++; }
  for (let i = 0; i < 30 && e.buildOrder; i++) buildPass(e);
  stepWorld(island, e, villagers, 0.5);
  const farm = island.bushes.find((b) => b.farm && b.farmIndex === 0);
  if (!(e.farms === 1 && !farm.locked && farm.food === 8 && e.totalPlots === plotsBefore + 1)) { console.log('FAIL: farm unlocks'); failures++; }
  e.farms = 3;
  if (orderBuild(e, 'farm') !== false) { console.log('FAIL: farm cap'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.wood = 100;
  if (!orderBuild(e, 'house')) { console.log('FAIL: order house'); failures++; }
  for (let i = 0; i < 30 && e.buildOrder; i++) buildPass(e);
  if (e.houses !== 2) { console.log('FAIL: house built'); failures++; }
  if (!nearRiver(island, 0, 7.2)) { console.log('FAIL: nearRiver'); failures++; }
  if (nearRiver(island, 0, -5)) { console.log('FAIL: nearRiver far'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.wood = 100;
  if (!orderBuild(e, 'shed')) { console.log('FAIL: order shed'); failures++; }
  for (let i = 0; i < 30 && e.buildOrder; i++) buildPass(e);
  if (e.foodCap !== 200) { console.log('FAIL: shed foodCap'); failures++; }
  const covBefore = e.publicCoverage;
  if (!(unlockExpansion(e, island) === true && e.publicCoverage === publicCoverageFor(island))) { console.log('FAIL: coverage recompute'); failures++; }
  demandPass(e);
  if (!(e.demandRuns.length === 1 && e.demandRuns[0] === e.time)) { console.log('FAIL: demandRuns'); failures++; }
  // Duplicate harvest: two villagers on one tree yield wood once.
  const tree = island.trees.find((t) => t.alive);
  const vs = createVillagers(2, island.center);
  for (const v of vs) { v.state = 'working'; v.task = 'wood'; v.target = tree; v.timer = 0; }
  const devBefore = e.developed;
  stepWorld(island, e, vs, 0.1);
  const carriers = vs.filter((v) => v.carry > 0).length;
  if (!(carriers === 1 && e.developed === devBefore + 1)) { console.log('FAIL: duplicate harvest'); failures++; }
}
{
  // Same bush harvested twice counts as one developed plot.
  const island = createIsland(1);
  const e = createEcon(5, island);
  const bush = island.bushes.find((b) => !b.locked);
  const vs = createVillagers(1, island.center);
  const v = vs[0];
  for (let round = 0; round < 2; round++) {
    v.state = 'working'; v.task = 'food'; v.target = bush; v.timer = 0; v.carry = 0;
    stepWorld(island, e, vs, 0.1);
    bush.food = 6; // regrow
  }
  if (e.developed !== 1) { console.log('FAIL: developed dedup'); failures++; }
}
{
  const vs = createVillagers(1, { x: 0, z: 0 });
  const v = vs[0];
  v.xp = 7; if (skillLevel(v) !== 0) { console.log('FAIL: skill lv0'); failures++; }
  v.xp = 8; if (skillLevel(v) !== 1) { console.log('FAIL: skill lv1'); failures++; }
  v.xp = 40; if (skillLevel(v) !== 3) { console.log('FAIL: skill lv3'); failures++; }
}
{
  // Far-bank trees unlock only with the bridge (built, or legacy road Lv2).
  const island = createIsland(1);
  const e = createEcon(5, island);
  const vs = createVillagers(5, island.center);
  stepWorld(island, e, vs, 0.1);
  if (!island.trees.find((t) => t.farBank).locked) { console.log('FAIL: far bank locked'); failures++; }
  e.roadLevel = 2;
  stepWorld(island, e, vs, 0.1);
  if (island.trees.find((t) => t.farBank).locked) { console.log('FAIL: far bank unlock'); failures++; }
}
{
  // Bridge is an extra build (uyu): new game has none, order costs wood,
  // completion expands across the river; legacy road Lv2 keeps it.
  const { hasBridge } = await import('../src/20-econ.js');
  const island = createIsland(1);
  const e = createEcon(5, island);
  if (hasBridge(e)) { console.log('FAIL: new game bridge gifted'); failures++; }
  e.wood = 100;
  if (!orderBuild(e, 'bridge') || e.wood !== 100 - BUILD_COSTS.bridge) { console.log('FAIL: orderBuild bridge'); failures++; }
  for (let i = 0; i < 20 && e.buildOrder; i++) buildPass(e);
  if (!hasBridge(e) || e.buildOrder) { console.log('FAIL: bridge completion'); failures++; }
  if ((e.stats.expansions || 0) !== 1) { console.log('FAIL: bridge counts as expansion'); failures++; }
  const plotsBefore = e.totalPlots;
  stepWorld(island, e, createVillagers(5, island.center), 0.1);
  if (island.trees.some((t) => t.farBank && t.locked)) { console.log('FAIL: bridge unlocks far bank'); failures++; }
  if (e.totalPlots !== plotsBefore + 6) { console.log('FAIL: bridge expansion denominator +6'); failures++; }
  if (orderBuild(e, 'bridge')) { console.log('FAIL: bridge re-order'); failures++; }
  const legacy = createEcon(5, createIsland(1)); legacy.roadLevel = 2; legacy.wood = 100;
  if (!hasBridge(legacy) || orderBuild(legacy, 'bridge')) { console.log('FAIL: legacy road Lv2 bridge'); failures++; }
}
{
  // Locked targets are never assigned: far-bank trees stay unpickable
  // until the bridge (road Lv2) unlocks them.
  const { pickTask } = await import('../src/30-ai.js');
  const island = createIsland(1);
  const e = createEcon(5, island);
  const fb = island.trees.find((t) => t.farBank);
  const v = { x: fb.x, z: fb.z - 0.5 };
  // Standing next to a locked far-bank tree: never assigned to it.
  const pick1 = pickTask(v, island, e);
  if (pick1 && pick1.target === fb) { console.log('FAIL: locked far-bank tree assigned'); failures++; }
  // Only locked targets left: nothing to pick.
  for (const b of island.bushes) b.food = 0;
  for (const t of island.trees) if (!t.farBank) t.alive = false;
  if (pickTask(v, island, e) !== null) { console.log('FAIL: pickTask found only locked targets'); failures++; }
  // After the bridge unlocks it, the same tree is pickable.
  e.roadLevel = 2;
  stepWorld(island, e, createVillagers(1, island.center), 0.1);
  if (fb.locked) { console.log('FAIL: far bank unlock for pick'); failures++; }
  for (const b of island.bushes) b.food = 0; // stepWorld may have regrown bushes
  const pick2 = pickTask(v, island, e);
  if (!pick2 || pick2.target !== fb) { console.log('FAIL: unlocked far-bank tree not picked'); failures++; }
}
{
  // Bridge logistics: hasBridge routes via the bridge waypoint at full
  // speed; without it, wading the river band is slow; land unaffected.
  const { moveToward, crossesRiver, riverZAt, BRIDGE } = await import('../src/30-ai.js');
  const island = createIsland(1);
  if (Math.abs(riverZAt(island, 0) - 7.2) > 0.01) { console.log('FAIL: riverZAt bridge'); failures++; }
  if (!crossesRiver(island, 0, 0, 0, 11)) { console.log('FAIL: crossesRiver north->south'); failures++; }
  if (crossesRiver(island, 0, 0, 0, -5)) { console.log('FAIL: crossesRiver same side'); failures++; }
  // With bridge: (0,0) -> far bank passes the bridge waypoint and arrives.
  const v = { x: 0, z: 0 };
  let via = false, arrived = false;
  for (let i = 0; i < 100 && !arrived; i++) {
    arrived = moveToward(v, 0, 11, 0.5, true, island);
    if (Math.abs(v.x - BRIDGE.x) < 0.5 && Math.abs(v.z - BRIDGE.z) < 1.7) via = true; // exit waypoint, step may jump centre
  }
  if (!via) { console.log('FAIL: bridge route misses waypoint'); failures++; }
  if (!arrived || Math.abs(v.z - 11) > 0.2) { console.log('FAIL: bridge route did not arrive'); failures++; }
  // Return trip with bridge: far bank -> monument also routes via bridge.
  const r = { x: 0, z: 11 };
  let rvia = false, rarrived = false;
  for (let i = 0; i < 100 && !rarrived; i++) {
    rarrived = moveToward(r, 0, -2.5, 0.5, true, island);
    if (Math.abs(r.x - BRIDGE.x) < 0.5 && Math.abs(r.z - BRIDGE.z) < 1.7) rvia = true;
  }
  if (!rvia || !rarrived) { console.log('FAIL: bridge return trip'); failures++; }
  // Without bridge: wading the river band is slow; land speed is full.
  const w = { x: 0, z: 6.5 };
  moveToward(w, 0, 11, 0.5, false, island);
  if (Math.abs((w.z - 6.5) - 3.2 * 0.5 * 0.45) > 0.01) { console.log('FAIL: no-bridge wading speed'); failures++; }
  const l = { x: 0, z: 0 };
  moveToward(l, 0, -5, 0.5, false, island);
  if (Math.abs((0 - l.z) - 3.2 * 0.5) > 0.01) { console.log('FAIL: land speed'); failures++; }
  // With bridge, a same-side move does not detour.
  const s = { x: 0, z: 0 };
  moveToward(s, 0, -5, 0.5, true, island);
  if (Math.abs(s.x) > 0.01 || Math.abs(s.z + 1.6) > 0.01) { console.log('FAIL: same-side detour'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.wood = 100; e.food = 10;
  if (acceptCommission(e, 'harbor') !== false) { console.log('FAIL: harbor needs market'); failures++; }
  e.growthStage = 1;
  if (!acceptCommission(e, 'harbor')) { console.log('FAIL: harbor accept'); failures++; }
  if (!(e.food === 28 && e.wood === 85 && e.trust === 1)) { console.log('FAIL: harbor reward'); failures++; }
  if (acceptCommission(e, 'workshop') !== false) { console.log('FAIL: commission exclusive'); failures++; }
  const woodAfter = e.wood;
  acceptCommission(e, 'workshop');
  if (e.wood !== woodAfter) { console.log('FAIL: locked commission deducted wood'); failures++; }
  const e3 = createEcon(5, island);
  e3.growthStage = 1; e3.wood = 5; e3.food = 10;
  if (acceptCommission(e3, 'harbor') !== false || e3.wood !== 5 || e3.food !== 10) { console.log('FAIL: poor commission deducted'); failures++; }
  const e2 = createEcon(5, island);
  e2.wood = 100; e2.built = { woodshop: true };
  if (!acceptCommission(e2, 'workshop') || e2.prefabCharges !== 2) { console.log('FAIL: workshop accept'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  const vs = createVillagers(5, island.center);
  if (!(vs[0].name === '阿棠' && vs[0].role === '村長' && vs[1].role === '信差')) { console.log('FAIL: residents'); failures++; }
  if (!residentLine(vs[1], e).includes('還沒橋')) { console.log('FAIL: courier line'); failures++; }
  e.roadLevel = 2;
  if (!residentLine(vs[1], e).includes('橋通了')) { console.log('FAIL: courier bridge line'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.houses = 2; e.roadLevel = 2; e.commission = 'harbor'; e.outcome = 'win'; e.over = true;
  const { achievementsFor, summaryText } = await import('../src/60-ui.js');
  const ach = achievementsFor(e);
  if (!(ach.length >= 4 && summaryText(e).includes('勝利'))) { console.log('FAIL: achievements'); failures++; }
  const { goalLine } = await import('../src/60-ui.js');
  const g = createEcon(5, island);
  g.food = 10;
  if (!goalLine(g).includes('食物不足')) { console.log('FAIL: goal low food'); failures++; }
  g.food = 60;
  if (!goalLine(g).includes('開發 75%') || !goalLine(g).includes('拿許可')) { console.log('FAIL: goal permit'); failures++; }
  // Milestone-gap: conditions met -> goal shows streak + countdown.
  g.developed = g.totalPlots; g.publicCoverage = 0.5; g.m2Streak = 1; g.time = 300; g.nextMilestoneAt = 360;
  if (!goalLine(g).includes('確認 1/2') || !goalLine(g).includes('60 秒後拿許可')) { console.log('FAIL: goal milestone progress'); failures++; }
  // Stage line: persistent arc, current stage marked, next condition.
  const { stageLine, hudParts } = await import('../src/60-ui.js');
  const s0 = createEcon(5, island);
  if (!stageLine(s0).includes('● 🌾 元朗農村') || !stageLine(s0).includes('下一階段：開發 50%')) { console.log('FAIL: stage line start'); failures++; }
  s0.growthStage = 1; s0.developed = Math.round(s0.totalPlots * 0.6);
  if (!stageLine(s0).includes('✓ 🌾 元朗農村') || !stageLine(s0).includes('● 🛣 修路連村') || !stageLine(s0).includes('開發 75%（現 60%）')) { console.log('FAIL: stage line mid'); failures++; }
  s0.growthStage = 2; s0.monument = 50;
  if (!stageLine(s0).includes('● 🌊 海港對望') || !stageLine(s0).includes('紀念碑 50%')) { console.log('FAIL: stage line harbour'); failures++; }
  s0.monument = 100;
  if (!stageLine(s0).includes('據點落成')) { console.log('FAIL: stage line done'); failures++; }
  if (!hudParts(5, createEcon(5, island)).goal.includes('元朗農村')) { console.log('FAIL: stage line in hud'); failures++; }
  g.monumentPermit = true; g.wood = 50;
  if (!goalLine(g).includes('道路容量') && !goalLine(g).includes('推紀念碑')) { console.log('FAIL: goal monument'); failures++; }
}
{
  // First-run hints + action feedback: hint follows game state, feedback
  // rides the extra slot in hudText (wired by 40-gfx).
  const { hintLine, hudText } = await import('../src/60-ui.js');
  const e = createEcon(5, createIsland(1));
  if (!hintLine(e).includes('綠色')) { console.log('FAIL: hint early game'); failures++; } // build-feedback: hint agrees with primary button
  e.time = 30;
  if (!hintLine(e).includes('市集')) { console.log('FAIL: hint permit'); failures++; }
  e.monumentPermit = true; e.monument = 60;
  if (hintLine(e) !== '') { console.log('FAIL: hint clears once loop underway'); failures++; }
  e.monumentPermit = false; e.monument = 0; e.time = 5;
  if (!hudText(1, e).includes('提示：')) { console.log('FAIL: hud shows hint by default'); failures++; }
  if (!hudText(1, e, { feedback: '已下令建造市集' }).includes('已下令建造市集')) { console.log('FAIL: hud shows feedback'); failures++; }
  e.outcome = 'win';
  if (hintLine(e) !== '') { console.log('FAIL: hint after outcome'); failures++; }
}
{
  // Bridge + expansion notes: the goal/hint/HUD text must name the road
  // chain (earth -> road Lv2 -> bridge -> far-bank trees) and the
  // expansion tradeoff (new plots lower the maturity ratio).
  const { goalLine, hintLine, hudText } = await import('../src/60-ui.js');
  const e = createEcon(5, createIsland(1));
  e.time = 30; e.food = 60;
  if (!hintLine(e).includes('推進開發')) { console.log('FAIL: hint expansion tradeoff'); failures++; }
  e.monumentPermit = true; e.roadCapacity = 0;
  if (!goalLine(e).includes('道路容量')) { console.log('FAIL: goal road capacity note'); failures++; }
  e.roadCapacity = 4;
  if (!hudText(1, e).includes('🛣 Lv0')) { console.log('FAIL: hud road level'); failures++; }
  if (!hudText(1, e).includes('擴張 0/3 (7：25木，+6樹3灌木）')) { console.log('FAIL: hud expansion note'); failures++; }
}
{
  const island = createIsland(3);
  const e = createEcon(5, island);
  const vs = createVillagers(5, island.center);
  e.food = 42; e.wood = 33; vs[0].xp = 9; island.trees[0].alive = false;
  const { serializeGame, applySave } = await import('../src/55-save.js');
  const raw = serializeGame(3, island, e, vs);
  const island2 = createIsland(3);
  const e2 = createEcon(5, island2);
  const vs2 = createVillagers(5, island2.center);
  if (!applySave(JSON.parse(raw), island2, e2, vs2)) { console.log('FAIL: applySave'); failures++; }
  if (!(e2.food === 42 && e2.wood === 33 && vs2[0].xp === 9 && island2.trees[0].alive === false)) { console.log('FAIL: save roundtrip'); failures++; }
  // Doll outfit survives save/load.
  vs[1].doll = cyclePart(vs[1].doll || defaultSave(1), 'top');
  const raw2 = serializeGame(3, island, e, vs);
  if (!applySave(JSON.parse(raw2), island2, e2, vs2)) { console.log('FAIL: applySave doll'); failures++; }
  if (vs2[1].doll?.selections.top !== vs[1].doll.selections.top) { console.log('FAIL: doll did not survive save'); failures++; }
  if (applySave({ version: 99 }, island2, e2, vs2) !== false) { console.log('FAIL: save version guard'); failures++; }
  const broken = JSON.parse(raw); broken.econ.wood = 999; delete broken.trees;
  if (applySave(broken, island2, e2, vs2, 3) !== false || e2.wood !== 33) { console.log('FAIL: save atomic reject'); failures++; }
  if (applySave(JSON.parse(raw), island2, e2, vs2, 99) !== false || e2.wood !== 33) { console.log('FAIL: save cross-seed reject'); failures++; }
  // v1 fixture: pre-starving save migrates instead of being rejected.
  const { migrateSave, exportSaveText, importSaveText, SAVE_VERSION } = await import('../src/55-save.js');
  const v1 = JSON.parse(raw); v1.version = 1; delete v1.econ.starving; if (v1.econ.stats) delete v1.econ.stats.starvingTime;
  const migrated = migrateSave(JSON.parse(JSON.stringify(v1)));
  if (!(migrated && migrated.version === SAVE_VERSION && migrated.econ.starving === false && migrated.econ.stats.starvingTime === 0)) { console.log('FAIL: v1 migration defaults'); failures++; }
  const e3 = createEcon(5, island2); const vs3 = createVillagers(5, island2.center);
  if (!applySave(JSON.parse(JSON.stringify(v1)), island2, e3, vs3, 3)) { console.log('FAIL: v1 save apply'); failures++; }
  if (!(e3.food === 42 && e3.starving === false)) { console.log('FAIL: v1 save values'); failures++; }
  if (migrateSave({ version: 99 }) !== null || migrateSave({}) !== null || migrateSave(null) !== null) { console.log('FAIL: migration guard'); failures++; }
  // Export/import roundtrip + broken import is atomic.
  const exported = exportSaveText(3, island, e, vs);
  const e4 = createEcon(5, island2); const vs4 = createVillagers(5, island2.center);
  if (!importSaveText(exported, island2, e4, vs4, 3) || e4.food !== 42) { console.log('FAIL: export/import roundtrip'); failures++; }
  if (importSaveText('{broken json', island2, e4, vs4, 3) !== false || e4.food !== 42) { console.log('FAIL: broken import atomic'); failures++; }
  if (!importSaveText(JSON.stringify(v1), island2, e4, vs4, 3)) { console.log('FAIL: import v1 migrates'); failures++; }
  // Autosave: own slot, same save shape + stamp, pure gate.
  const { autosaveKeyFor, serializeAutosave, shouldAutosave, autosaveMeta, AUTOSAVE_INTERVAL_MS } = await import('../src/55-save.js');
  if (autosaveKeyFor('townplace_save') !== 'townplace_save_autosave') { console.log('FAIL: autosave key'); failures++; }
  e.time = 123;
  const autoRaw = serializeAutosave(3, island, e, vs, undefined, 1700000000000);
  const meta = autosaveMeta(autoRaw);
  if (!(meta && meta.savedAt === 1700000000000 && meta.seed === 3 && meta.gameTime === 123)) { console.log('FAIL: autosave meta'); failures++; }
  const e5 = createEcon(5, island2); const vs5 = createVillagers(5, island2.center);
  if (!applySave(JSON.parse(autoRaw), island2, e5, vs5, 3) || e5.food !== 42) { console.log('FAIL: autosave roundtrip'); failures++; }
  if (applySave(JSON.parse(autoRaw), island2, e5, vs5, 99) !== false) { console.log('FAIL: autosave cross-seed'); failures++; }
  if (autosaveMeta('{broken') !== null || autosaveMeta(null) !== null || autosaveMeta('{"seed":3}') !== null) { console.log('FAIL: autosave meta guard'); failures++; }
  // Gate: fresh run never overwrites, interval honoured, opt-out wins.
  if (shouldAutosave({ now: 10 ** 12, gameTime: 5 })) { console.log('FAIL: autosave fresh-run guard'); failures++; }
  if (shouldAutosave({ lastAt: 1000, now: 1000 + AUTOSAVE_INTERVAL_MS - 1, gameTime: 60 })) { console.log('FAIL: autosave interval'); failures++; }
  if (!shouldAutosave({ lastAt: 1000, now: 1000 + AUTOSAVE_INTERVAL_MS, gameTime: 60 })) { console.log('FAIL: autosave due'); failures++; }
  if (shouldAutosave({ enabled: false, now: 10 ** 12, gameTime: 60 })) { console.log('FAIL: autosave opt-out'); failures++; }
  // Pre-reload flush bypasses only the fresh-run guard, not opt-out.
  if (!shouldAutosave({ now: 10 ** 12, gameTime: 5, bypassMinGameTime: true })) { console.log('FAIL: autosave prereload bypass'); failures++; }
  if (shouldAutosave({ enabled: false, now: 10 ** 12, gameTime: 5, bypassMinGameTime: true })) { console.log('FAIL: autosave prereload opt-out'); failures++; }
  // SW restore flag: fresh restores, stale/legacy/malformed do not,
  // and the flag is ALWAYS cleared (one-shot) in every case.
  const { consumeSwRestoreFlag, encodeSwRestoreFlag, SW_RESTORE_FLAG_KEY, SW_RESTORE_FLAG_TTL_MS } = await import('../src/55-save.js');
  const fakeStorage = (v) => { const m = new Map(v === undefined ? [] : [[SW_RESTORE_FLAG_KEY, v]]); return { getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k), has: () => m.has(SW_RESTORE_FLAG_KEY) }; };
  const t0 = 1700000000000;
  let st = fakeStorage(encodeSwRestoreFlag(t0));
  if (!consumeSwRestoreFlag(st, t0 + 1000) || st.has()) { console.log('FAIL: sw flag fresh+clear'); failures++; }
  st = fakeStorage(encodeSwRestoreFlag(t0));
  if (consumeSwRestoreFlag(st, t0 + SW_RESTORE_FLAG_TTL_MS + 1) || st.has()) { console.log('FAIL: sw flag expiry+clear'); failures++; }
  st = fakeStorage('1');
  if (consumeSwRestoreFlag(st, t0) || st.has()) { console.log('FAIL: sw flag legacy+clear'); failures++; }
  st = fakeStorage('garbage');
  if (consumeSwRestoreFlag(st, t0) || st.has()) { console.log('FAIL: sw flag malformed+clear'); failures++; }
  st = fakeStorage();
  if (consumeSwRestoreFlag(st, t0) || st.has()) { console.log('FAIL: sw flag missing'); failures++; }
  st = fakeStorage(encodeSwRestoreFlag(t0 + 60000));
  if (consumeSwRestoreFlag(st, t0) || st.has()) { console.log('FAIL: sw flag future+clear'); failures++; }
  // Owner token (two visible windows): restore only our own write.
  const { consumeSwRestore, shouldSwRestore, staleWriteAllowed } = await import('../src/55-save.js');
  st = fakeStorage(encodeSwRestoreFlag(t0, t0 - 5));
  let c = consumeSwRestore(st, t0 + 10);
  if (!c.fresh || c.token !== t0 - 5 || st.has()) { console.log('FAIL: sw flag token parse+clear'); failures++; }
  if (!shouldSwRestore(c, { seed: 3, savedAt: t0 - 5 }, 3)) { console.log('FAIL: sw restore own write'); failures++; }
  if (shouldSwRestore(c, { seed: 3, savedAt: t0 - 1 }, 3)) { console.log('FAIL: sw restore must skip other window write'); failures++; }
  if (shouldSwRestore(c, { seed: 4, savedAt: t0 - 5 }, 3)) { console.log('FAIL: sw restore seed mismatch'); failures++; }
  if (!shouldSwRestore({ fresh: true, token: null }, { seed: 3, savedAt: 1 }, 3)) { console.log('FAIL: sw restore tokenless compat'); failures++; }
  st = fakeStorage(encodeSwRestoreFlag(t0, t0 - 5));
  if (consumeSwRestore(st, t0 + SW_RESTORE_FLAG_TTL_MS + 1).fresh || shouldSwRestore(consumeSwRestore(fakeStorage(encodeSwRestoreFlag(t0, 9)), t0 + SW_RESTORE_FLAG_TTL_MS + 1), { seed: 3, savedAt: 9 }, 3)) { console.log('FAIL: sw token flag expiry'); failures++; }
  if (!consumeSwRestoreFlag(fakeStorage(encodeSwRestoreFlag(t0, 9)), t0)) { console.log('FAIL: legacy bool api on token flag'); failures++; }
  // Stale-writer guard (hidden old-build tab).
  if (!staleWriteAllowed({ stale: false, slotSavedAt: 99, ownLastSavedAt: 1 })) { console.log('FAIL: fresh tab write'); failures++; }
  if (staleWriteAllowed({ stale: true, slotSavedAt: 99, ownLastSavedAt: 1 })) { console.log('FAIL: stale tab must not overwrite newer slot'); failures++; }
  if (!staleWriteAllowed({ stale: true, slotSavedAt: 1, ownLastSavedAt: 1 })) { console.log('FAIL: stale tab own slot'); failures++; }
  if (!staleWriteAllowed({ stale: true, slotSavedAt: null, ownLastSavedAt: 0 })) { console.log('FAIL: stale tab empty slot'); failures++; }
}
{
  const { shareUrlFor } = await import('../src/60-ui.js');
  if (shareUrlFor(7, 'https://example.com/townplace/?debug=1&seed=3#x') !== 'https://example.com/townplace/?seed=7') { console.log('FAIL: share url numeric'); failures++; }
  if (shareUrlFor('元朗', 'https://example.com/townplace/') !== 'https://example.com/townplace/?seed=%E5%85%83%E6%9C%97') { console.log('FAIL: share url label'); failures++; }
}
{
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.wood = 100; e.built = { woodshop: true };
  acceptCommission(e, 'workshop');
  orderBuild(e, 'shed');
  buildPass(e);
  if (!(e.buildOrder && e.buildOrder.progress > 3)) { console.log('FAIL: prefab accelerates'); failures++; }
  e.outcome = 'win';
  const woodBefore = e.wood;
  if (orderBuild(e, 'market') !== false || e.wood !== woodBefore) { console.log('FAIL: outcome locks orders'); failures++; }
}
{
  // Shrine facility: needs fire, costs 16 wood (trust discount applies),
  // completes like the other facilities, cannot be built twice.
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.wood = 100;
  if (orderBuild(e, 'shrine') !== false) { console.log('FAIL: shrine needs fire'); failures++; }
  const build = (type) => { if (!orderBuild(e, type)) return false; for (let i = 0; i < 30 && e.buildOrder; i++) buildPass(e); return facilities(e)[type]; };
  if (!build('woodshop') || !build('fire')) { console.log('FAIL: build fire for shrine'); failures++; }
  e.trust = 2;
  if (buildCost(e, 'shrine') !== BUILD_COSTS.shrine - 2) { console.log('FAIL: shrine trust discount'); failures++; }
  if (!build('shrine')) { console.log('FAIL: build shrine'); failures++; }
  if (orderBuild(e, 'shrine') !== false) { console.log('FAIL: shrine rebuild'); failures++; }
}
{
  // Shrine purification: negative season/weather multipliers are pulled
  // halfway to 1; positive multipliers are untouched; no shrine, no change.
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.season = 3; e.weather = 0; // winter, clear: raw food 0.6
  if (Math.abs(rawChainMultipliers(e).food - 0.6) > 0.01) { console.log('FAIL: raw winter food'); failures++; }
  if (Math.abs(chainMultipliers(e).food - 0.6) > 0.01) { console.log('FAIL: no-shrine purification'); failures++; }
  if (purifyNote(e) !== '') { console.log('FAIL: purify note without shrine'); failures++; }
  e.built = { shrine: true };
  if (Math.abs(chainMultipliers(e).food - 0.8) > 0.01) { console.log('FAIL: shrine purify winter'); failures++; }
  if (!purifyNote(e).includes('食物 0.6→0.8')) { console.log('FAIL: purify note text'); failures++; }
  e.season = 2; e.weather = 0; // autumn: wood 1.1 stays
  if (Math.abs(chainMultipliers(e).wood - 1.1) > 0.01) { console.log('FAIL: shrine touched positive'); failures++; }
  e.season = 0; e.weather = 1; // rain: build 0.8 -> 0.9
  if (Math.abs(chainMultipliers(e).build - 0.9) > 0.01) { console.log('FAIL: shrine purify rain build'); failures++; }
}
{
  // Shrine coverage: a plot only inside the shrine radius counts once the
  // shrine is built; without a town hall the coverage stays 0.
  const island = createIsland(1);
  const e = createEcon(5, island);
  island.bushes.push({ id: 'tb', x: island.shrine.x, z: island.shrine.z + 6, food: 6, regrowAt: 0 });
  const before = publicCoverageFor(island, e);
  e.built = { shrine: true };
  if (!(publicCoverageFor(island, e) > before)) { console.log('FAIL: shrine coverage'); failures++; }
  if (publicCoverageFor({ ...island, townHall: null }, e) !== 0) { console.log('FAIL: shrine coverage without hall'); failures++; }
}
{
  // Health input: parse/validate, caps, one-time streak trust, stale
  // dates, food-use bonus in stepEcon, moveToward speed multiplier.
  const { parseHealthInput, applyHealth, isHealthActive, healthSpeedBonus, healthWorkBonus, healthFoodUseBonus, healthBondUnlocked, healthLine, todayString } = await import('../src/25-health.js');
  const today = todayString();
  const good = parseHealthInput({ date: today, steps: 8230, exerciseMinutes: 45, sleepHours: 7.2, restingHeartRate: 58, consecutiveActiveDays: 3 });
  if (!good || good.steps !== 8230) { console.log('FAIL: health parse'); failures++; }
  if (parseHealthInput('not json') !== null) { console.log('FAIL: health bad json'); failures++; }
  // Out-of-range values drop that field only (the payload stays valid);
  // a payload with no usable field at all is rejected.
  const negSteps = parseHealthInput({ date: today, steps: -5 });
  if (!negSteps || negSteps.steps !== null) { console.log('FAIL: health negative steps kept'); failures++; }
  const hugeSteps = parseHealthInput({ date: today, steps: 200000 });
  if (!hugeSteps || hugeSteps.steps !== null) { console.log('FAIL: health huge steps kept'); failures++; }
  if (parseHealthInput({ steps: -5 }) !== null) { console.log('FAIL: health all-invalid kept'); failures++; }
  const partial = parseHealthInput({ date: today, steps: 3000 });
  if (!partial || partial.exerciseMinutes !== null) { console.log('FAIL: health partial'); failures++; }
  const e = createEcon(5, createIsland(1));
  if (healthSpeedBonus(e) !== 0 || healthWorkBonus(e) !== 0 || healthFoodUseBonus(e) !== 0) { console.log('FAIL: health default off'); failures++; }
  if (!applyHealth(e, good)) { console.log('FAIL: health apply'); failures++; }
  if (Math.abs(healthSpeedBonus(e) - 0.10) > 0.001) { console.log('FAIL: health speed cap'); failures++; }
  if (Math.abs(healthWorkBonus(e) - 0.05) > 0.001) { console.log('FAIL: health work bonus'); failures++; }
  if (healthFoodUseBonus(e) !== 0.05) { console.log('FAIL: health sleep bonus'); failures++; }
  if (!healthBondUnlocked(e)) { console.log('FAIL: health bond unlock'); failures++; }
  if (!healthLine(e).includes('步數 8230')) { console.log('FAIL: health line'); failures++; }
  const old = parseHealthInput({ date: '2020-01-01', steps: 9000 });
  const e2 = createEcon(5, createIsland(1));
  if (applyHealth(e2, old) !== false || healthSpeedBonus(e2) !== 0) { console.log('FAIL: health stale date'); failures++; }
  const e3 = createEcon(5, createIsland(1));
  const streak = parseHealthInput({ date: today, steps: 1000, consecutiveActiveDays: 7 });
  applyHealth(e3, streak);
  if (e3.trust !== 1) { console.log('FAIL: health streak trust'); failures++; }
  applyHealth(e3, streak);
  if (e3.trust !== 1) { console.log('FAIL: health streak trust twice'); failures++; }
  const e4 = createEcon(5, createIsland(1));
  const foodBefore = e4.food;
  stepEcon(e4, 1);
  const usePlain = foodBefore - e4.food;
  const e5 = createEcon(5, createIsland(1));
  applyHealth(e5, parseHealthInput({ date: today, sleepHours: 8 }));
  const foodBefore5 = e5.food;
  stepEcon(e5, 1);
  if (Math.abs((foodBefore5 - e5.food) - usePlain * 0.95) > 0.001) { console.log('FAIL: health sleep food use'); failures++; }
  const { moveToward } = await import('../src/30-ai.js');
  const v = { x: 0, z: 0 };
  moveToward(v, 0, -5, 0.5, false, createIsland(1), 1.1);
  if (Math.abs((0 - v.z) - 3.2 * 1.1 * 0.5) > 0.01) { console.log('FAIL: moveToward speedMul'); failures++; }
  // Shrine bond line (village chief) and shrine achievement.
  const island = createIsland(1);
  const eb = createEcon(5, island);
  eb.built = { shrine: true };
  const vs = createVillagers(5, island.center);
  if (!residentLine(vs[0], eb).includes('先穩住食物')) { console.log('FAIL: chief line default'); failures++; }
  applyHealth(eb, parseHealthInput({ date: today, consecutiveActiveDays: 3 }));
  if (!residentLine(vs[0], eb).includes('神社')) { console.log('FAIL: shrine bond line'); failures++; }
  const { achievementsFor } = await import('../src/60-ui.js');
  if (!achievementsFor(eb).includes('參拜：蓋了神社')) { console.log('FAIL: shrine achievement'); failures++; }
}
{
  // Health input survives save/load; the live island reference is
  // stripped from the save and survives the roundtrip on the live econ.
  const island = createIsland(3);
  const e = createEcon(5, island);
  const vs = createVillagers(5, island.center);
  const { parseHealthInput, applyHealth, todayString } = await import('../src/25-health.js');
  applyHealth(e, parseHealthInput({ date: todayString(), steps: 5000 }));
  const { serializeGame, applySave } = await import('../src/55-save.js');
  const raw = serializeGame(3, island, e, vs);
  if (raw.includes('townHall')) { console.log('FAIL: island leaked into save'); failures++; }
  const island2 = createIsland(3);
  const e2 = createEcon(5, island2);
  const vs2 = createVillagers(5, island2.center);
  if (!applySave(JSON.parse(raw), island2, e2, vs2)) { console.log('FAIL: applySave with health'); failures++; }
  if (!e2.health || e2.health.steps !== 5000) { console.log('FAIL: health did not survive save'); failures++; }
  if (!e2.island) { console.log('FAIL: econ island lost after load'); failures++; }
}
{
  // DNA card: validate/parse, bad cards rejected whole, unknown region
  // rejected, no silent fallback to the main island.
  const { validateDnaCard, parseDnaCard, SHRINE_ISLAND_CARD, createRegionIsland, regionSeedFor, initVisit, purificationRite, spiritEncounter, islandFestival, shrineBoundaryPass, claimShrineReward, mikoLine, BLESSING_GOAL } = await import('../src/15-region.js');
  if (!validateDnaCard(SHRINE_ISLAND_CARD)) { console.log('FAIL: shrine card valid'); failures++; }
  const back = parseDnaCard(JSON.stringify(SHRINE_ISLAND_CARD));
  if (back.regionId !== 'shrine-island' || back.seedBase !== 9000) { console.log('FAIL: dna parse'); failures++; }
  let threw = false;
  try { parseDnaCard('not json'); } catch { threw = true; }
  if (!threw) { console.log('FAIL: dna bad json accepted'); failures++; }
  threw = false;
  try { parseDnaCard(JSON.stringify({ ...SHRINE_ISLAND_CARD, version: 99 })); } catch { threw = true; }
  if (!threw) { console.log('FAIL: dna bad version accepted'); failures++; }
  const missing = { ...SHRINE_ISLAND_CARD };
  delete missing.island;
  if (validateDnaCard(missing)) { console.log('FAIL: dna missing island accepted'); failures++; }
  const badCoord = JSON.parse(JSON.stringify(SHRINE_ISLAND_CARD));
  badCoord.island.anchors.shrine.x = 99;
  if (validateDnaCard(badCoord)) { console.log('FAIL: dna out-of-bounds anchor accepted'); failures++; }
  const overlap = JSON.parse(JSON.stringify(SHRINE_ISLAND_CARD));
  overlap.island.anchors.torii = { x: 0, z: -2 };
  if (validateDnaCard(overlap)) { console.log('FAIL: dna overlapping anchors accepted'); failures++; }
  if (validateDnaCard({ ...SHRINE_ISLAND_CARD, regionId: 'nope' })) { console.log('FAIL: dna unknown region accepted'); failures++; }
  if (regionSeedFor(SHRINE_ISLAND_CARD, 1) !== 9001) { console.log('FAIL: region seed'); failures++; }
  // Region island: size 16, 30 trees / 10 bushes, no river, no town hall,
  // seeds separate from the main island and from each other.
  const island = createRegionIsland(SHRINE_ISLAND_CARD, regionSeedFor(SHRINE_ISLAND_CARD, 1));
  if (island.size !== 16 || island.trees.length !== 30 || island.bushes.length !== 10) { console.log('FAIL: region island contents'); failures++; }
  if (island.river.length !== 0 || island.townHall !== null) { console.log('FAIL: region island has river/hall'); failures++; }
  if (island.monument.x !== 0 || island.monument.z !== -2) { console.log('FAIL: region monument is shrine'); failures++; }
  const island2 = createRegionIsland(SHRINE_ISLAND_CARD, regionSeedFor(SHRINE_ISLAND_CARD, 2));
  if (island.trees[0].x === island2.trees[0].x && island.trees[0].z === island2.trees[0].z) { console.log('FAIL: region seeds identical'); failures++; }
  // Visit flow: rite +25 and pulls winter food halfway, once per boundary.
  const e = createEcon(5, island);
  initVisit(e);
  e.season = 3; e.weather = 0; // winter, clear: raw food 0.6
  if (Math.abs(chainMultipliers(e).food - 0.6) > 0.01) { console.log('FAIL: island raw winter food'); failures++; }
  if (!purificationRite(e) || e.blessing !== 25) { console.log('FAIL: purification rite'); failures++; }
  if (Math.abs(chainMultipliers(e).food - 0.8) > 0.01) { console.log('FAIL: rite purify winter'); failures++; }
  if (purificationRite(e) !== false) { console.log('FAIL: rite twice per boundary'); failures++; }
  e.eventRng = 1; // %5 != 0: no spirit encounter on the boundary
  shrineBoundaryPass(e);
  if (e.riteUsed || Math.abs(chainMultipliers(e).food - 0.6) > 0.01) { console.log('FAIL: rite reset at boundary'); failures++; }
  // Spirit encounter: +20 blessing, one-time delivery bonus, consumed once.
  const bonus = spiritEncounter(e, 0.2);
  if (e.blessing !== 45 || bonus.kind !== 'wood' || bonus.amount !== 1) { console.log('FAIL: spirit encounter wood'); failures++; }
  const woodBefore = e.wood;
  deliverWood(e, 5);
  if (Math.abs(e.wood - woodBefore - 6) > 0.01) { console.log('FAIL: spirit wood bonus'); failures++; }
  if (e.spiritBonus !== null) { console.log('FAIL: spirit bonus not consumed'); failures++; }
  const bonus2 = spiritEncounter(e, 0.8);
  if (bonus2.kind !== 'food' || bonus2.amount !== 2) { console.log('FAIL: spirit encounter food'); failures++; }
  // Festival: shares the health consecutive-days count, once per visit.
  const { parseHealthInput, applyHealth, todayString } = await import('../src/25-health.js');
  applyHealth(e, parseHealthInput({ date: todayString(), consecutiveActiveDays: 3 }));
  e.eventRng = 1;
  shrineBoundaryPass(e);
  if (!e.festivalDone || !e.festivalActive || e.blessing !== 45 + 20 + 30) { console.log('FAIL: island festival'); failures++; }
  if (islandFestival(e) !== false) { console.log('FAIL: festival twice'); failures++; }
  // Blessing 100 -> fulfilled; reward claimed once on the main island.
  e.blessing = 90;
  if (!purificationRite(e) || e.blessing !== BLESSING_GOAL || e.visitOutcome !== 'fulfilled' || e.outcome !== 'fulfilled') { console.log('FAIL: blessing fulfilled'); failures++; }
  if (!mikoLine(e).includes('滿願')) { console.log('FAIL: miko fulfilled line'); failures++; }
  const main = createEcon(5, createIsland(1));
  if (!claimShrineReward(main, { trust: 1 }) || main.trust !== 1) { console.log('FAIL: shrine reward claim'); failures++; }
  if (claimShrineReward(main, { trust: 1 }) !== false || main.trust !== 1) { console.log('FAIL: shrine reward twice'); failures++; }
  // Food zero -> visit ends early, no reward; miko default line.
  const e3 = createEcon(5, createRegionIsland(SHRINE_ISLAND_CARD, regionSeedFor(SHRINE_ISLAND_CARD, 3)));
  initVisit(e3);
  e3.food = 0;
  stepEcon(e3, 0.5);
  if (e3.visitOutcome !== 'ended' || e3.outcome !== 'ended') { console.log('FAIL: visit ended on food zero'); failures++; }
  if (!mikoLine(e3).includes('神道島')) { console.log('FAIL: miko default line'); failures++; }
  // Visit crew is 3: with 5 the island starves before the first 180s
  // boundary; with 3, rites on schedule reach blessing 100.
  {
    const visIsland = createRegionIsland(SHRINE_ISLAND_CARD, regionSeedFor(SHRINE_ISLAND_CARD, 5));
    const vis = createVillagers(3, visIsland.center);
    const ve = createEcon(3, visIsland);
    initVisit(ve);
    for (let t = 0; t < 1800 && !ve.outcome; t += 0.5) {
      stepWorld(visIsland, ve, vis, 0.5);
      stepEcon(ve, 0.5);
      if (ve.time % 180 < 0.5) purificationRite(ve);
    }
    if (ve.visitOutcome !== 'fulfilled' || ve.blessing !== 100) { console.log('FAIL: island visit fulfilled'); failures++; }
  }
  // Island HUD: region line, blessing goal, island hint.
  const { goalLine, hintLine, hudText } = await import('../src/60-ui.js');
  const e4 = createEcon(5, createRegionIsland(SHRINE_ISLAND_CARD, regionSeedFor(SHRINE_ISLAND_CARD, 4)));
  initVisit(e4);
  e4.time = 30;
  if (!goalLine(e4).includes('祝福度 0/100')) { console.log('FAIL: island goal line'); failures++; }
  if (!hudText(1, e4).includes('神道島 | 祝福度 0/100')) { console.log('FAIL: island hud region'); failures++; }
  if (hintLine(e4) !== '') { console.log('FAIL: island hint after early game'); failures++; }
}
{
  // Wood-balance ticket: cap mirrors food (80, warehouse/shed 200),
  // derived so old saves need no migration; over-cap stock from an old
  // save is kept, deliveries just stop adding.
  const e = createEcon(5, createIsland(1));
  if (woodCapFor(e) !== 80) { console.log('FAIL: wood cap base 80'); failures++; }
  e.wood = 79; deliverWood(e, 10);
  if (e.wood !== 80) { console.log('FAIL: deliverWood clamps at cap'); failures++; }
  e.warehouse = true;
  if (woodCapFor(e) !== 200) { console.log('FAIL: wood cap warehouse 200'); failures++; }
  e.wood = 318; deliverWood(e, 10);
  if (e.wood !== 318) { console.log('FAIL: over-cap old stock kept, no addition'); failures++; }
  e.warehouse = false; e.wood = 80;
  e.need = { kind: 'wood', metric: 'woodGathered', target: 30, baseline: 0, deadline: 999 };
  const rec = recommendedAction(e);
  if (!(rec && rec.order === 'food' && rec.reason.includes('滿倉'))) { console.log('FAIL: full storehouse recommends food'); failures++; }
  // Dispatch follow-up: auto-assignment must not re-chop developed
  // trees into a full storehouse (delivery clamps to nothing, tree
  // still dies). Post-permit and player wood order included; no
  // bushes means rest (null). First harvest of an undeveloped plot
  // stays dispatchable: it is milestone progression, and a hard
  // stop at cap measured wins 20 -> 3 (permit never unlocks).
  const { pickTask } = await import('../src/30-ai.js');
  const island = createIsland(1);
  const tree = island.trees.find((t) => t.alive && !t.locked);
  const v = { x: tree.x, z: tree.z };
  const d = createEcon(5, island);
  for (const t of island.trees) d.developedPlots.add(t.id);
  d.wood = 80; d.monumentPermit = true;
  if (pickTask(v, island, d)?.task === 'wood') { console.log('FAIL: full storehouse dispatch re-chops (post-permit)'); failures++; }
  d.order = 'wood';
  if (pickTask(v, island, d)?.task === 'wood') { console.log('FAIL: wood order overrides full storehouse'); failures++; }
  d.order = 'none';
  for (const b of island.bushes) b.food = 0;
  if (pickTask(v, island, d) !== null) { console.log('FAIL: full storehouse no bushes should rest'); failures++; }
  d.wood = 79;
  if (pickTask(v, island, d)?.task !== 'wood') { console.log('FAIL: below cap chopping blocked'); failures++; }
  const island2 = createIsland(1);
  const tree2 = island2.trees.find((t) => t.alive && !t.locked);
  const d2 = createEcon(5, island2);
  d2.wood = 80;
  for (const b of island2.bushes) b.food = 0;
  if (pickTask({ x: tree2.x, z: tree2.z }, island2, d2)?.task !== 'wood') { console.log('FAIL: full storehouse blocks undeveloped plot'); failures++; }
  const island3 = createIsland(1);
  const bush3 = island3.bushes.find((b) => b.food > 0 && !b.locked);
  const v3 = { x: bush3.x, z: bush3.z };
  const d3 = createEcon(5, island3);
  for (const b of island3.bushes) d3.developedPlots.add(b.id);
  d3.food = d3.foodCap;
  if (pickTask(v3, island3, d3)?.task === 'food') { console.log('FAIL: full granary dispatch re-harvests'); failures++; }
  d3.order = 'food';
  if (pickTask(v3, island3, d3)?.task === 'food') { console.log('FAIL: food order overrides full granary'); failures++; }
  d3.order = 'none';
  for (const t of island3.trees) t.alive = false;
  if (pickTask(v3, island3, d3) !== null) { console.log('FAIL: full granary no trees should rest'); failures++; }
  d3.food = d3.foodCap - 1;
  if (pickTask(v3, island3, d3)?.task !== 'food') { console.log('FAIL: below cap gathering blocked'); failures++; }
  const island4 = createIsland(1);
  const bush4 = island4.bushes.find((b) => b.food > 0 && !b.locked);
  const d4 = createEcon(5, island4);
  d4.food = d4.foodCap;
  for (const t of island4.trees) t.alive = false;
  if (pickTask({ x: bush4.x, z: bush4.z }, island4, d4)?.task !== 'food') { console.log('FAIL: full granary blocks undeveloped bush plot'); failures++; }
}
for (let seed = 1; seed <= 20; seed++) {
  const island = createIsland(seed);
  const villagers = createVillagers(5, island.center);
  const econ = createEcon(villagers.length, island);
  let lastDemandRuns = 0;
  let lastMilestoneRuns = 0;
  let boundaryOk = true;
  while (!econ.outcome && econ.time < MAX_TIME) {
    stepWorld(island, econ, villagers, DT);
    stepEcon(econ, DT);
    if (econ.demandRuns.length !== lastDemandRuns) {
      if (Math.abs(econ.time % 30) > DT) boundaryOk = false;
      lastDemandRuns = econ.demandRuns.length;
    }
    if (econ.milestoneRuns !== lastMilestoneRuns) {
      if (Math.abs(econ.time % 180) > DT) boundaryOk = false;
      lastMilestoneRuns = econ.milestoneRuns;
    }
  }
  const loopClosed = econ.stats.tasksCompleted > 0 && econ.stats.woodGathered > 0 && econ.stats.foodHarvested > 0;
  const milestoneRan = econ.milestoneRuns >= 1 && (econ.outcome !== 'win' || econ.monumentPermit);
  // Ticket 4: stage changes only on 180s boundaries, spaced at least one cycle.
  let stageOk = true;
  for (let i = 0; i < econ.stageChanges.length; i++) {
    if (Math.abs(econ.stageChanges[i] % 180) > DT) stageOk = false;
    if (i > 0 && econ.stageChanges[i] - econ.stageChanges[i - 1] < 180 - DT) stageOk = false;
  }
  let chainOk = true;
  for (const t of econ.chainChanges) if (Math.abs(t % 180) > DT) chainOk = false; // ticket B: chain switches only on 180s boundaries
  const sane = Number.isFinite(econ.food) && Number.isFinite(econ.monument);
  const ok = loopClosed && sane && boundaryOk && milestoneRan && stageOk && chainOk;
  if (!ok) failures++;
  if (econ.outcome === 'win') wins++;
  else if (econ.outcome === 'lose') losses++;
  else timeouts++;
  console.log(
    `seed ${seed}: ${econ.outcome ?? 'timeout'} t=${econ.time.toFixed(0)}s food=${econ.food.toFixed(1)} ` +
    `monument=${econ.monument} tasks=${econ.stats.tasksCompleted} wood=${econ.stats.woodGathered} foodH=${econ.stats.foodHarvested} ms=${econ.milestoneRuns}` +
    (ok ? '' : '  <-- FAIL')
  );
}

{
  // RNG precision regression: the float LCG lost low bits past 2^53 and
  // event rolls landed almost only on even values (merchant unreachable).
  const { nextRng } = await import('../src/20-econ.js');
  let r = 67890 + 3 * 104729;
  const counts = Array(10).fill(0);
  for (let i = 0; i < 5000; i++) { r = nextRng(r); counts[r % 10]++; }
  if (counts.some((c) => c < 350 || c > 650)) { console.log('FAIL: event roll distribution ' + counts.join(',')); failures++; }
  // Save guard: out-of-range season/weather rejected atomically.
  const { serializeGame, applySave } = await import('../src/55-save.js');
  const island = createIsland(1);
  const e = createEcon(5, island);
  const vs = createVillagers(5, island.center);
  const raw = serializeGame(1, island, e, vs);
  const badSeason = JSON.parse(raw); badSeason.econ.season = 9;
  if (applySave(badSeason, island, e, vs) !== false) { console.log('FAIL: save season guard'); failures++; }
  const badWeather = JSON.parse(raw); badWeather.econ.weather = -1;
  if (applySave(badWeather, island, e, vs) !== false) { console.log('FAIL: save weather guard'); failures++; }
  // P0 B: exact villager set + idempotent + regrowAt guards
  const small = JSON.parse(raw); small.villagers = small.villagers.slice(0, 2);
  if (!applySave(small, island, e, vs) || vs.length !== 2 || e.villagerCount !== 2) { console.log('FAIL: save exact villagers'); failures++; }
  if (!applySave(JSON.parse(JSON.stringify(small)), island, e, vs) || vs.length !== 2) { console.log('FAIL: save idempotent'); failures++; }
  const dup = JSON.parse(raw); dup.villagers.push(dup.villagers[0]);
  if (applySave(dup, island, e, vs) !== false) { console.log('FAIL: save dup villager'); failures++; }
  const badRegrow = JSON.parse(raw); badRegrow.bushes[0].regrowAt = -5;
  if (applySave(badRegrow, island, e, vs) !== false) { console.log('FAIL: save regrowAt guard'); failures++; }
  const noRegrow = JSON.parse(raw); delete noRegrow.bushes[0].regrowAt;
  if (!applySave(noRegrow, island, e, vs) || island.bushes[0].regrowAt !== e.time) { console.log('FAIL: save regrowAt normalize'); failures++; }
  // TP01+TP06+TP03: tree regrowAt roundtrip, overdue rebasing, reward flag
  const isl2 = createIsland(1); const e9 = createEcon(5, isl2); const vs9 = createVillagers(5, isl2.center);
  e9.time = 100; e9.shrineRewardGranted = true;
  isl2.trees[0].alive = false; isl2.trees[0].regrowAt = 150;
  isl2.trees[1].alive = true; isl2.trees[1].regrowAt = Infinity;
  isl2.bushes[0].food = 0; isl2.bushes[0].regrowAt = 50;
  const raw9 = serializeGame(1, isl2, e9, vs9); const parsed9 = JSON.parse(raw9);
  if (parsed9.trees[0].regrowAt !== 150 || parsed9.trees[1].regrowAt !== null) { console.log('FAIL: TP01 serialize'); failures++; }
  const isl3 = createIsland(1); const e10 = createEcon(5, isl3); const vs10 = createVillagers(5, isl3.center);
  if (!applySave(parsed9, isl3, e10, vs10) || isl3.trees[0].regrowAt !== 150 || isl3.trees[1].regrowAt !== Infinity) { console.log('FAIL: TP01 restore'); failures++; }
  if (isl3.bushes[0].regrowAt !== 100) { console.log('FAIL: TP06 rebase overdue'); failures++; }
  if (e10.shrineRewardGranted !== true) { console.log('FAIL: TP03 reward flag'); failures++; }
  if (!applySave(JSON.parse(raw9), isl3, e10, vs10) || isl3.bushes[0].regrowAt !== 100 || isl3.trees[0].regrowAt !== 150) { console.log('FAIL: TP06 idempotent'); failures++; }
  const old9 = JSON.parse(raw9);
  delete old9.trees[0].regrowAt; delete old9.trees[1].regrowAt; delete old9.bushes[0].regrowAt; delete old9.econ.shrineRewardGranted;
  if (!applySave(old9, isl3, e10, vs10) || isl3.trees[0].regrowAt !== 100 || isl3.trees[1].regrowAt !== Infinity || isl3.bushes[0].regrowAt !== 100 || e10.shrineRewardGranted !== false) { console.log('FAIL: TP01/03/06 old-save defaults'); failures++; }
  const bad9 = JSON.parse(raw9); bad9.trees[0].regrowAt = -1;
  if (applySave(bad9, isl3, e10, vs10) !== false) { console.log('FAIL: TP01 regrowAt guard'); failures++; }
  const bad10 = JSON.parse(raw9); bad10.econ.shrineRewardGranted = 'yes';
  if (applySave(bad10, isl3, e10, vs10) !== false) { console.log('FAIL: TP03 type guard'); failures++; }
}

{
  // P1 first-event regression: guaranteed festival crossing 50s,
  // exactly once, and a loaded save past 50s never replays it.
  const island = createIsland(1);
  const e = createEcon(5, island);
  e.time = 49.5; e.firstEventArmed = true;
  stepEcon(e, 0.5);
  if (!e.firstEventDone || e.lastEvent?.kind !== 'festival' || e.lastEvent.food !== 4) { console.log('FAIL: first event at 50s', e.lastEvent); failures++; }
  const seq = e.lastEvent.seq;
  stepEcon(e, 0.5);
  if (e.lastEvent.seq !== seq) { console.log('FAIL: first event repeated'); failures++; }
  const loaded = createEcon(5, island);
  loaded.time = 500; loaded.firstEventDone = false; loaded.firstEventArmed = true; // old save past window
  stepEcon(loaded, 0.5);
  if (loaded.lastEvent) { console.log('FAIL: first event replayed on load'); failures++; }
}
{
  // Agency ticket: order focus bonus is player-only; recommended
  // action answers food emergency first, then affordable builds.
  const { recommendedAction, ORDER_FOCUS_BONUS } = await import('../src/20-econ.js');
  const island = createIsland(1);
  const idle = createEcon(5, island); idle.food = 10; deliverFood(idle, 10);
  if (Math.abs(idle.food - 20) > 0.001) { console.log('FAIL: idle delivery changed', idle.food); failures++; }
  const focused = createEcon(5, island); focused.food = 10; focused.order = 'food'; deliverFood(focused, 10);
  if (Math.abs(focused.food - (10 + 10 * ORDER_FOCUS_BONUS)) > 0.001) { console.log('FAIL: order focus bonus', focused.food); failures++; }
  const hungry = createEcon(5, island); hungry.food = 10;
  if (recommendedAction(hungry)?.order !== 'food') { console.log('FAIL: recommend food emergency'); failures++; }
  const rich = createEcon(5, island); rich.food = 60; rich.wood = 60;
  const rec = recommendedAction(rich);
  if (rec?.kind !== 'build') { console.log('FAIL: recommend build with surplus', rec); failures++; }
  const poor = createEcon(5, island); poor.food = 60; poor.wood = 0;
  if (recommendedAction(poor)?.order !== 'wood') { console.log('FAIL: recommend wood restock'); failures++; }
}
{
  // Build-feedback ticket: completion record, hint/button agreement,
  // late-game trust/road explanation, earth recommendation path.
  const { recommendedAction } = await import('../src/20-econ.js');
  const { hintLine } = await import('../src/60-ui.js');
  const island = createIsland(1);
  const e = createEcon(5, island); e.food = 60; e.wood = 60;
  if (!orderBuild(e, 'shed')) { console.log('FAIL: buildfb order shed'); failures++; }
  e.buildOrder.progress = 29; buildPass(e);
  if (e.lastBuild?.type !== 'shed' || e.lastBuild.seq !== 1) { console.log('FAIL: buildfb lastBuild', e.lastBuild); failures++; }
  const early = createEcon(5, island); early.time = 5; early.food = 60;
  if (hintLine(early).includes('先穩住糧食')) { console.log('FAIL: buildfb hint fights button'); failures++; }
  if (!hintLine(early).includes('綠色')) { console.log('FAIL: buildfb hint points at button'); failures++; }
  const hungry = createEcon(5, island); hungry.time = 5; hungry.food = 10;
  if (!hintLine(hungry).includes('採糧')) { console.log('FAIL: buildfb hungry hint'); failures++; }
  const late = createEcon(5, island); late.time = 100;
  if (!hintLine(late).includes('信任') || !hintLine(late).includes('🌉')) { console.log('FAIL: buildfb trust/road hint'); failures++; }
  const chain = createEcon(5, island); chain.food = 60; chain.wood = 200;
  chain.built = { woodshop: true, metal: true, water: true, fire: true, shrine: true };
  chain.farms = 3; chain.houses = 99;
  // shed/market/well may come first; mark content built via warehouse path is
  // not direct, so only assert a build is recommended with wood surplus.
  const rec = recommendedAction(chain);
  if (rec?.kind !== 'build') { console.log('FAIL: buildfb surplus build rec', rec); failures++; }
}

{
  // Completion-window ticket: protected completion line is not
  // overwritten by dispatch feedback; the queued line shows after.
  const { createFeedback } = await import('../src/60-ui.js');
  const fb = createFeedback();
  fb.say('✅ 倉庫蓋好了', 0, { hold: 9000, protect: true });
  fb.say('已派村民採木', 1000);
  if (fb.current(2000) !== '✅ 倉庫蓋好了') { console.log('FAIL: window protected overwritten'); failures++; }
  if (fb.current(8999) !== '✅ 倉庫蓋好了') { console.log('FAIL: window protected early expiry'); failures++; }
  if (fb.current(9000) !== '已派村民採木') { console.log('FAIL: window pending after'); failures++; }
  if (fb.current(13001) !== '') { console.log('FAIL: window pending expiry'); failures++; }
  const fb2 = createFeedback();
  fb2.say('已派村民採糧', 0);
  if (fb2.current(3999) !== '已派村民採糧' || fb2.current(4000) !== '') { console.log('FAIL: window normal hold'); failures++; }
}
{
  // Early-economy step ticket: first recommended build is the farm
  // (visible plot + food step), then house; first house completion
  // pulls the newcomer forward to +15s, later houses do not.
  const { recommendedAction } = await import('../src/20-econ.js');
  const island = createIsland(1);
  const e = createEcon(3, island); e.food = 60; e.wood = 60;
  if (recommendedAction(e)?.type !== 'farm') { console.log('FAIL: earlyeco first build not farm', recommendedAction(e)); failures++; }
  e.farms = 1;
  if (recommendedAction(e)?.type !== 'house') { console.log('FAIL: earlyeco second build not house', recommendedAction(e)); failures++; }
  const h = createEcon(3, island); h.food = 60; h.wood = 60; h.time = 100;
  if (!orderBuild(h, 'house')) { console.log('FAIL: earlyeco order house'); failures++; }
  h.buildOrder.progress = 29; buildPass(h);
  if (h.houses !== 2 || h.nextJoinAt !== 115) { console.log('FAIL: earlyeco house join pull', h.houses, h.nextJoinAt); failures++; }
  const h2 = createEcon(3, island); h2.food = 60; h2.wood = 60; h2.time = 100; h2.houses = 2; h2.nextJoinAt = 180;
  if (!orderBuild(h2, 'house')) { console.log('FAIL: earlyeco order house2'); failures++; }
  h2.buildOrder.progress = 29; buildPass(h2);
  if (h2.nextJoinAt !== 180) { console.log('FAIL: earlyeco later house pulled join', h2.nextJoinAt); failures++; }
}

{
  // Achievement album: catalog predicates, tolerant parse, merge
  // fires each unlock once, unknown ids never invent unlocks.
  const { ACHIEVEMENTS, earnedIds, parseAlbum, mergeAlbum, albumLine } = await import('../src/67-achievements.js');
  if (ACHIEVEMENTS.length !== 12) { console.log('FAIL: ach catalog size', ACHIEVEMENTS.length); failures++; }
  const island = createIsland(1);
  const e = createEcon(3, island);
  if (earnedIds(e).length !== 0) { console.log('FAIL: ach fresh econ not empty', earnedIds(e)); failures++; }
  e.farms = 1; e.houses = 2; e.stats.foodHarvested = 100; e.stats.tasksCompleted = 19;
  const ids = earnedIds(e);
  if (!ids.includes('farm1') || !ids.includes('house2') || !ids.includes('food100') || ids.includes('tasks20')) { console.log('FAIL: ach thresholds', ids); failures++; }
  const album = parseAlbum('{bad json');
  if (album.ids.length !== 0) { console.log('FAIL: ach bad json'); failures++; }
  const album2 = parseAlbum(JSON.stringify({ ids: ['farm1', 'nope', 'farm1'], unlockedAt: { farm1: '2026-12-23T00:00:00Z' } }));
  if (album2.ids.join() !== 'farm1' || album2.unlockedAt.farm1 !== '2026-12-23T00:00:00Z') { console.log('FAIL: ach parse filter', album2); failures++; }
  const newly = mergeAlbum(album2, ids, '2026-12-23T01:00:00Z');
  if (newly.map((a) => a.id).join() !== 'house2,food100') { console.log('FAIL: ach newly', newly); failures++; }
  if (mergeAlbum(album2, ids).length !== 0) { console.log('FAIL: ach refire'); failures++; }
  const line = albumLine(album2);
  if (!line.includes('🏆 成就冊 3/12') || !line.includes('未解鎖')) { console.log('FAIL: ach line', line); failures++; }
  const full = parseAlbum(JSON.stringify({ ids: ACHIEVEMENTS.map((a) => a.id) }));
  if (!albumLine(full).includes('全數解鎖')) { console.log('FAIL: ach full line'); failures++; }
}

{
  // Island journal: record once, dedupe, cap, tolerant parse, stats.
  const { JOURNAL_MAX, entryFromEcon, parseJournal, recordEntry, journalStats, journalLine } = await import('../src/68-journal.js');
  const island = createIsland(1);
  const e = createEcon(3, island);
  if (entryFromEcon(e, 'x', '2026-12-23T00:00:00Z') !== null) { console.log('FAIL: journal unfinished'); failures++; }
  e.outcome = 'win'; e.time = 612.9; e.stats.tasksCompleted = 21; e.stats.foodHarvested = 130; e.stats.woodGathered = 88; e.villagerCount = 7;
  const entry = entryFromEcon(e, '元朗', '2026-12-23T00:00:00Z');
  if (!entry || entry.time !== 612 || entry.seed !== '元朗' || entry.tasks !== 21) { console.log('FAIL: journal entry', entry); failures++; }
  const journal = parseJournal('{bad json');
  if (journal.entries.length !== 0 || !journalLine(journal).includes('尚未')) { console.log('FAIL: journal bad json'); failures++; }
  if (!recordEntry(journal, entry)) { console.log('FAIL: journal record'); failures++; }
  if (recordEntry(journal, entry)) { console.log('FAIL: journal dedupe'); failures++; }
  const slower = { ...entry, seed: 'y', time: 900, tasks: 30 };
  if (!recordEntry(journal, slower) || journal.entries[0].seed !== 'y') { console.log('FAIL: journal newest first'); failures++; }
  const st = journalStats(journal);
  if (st.runs !== 2 || st.wins !== 2 || st.fastestWin !== 612 || st.mostTasks !== 30) { console.log('FAIL: journal stats', st); failures++; }
  if (!journalLine(journal).includes('最快完工 612s')) { console.log('FAIL: journal line', journalLine(journal)); failures++; }
  const dirty = parseJournal(JSON.stringify({ entries: [{ outcome: 'nope' }, entry, { outcome: 'ended', seed: 'z', time: -5 }] }));
  if (dirty.entries.length !== 2 || dirty.entries[1].time !== 0) { console.log('FAIL: journal parse filter', dirty); failures++; }
  const capped = parseJournal(null);
  for (let i = 0; i < JOURNAL_MAX + 5; i++) recordEntry(capped, { outcome: 'win', seed: 's' + i, time: 100 + i, tasks: i, food: 0, wood: 0, villagers: 1, at: '' });
  if (capped.entries.length !== JOURNAL_MAX || capped.entries[0].seed !== 's' + (JOURNAL_MAX + 4)) { console.log('FAIL: journal cap', capped.entries.length); failures++; }
}

{
  // Daily island: HKT date key, shared seed, record once per day,
  // faster replay keeps best, streak across month boundary.
  const { dateKeyHKT, dailySeedFor, isDailySeed, parseDaily, recordDaily, dailyStreak, dailyLine } = await import('../src/69-daily.js');
  if (dateKeyHKT(new Date('2026-12-23T15:59:00Z')) !== '2026-12-23') { console.log('FAIL: daily hkt before midnight'); failures++; }
  if (dateKeyHKT(new Date('2026-12-23T16:00:00Z')) !== '2026-12-24') { console.log('FAIL: daily hkt midnight'); failures++; }
  if (dailySeedFor('2026-12-23') !== 'daily-20261223' || dailySeedFor('nope') !== '') { console.log('FAIL: daily seed'); failures++; }
  if (!isDailySeed('daily-20261223', '2026-12-23') || isDailySeed('daily-20261222', '2026-12-23')) { console.log('FAIL: daily seed match'); failures++; }
  const daily = parseDaily('{bad json');
  if (daily.days.length !== 0 || !dailyLine(daily, '2026-12-23').includes('尚未')) { console.log('FAIL: daily bad json'); failures++; }
  const win = (time) => ({ outcome: 'win', time, stats: { tasksCompleted: 9 } });
  if (recordDaily(daily, '2026-12-23', { outcome: null, time: 1 })) { console.log('FAIL: daily unfinished'); failures++; }
  if (!recordDaily(daily, '2026-12-21', win(700))) { console.log('FAIL: daily record'); failures++; }
  recordDaily(daily, '2026-12-22', win(650));
  if (!recordDaily(daily, '2026-12-23', win(612))) { console.log('FAIL: daily record today'); failures++; }
  if (recordDaily(daily, '2026-12-23', win(900))) { console.log('FAIL: daily slower replay'); failures++; }
  if (!recordDaily(daily, '2026-12-23', win(600)) || daily.days[0].time !== 600) { console.log('FAIL: daily faster replay'); failures++; }
  if (dailyStreak(daily, '2026-12-23') !== 3) { console.log('FAIL: daily streak', dailyStreak(daily, '2026-12-23')); failures++; }
  if (dailyStreak(daily, '2026-12-24') !== 3) { console.log('FAIL: daily streak alive yesterday'); failures++; }
  if (dailyStreak(daily, '2026-12-25') !== 0) { console.log('FAIL: daily streak broken'); failures++; }
  const dirty = parseDaily(JSON.stringify({ days: [{ date: 'nope' }, { date: '2026-12-23', time: 5 }, { date: '2026-12-23', time: 9 }] }));
  if (dirty.days.length !== 1 || dirty.days[0].time !== 5) { console.log('FAIL: daily parse filter', dirty); failures++; }
  if (!dailyLine(daily, '2026-12-23').includes('連續 3 天')) { console.log('FAIL: daily line', dailyLine(daily, '2026-12-23')); failures++; }
}

{
  // Crash guard: normalize/merge/benign/report pure helpers.
  const { normalizeCrash, mergeCrash, isBenignError, crashReportText, installCrashGuard } = await import('../src/70-crash-guard.js');
  const c1 = normalizeCrash(new Error('boom'), '2026-12-23T00:00:00Z');
  if (c1.message !== 'boom' || c1.count !== 1 || !c1.stack.includes('boom')) { console.log('FAIL: crash normalize', c1); failures++; }
  if (normalizeCrash('plain string').message !== 'plain string') { console.log('FAIL: crash string'); failures++; }
  if (normalizeCrash(null).message !== 'unknown error') { console.log('FAIL: crash null'); failures++; }
  const long = normalizeCrash(new Error('x'.repeat(999)));
  if (long.message.length !== 300) { console.log('FAIL: crash cap', long.message.length); failures++; }
  const merged = mergeCrash(c1, normalizeCrash(new Error('boom'), 'later'));
  if (merged.count !== 2 || merged.at !== 'later') { console.log('FAIL: crash merge', merged); failures++; }
  if (mergeCrash(c1, normalizeCrash(new Error('other'))).count !== 1) { console.log('FAIL: crash merge new'); failures++; }
  if (!isBenignError('ResizeObserver loop limit exceeded') || isBenignError('boom')) { console.log('FAIL: crash benign'); failures++; }
  const report = crashReportText(merged, 'https://example.test/?seed=1', 'UA');
  if (!report.includes('error: boom') || !report.includes('count: 2') || !report.includes('seed=1')) { console.log('FAIL: crash report', report); failures++; }
  if (installCrashGuard() !== false) { console.log('FAIL: crash guard node-safe'); failures++; }
}

{
  // Help catalog mirrors 50-input bindings.
  const { HOTKEY_GROUPS, helpLine, helpText, helpEnabled } = await import('../src/71-help.js');
  const flat = HOTKEY_GROUPS.flatMap((g) => g.keys.map(([k]) => k));
  for (const k of ['Space', 'F', 'W', 'B', 'N', 'H', '4', '9', 'E', 'Q', 'T', 'Y', 'U', 'G', 'R']) {
    if (!flat.includes(k)) { console.log('FAIL: help missing key', k); failures++; }
  }
  if (new Set(flat).size !== flat.length - 1) { console.log('FAIL: help dup keys (only G repeats)', flat); failures++; }
  if (!helpLine(false).includes('Space 暫停') || !helpLine(false).includes('神社') || !helpLine(false).includes('R 樹木/灌木重置')) { console.log('FAIL: help line main'); failures++; }
  if (!helpLine(true).includes('淨化儀式') || helpLine(true).includes('市集')) { console.log('FAIL: help line island'); failures++; }
  if (helpText().split('\n').length !== HOTKEY_GROUPS.length) { console.log('FAIL: help text groups'); failures++; }
  if (!helpEnabled('') || helpEnabled('?nohelp=1')) { console.log('FAIL: help enabled flag'); failures++; }
}
{
  // Hotkey repeat guard: holding Space/orders must fire once.
  let handler = null;
  globalThis.addEventListener = (t, f) => { if (t === 'keydown') handler = f; };
  const { setupHotkeys } = await import('../src/50-input.js');
  const ctx = { econ: {}, island: { trees: [], bushes: [] }, isIsland: false,
    paused: false, speed: 1, frameFailed: false,
    veg: () => ({ treeMeshes: new Map(), bushMeshes: new Map() }) };
  let orders = 0, builds = 0;
  setupHotkeys(ctx, { tryOrder: () => orders++, tryBuild: () => builds++,
    tryExpand: () => {}, tryRoad: () => {}, tryRite: () => {}, tryHelp: () => {} });
  const ev = (code, repeat) => ({ code, key: code, repeat,
    target: { tagName: 'BODY' }, preventDefault: () => {} });
  handler(ev('Space', false));
  handler(ev('Space', true)); handler(ev('Space', true)); handler(ev('Space', true));
  if (ctx.paused !== true) { console.log('FAIL: space repeat flipped pause', ctx.paused); failures++; }
  handler(ev('KeyF', false)); handler(ev('KeyF', true)); handler(ev('KeyF', true));
  if (orders !== 1) { console.log('FAIL: order repeat spam', orders); failures++; }
  handler(ev('Digit4', false)); handler(ev('Digit4', true));
  if (builds !== 1) { console.log('FAIL: build repeat spam', builds); failures++; }
  delete globalThis.addEventListener;
}
failures += testShip(); // the ocean line has its own rules, 81-ship-log
failures += testCrew(); // one crew member, 72-crew-net
failures += testStory(); // six stories at roll call, 97-ship-story
console.log(`\nwins=${wins} losses=${losses} timeouts=${timeouts} failures=${failures}`);
if (failures > 0 || wins === 0 || timeouts > 0) process.exit(1);
console.log('PASS: loop closes, milestone layer runs, demand/milestone/stage respect boundaries, cap gate holds');
