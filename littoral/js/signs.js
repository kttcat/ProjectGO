// Road signs. Distances to real places are true distances along the road.
// The green ones are not: Kai Tak closed in 1998, the Kowloon-Canton line ends
// nowhere near here, and Lek Yuen is a name Sha Tin stopped using.
import { canvasTexture } from './textures.js';

const GREEN = '#005A32', BLUE = '#003366';
const TAIPO = 10400;

export const SIGNS = [
  { s: 430, bg: BLUE, rows: [['大埔', 'Tai Po', TAIPO], ['科學園', 'Science Park', 6650]], route: 9 },
  { s: 1230, bg: GREEN, rows: [['啟德機場', 'Kai Tak Airport', '1998 km']], plane: true, dream: 0.42 },
  { s: 2230, bg: BLUE, rows: [['火炭', 'Fo Tan', 2900], ['大學', 'University', 4250]], route: 9 },
  { s: 3560, bg: GREEN, rows: [['九廣', 'Kowloon–Canton', '0.00 m']], dream: 0.62 },
  { s: 4900, bg: GREEN, rows: [['瀝源', 'Lek Yuen', '-400 m']], dream: 0.6 },
  { s: 6420, bg: GREEN, rows: [['邊界', 'Boundary', '∞']], dream: 0.85 },
  { s: 7760, bg: GREEN, rows: [['沙田', 'Sha Tin', '0 km'], ['沙田', 'Sha Tin', '0 km']], dream: 0.5 },
  { s: 8820, bg: BLUE, rows: [['大埔', 'Tai Po', TAIPO], ['元洲仔', 'Yuen Chau Tsai', TAIPO]], route: 9 },
];
// The one that was cut up. What was picked up on the way hangs at the end.
export const HOME = { s: 10170, bg: GREEN, rows: [['屋企', 'Home', '0.00 m']] };
const dist = (d, s) => {
  if (typeof d === 'string') return d;
  const m = d - s;
  return m > 950 ? `${m > 9500 ? Math.round(m / 1000) : (m / 1000).toFixed(1).replace('.0', '')} km` : `${Math.round(m / 50) * 50} m`;
};
export const signText = (g) => g.rows.map((r) => `${r[0]} ${r[1]} ${dist(r[2], g.s)}`);

const ZH = '"Noto Sans HK", "Noto Sans TC", sans-serif';
export async function loadSignFont() {
  const all = [...SIGNS, HOME].flatMap((g) => g.rows.map((r) => r[0] + r[1])).join('') + '0123456789.-−∞km月台接聽來電沙田站';
  try {
    await Promise.race([document.fonts.load(`700 90px "Noto Sans HK"`, all), new Promise((r) => setTimeout(r, 4000))]);
  } catch { /* the system font stands in */ }
}

export function paint(g, w, h, sign) {
    g.fillStyle = sign.bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#eef2ee'; g.lineWidth = 9;
    g.beginPath(); g.roundRect(18, 18, w - 36, h - 36, 34); g.stroke();
    g.fillStyle = '#f2f5f0'; g.textBaseline = 'middle';
    const one = sign.rows.length === 1, x0 = sign.plane ? 250 : 62;
    sign.rows.forEach((r, i) => {
      const y = one ? h * 0.44 : h * (0.28 + i * 0.44), size = one ? 132 : 94;
      const fit = (font, px, text, max) => { do { g.font = `700 ${px}px ${font}`; px -= 2; } while (g.measureText(text).width > max && px > 20); };
      const right = one ? w - 70 : 680;
      g.textAlign = 'left';
      fit(ZH, size, r[0], right - x0); g.fillText(r[0], x0, y - (one ? 52 : 26));
      fit(ZH, size * 0.52, r[1], right - x0); g.fillText(r[1], x0, y + (one ? 52 : 50));
      g.textAlign = 'right';
      const d = dist(r[2], sign.s).replace('-', '\u2212');
      if (one) { fit(ZH, 104, d, w - 140); g.fillText(d, w - 70, h * 0.79); } else { fit(ZH, 78, d, 270); g.fillText(d, w - 62, y + 10); }
    });
    if (sign.plane) { // generic aircraft, nose up
      g.save(); g.translate(142, h * 0.42); g.scale(1.5, 1.5); g.rotate(0.7); g.beginPath();
      for (const [x, y] of [[0, -62], [8, -46], [8, -16], [60, 20], [60, 32], [8, 16], [6, 44], [24, 58], [24, 66], [0, 59], [-24, 66], [-24, 58], [-6, 44], [-8, 16], [-60, 32], [-60, 20], [-8, -16], [-8, -46]]) g.lineTo(x, y);
      g.closePath(); g.fill(); g.restore();
    }
    if (sign.route) {
      g.fillStyle = '#f5c400'; g.beginPath(); g.roundRect(w - 128, h / 2 - 38, 76, 76, 14); g.fill();
      g.fillStyle = '#111'; g.font = `700 60px ${ZH}`; g.textAlign = 'center'; g.fillText(String(sign.route), w - 90, h / 2 + 5);
    }
    // Weather: streaks under the frame, a few dead patches of sheeting.
    for (let k = 0; k < 70; k++) { g.fillStyle = `rgba(10,14,12,${0.03 + Math.random() * 0.07})`; g.fillRect(Math.random() * w, 20, 1 + Math.random() * 5, 60 + Math.random() * 400); }
}

// Every face on one sheet, painted once at boot: a gantry costs no new
// material and no upload while driving.
const COLS = 2, W = 768, H = 384, ALL = [...SIGNS, HOME], ROWS = Math.ceil(ALL.length / COLS);
export function signSheet() {
  return canvasTexture(W * COLS, H * ROWS, (g) => ALL.forEach((sign, i) => {
    g.save(); g.translate((i % COLS) * W, Math.floor(i / COLS) * H); g.scale(W / 1024, H / 512);
    g.beginPath(); g.rect(0, 0, 1024, 512); g.clip(); paint(g, 1024, 512, sign); g.restore();
  }));
}
// [u0, v0, u1, v1] of a sign on the sheet.
export function signRect(sign) {
  const i = ALL.indexOf(sign), x = i % COLS, y = Math.floor(i / COLS);
  return [x / COLS, 1 - (y + 1) / ROWS, (x + 1) / COLS, 1 - y / ROWS];
}

// The home sign with only the pieces that were caught; the rest is bare metal.
export function homeSign(cols, rows) {
  const full = document.createElement('canvas'), W2 = 768, H2 = 384;
  full.width = W2; full.height = H2;
  const f = full.getContext('2d'); f.scale(W2 / 1024, H2 / 512); paint(f, 1024, 512, HOME);
  const draw = (g, w, h, got) => {
    g.fillStyle = '#4b5150'; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let i = 0; i < cols * rows; i++) {
      const x = i % cols, y = Math.floor(i / cols);
      if (got.has(i)) g.drawImage(full, x * W2 / cols, y * H2 / rows, W2 / cols, H2 / rows, x * cw, y * ch, cw + 0.5, ch + 0.5);
      else { g.strokeStyle = 'rgba(190,205,200,.35)'; g.lineWidth = Math.max(1, w / 400); g.strokeRect(x * cw + 1, y * ch + 1, cw - 2, ch - 2); }
    }
  };
  let ctx;
  const map = canvasTexture(W2, H2, (g, w, h) => { ctx = g; draw(g, w, h, new Set()); });
  return { map, draw, set(got) { draw(ctx, W2, H2, got); map.needsUpdate = true; } };
}
