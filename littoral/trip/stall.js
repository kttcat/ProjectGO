// A few boards on the flyover with what the camp keeps: tea, a tide table, a
// thicker raincoat, a step cut from stone, a coil of rope. Each is there from
// the moment it is there. One small mesh each, no lights.
import { Mesher, bar, block, loft } from '../js/geo.js';
import { hash } from '../js/config.js';
import { into, rgb, shade } from '../ebb/js/build.js';
import { DECK } from '../ebb/js/config.js';
import { IDS } from './ledger.js';

const WOOD = rgb(0xa97c52), DARK = rgb(0x6d5140), AT = [-3.55, DECK.top, -108.5, 2.72];
export const SHELF = [AT[0], AT[1] + 1.35, AT[2]];
const SHAPE = {
  stand() { const m = new Mesher(); for (const x of [-1.25, 1.25]) for (const z of [-0.26, 0.26]) bar(m, [x, 0, z], [x, z > 0 ? 0.62 : 1.9, z], 0.07, DARK); for (let i = 0; i < 3; i++) block(m, 0, 0.62, -0.2 + i * 0.2, 2.6, 0.04, 0.18, shade(WOOD, 0.9 + hash(i, 5) * 0.2)); for (let i = 0; i < 2; i++) block(m, 0, 1.28, -0.24 + i * 0.17, 2.6, 0.04, 0.15, shade(WOOD, 0.95)); bar(m, [-1.3, 1.88, -0.26], [1.3, 1.88, -0.26], 0.06, DARK); return m; },
  tea() { const m = new Mesher(), C = rgb(0xd9d4c8), B = rgb(0x4f7f9a); loft(m, [[-0.85, 0.94, 0, 0.02, 0.02], [-0.85, 0.92, 0, 0.05, 0.05], [-0.85, 0.88, 0, 0.1, 0.1], [-0.85, 0.74, 0, 0.16, 0.16], [-0.85, 0.65, 0, 0.14, 0.14], [-0.85, 0.65, 0, 0.01, 0.01]], B, 14, 'y'); bar(m, [-0.71, 0.74, 0.02], [-0.56, 0.87, 0.02], 0.035, B); for (const z of [-0.09, 0.09]) bar(m, [-0.85, 0.9, z], [-0.85, 1.04, z * 0.6], 0.018, DARK); bar(m, [-0.85, 1.04, -0.06], [-0.85, 1.04, 0.06], 0.026, DARK); for (const [x, z] of [[-0.42, 0.1], [-0.3, -0.08]]) loft(m, [[x, 0.74, z, 0.045, 0.045], [x, 0.66, z, 0.035, 0.035], [x, 0.66, z, 0.01, 0.01]], C, 10, 'y'); return m; },
  table() { const m = new Mesher(), P = rgb(0xf3ead6), K = rgb(0x46607a); block(m, 0.55, 1.62, -0.19, 0.86, 0.58, 0.03, rgb(0x7b5a44)); block(m, 0.55, 1.62, -0.165, 0.76, 0.48, 0.02, P); let p = null; for (let i = 0; i <= 14; i++) { const q = [0.22 + i * 0.047, 1.6 + Math.sin(i / 14 * Math.PI * 2 - 1.5) * 0.13, -0.148]; if (p) bar(m, p, q, 0.016, K); p = q; } bar(m, [0.22, 1.46, -0.148], [0.88, 1.46, -0.148], 0.01, rgb(0xb5483c)); return m; },
  coat() { const m = new Mesher(), C = [0.95, 0.66, 0.12]; loft(m, [[-0.62, 1.8, -0.1, 0.03, 0.03], [-0.62, 1.74, -0.1, 0.17, 0.07], [-0.62, 1.5, -0.1, 0.19, 0.08], [-0.62, 1.2, -0.09, 0.24, 0.1], [-0.62, 1.02, -0.09, 0.27, 0.11], [-0.62, 1.02, -0.09, 0.01, 0.01]], C, 14, 'y'); for (const s of [1, -1]) loft(m, [[-0.62 + s * 0.17, 1.72, -0.1, 0.05, 0.05], [-0.62 + s * 0.27, 1.45, -0.08, 0.055, 0.05], [-0.62 + s * 0.29, 1.24, -0.06, 0.05, 0.05], [-0.62 + s * 0.29, 1.24, -0.06, 0.01, 0.01]], shade(C, 0.94), 10, 'y'); return m; },
  sill() { const m = new Mesher(), C = rgb(0xa9a49a); for (let i = 0; i < 3; i++) block(m, 0.62 - i * 0.03, 0.1 + i * 0.17, 0.72 - i * 0.1, 0.95 - i * 0.16, 0.16, 0.5 - i * 0.08, shade(C, 0.9 + i * 0.07)); return m; },
  rope() { const m = new Mesher(), C = rgb(0xd0b080); for (let k = 0; k < 4; k++) { let p = null; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2, r = 0.19 - (k % 2) * 0.03, q = [0.75 + Math.cos(a) * r, 0.68 + k * 0.045, Math.sin(a) * r * 0.95]; if (p) bar(m, p, q, 0.05, shade(C, 0.85 + (i % 2) * 0.2)); p = q; } } bar(m, [0.94, 0.7, 0.05], [1.12, 0.67, 0.22], 0.045, C); return m; },
};

// own(): what the camp has now. The stand is there once there is anything on it.
export function makeStall(add, mat, own) {
  const put = (id) => { const q = new Mesher(), m = SHAPE[id](); m.t.fill(0); into(q, m, AT); const o = add(q, mat); o.visible = false; return o; }, all = Object.fromEntries(['stand', ...IDS].map((id) => [id, put(id)])); let was = null;
  return { all, update() { const now = own(); if (now === was) return; was = now; all.stand.visible = IDS.some((k) => now[k]); for (const k of IDS) all[k].visible = !!now[k]; } };
}
