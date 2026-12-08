// Headless acceptance: seeds 1-20. Run: node tools/test.js
import { createIsland } from '../src/10-island.js';
import { createEcon, stepEcon, buildPass, growthPass, roadCapacityFor, publicCoverageFor, milestonePass, demandPass, contentBuildings, applyContentEvent, orderBuild, BUILD_COSTS, acceptCommission, issueNeed, checkNeed, needProgress, buildCost, unlockExpansion, EXPANSION_COST, facilities, upgradeRoad, deliverWood, deliverFood } from '../src/20-econ.js';
import { createVillagers, stepWorld, maybeJoinVillager, skillLevel, residentLine } from '../src/30-ai.js';
import { nearRiver } from '../src/10-island.js';
import { defaultSave, serializeSave, parseSave, resolveDoll, validateSave, cyclePart, cycleColor } from '../src/35-doll.js';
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
  const woodBefore = e.wood;
  deliverWood(e, 10);
  if (Math.abs(e.wood - woodBefore - 12) > 0.01) { console.log('FAIL: woodshop bonus'); failures++; }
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
  // Far-bank trees unlock only with the bridge (road Lv2).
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
  // Bridge logistics: hasBridge routes via the bridge waypoint; without
  // it, crossing is at full speed; land moves unaffected.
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
    if (Math.hypot(v.x - BRIDGE.x, v.z - BRIDGE.z) < 0.5) via = true;
  }
  if (!via) { console.log('FAIL: bridge route misses waypoint'); failures++; }
  if (!arrived || Math.abs(v.z - 11) > 0.2) { console.log('FAIL: bridge route did not arrive'); failures++; }
  // Return trip with bridge: far bank -> monument also routes via bridge.
  const r = { x: 0, z: 11 };
  let rvia = false, rarrived = false;
  for (let i = 0; i < 100 && !rarrived; i++) {
    rarrived = moveToward(r, 0, -2.5, 0.5, true, island);
    if (Math.hypot(r.x - BRIDGE.x, r.z - BRIDGE.z) < 0.5) rvia = true;
  }
  if (!rvia || !rarrived) { console.log('FAIL: bridge return trip'); failures++; }
  // Without bridge: crossing is at full speed; land speed is full.
  const w = { x: 0, z: 6.5 };
  moveToward(w, 0, 11, 0.5, false, island);
  if (Math.abs((w.z - 6.5) - 3.2 * 0.5) > 0.01) { console.log('FAIL: no-bridge crossing speed'); failures++; }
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
  if (!goalLine(g).includes('穩住糧食')) { console.log('FAIL: goal low food'); failures++; }
  g.food = 60;
  if (!goalLine(g).includes('紀念碑許可')) { console.log('FAIL: goal permit'); failures++; }
  g.monumentPermit = true; g.wood = 50;
  if (!goalLine(g).includes('道路容量') && !goalLine(g).includes('推進紀念碑')) { console.log('FAIL: goal monument'); failures++; }
}
{
  // First-run hints + action feedback: hint follows game state, feedback
  // rides the extra slot in hudText (wired by 40-gfx).
  const { hintLine, hudText } = await import('../src/60-ui.js');
  const e = createEcon(5, createIsland(1));
  if (!hintLine(e).includes('先穩住糧食')) { console.log('FAIL: hint early game'); failures++; }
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
  if (!hintLine(e).includes('擴張')) { console.log('FAIL: hint expansion tradeoff'); failures++; }
  e.monumentPermit = true; e.roadCapacity = 0;
  if (!goalLine(e).includes('通橋')) { console.log('FAIL: goal bridge note'); failures++; }
  e.roadCapacity = 4;
  if (!hudText(1, e).includes('道路 Lv0')) { console.log('FAIL: hud road level'); failures++; }
  if (!hudText(1, e).includes('擴張 0/2 (7：25木，+6樹3灌木）')) { console.log('FAIL: hud expansion note'); failures++; }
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

console.log(`\nwins=${wins} losses=${losses} timeouts=${timeouts} failures=${failures}`);
if (failures > 0 || wins === 0 || timeouts > 0) process.exit(1);
console.log('PASS: loop closes, milestone layer runs, demand/milestone/stage respect boundaries, cap gate holds');
