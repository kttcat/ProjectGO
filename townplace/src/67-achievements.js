// 67-achievements: persistent achievement album (cross-run).
// Before this, achievementsFor only fed the end-of-run summary line:
// nothing was kept between runs and unlocking gave no feedback.
// The catalog is pure data + predicates over econ; 60-ui owns storage
// (townplace-achievements-v1) and the unlock toast. Labels of the
// original eight are verbatim so summaryText/test.js stay stable.
import { hasBridge, facilities } from './20-econ.js';

export const ACHIEVEMENTS = [
  { id: 'farm1', label: '開田：第一塊農田', test: (e) => (e.farms || 0) >= 1 },
  { id: 'house2', label: '安居：蓋了第二棟住宅', test: (e) => (e.houses ?? 1) >= 2 },
  { id: 'shrine', label: '參拜：蓋了神社', test: (e) => !!facilities(e).shrine },
  { id: 'bridge', label: '通橋：擴大到對岸', test: (e) => hasBridge(e) },
  { id: 'commission', label: '委託：選了委託', test: (e) => !!e.commission },
  { id: 'pop7', label: '人丁興旺：人口 7', test: (e) => (e.villagerCount || 0) >= 7 },
  { id: 'trust3', label: '受信任：信任 3', test: (e) => (e.trust || 0) >= 3 },
  { id: 'permit', label: '許可：拿到紀念碑許可', test: (e) => !!e.monumentPermit },
  { id: 'food100', label: '豐收：累計採糧 100', test: (e) => (e.stats?.foodHarvested || 0) >= 100 },
  { id: 'wood100', label: '林場：累計採木 100', test: (e) => (e.stats?.woodGathered || 0) >= 100 },
  { id: 'tasks20', label: '勤勉：完成任務 20', test: (e) => (e.stats?.tasksCompleted || 0) >= 20 },
  { id: 'win', label: '紀念碑完工', test: (e) => e.outcome === 'win' },
];

// Commission keeps its flavour label in the summary (港邊早市 /
// 山腳木工坊); the album stores the stable id either way.
export function achievementLabels(econ) {
  return ACHIEVEMENTS.filter((a) => a.test(econ)).map((a) =>
    a.id === 'commission' ? (econ.commission === 'harbor' ? '港邊早市' : '山腳木工坊') : a.label);
}
export function earnedIds(econ) {
  return ACHIEVEMENTS.filter((a) => a.test(econ)).map((a) => a.id);
}

const KNOWN = new Set(ACHIEVEMENTS.map((a) => a.id));

// Tolerant parse: bad JSON / wrong shape / unknown ids (older or
// newer build) never throw and never invent unlocks.
export function parseAlbum(raw) {
  const album = { ids: [], unlockedAt: {} };
  if (!raw) return album;
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || !Array.isArray(data.ids)) return album;
    for (const id of data.ids) {
      if (KNOWN.has(id) && !album.ids.includes(id)) {
        album.ids.push(id);
        const at = data.unlockedAt?.[id];
        if (typeof at === 'string') album.unlockedAt[id] = at;
      }
    }
  } catch { /* corrupted storage reads as an empty album */ }
  return album;
}

// Merge freshly earned ids; returns the catalog entries that are
// new this time (the toast list). Already-known ids never re-fire.
export function mergeAlbum(album, ids, nowIso) {
  const newly = [];
  for (const id of ids) {
    if (!KNOWN.has(id) || album.ids.includes(id)) continue;
    album.ids.push(id);
    if (nowIso) album.unlockedAt[id] = nowIso;
    newly.push(ACHIEVEMENTS.find((a) => a.id === id));
  }
  return newly;
}

export function albumLine(album) {
  const got = ACHIEVEMENTS.filter((a) => album.ids.includes(a.id));
  const next = ACHIEVEMENTS.filter((a) => !album.ids.includes(a.id));
  const head = `🏆 成就冊 ${got.length}/${ACHIEVEMENTS.length}`;
  const gotText = got.length ? `已解鎖：${got.map((a) => a.label).join('、')}` : '尚未解鎖';
  const nextText = next.length ? `｜未解鎖：${next.map((a) => a.label).join('、')}` : '｜全數解鎖 🎉';
  return head + '｜' + gotText + nextText;
}
