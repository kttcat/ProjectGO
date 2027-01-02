// What is left of a night once it is over. The things go back to the sea and
// the city is gone by morning, but the camp is still there: a run is counted in
// lights, and lights become what the camp keeps for you.
//
//   Nothing in here is heard of before the fire is lit. On the road there is no
//   price on anything, no total and no hint of one: looking around comes first.
//   None of it makes the sea wait for good or the rack any larger; two things at
//   a time is the game, and stays it.
//
// Plain functions over a plain object, so that it can be played in Node
// (tools/test_littoral_ledger.mjs). Only `shelf`, at the end, touches the page.
import { ITEMS } from '../ebb/js/config.js';

export const KEY = 'littoral.ledger', BOOK = 1;
export const PAY = { thing: 2, kind: 1, road: 3, lines: 2, guard: 1, mind: 20 };   // lights; mind: SAN to a light

// name, what each step of it does, what each costs, and what it changes.
export const GEAR = {
  tea: { name: '早茶', does: ['每天早上多 5 點 SAN', '每天早上多 10 點 SAN'], cost: [5, 9], give: [{ tea: 5 }, { tea: 10 }] },
  table: { name: '潮汐表', does: ['沒有收音機，也知道離滿潮還有多久'], cost: [7], give: [{ knows: true }] },
  coat: { name: '厚雨衣', does: ['水高的時候，只累一半', '水高的時候，幾乎不累'], cost: [4, 7], give: [{ wear: 0.5 }, { wear: 0.2 }] },
  sill: { name: '石階', does: ['石敢當多擋海 15 秒', '石敢當多擋海 30 秒'], cost: [8, 14], give: [{ hold: 15 }, { hold: 30 }] },
  rope: { name: '麻繩', does: ['被海送回來時，架上留得住一件'], cost: [12], give: [{ rope: 1 }] },
};
export const IDS = Object.keys(GEAR);
const int = (v, hi = 1e6) => (Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.floor(v))) : 0);

export const fresh = () => ({ v: BOOK, lights: 0, nights: 0, best: 0, own: {} });
// From whatever was found on the shelf. `locked`: written by a later version
// than this one, so it is left alone and this night is not written down.
export function read(raw) {
  let b = null; try { b = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { /* torn page */ } if (!b || typeof b !== 'object' || Array.isArray(b)) return { book: fresh(), locked: false }; if (b.v > BOOK) return { book: fresh(), locked: true };
  const own = {}; for (const k of IDS) { const n = int(b.own?.[k], GEAR[k].cost.length); if (n) own[k] = n; } return { book: { v: BOOK, lights: int(b.lights), nights: int(b.nights), best: int(b.best, Object.keys(ITEMS).length), own }, locked: false };
}

// One night, in lights. night: { camp: ids, san, road, lines, guards: 0..2 }.
export function count({ camp = [], san = 0, road = false, lines = false, guards = 0 }) {
  const n = camp.length, kinds = new Set(camp.map((k) => ITEMS[k]?.home).filter(Boolean)).size, rows = [];
  if (n) rows.push([`帶回 ${n} 件東西`, n * PAY.thing]); if (kinds) rows.push([`營地有了${['', '一', '兩', '三', '四'][kinds]}樣家的樣子`, kinds * PAY.kind]); if (road) rows.push(['從吐露港一路開過來', PAY.road]); if (lines) rows.push(['走過三道關', PAY.lines]); if (guards) rows.push([guards > 1 ? '兩位守邊界的都打過招呼' : '跟一位守邊界的打過招呼', guards * PAY.guard]);
  const mind = n ? Math.floor(san / PAY.mind) : 0; if (mind) rows.push(['心裡還剩下的', mind * 1]); if (!rows.length) rows.push(['在橋上坐了一晚', 1]);
  return { rows, sum: rows.reduce((s, r) => s + r[1], 0) };
}
export function settle(book, night) { const c = count(night); return { ...c, book: { ...book, lights: book.lights + c.sum, nights: book.nights + 1, best: Math.max(book.best, night.camp?.length ?? 0) } }; }

// '' if it can be had now, or the reason it cannot.
export function why(book, id) { const g = GEAR[id], n = book.own[id] ?? 0; return !g ? '沒有這樣東西' : n >= g.cost.length ? '已經齊了' : book.lights < g.cost[n] ? `還差 ${g.cost[n] - book.lights} 盞` : ''; }
export function buy(book, id) { if (why(book, id)) return book; const n = book.own[id] ?? 0; return { ...book, lights: book.lights - GEAR[id].cost[n], own: { ...book.own, [id]: n + 1 } }; }

// What all of it comes to, for tieFor() in street.js.
export function perks(own = {}) { const p = { tea: 0, wear: 1, hold: 0, rope: 0, knows: false }; for (const k of IDS) { const n = own[k]; if (n) Object.assign(p, GEAR[k].give[Math.min(n, GEAR[k].give.length) - 1]); } return p; }

// For the shell: names, steps and reasons, nothing to work out.
export const stock = (book) => IDS.map((id) => { const g = GEAR[id], n = book.own[id] ?? 0, full = n >= g.cost.length; return { id, name: g.name, n, of: g.cost.length, does: g.does[Math.min(n, g.does.length - 1)], cost: full ? 0 : g.cost[n], why: why(book, id) }; });
export const brief = (book) => ({ nights: book.nights, lights: book.lights, best: book.best, names: IDS.filter((k) => book.own[k]).map((k) => GEAR[k].name) });

// Where it is kept: this browser, and nowhere else. Read again before every
// change, because the same camp may be open in another tab.
export function shelf(store = globalThis.localStorage) {
  const get = () => { try { return store?.getItem(KEY) ?? null; } catch { return null; } };
  return { load: () => read(get()), change(f) { const { book, locked } = read(get()), next = f(book); if (!locked && next !== book) try { store?.setItem(KEY, JSON.stringify(next)); } catch { /* private window: it lasts as long as the page */ } return { book: next, locked }; }, clear() { try { store?.removeItem(KEY); } catch { /* nothing to clear */ } return fresh(); } };
}
