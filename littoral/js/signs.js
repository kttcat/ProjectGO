// Road signs. Distances to real places are true distances along the road.
// The airport ones are not: it closed in 1998 and was never on this route.
import { canvasTexture } from './textures.js';

const GREEN = '#005A32', BLUE = '#003366';
const TAIPO = 10400;

export const SIGNS = [
  { s: 430, bg: BLUE, rows: [['大埔', 'Tai Po', TAIPO], ['科學園', 'Science Park', 6650]], route: 9 },
  { s: 1230, bg: GREEN, rows: [['啟德機場', 'Kai Tak Airport', '1998 km']], plane: true, dream: 0.42 },
  { s: 2380, bg: BLUE, rows: [['火炭', 'Fo Tan', 2900], ['大學', 'University', 4700]], route: 9 },
  { s: 3560, bg: GREEN, rows: [['啟德機場', 'Kai Tak Airport', '0.00 m']], plane: true, dream: 0.62 },
  { s: 5240, bg: BLUE, rows: [['科學園', 'Science Park', 6650], ['大埔', 'Tai Po', TAIPO]], route: 9 },
  { s: 6420, bg: GREEN, rows: [['啟德機場', 'Kai Tak Airport', '-400 m']], plane: true, dream: 0.72 },
  { s: 7760, bg: GREEN, rows: [['沙田', 'Sha Tin', '0 km'], ['沙田', 'Sha Tin', '0 km']], dream: 0.5 },
  { s: 9180, bg: BLUE, rows: [['大埔', 'Tai Po', TAIPO], ['元洲仔', 'Yuen Chau Tsai', TAIPO]], route: 9 },
];
const dist = (d, s) => {
  if (typeof d === 'string') return d;
  const m = d - s;
  return m > 950 ? `${m > 9500 ? Math.round(m / 1000) : (m / 1000).toFixed(1).replace('.0', '')} km` : `${Math.round(m / 50) * 50} m`;
};
export const signText = (g) => g.rows.map((r) => `${r[0]} ${r[1]} ${dist(r[2], g.s)}`);

const ZH = '"Noto Sans HK", "Noto Sans TC", sans-serif';
export async function loadSignFont() {
  const all = SIGNS.flatMap((g) => g.rows.map((r) => r[0] + r[1])).join('') + '0123456789.-km';
  try {
    await Promise.race([document.fonts.load(`700 90px "Noto Sans HK"`, all), new Promise((r) => setTimeout(r, 4000))]);
  } catch { /* the system font stands in */ }
}

export function drawSign(sign) {
  return canvasTexture(1024, 512, (g, w, h) => {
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
  });
}
