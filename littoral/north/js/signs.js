// Road signs of the northern leg. The blue ones are true: distances along
// this road, measured on the map. The green ones are place names, and what
// is told about them stands where the kilometres should be.
export * from '../../js/signs.js?first'; // for shared files that name other signs
import { paint } from '../../js/signs.js?first';
import { canvasTexture } from '../../js/textures.js';

const GREEN = '#005A32', BLUE = '#003366', FANLING = 8480, SHEUNG_SHUI = 10435, SAN_TIN = 15330, LMC = 16415;

export const SIGNS = [
  { s: 380, bg: BLUE, rows: [['粉嶺', 'Fanling', FANLING], ['落馬洲', 'Lok Ma Chau', LMC]], route: 9 },
  { s: 3300, bg: BLUE, rows: [['粉嶺', 'Fanling', FANLING], ['上水', 'Sheung Shui', SHEUNG_SHUI]], route: 9 },
  { s: 6180, bg: GREEN, rows: [['龍躍頭', 'Lung Yeuk Tau', '有龍']], name: 1 },
  { s: 9160, bg: GREEN, rows: [['打鼓嶺', 'Ta Kwu Ling', '風雨夜']], name: 1 },
  { s: 12050, bg: BLUE, rows: [['新田', 'San Tin', SAN_TIN], ['落馬洲', 'Lok Ma Chau', LMC]], route: 9 },
  { s: 13700, bg: GREEN, rows: [['邊界', 'Boundary', '0 年']], name: 1 },
  { s: 15560, bg: GREEN, rows: [['落馬洲', 'Lok Ma Chau', '請下馬']], name: 1 },
];

export const signText = (g) => g.rows.map((r) => `${r[0]} ${r[1]} ${typeof r[2] === 'string' ? r[2] : `${((r[2] - g.s) / 1000).toFixed(1)} km`}`);

export async function loadSignFont() {
  const all = SIGNS.flatMap((g) => g.rows.map((r) => r[0] + r[1] + (typeof r[2] === 'string' ? r[2] : ''))).join('') + '0123456789.-−km本站已停止服務龍鼓馬';
  try { await Promise.race([document.fonts.load('700 90px "Noto Sans TC"', all), new Promise((r) => setTimeout(r, 4000))]); } catch { /* the system font stands in */ }
}

const COLS = 2, W = 768, H = 384, ROWS = Math.ceil(SIGNS.length / COLS);
export function signSheet() {
  return canvasTexture(W * COLS, H * ROWS, (g) => SIGNS.forEach((sign, i) => {
    g.save(); g.translate((i % COLS) * W, Math.floor(i / COLS) * H); g.scale(W / 1024, H / 512);
    g.beginPath(); g.rect(0, 0, 1024, 512); g.clip(); paint(g, 1024, 512, sign); g.restore();
  }));
}
// [u0, v0, u1, v1] of a sign on the sheet.
export function signRect(sign) {
  const i = SIGNS.indexOf(sign), x = i % COLS, y = Math.floor(i / COLS);
  return [x / COLS, 1 - (y + 1) / ROWS, (x + 1) / COLS, 1 - y / ROWS];
}
