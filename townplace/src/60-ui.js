// 60-ui: HUD text only.
import { contentBuildings, needProgress, facilities, populationCap } from './20-econ.js';
const NEED_NAMES = { food: '採集食物', wood: '採集木材', tasks: '完成任務' };
const BUILDING_NAMES = { market: '市集', well: '水井', shed: '倉庫' };
const SEASON_NAMES = ['春', '夏', '秋', '冬'];
const WEATHER_NAMES = ['晴', '雨', '風'];
export function hudText(seed, econ) {
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | ${SEASON_NAMES[econ.season] ?? ''}·${WEATHER_NAMES[econ.weather] ?? ''} | food ${econ.food.toFixed(0)}/${econ.foodCap} | wood ${econ.wood.toFixed(0)} | monument ${econ.monument.toFixed(0)}%` +
    ` | 建造 ${econ.buildOrder ? econ.buildOrder.type + ' ' + Math.floor(econ.buildOrder.progress) + '/30' : '無'} (4市集/5水井/6倉庫) | 信任 ${econ.trust || 0} | 擴張 ${econ.stats.expansions || 0}/2 (7)` + ` | tasks ${econ.stats.tasksCompleted} | 指令 ${{ none: '無', food: '食物', wood: '木材', build: '建造' }[econ.order] ?? '無'} (F/W/B/N)` +
    ({ festival: ' | 🎉豐收節', merchant: ' | 🧺商人交易', workshop: ' | 🔨工坊' }[econ.event] ?? '') +
    (econ.need ? ` | 需求 ${NEED_NAMES[econ.need.kind]} ${Math.min(needProgress(econ), econ.need.target)}/${econ.need.target} (剩 ${Math.max(0, Math.ceil(econ.need.deadline - econ.time))}s)` : '') +
    (Object.entries(contentBuildings(econ)).filter(([, v]) => v).length ? ` | 建築 ${Object.entries(contentBuildings(econ)).filter(([, v]) => v).map(([k]) => BUILDING_NAMES[k]).join('·')}` : '') +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '');
}
