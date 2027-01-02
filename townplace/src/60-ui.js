// 60-ui: HUD text + bottom drawer console (split cut 2: drawer moved
// out of 40-gfx; closure state arrives via ctx, logic verbatim).
import { contentBuildings, needProgress, facilities, populationCap, canUpgradeStage, purifyNote, orderBuild, unlockExpansion, upgradeRoad, acceptCommission, commissionReady, buildCost, recommendedAction, hasBridge, milestoneProgress, woodCapFor, ROAD_COSTS, MAX_FARMS, MAX_HOUSES, FACILITY_PREREQS } from './20-econ.js';
import { purificationRite } from './15-region.js';
import { funnelMark } from './66-funnel.js';
import { serializeGame, applySave, storageGet, storageSet, healthGet, exportSaveText, importSaveText, autosaveKeyFor, serializeAutosave, shouldAutosave, autosaveMeta, consumeSwRestore, shouldSwRestore, staleWriteAllowed } from './55-save.js';
import { parseHealthInput, applyHealth, isHealthActive } from './25-health.js';
import { cyclePart, cycleColor } from './35-doll.js';
import { healthLine } from './25-health.js';
import { copyDiagnostics } from './66-diag.js';
import { ACHIEVEMENTS, achievementLabels, earnedIds, parseAlbum, mergeAlbum, albumLine } from './67-achievements.js';
import { entryFromEcon, parseJournal, recordEntry, journalStats, journalLine } from './68-journal.js';
import { dateKeyHKT, dailySeedFor, isDailySeed, parseDaily, recordDaily, dailyStreak, dailyLine } from './69-daily.js';
import { helpLine, helpEnabled } from './71-help.js';
const NEED_NAMES = { food: '🌾 採糧', wood: '🪵 採木', tasks: '✅ 做任務' };
const BUILDING_NAMES = { market: '🏮 市集', well: '💧 水井', shed: '📦 倉庫' };
const SEASON_NAMES = ['🌸 春', '☀️ 夏', '🍂 秋', '❄️ 冬'];
const WEATHER_NAMES = ['☀️ 晴', '🌧 雨', '💨 風'];

// Feedback line queue (completion-window ticket): a protected message
// (building completion) holds its full window; ordinary say() calls
// during it queue as one pending line instead of overwriting, so a
// player following the suggestion button actually sees "蓋好了".
// Pure + clock-injected for test.js.
export function createFeedback() {
  let text = '', until = 0, protectedUntil = 0, pending = null;
  return {
    say(t, now, opts = {}) {
      const hold = opts.hold ?? 4000;
      if (opts.protect || now >= protectedUntil) {
        text = t; until = now + hold;
        protectedUntil = opts.protect ? now + hold : 0;
        if (opts.protect) pending = null;
      } else {
        pending = { text: t, hold };
      }
    },
    current(now) {
      if (now >= until && pending) {
        text = pending.text; until = now + pending.hold;
        pending = null; protectedUntil = 0;
      }
      return now < until ? text : '';
    },
  };
}

// Share link for this island: same page, ?seed=<label> only. Other
// params (debug/rollback flags) are dropped so the recipient gets a
// clean island; the seed label keeps string seeds (?seed=元朗) intact.
// Pure for test.js.
export function shareUrlFor(seedValue, href) {
  const u = new URL(href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('seed', String(seedValue));
  return u.toString();
}

// Catalog lives in 67-achievements (persistent album); the summary
// line keeps the same labels, commission flavour included.
export function achievementsFor(econ) {
  return achievementLabels(econ);
}
export function summaryText(econ) {
  const ach = achievementsFor(econ);
  return `結算：${econ.outcome === 'win' ? '勝利' : '失敗'}｜時間 ${econ.time.toFixed(0)}s｜任務 ${econ.stats.tasksCompleted}｜採糧 ${econ.stats.foodHarvested}｜採木 ${econ.stats.woodGathered}｜成就 ${ach.length ? ach.join('、') : '無'}`;
}


// Narrative stage line (stage-card ticket): persistent 元朗→海港 arc
// above the goal, so progression is visible between one-time cards.
// Pure read of growthStage/monument; primary button (single verb
// 下令) untouched. Shrine island keeps its own goal, no arc.
const STAGE_NAMES = ['🌾 元朗農村', '🛣 修路連村', '🌊 海港對望'];
export function stageLine(econ) {
  if (econ.regionId === 'shrine-island') return '';
  if (econ.monument >= 100) return '✓ 元朗農村 → ✓ 修路連村 → ✓ 海港對望｜🏛 據點落成';
  const cur = Math.min(2, Math.max(0, econ.growthStage || 0));
  const marks = STAGE_NAMES.map((n, i) => `${i < cur ? '✓' : i === cur ? '●' : '○'} ${n}`).join(' → ');
  const mature = econ.totalPlots ? Math.round((econ.developed / econ.totalPlots) * 100) : 0;
  const next = cur === 0 ? `下一階段：開發 50%（現 ${mature}%）`
    : cur === 1 ? `下一階段：開發 75%（現 ${mature}%）`
    : `紀念碑 ${Math.floor(econ.monument || 0)}%`;
  return `${marks}｜${next}`;
}

export function goalLine(econ) {
  // Shrine island: a visit ends fulfilled at blessing 100 or ended early
  // on food zero; it never plays the main-island monument game.
  if (econ.regionId === 'shrine-island') {
    if (econ.visitOutcome === 'fulfilled') return '滿願：祝福度滿百，返回主島帶回信任 +1';
    if (econ.visitOutcome === 'ended') return '造訪結束：糧食耗盡，無獎勵';
    return `目標：神道島 祝福度 ${econ.blessing || 0}/100（遇神／點淨化祭／祭典累積）`;
  }
  if (econ.outcome === 'win') return '🎯 紀念碑完工，贏了';
  if (econ.starving) return '🎯 🌾 沒有食物，效率減半（不判定失敗），先採集食物';
  if (econ.food < 25) return '🎯 🌾 食物不足，先採集食物';
  if (!econ.monumentPermit) {
    const mature = Math.round((econ.developed / econ.totalPlots) * 100);
    const cov = Math.round((econ.publicCoverage || 0) * 100);
    const mp = milestoneProgress(econ);
    if (mp.met) return `🎯 已達標，確認 ${mp.streak}/2，${mp.secsToNext} 秒後${mp.streak >= 1 ? '拿許可' : '第一次確認'}（開發 ${mature}%＋照顧 ${cov}%）`;
    return `🎯 開發 75%（現 ${mature}%）· 照顧 25%（現 ${cov}%）· 連兩季拿許可`;
  }
  const stage = econ.monument < 50 ? 0 : 1;
  if (!canUpgradeStage(econ, stage + 1)) return '🎯 🛣 道路容量不足，升級道路';
  if (econ.wood < 10) return '🎯 🪵 採木，推紀念碑';
  return '🎯 🔨 推紀念碑（建造中）';
}
// First-run hints: one line at a time, driven by game state, not a tutorial
// overlay. Shown while the game is young or the player has not yet reached
// the next milestone; empty once the loop is underway.
export function hintLine(econ) {
  if (econ.outcome) return '';
  // Shrine island: no permit/build hints; only the early food warning.
  if (econ.regionId === 'shrine-island') return econ.time < 20 ? '💡 提示：點淨化祭累積祝福，🌾 歸零即結束' : '';
  // Build-feedback ticket: early hint must not fight the primary
  // button (blind test 3: hint said 穩糧 while button said 採木).
  // Food emergency agrees with recommendedAction; otherwise point
  // at the button instead of naming a different action.
  if (econ.time < 20) return econ.food < 25
    ? '💡 提示：按綠色鈕採糧，🌾 歸零效率減半'
    : '💡 提示：照綠色按鈕做即可';
  if (!econ.monumentPermit) return '💡 提示：蓋🏮市集／💧水井／📦倉庫推進開發'
    + (facilities(econ).fire && !facilities(econ).shrine ? '；⛩️神社擴大照顧範圍' : '')
    + '；完成需求獲得信任、節省🪵，🌉 建橋擴大到對岸';
  if (econ.monument < 50) return !hasBridge(econ) ? '💡 提示：按建議按鈕推進紀念碑；🌉 建橋擴大到對岸' : '💡 提示：按建議按鈕推進紀念碑';
  return '';
}
export function resourceLine(econ) {
  return `🌾 ${econ.food.toFixed(0)}/${econ.foodCap}｜🪵 ${econ.wood.toFixed(0)}/${woodCapFor(econ)}｜🤝 ${econ.trust || 0}｜🛣 Lv${econ.roadLevel || 0}｜🏛 ${econ.monument.toFixed(0)}%`;
}
export function detailsLine(seed, econ) {
  const purify = purifyNote(econ);
  const health = healthLine(econ);
  const region = econ.regionId === 'shrine-island' ? `神道島 | 祝福度 ${econ.blessing || 0}/100` : '';
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | ${SEASON_NAMES[econ.season] ?? ''}·${WEATHER_NAMES[econ.weather] ?? ''}` +
    ` | 建造 ${econ.buildOrder ? econ.buildOrder.type + ' ' + Math.floor(econ.buildOrder.progress) + '/30' : '無'} (4市集/5水井/6倉庫) | 擴張 ${econ.stats.expansions || 0}/3 (7：25木，+6樹3灌木）` + ` | tasks ${econ.stats.tasksCompleted} | 指令 ${{ none: '無', food: '食物', wood: '木材', build: '建造' }[econ.order] ?? '無'} (F/W/B/N)` +
    ({ festival: ' | 🎉豐收節', merchant: ' | 🧺商人交易', workshop: ' | 🔨工坊', spirit: ' | 👻遇神' }[econ.event] ?? '') +
    (econ.need ? ` | 需求 ${NEED_NAMES[econ.need.kind]} ${Math.min(needProgress(econ), econ.need.target)}/${econ.need.target} (剩 ${Math.max(0, Math.ceil(econ.need.deadline - econ.time))}s)` : '') +
    (Object.entries(contentBuildings(econ)).filter(([, v]) => v).length ? ` | 建築 ${Object.entries(contentBuildings(econ)).filter(([, v]) => v).map(([k]) => BUILDING_NAMES[k]).join('·')}` : '') +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '') +
    (purify ? ` | ${purify}` : '') + (health ? ` | ${health}` : '') + (region ? ` | ${region}` : '');
}
// P0-3: HUD split into goal / resources / hint+feedback / collapsible
// details. Same content as the old single stats wall, only re-layered;
// goalLine/hintLine/say() behaviour is unchanged (PR #63 still applies).
// Skippable hints (uyu 2026-12-22: 新手教學必須是可選項目、可以跳過).
// The hint line never locks anything, but it must be dismissible:
// ✕ 跳過提示 on the HUD turns it off for good (persisted like the
// HUD-collapse state, same storage wrapper), 更多 > 系統 turns it
// back on. Goal/resource/feedback lines and the primary button are
// untouched; game logic reads none of this.
const HINTS_OFF_KEY = 'townplace-hints-off';
let hintsOff = storageGet(HINTS_OFF_KEY) === '1';
export function hintsEnabled() { return !hintsOff; }
export function setHintsEnabled(on) {
  hintsOff = !on;
  storageSet(hintsOff ? '1' : '0', HINTS_OFF_KEY);
}
export function hudParts(seed, econ, extra = {}) {
  const hint = hintsOff ? '' : (extra.hint ?? hintLine(econ));
  const feedback = extra.feedback ?? '';
  return {
    goal: [stageLine(econ), goalLine(econ)].filter(Boolean).join('\n'),
    res: resourceLine(econ),
    feed: [hint, feedback].filter(Boolean).join('\n'),
    details: detailsLine(seed, econ),
  };
}
export function hudText(seed, econ, extra = {}) {
  const p = hudParts(seed, econ, extra);
  return [p.goal, p.res, p.feed, p.details].filter(Boolean).join('\n');
}

// Bottom drawer console. ctx carries the gfx closure: read-only refs
// (econ/island/villagers/proof/renderer/ids), say/togglePlanet, live
// accessors for paused/speed/selected/selectedVi/planetOn/frameFailed,
// and doll() for the villager-mesh trio built later in 40-gfx (called
// only from button handlers, after those exist).
export function setupConsole(ctx) {
  const { econ, island, villagers, isIsland, seed, seedLabel, effectiveSeed, regionId, saveKey, proof, renderer, say, togglePlanet } = ctx;
  const consoleEl = document.getElementById('console');
  // P0-1: bottom drawer. Resident row holds the 4 always-visible actions
  // (+ the drawer toggle); the drawer holds the rest in three groups.
  // If the new structure is missing (old cached HTML), parents fall back
  // to the flat #console list, so the game still works.
  const residentEl = document.getElementById('console-resident');
  const drawerEl = document.getElementById('console-drawer');
  const groupOrderEl = document.getElementById('console-group-order');
  const groupBuildEl = document.getElementById('console-group-build');
  const groupSystemEl = document.getElementById('console-group-system');
  const groupDollWrapEl = document.getElementById('console-group-doll-wrap');
  const groupDollEl = document.getElementById('console-group-doll');
  // Drawer open state: session only, never saved (proposal P0-1).
  // UI-collapse ticket: top HUD folds to a slim toggle bar so the
  // scene is unobstructed; state persists across visits. The primary
  // action button and resident row are never hidden.
  const hudEl = document.getElementById('hud');
  const hudCollapseBtn = document.getElementById('hud-collapse');
  const HUD_COLLAPSED_KEY = 'townplace-hud-collapsed';
  let hudCollapsed = storageGet(HUD_COLLAPSED_KEY) === '1';
  const applyHudCollapsed = () => {
    if (hudEl) hudEl.classList.toggle('collapsed', hudCollapsed);
    if (hudCollapseBtn) {
      hudCollapseBtn.textContent = hudCollapsed ? '展開 ▸' : '收起 ▾';
      hudCollapseBtn.setAttribute('aria-expanded', String(!hudCollapsed));
    }
  };
  applyHudCollapsed();
  // Autosave: own slot, every 30s of wall time once the run is at
  // least 10 game-seconds old, plus a flush when the tab hides or
  // closes (mobile tab kill is the common loss). Manual save/load
  // above is untouched; ?noautosave=1 disables (rollback).
  const autosaveEnabled = new URLSearchParams(location.search).get('noautosave') !== '1';
  const autosaveKey = autosaveKeyFor(saveKey);
  let lastAutosaveAt = 0;
  // Stamp of the slot as last written by THIS tab (staleWriteAllowed).
  let ownSlotSavedAt = 0;
  // index.html sets this when the SW controller moved to a newer build
  // while this tab still runs old modules (hidden-tab deferred reload).
  let swStale = false;
  const writeAutosave = (force = false, bypassMinGameTime = false) => {
    const now = Date.now();
    if (!shouldAutosave({ enabled: autosaveEnabled, lastAt: force ? 0 : lastAutosaveAt, now, gameTime: econ.time, bypassMinGameTime })) return 0;
    if (!staleWriteAllowed({ stale: swStale, slotSavedAt: autosaveMeta(storageGet(autosaveKey))?.savedAt ?? null, ownLastSavedAt: ownSlotSavedAt })) return 0;
    if (storageSet(serializeAutosave(effectiveSeed, island, econ, villagers, seedLabel, now), autosaveKey)) { lastAutosaveAt = now; ownSlotSavedAt = now; return now; }
    return 0;
  };
  window.addEventListener('townplace-sw-stale', () => { swStale = true; });
  if (autosaveEnabled) {
    setInterval(() => writeAutosave(), 5000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) writeAutosave(true); });
    window.addEventListener('pagehide', () => writeAutosave(true));
    // SW update reload (index.html dispatches before location.reload):
    // flush explicitly instead of relying on pagehide firing during
    // reload (unverified on Safari), bypassing the fresh-run guard.
    // detail.savedAt reports the stamp back synchronously so the
    // restore flag can carry an owner token (two-window race).
    window.addEventListener('townplace-sw-prereload', (e) => {
      const at = writeAutosave(true, true);
      if (e && e.detail && at) e.detail.savedAt = at;
    });
  }
  // Achievement album: cross-run, own storage key. Seeded silently
  // at setup and after load/import so a loaded save never replays a
  // burst of unlock toasts; refreshConsole toasts only genuinely
  // new unlocks during play. ?noachievements=1 = rollback (read-only
  // list, no tracking, no writes).
  const ACH_KEY = 'townplace-achievements-v1';
  const achievementsEnabled = new URLSearchParams(location.search).get('noachievements') !== '1';
  const album = parseAlbum(storageGet(ACH_KEY));
  const seedAlbum = () => {
    if (!achievementsEnabled) return;
    if (mergeAlbum(album, earnedIds(econ), new Date().toISOString()).length) storageSet(album, ACH_KEY);
  };
  seedAlbum();
  // Island journal: cross-run run history, own storage key. Armed
  // only while the run is unfinished, so a loaded already-finished
  // save never re-records; refreshConsole records the finish once.
  // ?nojournal=1 = rollback (read-only list, no writes).
  const JOURNAL_KEY = 'townplace-journal-v1';
  const journalEnabled = new URLSearchParams(location.search).get('nojournal') !== '1';
  const journal = parseJournal(storageGet(JOURNAL_KEY));
  let journalArmed = !econ.outcome;
  const rearmJournal = () => { journalArmed = !econ.outcome; };
  // Daily island: one shared seed per HKT day (69-daily), own
  // storage key. Armed only while unfinished, like the journal,
  // so a loaded finished daily save never re-records.
  // ?nodaily=1 = rollback (no tracking, no writes).
  const DAILY_KEY = 'townplace-daily-v1';
  const dailyEnabled = new URLSearchParams(location.search).get('nodaily') !== '1';
  const daily = parseDaily(storageGet(DAILY_KEY));
  const todayKey = dateKeyHKT(new Date());
  const onDailySeed = isDailySeed(seedLabel ?? effectiveSeed, todayKey);
  let dailyArmed = !econ.outcome;
  const rearmDaily = () => { dailyArmed = !econ.outcome; };
  // ✕ 跳過提示 sits under the feed line; visible only while a hint is
  // actually showing, so it never adds chrome once hints end or are off.
  const hintSkipBtn = document.getElementById('hint-skip');
  if (hintSkipBtn) hintSkipBtn.addEventListener('click', () => {
    setHintsEnabled(false);
    hintSkipBtn.hidden = true;
    say('💡 提示已關閉，可在更多＞系統重開');
  });
  if (hudCollapseBtn) hudCollapseBtn.addEventListener('click', () => {
    hudCollapsed = !hudCollapsed;
    storageSet(hudCollapsed ? '1' : '0', HUD_COLLAPSED_KEY);
    applyHudCollapsed();
  });
  let drawerOpen = false;
  const moreBtn = document.createElement('button');
  moreBtn.textContent = '更多 ▸';
  moreBtn.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    if (drawerEl) drawerEl.hidden = !drawerOpen;
    moreBtn.textContent = drawerOpen ? '收合 ▾' : '更多 ▸';
  });
  // Agency ticket: one primary recommended action above the resident
  // row (one solid button, left-aligned, title+reason two type levels).
  // Everything else stays in the resident row / drawer, visually quieter.
  const primaryEl = document.createElement('div');
  primaryEl.id = 'console-primary';
  const primaryBtn = document.createElement('button');
  primaryBtn.id = 'primary-action';
  primaryEl.appendChild(primaryBtn);
  if (consoleEl && residentEl) consoleEl.insertBefore(primaryEl, residentEl);
  let primaryAction = null;
  // Build completion feedback: seed from current seq so a loaded
  // save never replays an old completion; load handler re-seeds.
  let seenBuildSeq = econ.lastBuild?.seq || 0;
  let swRestoreChecked = false;
  primaryBtn.addEventListener('click', () => {
    if (ctx.frameFailed || !primaryAction) return;
    if (primaryAction.kind === 'build') tryBuild(primaryAction.type);
    else if (primaryAction.kind === 'road') tryRoad();
    else if (primaryAction.kind === 'commission') tryCommission(primaryAction.type);
    else tryOrder(primaryAction.order);
  });
  const CONSOLE_BUILDS = [['bridge', '🌉 橋'], ['market', '市集'], ['well', '水井'], ['shed', '倉庫'], ['farm', '農田'], ['house', '住宅'], ['woodshop', '木工'], ['metal', '鐵工'], ['water', '水工'], ['fire', '營火'], ['earth', '土木'], ['shrine', '神社']];
  function buildReason(type) {
    if (econ.outcome) return '已結算';
    if (econ.buildOrder) return '施工中';
    if (type === 'farm' && (econ.farms || 0) >= MAX_FARMS) return '已達上限';
    if (type === 'house' && (econ.houses ?? 1) >= MAX_HOUSES) return '已達上限';
    if (type === 'bridge' && hasBridge(econ)) return '已建';
    if (type !== 'farm' && type !== 'house' && contentBuildings(econ)[type]) return '已建';
    if (FACILITY_PREREQS[type] && facilities(econ)[type]) return '已建';
    const pre = FACILITY_PREREQS[type];
    if (pre) {
      const missing = pre.filter((pp) => !(econ.built && econ.built[pp]));
      if (missing.length) return `前置未滿足（需${missing.map((pp) => ({ woodshop: '木工', metal: '鐵工', water: '水工', fire: '營火', earth: '土木' }[pp] ?? pp)).join('＋')}）`;
    }
    const cost = buildCost(econ, type);
    if (econ.wood < cost) return `木材不足（需${cost}木，還差${Math.ceil(cost - econ.wood)}木）`;
    return '';
  }
  function roadReason() {
    if (econ.outcome) return '已結算';
    if (!facilities(econ).earth) return '需土木工程（U 鍵，需鐵工＋水工）';
    const level = econ.roadLevel || 0;
    if (level >= ROAD_COSTS.length) return '已滿級';
    if (econ.wood < ROAD_COSTS[level]) return `木材不足（需${ROAD_COSTS[level]}）`;
    return '';
  }
  const BUILD_LABELS = { bridge: '🌉 橋', market: '🏮 市集', well: '💧 水井', shed: '📦 倉庫', farm: '🌾 農田', house: '🏠 住宅', woodshop: '🪚 木工坊', metal: '⚒️ 鐵工坊', water: '🚰 水工坊', fire: '🔥 營火', earth: '🏗 土木工程', shrine: '⛩️ 神社' };
  // P1 blind-test fix: one plain-language effect line per building,
  // each checked against code (20-econ/30-ai), none invented.
  const BUILD_DESCS = {
    market: '🌾 事件食物 +2；早市前置',
    well: '🌾 全村食物消耗 -5%',
    shed: '📦 上限 80→200',
    farm: '🌾 食物再生 ×2',
    house: '👥 每棟 +2 人，新人提早加入',
    woodshop: '🪵 交付木材 +20%；前置',
    metal: '⏱ 採集快 20%',
    water: '🌾 交付食物 +20%',
    fire: '🤝 完成需求信任 +2；神社前置',
    earth: '解鎖道路升級',
    bridge: '🌉 擴大到對岸：對岸樹林可砍（分母 +6）',
    shrine: '⛈ 壞天氣影響減半；照顧第二點',
  };
  const PREREQ_NAMES = { woodshop: '木工', metal: '鐵工', water: '水工', fire: '營火', earth: '土木' };
  function tryBuild(type) {
    const cost = buildCost(econ, type);
    if (orderBuild(econ, type)) { funnelMark('first_build'); say(`🔨 建造${BUILD_LABELS[type] ?? type}（-${cost}🪵，完成後通知你）`); return; }
    const reason = buildReason(type);
    say(reason ? `${BUILD_LABELS[type] ?? type}：${reason}` : `${BUILD_LABELS[type] ?? type}：現在無法建造`);
  }
  function expansionsLeft() { return (island.expansions || []).some((e) => e.items.some((i) => i.locked)); }
  let expandWarned = false, expandWarnedAt = 0;
  function tryExpand() {
    // Expansion fix A (uyu 2026-12-18): warn before unlocking, not
    // after. First press before the permit states the trade-off and
    // arms; second press executes. After the permit, no warning.
    // Warning arm expires after 30s (external review 2026-12-18):
    // pressing expand long after the warning must warn again, not
    // execute on a stale arm.
    if (expandWarned && performance.now() - expandWarnedAt > 30000) expandWarned = false;
    if (!econ.monumentPermit && expansionsLeft() && econ.wood >= 25 && !expandWarned) {
      expandWarned = true; expandWarnedAt = performance.now();
      say('擴張前先講明：+6樹3灌木，開發比例分母 +9，紀念碑許可可能慢一格（180秒）。再按一次確定擴張');
      return;
    }
    expandWarned = false;
    if (unlockExpansion(econ, island)) { say('已擴張新地塊：+6樹3灌木；開發比例分母 +9'); return; }
    say(econ.outcome ? '擴張：已結算' : !expansionsLeft() ? '擴張：兩塊地都已開完' : econ.wood < 25 ? '擴張：木材不足（需25）' : '擴張：現在無法擴張');
  }
  function tryRoad() {
    if (upgradeRoad(econ)) { say(econ.roadLevel >= 2 ? '道路已升到 Lv2（容量 +1）' : '道路已升到 Lv1（容量 +1）'); return; }
    const reason = roadReason();
    say(reason ? `道路升級：${reason}` : '道路升級：現在無法升級');
  }
  function tryCommission(type) {
    const label = type === 'harbor' ? '港邊早市' : '山腳木工坊';
    if (acceptCommission(econ, type)) { say(type === 'harbor' ? '已選港邊早市：糧食 +18、信任 +1' : '已選山腳木工坊：紀念碑木效×1.5'); return; }
    const reason = commissionReady(econ, type);
    say(reason ? `${label}：${reason}` : `${label}：現在無法選擇`);
  }
  function tryOrder(order, label) {
    if (econ.outcome) { say('已結算'); return; }
    econ.order = order; if(order!=='none') funnelMark('first_order');
    // P0 blind-test fix: immediate visible confirmation, not a bare
    // order echo the player cannot tell apart from nothing happening.
    say(order === 'food' ? '🌾 已派去採集食物' : order === 'wood' ? '🪵 已派去採集木材' : order === 'build' ? '🔨 已派去建造' : '已取消指令');
  }
  function tryRite() {
    if (purificationRite(econ)) { say(econ.visitOutcome === 'fulfilled' ? '淨化祭：滿願！祝福度 100' : '淨化祭：負倍率已拉回，祝福度 +25'); return; }
    say(econ.outcome ? '已結算' : econ.riteUsed ? '淨化祭：本週期已舉行過' : '淨化祭：現在無法舉行');
  }
  // Region travel (draft §4.2): same-page ?region= switch, seed kept.
  // Main -> island needs the main shrine built (draft §4.3).
  function goRegion(target) {
    const params = new URLSearchParams(location.search);
    if (target !== 'main') params.set('region', target);
    else params.delete('region');
    params.set('seed', String(seedLabel ?? seed)); // keep string-seed label
    location.href = location.pathname + '?' + params.toString();
  }
  // The two doors in index.html are plain links; give them the seed too, so
  // coming back finds the same village.
  for (const a of document.querySelectorAll('#sea-doors a')) { const u = new URL(a.href); u.searchParams.set('seed', String(seedLabel ?? seed)); a.href = u.href; }
  const consoleButtons = new Map();
  function consoleButton(key, fn, parent) {
    let b = consoleButtons.get(key);
    if (!b) {
      b = document.createElement('button');
      b.addEventListener('click', () => {
        if (ctx.frameFailed) return;
        // P0-2: blocked buttons stay clickable and explain themselves via
        // the feedback row instead of being dead grey buttons.
        const blocked = b.dataset.blocked;
        if (blocked) { say(blocked); return; }
        fn();
      });
      consoleButtons.set(key, b);
      (parent || consoleEl).appendChild(b);
    }
    return b;
  }
  function setButton(key, label, reason, fn, parent) {
    const b = consoleButton(key, fn, parent);
    // P0-2: short label only; the reason moves to the feedback row on press.
    if (b.textContent !== label) b.textContent = label;
    const blocked = reason ? `${label}：${reason}` : '';
    if (b.dataset.blocked !== blocked) b.dataset.blocked = blocked;
    const isBlocked = !!reason;
    if (b.classList.contains('blocked') !== isBlocked) b.classList.toggle('blocked', isBlocked);
    return b;
  }
  function feedbackUrl() {
    const st = proof && proof.stats ? proof.stats : null;
    const calls = st ? st.calls : renderer.info.render.calls;
    const tris = st ? st.tris : renderer.info.render.triangles;
    const p95 = st ? st.p95Ms + 'ms' : '未量測（網址加 ?proof=hud 可量）';
    const body = [
      '## 意見 / 問題', '', '（寫在這裡）', '',
      '## 環境（自動預填，送出前可改可刪）',
      '- 裝置：' + navigator.userAgent,
      '- 畫面：' + innerWidth + 'x' + innerHeight + ' @' + (window.devicePixelRatio || 1) + 'x',
      '- seed：' + (seedLabel ?? effectiveSeed) + ' / 區域：' + regionId,
      '- calls：' + calls + ' / tris：' + tris + ' / p95：' + p95,
    ].join('\n');
    return 'https://github.com/kttcat/ProjectGO/issues/new?title=' +
      encodeURIComponent('[Townplace] 意見回饋') + '&body=' + encodeURIComponent(body);
  }
  function refreshConsole() {
    if (!consoleEl) return;
    if (hintSkipBtn) hintSkipBtn.hidden = hintsOff || !hintLine(econ);
    if (econ.lastBuild && econ.lastBuild.seq > seenBuildSeq) {
      seenBuildSeq = econ.lastBuild.seq;
      const t = econ.lastBuild.type;
      say(`✅ ${BUILD_LABELS[t] ?? t}蓋好了：${BUILD_DESCS[t] ?? '完工'}`, { hold: 9000, protect: true });
    }
    if (achievementsEnabled) {
      const newly = mergeAlbum(album, earnedIds(econ), new Date().toISOString());
      if (newly.length) {
        storageSet(album, ACH_KEY);
        say(`🏆 成就解鎖：${newly.map((a) => a.label).join('、')}（${album.ids.length}/${ACHIEVEMENTS.length}）`, { hold: 6000 });
      }
    }
    if (journalEnabled && journalArmed && econ.outcome) {
      journalArmed = false;
      const entry = entryFromEcon(econ, seedLabel ?? effectiveSeed, new Date().toISOString());
      if (entry && recordEntry(journal, entry)) {
        storageSet(journal, JOURNAL_KEY);
        const st = journalStats(journal);
        say(`📖 已記入島嶼日誌（第 ${st.runs} 局${st.fastestWin !== null ? `，最快完工 ${st.fastestWin}s` : ''}）`, { hold: 6000 });
      }
    }
    if (dailyEnabled && dailyArmed && onDailySeed && econ.outcome === 'win') {
      dailyArmed = false;
      if (recordDaily(daily, todayKey, econ)) {
        storageSet(daily, DAILY_KEY);
        say(`📅 每日島嶼完成！連續 ${dailyStreak(daily, todayKey)} 天（累計 ${daily.days.length} 天）`, { hold: 9000 });
      }
    }
    // P0-1 resident row: 採糧／採木／暫停／更多 (island: 淨化祭／暫停).
    // The island has no building gameplay (draft §3.2): orders, builds,
    // expansion, roads and commissions stay on the main island.
    primaryAction = isIsland ? null : recommendedAction(econ);
    primaryEl.hidden = !primaryAction;
    if (primaryAction) {
      const label = primaryAction.kind === 'build'
        ? `👉 蓋${BUILD_LABELS[primaryAction.type] ?? primaryAction.type}（${buildCost(econ, primaryAction.type)}🪵）`
        : primaryAction.kind === 'road'
          ? `👉 🛣 道路 Lv${(econ.roadLevel || 0) + 1}（${ROAD_COSTS[econ.roadLevel || 0]}🪵）`
          : primaryAction.kind === 'commission'
            ? `👉 📜 ${primaryAction.type === 'harbor' ? '港邊早市（15🪵）' : '山腳木工坊（5🪵）'}`
            : `👉 ${{ food: '🌾 採糧', wood: '🪵 採木', build: '🔨 建造' }[primaryAction.order]}`;
      // Construction is otherwise invisible for ~40s (no scaffold):
      // name it and its progress on the primary button.
      const building = econ.buildOrder
        ? `\n施工中：${BUILD_LABELS[econ.buildOrder.type] ?? econ.buildOrder.type} ${Math.min(99, Math.floor(econ.buildOrder.progress / 30 * 100))}%`
        : '';
      const text = label + '\n' + primaryAction.reason + '；依指令交付 +20%' + building;
      if (primaryBtn.textContent !== text) primaryBtn.textContent = text;
    }
    if (!isIsland) {
      // Subtraction (uyu 2026-12-16): no resident 建造 button -- building
      // lives in 更多 > 建造 drawer, and the primary button recommends
      // builds (incl. monument order) when they are the right move.
      for (const [key, label, order, fn] of [['order-food', '🌾 採糧', 'food', () => tryOrder('food', '採糧')], ['order-wood', '🪵 採木', 'wood', () => tryOrder('wood', '採木')]]) {
        const b = setButton(key, label, econ.outcome ? '已結算' : '', fn, residentEl);
        const active = econ.order === order && !econ.outcome;
        if (b.classList.contains('active') !== active) b.classList.toggle('active', active);
      }
    } else {
      setButton('rite', '淨化祭 (G)', econ.outcome ? '已結算' : (econ.riteUsed ? '本週期已舉行' : ''), () => tryRite(), residentEl);
    }
    setButton('pause', ctx.paused ? '▶ 繼續' : '⏸ 暫停', '', () => { ctx.paused = !ctx.paused; }, residentEl);
    // Keep the drawer toggle last in the resident row.
    if (residentEl) residentEl.appendChild(moreBtn);
    // Drawer group 指令：無指令／速度.
    setButton('speed', `⏩ ${ctx.speed}x`, '', () => { ctx.speed = ctx.speed === 1 ? 1.5 : ctx.speed === 1.5 ? 3 : 1; }, groupOrderEl);
    if (!isIsland) {
      setButton('order-none', '無指令', econ.outcome ? '已結算' : '', () => tryOrder('none', '無指令'), groupOrderEl);
      // Drawer group 建造：12 顆，照現有 CONSOLE_BUILDS 順序.
      for (const [type, label] of CONSOLE_BUILDS) {
        const missing = (FACILITY_PREREQS[type] || []).filter((pp) => !(econ.built && econ.built[pp]));
        const desc = BUILD_DESCS[type] + (missing.length ? `（需${missing.map((pp) => PREREQ_NAMES[pp] ?? pp).join('＋')}）` : '');
        setButton('build-' + type, `${label} ${buildCost(econ, type)}木\n${desc}`, buildReason(type), () => tryBuild(type), groupBuildEl);
      }
      // Drawer group 系統：擴張／道路／委託／區域／健康／存檔／讀檔.
      const roadLevel = econ.roadLevel || 0;
      const roadLabel = roadLevel >= ROAD_COSTS.length ? '道路升級 Lv2' : `道路升級 Lv${roadLevel}→${roadLevel + 1}（${ROAD_COSTS[roadLevel]}木）`;
      setButton('expand', '擴張 25木\n+6樹3灌木；分母+9，許可可能慢180秒', econ.outcome ? '已結算' : !expansionsLeft() ? '已開完' : econ.wood < 25 ? '木材不足（需25）' : '', () => tryExpand(), groupSystemEl);
      setButton('road', roadLabel, roadReason(), () => tryRoad(), groupSystemEl);
      const foodGain = Math.min(18, Math.max(0, econ.foodCap - econ.food));
      setButton('comm-harbor', `港邊早市 15木→糧+${foodGain.toFixed(0)}`, commissionReady(econ, 'harbor'), () => tryCommission('harbor'), groupSystemEl);
      setButton('comm-workshop', `山腳木工坊 5木→紀念碑木效×1.5`, commissionReady(econ, 'workshop'), () => tryCommission('workshop'), groupSystemEl);
    }
    // Region travel: main -> island needs the shrine built.
    setButton('region', isIsland ? '返回主島' : '前往神道島', isIsland ? '' : (facilities(econ).shrine ? '' : '需先蓋神社'), () => goRegion(isIsland ? 'main' : 'shrine-island'), groupSystemEl);
    // The ocean line (87-ship) has its own save; nothing here changes.
    if (!isIsland) setButton('ship', '出海（海洋線）', '', () => goRegion('ship'), groupSystemEl);
    if (!isIsland) setButton('crew', '看網仔（船員原型）', '', () => goRegion('crew'), groupSystemEl);
    // Planet mode toggle: presentation only, logic plane untouched.
    setButton('planet', ctx.planetOn ? '平面模式' : '星球模式', '', () => togglePlanet(), groupSystemEl);
    // Health sync: re-applies today's stored input (synced by the iOS
    // Shortcut via ?health=). The button itself never reads Health data.
    setButton('health', isHealthActive(econ.health) ? '同步健康（今日已同步）' : '同步健康', '', () => {
      const stored = healthGet();
      const parsed = stored ? parseHealthInput(stored) : null;
      if (parsed && applyHealth(econ, parsed)) say('已同步今日健康：' + (healthLine(econ) || '無加成'));
      else say('尚未同步健康：使用 iOS 捷徑開啟 ?health= 連結同步');
    }, groupSystemEl);
    setButton('save', '💾 存檔', '', () => { if (storageSet(serializeGame(effectiveSeed, island, econ, villagers, seedLabel), saveKey)) say('已存檔'); else { ctx.selected = '存檔失敗'; say('存檔失敗'); } }, groupSystemEl);
    const loadFromRaw = (raw, okMsg) => { try { if (!raw || !applySave(JSON.parse(raw), island, econ, villagers, effectiveSeed)) { ctx.selected = '讀檔失敗'; say('讀檔失敗'); return; } seenBuildSeq = econ.lastBuild?.seq || 0; lastAutosaveAt = Date.now(); seedAlbum(); rearmJournal(); rearmDaily(); say(okMsg); villagers.forEach((v, i) => { const doll = ctx.doll(); doll.dollSaves[i] = v.doll; if (doll.villagerMeshes[i]) doll.rebuildVillager(i); else doll.addVillagerMesh(i); }); } catch { ctx.selected = '讀檔失敗'; say('讀檔失敗'); } };
    if (!swRestoreChecked) {
      swRestoreChecked = true;
      // One-shot + expiry: consumeSwRestoreFlag always clears the
      // flag; a stale/legacy flag does not restore (autosave kept).
      const swReload = consumeSwRestore(sessionStorage, Date.now());
      const meta = swReload.fresh && autosaveEnabled ? autosaveMeta(storageGet(autosaveKey)) : null;
      if (shouldSwRestore(swReload, meta, effectiveSeed)) loadFromRaw(storageGet(autosaveKey), '🔄 已更新並還原進度');
    }
    const savedRaw = storageGet(saveKey);
    setButton('load', '📂 讀檔', savedRaw ? '' : '無存檔', () => loadFromRaw(storageGet(saveKey), '已讀檔'), groupSystemEl);
    const autoMeta = autosaveMeta(storageGet(autosaveKey));
    const autoUsable = autoMeta && autoMeta.seed === effectiveSeed;
    setButton('load-autosave', autoUsable ? `🕘 讀自動存檔（${Math.floor(autoMeta.gameTime)}s）` : '🕘 讀自動存檔', autoUsable ? '' : '無自動存檔', () => loadFromRaw(storageGet(autosaveKey), '已讀自動存檔'), groupSystemEl);
    // Feedback entry (subtraction: one button, no form system): opens a
    // prefilled GitHub issue; the player edits before submitting, so
    // device/perf lines below are theirs to keep or delete.
    // Export/import save JSON (cross-device; import migrates old versions).
    setButton('export-save', '匯出存檔', '', () => {
      try {
        const blob = new Blob([exportSaveText(effectiveSeed, island, econ, villagers, seedLabel)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'townplace-save.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        say('已匯出存檔');
      } catch { say('匯出失敗'); }
    }, groupSystemEl);
    setButton('import-save', '匯入存檔', '', () => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'application/json,.json';
      input.onchange = async () => {
        try {
          const text = await input.files[0].text();
          if (!importSaveText(text, island, econ, villagers, effectiveSeed)) { say('匯入失敗：存檔格式不正確'); return; }
          seenBuildSeq = econ.lastBuild?.seq || 0;
          seedAlbum(); rearmJournal(); rearmDaily();
          villagers.forEach((v, i) => { const doll = ctx.doll(); doll.dollSaves[i] = v.doll; if (doll.villagerMeshes[i]) doll.rebuildVillager(i); else doll.addVillagerMesh(i); });
          say('已匯入存檔');
        } catch { say('匯入失敗：存檔格式不正確'); }
      };
      input.click();
    }, groupSystemEl);
    setButton('achievements', `🏆 成就冊 ${album.ids.length}/${ACHIEVEMENTS.length}`, '', () => say(albumLine(album), { hold: 9000 }), groupSystemEl);
    setButton('journal', `📖 島嶼日誌 ${journal.entries.length} 局`, '', () => say(journalLine(journal), { hold: 9000 }), groupSystemEl);
    // Daily island entry: on today's seed it reports the streak;
    // elsewhere it jumps to today's shared island (clean ?seed=
    // link, same shape as share). Optional, never forced.
    const dailyDone = daily.days.some((d) => d.date === todayKey);
    setButton('daily', `📅 每日島嶼${dailyDone ? ' ✓' : ''} 連續${dailyStreak(daily, todayKey)}天`, onDailySeed ? '今日島嶼進行中' : '', () => {
      if (onDailySeed || !dailyEnabled) { say(dailyLine(daily, todayKey), { hold: 9000 }); return; }
      location.href = shareUrlFor(dailySeedFor(todayKey), location.href);
    }, groupSystemEl);
    setButton('feedback', '💬 意見回饋', '', () => { window.open(feedbackUrl(), '_blank', 'noopener'); }, groupSystemEl);
    // Share this island: Web Share sheet where available, clipboard
    // otherwise; the link carries only ?seed= (see shareUrlFor).
    setButton('share-seed', '🔗 分享島嶼', '', async () => {
      const url = shareUrlFor(seedLabel ?? effectiveSeed, location.href);
      try {
        if (navigator.share) { await navigator.share({ title: 'Townplace — 紙雕村落', url }); say('🔗 已分享'); return; }
        await navigator.clipboard.writeText(url);
        say('🔗 連結已複製');
      } catch (err) {
        if (err && err.name === 'AbortError') return; // user closed the sheet
        say('🔗 ' + url);
      }
    }, groupSystemEl);
    // Optional hints toggle: off via ✕ 跳過提示, back on here.
    setButton('hints', hintsOff ? '💡 開啟提示' : '💡 關閉提示', '', () => {
      setHintsEnabled(hintsOff);
      say(hintsOff ? '💡 提示已關閉，可在更多＞系統重開' : '💡 提示已開啟');
    }, groupSystemEl);
    // 操作說明冊 (71-help): hotkeys were undiscoverable in-game.
    if (helpEnabled(location.search)) {
      setButton('help', '⌨️ 操作說明', '', () => say(helpLine(isIsland), { hold: 12000 }), groupSystemEl);
    }
    // Diagnostics export (66-diag, same shape as TST): all local,
    // nothing leaves the device until the player copies and pastes.
    // Failure shows the JSON in the drawer for manual copy.
    setButton('diag', '📋 複製診斷', '', async () => {
      const { ok, text } = await copyDiagnostics();
      if (ok) { say('📋 診斷已複製'); return; }
      say('📋 複製失敗，下方文字可手動複製');
      let out = document.getElementById('diag-output');
      if (!out) {
        out = document.createElement('pre');
        out.id = 'diag-output';
        out.style.cssText = 'user-select:text;-webkit-user-select:text;white-space:pre-wrap;word-break:break-all;color:#fff;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);border-radius:6px;padding:8px;font-size:11px;max-height:30vh;overflow:auto;touch-action:pan-y;margin:0';
        if (drawerEl) drawerEl.appendChild(out);
      }
      out.textContent = text;
      out.hidden = false;
    }, groupSystemEl);
    // Doll outfit: cycle the selected villager's part or color.
    // (P2-2 floating bar is out of scope; the group is hidden when no
    // villager is selected so the drawer stays short.)
    if (groupDollWrapEl) groupDollWrapEl.hidden = ctx.selectedVi < 0;
    if (ctx.selectedVi >= 0) {
      for (const [slot, label] of [['hair', '換髮型'], ['top', '換上衣'], ['bottom', '換下裝'], ['shoes', '換鞋']]) {
        setButton('doll-' + slot, label, '', () => { const doll = ctx.doll(); const vi = ctx.selectedVi; doll.dollSaves[vi] = cyclePart(doll.dollSaves[vi], slot); villagers[vi].doll = doll.dollSaves[vi]; doll.rebuildVillager(vi); say(`村民 ${vi + 1}：已${label}`); }, groupDollEl);
      }
      setButton('doll-color', '換顏色', '', () => { const doll = ctx.doll(); const vi = ctx.selectedVi; doll.dollSaves[vi] = cycleColor(doll.dollSaves[vi], 'top'); villagers[vi].doll = doll.dollSaves[vi]; doll.rebuildVillager(vi); say(`村民 ${vi + 1}：已換顏色`); }, groupDollEl);
    }
  }
  return { refreshConsole, actions: { tryOrder, tryBuild, tryExpand, tryRoad, tryRite, tryHelp: () => { if (helpEnabled(location.search)) say(helpLine(isIsland), { hold: 12000 }); } } };
}
