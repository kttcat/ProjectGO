// 潮間 (Ebb) V0.1, a page of Littoral: tuning table. Metres, seconds, x east, z south.
// A city that is only there while the sea is out. No three.js in here, so the
// rules can be played in Node (tools/test_littoral_ebb.mjs).
import { smooth } from '../../js/config.js';

export const VERSION = '2027-01-02-littoral-ebb-v0.4';

// The ground falls from the hill in the north to the harbour in the south.
// Kept to sines so the water shader can work out its own depth.
export const LAND = {
  at: 4.6, fall: -0.0165,
  waves: [[0.42, 1 / 97, 1 / 210, 1], [0.3, -1 / 61, 1 / 83, 2.2], [0.16, 1 / 31, 1 / 47, 0.4]], // height, per m in x, per m in z, phase
  wall: [335, 339, 5], flats: [345, 430, 3.5], hill: [390, 660, 34],
  edge: [333, 331.5],              // as far as anyone can go
};
export function ground(x, z) {
  let h = LAND.at + LAND.fall * z;
  for (const [a, p, q, o] of LAND.waves) h += a * Math.sin(x * p + z * q + o);
  return h - LAND.wall[2] * smooth(LAND.wall[0], LAND.wall[1], z) - LAND.flats[2] * smooth(LAND.flats[0], LAND.flats[1], Math.abs(x)) + LAND.hill[2] * smooth(LAND.hill[0], LAND.hill[1], -z);
}

// The flyover that stops in mid-air. The camp is on the end of it.
export const DECK = { z0: -196, rise: 52, z1: -92, top: 11.6, half: 5, camp: -125, wide: 7.2, solid: 2.6 };
export const deckHalf = (z) => DECK.half + (DECK.wide - DECK.half) * smooth(DECK.camp - 5, DECK.camp, z);
export const deckTop = (z) => { const g = ground(0, DECK.z0); return g + (DECK.top - g) * smooth(DECK.z0 - 2, DECK.z0 + DECK.rise, z); };
export const onDeck = (x, z, y) => z > DECK.z0 && z < DECK.z1 && Math.abs(x) < deckHalf(z) + 0.2 && y > deckTop(z) - 1.1;
export const floorAt = (x, z, y) => (onDeck(x, z, y) ? deckTop(z) : ground(x, z));

export const TIDE = {
  low: -1.1, mark: 4.4, last: 6.3,   // today's low water, the line on the walls, the night's high water
  time: 450, lag: 1.1,               // s from low water to the line; above 1 = slow to start
  warn: 60,
  wade: 0.45, boots: 0.95,           // m of water the bike will take, without and with the boots
  swept: 0.75,                       // m more than that and the sea carries you home
};

export const BIKE = {
  power: 7.4, top: 24, brake: 12, drag: 0.32, back: 2.4,
  lean: 0.74, leanLag: 0.17, turn: 1.55,   // rad; s; rad/s at walking pace
  rough: 13,                               // m/s that grass and rubble allow
  radius: 0.42, front: 0.66, rear: -0.58, wheel: 0.31, base: 1.3,
};
export const FOOT = { walk: 3.5, radius: 0.3, eye: 1.62, seat: 0.98 };

export const RACK = 2;                       // things the bike can carry. This number is the game.

// What the sea left running. `home` things make the night, `tool` things make
// the day. `at` in the site's own space, front = +z.
export const ITEMS = {
  stove: { site: 'kitchen', name: '爐子', home: 'fire', san: 6, got: '火還開著。', put: '水開了。' },
  lights: { site: 'playground', name: '燈串', home: 'light', san: 5, got: '一串都沒有壞。', put: '斷橋亮得像一條街。' },
  canvas: { site: 'cinema', name: '銀幕布', home: 'roof', san: 5, got: '放的是今天的天空。', put: '風從布的外面過去。' },
  peach: { site: 'market', name: '水蜜桃罐頭', home: 'food', san: 5, got: '保存期限寫著：明天。', put: '桃子是甜的。' },
  blanket: { site: 'living', name: '毛毯', san: 4, got: '還是溫的。', put: '兩個人蓋也夠。' },
  cake: { site: 'party', name: '生日蛋糕', san: 4, got: '蠟燭沒有變短。', put: '沒有人生日，蠟燭還是吹了。' },
  radio: { site: 'classroom', name: '收音機', tool: true, san: 2, got: '它在報潮水的時間。', put: '收音機說，明天也是四點。' },
  boots: { site: 'pool', name: '雨鞋', tool: true, san: 2, got: '深一點的水也過得去了。', put: '雨鞋裡住了一隻小螃蟹。' },
};
export const SAN0 = 55, SIT = 12;           // SAN without a night on the road behind you; what an evening by the fire gives, with everything

// Two doors stand in the street. In at one, out at the other, until the sea
// is over either sill. [x, z, turn]
export const DOORS = [[11.4, -72, 0], [-10.6, 214, 0]];
export const DOOR = { w: 1.5, h: 3.1 };
export const BOOTH = [13.2, 15.5, -2.2];

// The building site west of the avenue: two cranes, and nothing to fetch. They
// are there to be seen from the camp and to ride under. at = [x, z, turn],
// foot = what stands on the ground, in the crane's own space: x0, x1, z0, z1.
export const CRANES = {
  tower_crane: { at: [-22, 84, Math.PI / 2], foot: [-3.2, 3.2, -3.2, 3.2] },   // its hook hangs over the avenue
  crawler_crane: { at: [-22, 65, 1.92], foot: [-2.21, 2.21, -4.42, 3.4] },
};

export const DEBUG = (() => {
  const q = new URLSearchParams(globalThis.location?.search ?? ''), n = (k) => (q.has(k) && Number.isFinite(+q.get(k)) ? +q.get(k) : null);
  return { on: q.has('debug'), still: q.has('still'), auto: q.has('auto'), webgl: q.get('gpu') === 'webgl', tide: n('tide'), end: q.has('end') };
})();
