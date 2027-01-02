// 89-ship-bottle: letters from other players, read-only.
// The game reads one file in this repo, bottles.json, and nothing else:
// no account, no token, no call to GitHub from the page. A letter gets in
// there after the owner labels its issue and merges the snapshot made by
// tools/pull_bottles.mjs. Why a snapshot and not the live issues: an
// author can edit an issue after it was approved.
// Text is data. It is checked here again and only ever set as textContent.
import { BUILD_VERSION } from './00-util.js';

export const REPO = 'kttcat/ProjectGO';
export const WRITE_URL = `https://github.com/${REPO}/issues/new?template=bottle.yml`; // GitHub asks for the sign-in
export const LIMIT = { text: 80, from: 12 };

const tidy = (v) => (typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim() : '');
// Why a letter cannot float, in words, or null when it can.
export function fault({ text, from = '' } = {}) {
  const t = tidy(text), f = tidy(from), all = `${t} ${f}`;
  if (!t) return '沒有內容';
  if ([...t].length > LIMIT.text) return `超過 ${LIMIT.text} 字`;
  if ([...f].length > LIMIT.from) return `署名超過 ${LIMIT.from} 字`;
  if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(all)) return '有看不見的控制字元';
  if (/https?:|www\.|[a-z0-9-]+\.[a-z]{2,}/i.test(all)) return '有網址或電郵';
  if (/[@＠]/.test(all)) return '有帳號標記';
  if (/\d(?:[\s().-]*\d){6,}/.test(all.normalize('NFKC'))) return '有像電話的號碼';
  return null;
}
export function parseBottles(raw) {
  let s = raw; if (typeof raw === 'string') { try { s = JSON.parse(raw); } catch { return []; } }
  if (!s || s.v !== 1 || !Array.isArray(s.bottles)) return [];
  const seen = new Set(), out = [];
  for (const b of s.bottles) {
    if (!b || !Number.isInteger(b.n) || b.n < 1 || seen.has(b.n) || fault(b)) continue;
    seen.add(b.n); out.push({ n: b.n, text: tidy(b.text), from: tidy(b.from) });
  }
  return out;
}

// Until somebody writes, the sea still has the crew's own. The card says so.
export const CREW_NOTES = [
  { who: 2, text: '如果你撿到這個，代表我丟得夠遠。' },
  { who: 0, text: '鍋裡留了一碗。誰先餓，誰先吃。' },
  { who: 3, text: '今天有人把燈擦過了。字看得清楚，謝謝你。' },
  { who: 1, text: '瓶子跟風走。人可以自己轉舵。' },
  { who: 4, text: '（一張畫：六個圓圈，手牽著手。）' },
];
// What they say when you read one aloud.
export const HEARD = [[0, '再唸一次。我的鍋太吵了。'], [3, '字有邊。是用力寫的。'], [2, '寫的人今天吃飯了沒？'], [1, '漂到這裡，要過很多浪。'], [4, '（他把瓶子擦乾，放在舵旁邊。）']];

// Unread first, oldest first; then round again. No letters: the crew's own.
export function pickBottle(list, seen, night) {
  const k = Math.max(0, night - 1); if (!list.length) return { crew: true, ...CREW_NOTES[k % CREW_NOTES.length] };
  return list.find((b) => !seen.includes(b.n)) ?? list[k % list.length];
}
export async function loadBottles() {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try {
    const u = new URL('../bottles.json', import.meta.url); u.searchParams.set('v', BUILD_VERSION);
    const r = await fetch(u, { signal: stop.signal, credentials: 'omit' }); if (!r.ok) throw new Error(`bottles ${r.status}`);
    return { ok: true, list: parseBottles(await r.text()) };
  } catch { return { ok: false, list: [] }; } finally { clearTimeout(t); }
}
