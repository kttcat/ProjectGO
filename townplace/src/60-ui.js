// 60-ui: HUD text only.
import { contentBuildings, needProgress, facilities, populationCap, canUpgradeStage, purifyNote } from './20-econ.js';
import { healthLine } from './25-health.js';
const NEED_NAMES = { food: '採集食物', wood: '採集木材', tasks: '完成任務' };
const BUILDING_NAMES = { market: '市集', well: '水井', shed: '倉庫' };
const SEASON_NAMES = ['春', '夏', '秋', '冬'];
const WEATHER_NAMES = ['晴', '雨', '風'];
export function achievementsFor(econ) {
  const list = [];
  if ((econ.houses ?? 1) >= 2) list.push('安居：蓋了第二棟住宅');
  if ((econ.roadLevel || 0) >= 2) list.push('通橋：道路升到 Lv2');
  if (econ.commission) list.push(econ.commission === 'harbor' ? '港邊早市' : '山腳木工坊');
  if (econ.villagerCount >= 7) list.push('人丁興旺：人口 7');
  if ((econ.trust || 0) >= 3) list.push('受信任：信任 3');
  if ((econ.farms || 0) >= 1) list.push('開田：第一塊農田');
  if (facilities(econ).shrine) list.push('參拜：蓋了神社');
  if (econ.outcome === 'win') list.push('紀念碑完工');
  return list;
}
export function summaryText(econ) {
  const ach = achievementsFor(econ);
  return `結算：${econ.outcome === 'win' ? '勝利' : '失敗'}｜時間 ${econ.time.toFixed(0)}s｜任務 ${econ.stats.tasksCompleted}｜採糧 ${econ.stats.foodHarvested}｜採木 ${econ.stats.woodGathered}｜成就 ${ach.length ? ach.join('、') : '無'}`;
}


export function goalLine(econ) {
  // Shrine island: a visit ends fulfilled at blessing 100 or ended early
  // on food zero; it never plays the main-island monument game.
  if (econ.regionId === 'shrine-island') {
    if (econ.visitOutcome === 'fulfilled') return '滿願：祝福度滿百，返回主島帶回信任 +1';
    if (econ.visitOutcome === 'ended') return '造訪結束：糧食耗盡，無獎勵';
    return `目標：神道島 祝福度 ${econ.blessing || 0}/100（遇神／淨化祭 G／祭典累積）`;
  }
  if (econ.outcome === 'win') return '目標：紀念碑完工，村莊勝利';
  if (econ.outcome === 'lose') return '目標：糧食耗盡，村莊失敗';
  if (econ.food < 25) return '目標：穩住糧食（採糧，糧歸零就輸）';
  if (!econ.monumentPermit) {
    const mature = Math.round((econ.developed / econ.totalPlots) * 100);
    const cov = Math.round((econ.publicCoverage || 0) * 100);
    return `目標：取得紀念碑許可（成熟率 ${mature}%/75%、覆蓋率 ${cov}%/25%，需連續兩個週期）`;
  }
  const stage = econ.monument < 50 ? 0 : 1;
  if (!canUpgradeStage(econ, stage + 1)) return '目標：提升道路容量（土木工程→道路升級；升到 Lv2 通橋，可砍對岸樹林）';
  if (econ.wood < 10) return '目標：採集木材推進紀念碑';
  return '目標：推進紀念碑（村民建造中）';
}
// First-run hints: one line at a time, driven by game state, not a tutorial
// overlay. Shown while the game is young or the player has not yet reached
// the next milestone; empty once the loop is underway.
export function hintLine(econ) {
  if (econ.outcome) return '';
  // Shrine island: no permit/build hints; only the early food warning.
  if (econ.regionId === 'shrine-island') return econ.time < 20 ? '提示：神道島是短程造訪，糧歸零就提前結束——G 淨化祭、遇神與祭典累積祝福度' : '';
  if (econ.time < 20) return '提示：先穩住糧食，糧歸零就輸——F 採糧／W 採木，點村民可查看';
  if (!econ.monumentPermit) return '提示：蓋市集／水井／倉庫（4／5／6）推成熟率，拿到紀念碑許可；擴張開新地會拉低成熟率' + (facilities(econ).fire && !facilities(econ).shrine ? '；蓋神社（G）可擴大覆蓋' : '');
  if (econ.monument < 50) return (econ.roadLevel || 0) < 2 ? '提示：許可已拿到，派建造（B）推進紀念碑；道路升到 Lv2 可通橋砍對岸樹林' : '提示：許可已拿到，派建造（B）推進紀念碑';
  return '';
}
export function resourceLine(econ) {
  return `糧 ${econ.food.toFixed(0)}/${econ.foodCap}｜木 ${econ.wood.toFixed(0)}｜信任 ${econ.trust || 0}｜道路 Lv${econ.roadLevel || 0}｜紀念碑 ${econ.monument.toFixed(0)}%`;
}
export function detailsLine(seed, econ) {
  const purify = purifyNote(econ);
  const health = healthLine(econ);
  const region = econ.regionId === 'shrine-island' ? `神道島 | 祝福度 ${econ.blessing || 0}/100` : '';
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | ${SEASON_NAMES[econ.season] ?? ''}·${WEATHER_NAMES[econ.weather] ?? ''}` +
    ` | 建造 ${econ.buildOrder ? econ.buildOrder.type + ' ' + Math.floor(econ.buildOrder.progress) + '/30' : '無'} (4市集/5水井/6倉庫) | 擴張 ${econ.stats.expansions || 0}/2 (7：25木，+6樹3灌木）` + ` | tasks ${econ.stats.tasksCompleted} | 指令 ${{ none: '無', food: '食物', wood: '木材', build: '建造' }[econ.order] ?? '無'} (F/W/B/N)` +
    ({ festival: ' | 🎉豐收節', merchant: ' | 🧺商人交易', workshop: ' | 🔨工坊', spirit: ' | 👻遇神' }[econ.event] ?? '') +
    (econ.need ? ` | 需求 ${NEED_NAMES[econ.need.kind]} ${Math.min(needProgress(econ), econ.need.target)}/${econ.need.target} (剩 ${Math.max(0, Math.ceil(econ.need.deadline - econ.time))}s)` : '') +
    (Object.entries(contentBuildings(econ)).filter(([, v]) => v).length ? ` | 建築 ${Object.entries(contentBuildings(econ)).filter(([, v]) => v).map(([k]) => BUILDING_NAMES[k]).join('·')}` : '') +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '') +
    (purify ? ` | ${purify}` : '') + (health ? ` | ${health}` : '') + (region ? ` | ${region}` : '');
}
// P0-3: HUD split into goal / resources / hint+feedback / collapsible
// details. Same content as the old single stats wall, only re-layered;
// goalLine/hintLine/say() behaviour is unchanged (PR #63 still applies).
export function hudParts(seed, econ, extra = {}) {
  const hint = extra.hint ?? hintLine(econ);
  const feedback = extra.feedback ?? '';
  return {
    goal: goalLine(econ),
    res: resourceLine(econ),
    feed: [hint, feedback].filter(Boolean).join('\n'),
    details: detailsLine(seed, econ),
  };
}
export function hudText(seed, econ, extra = {}) {
  const p = hudParts(seed, econ, extra);
  return [p.goal, p.res, p.feed, p.details].filter(Boolean).join('\n');
}
