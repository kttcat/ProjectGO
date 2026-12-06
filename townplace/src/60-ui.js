// 60-ui: HUD text only.
const SEASON_NAMES = ['春', '夏', '秋', '冬'];
const WEATHER_NAMES = ['晴', '雨', '風'];
export function hudText(seed, econ) {
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | ${SEASON_NAMES[econ.season] ?? ''}·${WEATHER_NAMES[econ.weather] ?? ''} | food ${econ.food.toFixed(0)} | monument ${econ.monument.toFixed(0)}%` +
    ` | 建造 ${econ.buildOrder ? econ.buildOrder.type + ' ' + Math.floor(econ.buildOrder.progress) + '/30' : '無'} (4市集/5水井/6倉庫)` + ` | tasks ${econ.stats.tasksCompleted} | 指令 ${{ none: '無', food: '食物', wood: '木材', build: '建造' }[econ.order] ?? '無'} (F/W/B/N)` +
    ({ festival: ' | 🎉豐收節', merchant: ' | 🧺商人交易', workshop: ' | 🔨工坊' }[econ.event] ?? '') +
    ([econ.growthStage >= 1 ? '市集' : null, econ.growthStage >= 2 ? '水井' : null, econ.warehouse ? '倉庫' : null].filter(Boolean).length ? ` | 建築 ${[econ.growthStage >= 1 ? '市集' : null, econ.growthStage >= 2 ? '水井' : null, econ.warehouse ? '倉庫' : null].filter(Boolean).join('·')}` : '') +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '');
}
