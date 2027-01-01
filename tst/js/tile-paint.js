// Road paint that says which way the traffic runs: stop lines, lane
// arrows, yellow box junctions and the LOOK RIGHT / LOOK LEFT lettering
// at the kerb. Hong Kong drives on the left, and every mark is read off
// the lanes the moving cars use (tile-traffic.js), so paint and traffic
// can not disagree: arrows point along the lane, a stop line covers its
// own approach only, and the lettering names the side the nearest lane
// comes from. Generic layout by rule, not a survey of the real markings.
import * as THREE from 'three';
import { groundData, rawGround, rawSolid, rawShade, rawDeck, sceneOf } from './tile-ground.js';

const sdf = (x, z) => rawShade(x, z, 0);
const onRoad = (x, z) => sdf(x, z) > 0.25 && !rawSolid(x, z) && rawDeck(x, z) === null;
function at(P, s) { // point and heading at s metres along a lane
  if (P.closed) s = ((s % P.len) + P.len) % P.len; else if (s < 0 || s > P.len - 0.5) return null;
  let lo = 0, hi = P.pts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (P.s[m] <= s) lo = m; else hi = m - 1; }
  const a = P.pts[lo], b = P.pts[P.closed ? (lo + 1) % P.pts.length : Math.min(P.pts.length - 1, lo + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.01) return null;
  const t = (s - P.s[lo]) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
// A flat polygon in lane space: u = to the driver's right, v = ahead.
function poly(out, p, pts) {
  const o = out.pos.length / 3;
  for (const [u, v] of pts) { const x = p[0] - p[3] * u + p[2] * v, z = p[1] + p[2] * u + p[3] * v; out.pos.push(...sceneOf(x, rawGround(x, z) + 0.022, z)); }
  for (let k = 1; k + 1 < pts.length; k++) out.idx.push(o, o + k + 1, o + k);
}
const HEAD = (out, p, x, y, du, dv) => poly(out, p, [[x - dv * 0.42, y + du * 0.42], [x + du * 1.05, y + dv * 1.05], [x + dv * 0.42, y - du * 0.42]]);
function arrow(out, p, turn) { // 4.4 m long; turn -1 left, 0 ahead, 1 right
  poly(out, p, [[-0.085, -2.2], [-0.085, 0.9], [0.085, 0.9], [0.085, -2.2]]);
  if (!turn) { HEAD(out, p, 0, 0.9, 0, 1); return; }
  const a = [[-0.085, 0.9], [turn * 0.55 - 0.02, 1.42], [turn * 0.55 + 0.02, 1.25], [0.085, 0.72]]; poly(out, p, turn > 0 ? a : [[-0.085, 0.72], [-0.57, 1.25], [-0.53, 1.42], [0.085, 0.9]]);
  HEAD(out, p, turn * 0.5, 1.33, turn, 0);
}

export function paintLanes(white, paths) {
  for (const P of paths) for (const st of P.stops) {
    if (st[3] !== 30) continue;
    const a = at(P, st[0] + 0.9); if (!a) continue;
    const L = sdf(a[0], a[1]), left = Math.min(1.75, L - 0.3), right = 1.65; // kerb on the left
    if (onRoad(a[0], a[1])) poly(white, a, [[-left, -0.15], [-left, 0.15], [right, 0.15], [right, -0.15]]);
    for (const back of [7.5, 27]) {
      const p = at(P, st[0] - back), q = at(P, st[0] + 20), r = at(P, st[0] - back - 4); if (!p || !r || p[2] * r[2] + p[3] * r[3] < 0.985) continue; // not in a bend
      if (!onRoad(p[0], p[1]) || P.stops.some((o) => o !== st && Math.abs(o[0] - (st[0] - back)) < 6)) continue;
      const turn = q ? p[2] * q[3] - p[3] * q[2] : 0; arrow(white, p, turn > 0.6 ? 1 : turn < -0.6 ? -1 : 0);
    }
  }
}
// Yellow box: where three or more signal crossings ring one junction.
export function paintBoxes(yellow, strip, inTile) {
  const D = groundData(), C = []; for (let i = 0; i < D.crossings.length; i += 7) { const c = D.crossings.subarray(i, i + 7); if (c[6] === 30) C.push([c[0], c[2], c[3], c[5], (c[0] + c[3]) / 2, (c[2] + c[5]) / 2]); }
  const done = [];
  for (const c of C) {
    const g = C.filter((o) => Math.hypot(o[4] - c[4], o[5] - c[5]) < 34); if (g.length < 3) continue;
    const mx = g.reduce((s, o) => s + o[4], 0) / g.length, mz = g.reduce((s, o) => s + o[5], 0) / g.length;
    if (!inTile(mx, mz) || done.some((d) => Math.hypot(d[0] - mx, d[1] - mz) < 30) || sdf(mx, mz) < 3.5) continue; done.push([mx, mz]);
    const clear = (x, z) => Math.hypot(x - mx, z - mz) < 11 && sdf(x, z) > 1.0 && onRoad(x, z) && g.every((o) => { const ex = o[2] - o[0], ez = o[3] - o[1], l = Math.hypot(ex, ez) || 1, side = (px, pz) => ((px - o[0]) * ez - (pz - o[1]) * ex) / l, s0 = side(mx, mz); return Math.abs(s0) < 3 || side(x, z) * Math.sign(s0) > 3.4; });
    const o = c, ax = Math.atan2(o[3] - o[1], o[2] - o[0]);
    for (const t of [ax + Math.PI / 4, ax - Math.PI / 4]) { const ux = Math.cos(t), uz = Math.sin(t);
      for (let k = -6; k <= 6; k++) { let from = null; for (let s = -12; s <= 12.01; s += 0.4) { const x = mx - uz * k * 1.8 + ux * s, z = mz + ux * k * 1.8 + uz * s, ok = s < 12 && clear(x, z); if (ok && !from) from = [x, z]; else if (!ok && from) { strip(yellow, from[0], from[1], x, z, 0.075); from = null; } } } }
  }
}
// LOOK RIGHT / LOOK LEFT on the carriageway where you step off the kerb.
export function lookSigns(paths, inTile) {
  const D = groundData(), out = { right: [], left: [] };
  for (let i = 0; i < D.crossings.length; i += 7) {
    const c = D.crossings.subarray(i, i + 7), L = Math.hypot(c[3] - c[0], c[5] - c[2]); if (c[6] === 32 || L < 4) continue;
    for (const [x, z, X, Z] of [[c[0], c[2], c[3], c[5]], [c[3], c[5], c[0], c[2]]]) {
      if (!inTile(x, z)) continue; const ux = (X - x) / L, uz = (Z - z) / L;
      let k = 0; while (k < 4 && sdf(x + ux * k, z + uz * k) < 0.25) k += 0.25; const px = x + ux * (k + 0.75), pz = z + uz * (k + 0.75); if (k >= 4 || !onRoad(px, pz)) continue;
      let best = 1e9, side = 0; for (const P of paths) { if (px < P.box[0] - 8 || px > P.box[2] + 8 || pz < P.box[1] - 8 || pz > P.box[3] + 8) continue;
        for (let j = 0; j + 1 < P.pts.length; j++) { const a = P.pts[j], dx = a[0] - px, dz = a[1] - pz, d = Math.hypot(dx, dz); if (d < best && d < 7) { const b = P.pts[j + 1]; best = d; side = (b[0] - a[0]) * uz - (b[1] - a[1]) * ux; } } }
      if (side) (side > 0 ? out.right : out.left).push({ x: px, y: rawGround(px, pz) + 0.03, z: pz, yaw: Math.atan2(-ux, -uz) });
    }
  }
  return out;
}
export function lookDecal(word, en, flip) { // lettering as road paint; reads from the kerb
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#d6d4cb'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '900 128px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; x.fillText(word, flip ? 300 : 212, 82);
  const ax = flip ? 20 : 492, d = flip ? 1 : -1; x.lineWidth = 20; x.strokeStyle = '#d6d4cb'; x.beginPath(); x.moveTo(ax + d * 120, 82); x.lineTo(ax + d * 40, 82); x.stroke(); x.beginPath(); x.moveTo(ax, 82); x.lineTo(ax + d * 62, 42); x.lineTo(ax + d * 62, 122); x.fill();
  x.font = '900 74px Arial,sans-serif'; x.fillText(en, 256, 204);
  x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { const a = Math.sin(i * 91.7) * 43758.5, b = Math.sin(i * 37.3) * 24634.6; x.globalAlpha = 0.5; x.fillRect((a - Math.floor(a)) * 512, (b - Math.floor(b)) * 256, 3, 2); } // worn by tyres
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
