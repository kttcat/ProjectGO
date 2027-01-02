// Everything that can be read in the world, on one sheet. Written here; no
// emblem, operator or office is copied.
import { canvasTexture } from '../../js/textures.js';
import { SEA } from './config.js';

const W = 2048, H = 1536, SANS = '"Noto Sans HK", "Noto Sans TC", sans-serif', MONO = '"JetBrains Mono", monospace';
// name: [x, y, w, h] in pixels, top left.
const AT = { depart: [0, 0, 1400, 170], closed: [1420, 0, 600, 170], ready: [0, 190, 1400, 150], pass: [1420, 190, 600, 150], flap: [0, 360, 1200, 560], board: [1220, 360, 820, 480], notice: [0, 940, 520, 590], film: [540, 940, 700, 480], gauge: [1260, 860, 130, 660], slip: [1410, 860, 420, 300], exit: [1410, 1180, 600, 150], earth: [1410, 1345, 520, 180], stele: [1850, 860, 190, 310], white: [1950, 1400, 60, 60] };
export const rect = (id) => { const [x, y, w, h] = AT[id], p = 2, u0 = (x + p) / W, u1 = (x + w - p) / W, v1 = 1 - (y + p) / H, v0 = 1 - (y + h - p) / H; return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; };
export const shape = (id) => AT[id][2] / AT[id][3];
export const loadFonts = () => Promise.race([Promise.all([document.fonts.load(`700 40px "Noto Sans HK"`, '離境請準備好要留下的東西暫停服務憑證出入禁止觀望福德正神石敢當'), document.fonts.load('600 30px "JetBrains Mono"', '0123')]), new Promise((ok) => setTimeout(ok, 2500))]).catch(() => 0);

export function makeSigns() {
  return canvasTexture(W, H, (g) => {
    const box = (id, back, draw) => { const [x, y, w, h] = AT[id]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.fillStyle = back; g.fillRect(0, 0, w, h); draw(w, h); g.restore(); };
    const text = (s, x, y, px, fill, { k = 700, font = SANS, align = 'left', gap = 0 } = {}) => { g.font = `${k} ${px}px ${font}`; g.fillStyle = fill; g.textAlign = align; g.textBaseline = 'middle'; g.letterSpacing = `${gap}px`; g.fillText(s, x, y); };
    const wear = (w, h, n, c) => { for (let i = 0; i < n; i++) { g.fillStyle = c; const q = (i * 7919 % 997) / 997, r = (i * 104729 % 991) / 991; g.fillRect(q * w, r * h, 2 + (i % 7) * 3, 1 + (i % 4)); } };
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    box('depart', '#0d3b33', (w) => { text('離境', 46, 90, 112, '#f2f0e4', { gap: 10 }); text('Departures', 330, 92, 86, '#f2f0e4', { k: 500 }); text('→', w - 120, 84, 110, '#f2c14a'); });
    box('closed', '#2a2c2e', (w) => { text('暫停服務', w / 2, 62, 66, '#c9c6bb', { align: 'center' }); text('LANE CLOSED', w / 2, 126, 38, '#c9c6bb', { k: 500, align: 'center' }); });
    box('ready', '#16211f', () => { text('請準備好要留下的東西', 46, 52, 56, '#f0e9c8'); text('Please have your documents ready.', 46, 112, 38, '#f0e9c8', { k: 400 }); });
    box('pass', '#e6e0cc', (w, h) => { g.strokeStyle = '#b1332a'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); text('憑證出入', w / 2, h / 2 + 2, 84, '#b1332a', { align: 'center', gap: 14 }); });
    // A departures board that only has times on it.
    box('flap', '#111314', (w) => {
      text('時間 Time', 40, 46, 34, '#cfcab8', { k: 500 }); text('往 To', 470, 46, 34, '#cfcab8', { k: 500 }); text('狀態 Status', 860, 46, 34, '#cfcab8', { k: 500 });
      [['1997', '落馬洲', '已離開'], ['1987', '海　邊', '登記中'], ['1987', '校　門', '放暑假'], ['－－', '－－－', '準時']].forEach((r, i) => { const y = 84 + i * 116; r.forEach((s, c) => { const x = [40, 470, 860][c], cells = [...s]; cells.forEach((ch, k) => { const cw = c ? 92 : 84, X = x + k * (cw + 6); g.fillStyle = '#1e2123'; g.fillRect(X, y, cw, 100); g.fillStyle = '#26292b'; g.fillRect(X, y, cw, 49); text(ch, X + cw / 2, y + 52, 66, i === 3 ? '#8d8a7c' : '#f4e6a8', { align: 'center', font: c ? SANS : MONO }); g.fillStyle = '#0a0b0b'; g.fillRect(X, y + 48, cw, 4); }); }); }); wear(w, 560, 60, 'rgba(0,0,0,.35)');
    });
    box('board', '#1d3b2f', (w, h) => { // a green board, half wiped
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(214,226,214,${0.02 + (i % 5) * 0.008})`; g.beginPath(); g.ellipse((i * 311) % w, (i * 173) % h, 130, 26, i, 0, 7); g.fill(); }
      const chalk = '#e6ebdf'; text('七月十四日', w - 64, 70, 54, chalk, { k: 500, align: 'right' }); text('星期二', w - 64, 140, 54, chalk, { k: 500, align: 'right' }); text('值日生', w - 64, 232, 44, chalk, { k: 500, align: 'right' }); g.strokeStyle = chalk; g.lineWidth = 4; g.strokeRect(w - 206, 268, 142, 120);
      g.lineWidth = 5; g.globalAlpha = 0.8; for (let k = 0; k < 4; k++) { g.beginPath(); for (let x = 50; x < 480; x += 8) { const y = 300 + k * 34 + Math.sin(x / 26 + k) * 9; if (x === 50) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); } g.beginPath(); g.moveTo(190, 282); g.lineTo(330, 282); g.lineTo(300, 316); g.lineTo(216, 316); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(256, 282); g.lineTo(256, 176); g.lineTo(326, 262); g.stroke(); g.globalAlpha = 1;
    });
    box('notice', '#ded8c4', (w, h) => { g.strokeStyle = '#a5322a'; g.lineWidth = 12; g.strokeRect(20, 20, w - 40, h - 40); ['閒人勿進', '禁止攝影繪圖', '禁止留步觀望'].forEach((s, i) => text(s, w / 2, 130 + i * 158, i ? 66 : 84, i === 2 ? '#a5322a' : '#2a2622', { align: 'center' })); wear(w, h, 190, 'rgba(112,66,38,.4)'); });
    box('film', '#0a1216', (w, h) => { // somebody else's late film: two people and a barrier
      const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#123'); s.addColorStop(0.55, '#3d6f74'); s.addColorStop(1, '#0b1518'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#e8d9a0'; g.beginPath(); g.arc(520, 120, 34, 0, 7); g.fill(); g.fillStyle = '#05090b';
      for (const [x, k] of [[230, 1], [400, 0.94]]) { g.beginPath(); g.arc(x, 190, 34 * k, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 62 * k, 400); g.quadraticCurveTo(x - 66 * k, 232, x, 228); g.quadraticCurveTo(x + 66 * k, 232, x + 62 * k, 400); g.fill(); } g.fillRect(0, 306, w, 12); g.fillRect(0, 372, w, h);
      g.strokeStyle = '#000'; g.lineWidth = 7; g.textAlign = 'center'; for (const [t, y, px] of [['你先過，我還有話沒有說完。', 400, 42], ['You go first. I have nothing to add.', 446, 28]]) { g.font = `700 ${px}px ${SANS}`; g.lineJoin = 'round'; g.strokeText(t, w / 2, y); g.fillStyle = '#fff'; g.fillText(t, w / 2, y); }
    });
    // A water gauge, numbered for what it really measures.
    box('gauge', '#e9e6da', (w, h) => { for (let v = 0; v <= 100; v += 5) { const y = 10 + v / 100 * (h - 20), big = v % 20 === 0; g.fillStyle = '#b1332a'; g.fillRect(0, y - 3, big ? 62 : 34, 6); if (big) text(String(v), w - 10, Math.min(h - 18, Math.max(18, y)), 30, '#22211e', { font: MONO, align: 'right' }); } });
    box('slip', '#efe9d8', (w) => { text('姓名 Name', 34, 56, 36, '#2b2a28'); g.fillStyle = '#2b2a28'; for (const y of [140, 200, 260]) g.fillRect(34, y, w - 68, 3); });
    box('exit', '#123f2c', (w) => text('出口 Exit', w / 2, 78, 76, '#e8f4e4', { align: 'center' }));
    box('earth', '#6e1f18', (w, h) => { g.strokeStyle = '#d3a548'; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24); text('福德正神', w / 2 + 6, h / 2 + 4, 96, '#e6bd5e', { align: 'center', gap: 12 }); });
    box('stele', '#8b867a', (w, h) => { ['石', '敢', '當'].forEach((s, i) => text(s, w / 2, 56 + i * 98, 88, '#8e2a20', { align: 'center' })); wear(w, h, 150, 'rgba(70,66,58,.35)'); });
    box('white', '#fff', () => 0);
  });
}
export const GAUGE = [SEA.line, SEA.calm];
