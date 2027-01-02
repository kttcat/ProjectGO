// Street-level frontage for the ten-tile city.
//
// The facade photos hold roughly one texel per 10-20 cm, so the first four
// metres -- the part a walker stands next to -- can only ever be a blur.
// This module reads the real wall planes out of each tile's triangles and
// stands a shop bay in front of them: glass with a room behind it (one
// quad, the room is ray-cast in the shader), pilasters, a fascia sign,
// sometimes a canopy, and projecting signs higher up. Wall position,
// direction and width are the tile's; the shops themselves are generic
// (trade words only, no real names), not survey data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { renderer, isMobile } from './engine.js';
import { rawGround, rawSolid, rawShade, rawDeck, rawOf, sceneOf } from './tile-ground.js';
import { lookUniforms, patchRaw } from './tile-look.js';
import { definePool, fillPool } from './tile-batch.js';
import { inSite } from './tile-site.js';

const H = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
// Landmarks keep their own photographed ground floor (raw-frame boxes).
const KEEP = [[70, 335, 165, 412], [10, 338, 66, 425], [-135, 250, -12, 400], [85, -50, 128, 20], [55, 430, 380, 640], [-150, 430, 60, 700]];

const keepPhoto = (x, z) => KEEP.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
const closed = (x, z) => keepPhoto(x, z) || inSite(x, z, 1.6); // no shop, sign or air-conditioner here

// ---------- wall planes ----------
// Facade style per wall plane: 1 tenement windows, 2 ribbon windows,
// 3 curtain wall. Taller walls lean to the newer types.
const styleOf = (k, d, top) => { const h = H(k * 3.7, Math.round(d / 3)); return top < 14 ? (h < 0.6 ? 1 : 2) : top < 50 ? (h < 0.66 ? 1 : 2) : h < 0.4 ? 2 : 3; };
// Gives every upright triangle its wall's height and style (aWall), read
// by the facade shader in tile-look.js.
function markFacades(root, o0, y0) {
  const tops = new Map(), jobs = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E = new THREE.Vector3(), F = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.index) return;
    const P = o.geometry.attributes.position, I = o.geometry.index, own = new Float32Array(P.count), list = []; jobs.push([o, own, list]);
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2);
      A.fromBufferAttribute(P, a).applyMatrix4(o.matrixWorld); B.fromBufferAttribute(P, b).applyMatrix4(o.matrixWorld); C.fromBufferAttribute(P, c).applyMatrix4(o.matrixWorld);
      const hi = Math.max(A.y, B.y, C.y); if (hi - Math.min(A.y, B.y, C.y) < 1) continue;
      E.subVectors(B, A).cross(F.subVectors(C, A)); const m = Math.hypot(E.x, E.z); if (m < 1 || Math.abs(E.y) > 0.15 * m) continue;
      const cx = (A.x + B.x + C.x) / 3 + o0[0], cz = (A.z + B.z + C.z) / 3 + o0[1], h = hi - y0 - rawGround(cx, cz); if (h < 2.4) continue; const own5 = keepPhoto(cx, cz);
      let nx = E.x / m, nz = E.z / m; if (nz < 0 || (nz === 0 && nx < 0)) { nx = -nx; nz = -nz; }
      const k = Math.round(Math.atan2(nx, nz) * 57.3 / 1.5), d = cx * nx + cz * nz, t = [A, B, C].map((p) => (p.x + o0[0]) * nz - (p.z + o0[1]) * nx), t0 = Math.min(...t), t1 = Math.max(...t), key = k + ':' + Math.round(d / 1.5);
      let q = tops.get(key); if (!q) tops.set(key, q = new Map());
      for (let u = Math.floor(t0 / 10); u <= Math.floor(t1 / 10); u++) { const e = q.get(u); if (!e) q.set(u, [h, t0, t1]); else { e[0] = Math.max(e[0], h); e[1] = Math.min(e[1], t0); e[2] = Math.max(e[2], t1); } }
      list.push([a, b, c, key, Math.floor((t0 + t1) / 20), k, d, own5]);
    }
  });
  for (const [o, own, list] of jobs) {
    for (const [a, b, c, key, u, k, d, own5] of list) { const e = tops.get(key).get(u); if (!e || e[2] - e[1] < (own5 ? 6 : 3.4)) continue; const v = e[0] + 1000 * (own5 ? 5 : e[0] < 7.5 ? 4 : styleOf(k, d, e[0])); // 4: too low for storeys, stone cladding only; 5: landmark, keeps its photo
      own[a] = Math.max(own[a], v); own[b] = Math.max(own[b], v); own[c] = Math.max(own[c], v); }
    o.geometry.setAttribute('aWall', new THREE.BufferAttribute(own, 1));
  }
}
export function extractWalls(root) { // before the tile is chunked
  const planes = new Map(), skins = new Map(), roof = new Set(), low = new Set(), over = [new Set(), new Set()], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), y0 = sceneOf(0, 0, 0)[1], mx = new THREE.Matrix4(), o0 = rawOf(0, 0);
  root.updateMatrixWorld(true);
  markFacades(root, o0, y0);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.index) return;
    const P = o.geometry.attributes.position, I = o.geometry.index; mx.copy(o.matrixWorld);
    for (let i = 0; i < I.count; i += 3) {
      A.fromBufferAttribute(P, I.getX(i)).applyMatrix4(mx); B.fromBufferAttribute(P, I.getX(i + 1)).applyMatrix4(mx); C.fromBufferAttribute(P, I.getX(i + 2)).applyMatrix4(mx);
      const lo = Math.min(A.y, B.y, C.y), hi = Math.max(A.y, B.y, C.y);
      if (hi > y0 + 7) { // what hangs over the street at sign height (6-10 m, 10-14 m), flat or not, on a 1 m grid
        const g = rawGround((A.x + B.x + C.x) / 3 + o0[0], (A.z + B.z + C.z) / 3 + o0[1]) + y0;
        if (hi > g + 6 && lo < g + 14) { const n = Math.min(24, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / 1.1)); for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) { const u = a / n, v = b / n, w = 1 - u - v, h = A.y * u + B.y * v + C.y * w - g; if (h > 6 && h < 14) over[h < 10 ? 0 : 1].add((Math.floor(A.x * u + B.x * v + C.x * w + o0[0]) + 4096) * 8192 + Math.floor(A.z * u + B.z * v + C.z * w + o0[1]) + 4096); } }
      }
      if (hi - lo > 0.5) { // anything upright at street level, whatever its height: shutters, panels, window boxes
        const ex = B.x - A.x, ez = B.z - A.z, fx = C.x - A.x, fz = C.z - A.z, ny0 = Math.abs(ez * fx - ex * fz), nx0 = (B.y - A.y) * fz - ez * (C.y - A.y), nz0 = ex * (C.y - A.y) - (B.y - A.y) * fx, m = Math.hypot(nx0, nz0);
        if (m > 0.8 && ny0 < 0.15 * m && lo < rawGround((A.x + B.x + C.x) / 3 + o0[0], (A.z + B.z + C.z) / 3 + o0[1]) + y0 + 3.6) {
          let nx = nx0 / m, nz = nz0 / m; if (nz < 0 || (nz === 0 && nx < 0)) { nx = -nx; nz = -nz; }
          const k = Math.round(Math.atan2(nx, nz) * 57.3 / 1.5), t = [A, B, C].map((p) => (p.x + o0[0]) * nz - (p.z + o0[1]) * nx); if (!skins.has(k)) skins.set(k, []);
          skins.get(k).push([(A.x + o0[0]) * nx + (A.z + o0[1]) * nz, Math.min(...t), Math.max(...t)]);
        }
      }
      if (hi - lo < 2.6) { // ceilings and roofs: which side of a wall is indoors
        const x0 = Math.min(A.x, B.x, C.x), x1 = Math.max(A.x, B.x, C.x), z0 = Math.min(A.z, B.z, C.z), z1 = Math.max(A.z, B.z, C.z), det = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
        const up = lo - y0 - rawGround((A.x + B.x + C.x) / 3 + o0[0], (A.z + B.z + C.z) / 3 + o0[1]), high = up >= 5; if (Math.abs(det) < 1.5 || up < 2.7) continue;
        for (let zz = Math.ceil((z0 + o0[1]) / 2) * 2; zz - o0[1] <= z1; zz += 2) for (let xx = Math.ceil((x0 + o0[0]) / 2) * 2; xx - o0[0] <= x1; xx += 2) {
          const px = xx - o0[0] - C.x, pz = zz - o0[1] - C.z, u = ((B.z - C.z) * px + (C.x - B.x) * pz) / det, v = ((C.z - A.z) * px + (A.x - C.x) * pz) / det;
          if (u >= 0 && v >= 0 && u + v <= 1) (high ? roof : low).add((xx / 2 + 4096) * 8192 + zz / 2 + 4096);
        }
        continue;
      }
      const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
      let nx = uy * vz - uz * vy, nz = ux * vy - uy * vx; const ny = uz * vx - ux * vz;
      const l = Math.hypot(nx, ny, nz); if (l < 1.2 || Math.abs(ny) > 0.12 * l) continue;
      const m = Math.hypot(nx, nz); nx /= m; nz /= m; if (nz < 0 || (nz === 0 && nx < 0)) { nx = -nx; nz = -nz; }
      const g = rawGround((A.x + B.x + C.x) / 3 + o0[0], (A.z + B.z + C.z) / 3 + o0[1]) + y0;
      if (lo > g + 1.1 || hi < g + 3.3) continue;
      const ax = A.x + o0[0], az = A.z + o0[1], d = ax * nx + az * nz, t = [A, B, C].map((p) => (p.x + o0[0]) * nz - (p.z + o0[1]) * nx);
      const k = Math.round(Math.atan2(nx, nz) * 57.3 / 1.5) + ':' + Math.round(d * 2.5); let q = planes.get(k); if (!q) planes.set(k, q = { nx, nz, d0: d, d1: d, iv: [] });
      q.d0 = Math.min(q.d0, d); q.d1 = Math.max(q.d1, d); q.iv.push([Math.min(...t), Math.max(...t), hi - g]);
    }
  });
  const out = [];
  for (const q of planes.values()) {
    q.iv.sort((a, b) => a[0] - b[0]); let c = null;
    for (const v of q.iv) { if (c && v[0] < c.a1 + 0.5) { c.a1 = Math.max(c.a1, v[1]); c.top = Math.max(c.top, v[2]); } else out.push(c = { nx: q.nx, nz: q.nz, d0: q.d0, d1: q.d1, a0: v[0], a1: v[1], top: v[2] }); }
  }
  // Outermost skin within a metre of the plane over [t0, t1].
  const front = (w, q, t0, t1) => {
    const k = Math.round(Math.atan2(w.nx, w.nz) * 57.3 / 1.5), d = q > 0 ? w.d1 : w.d0; let best = 0;
    for (let e = -1; e <= 1; e++) for (const s of skins.get(k + e) || []) { const o = (s[0] - d) * q; if (o > best && o < 1 && Math.min(t1, s[2]) - Math.max(t0, s[1]) > 0.3) best = o; }
    return d + best * q;
  };
  const cellOf = (x, z) => (Math.round(x / 2) + 4096) * 8192 + Math.round(z / 2) + 4096;
  return { front, walls: out.filter((w) => w.a1 - w.a0 > 2.4), indoors: (x, z) => roof.has(cellOf(x, z)), covered: (x, z) => low.has(cellOf(x, z)) || roof.has(cellOf(x, z)), above: (x, z, k = 0) => over[k].has((Math.floor(x) + 4096) * 8192 + Math.floor(z) + 4096) };
}
// Where a walker can get to from the carriageway, on a 1 m grid. The tile
// shells are hollow, so this is what tells the street side of a wall from
// its back: rooms, light wells and sealed yards are never reached (walls
// are grown by 0.8 m, so a walker does not squeeze in through a doorway).
function streetSide(rect) {
  const M = 24, x0 = rect[0] - M, z0 = rect[1] - M, W = rect[2] - rect[0] + 2 * M, Hh = rect[3] - rect[1] + 2 * M, state = new Uint8Array(W * Hh); // 0 new, 1 wall or water, 2 seen, 3 street
  const free = (i) => { if (state[i]) return state[i] !== 1; const x = x0 + (i % W) + 0.5, z = z0 + Math.floor(i / W) + 0.5; if (rawSolid(x, z) || rawSolid(x + 0.8, z) || rawSolid(x - 0.8, z) || rawSolid(x, z + 0.8) || rawSolid(x, z - 0.8) || rawShade(x, z, 3) > -0.5) { state[i] = 1; return false; } return true; };
  const q = new Int32Array(W * Hh);
  for (let j = 2; j < Hh; j += 5) for (let i = 2; i < W; i += 5) {
    const s = j * W + i; if (state[s] || rawShade(x0 + i + 0.5, z0 + j + 0.5, 0) < 2 || !free(s)) continue;
    let n = 0, h = 0, road = 0; q[n++] = s; state[s] = 2;
    while (h < n) { const c = q[h++], cx = c % W; if ((h & 7) === 0 && rawShade(x0 + cx + 0.5, z0 + Math.floor(c / W) + 0.5, 0) > 0.5) road++;
      for (const d of [cx > 0 ? c - 1 : -1, cx < W - 1 ? c + 1 : -1, c - W, c + W]) if (d >= 0 && d < state.length && !state[d] && free(d)) { state[d] = 2; q[n++] = d; } }
    if (road * 8 > 500) for (let k = 0; k < n; k++) state[q[k]] = 3;
  }
  return (x, z) => { const i = Math.floor(x - x0), j = Math.floor(z - z0); return i >= 0 && j >= 0 && i < W && j < Hh && state[j * W + i] === 3; };
}

// ---------- generated artwork ----------
const ctx2d = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const finish = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(isMobile ? 2 : 8, renderer.capabilities.getMaxAnisotropy()); return t; };
const FONT = '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif', SERIF = '"Noto Serif TC","Noto Serif CJK TC","Songti TC","PMingLiU",serif';
const SIGNS = [
  ['藥房', 'PHARMACY', '#f3f2ea', '#0b6b3f', 1], ['金行', 'GOLD & JEWELLERY', '#7a0f14', '#f0cf7e', 0], ['茶餐廳', 'CAFE', '#b3261c', '#fff4dc', 1], ['眼鏡', 'OPTICAL', '#f5f5f2', '#1b3f7a', 1],
  ['時裝', 'FASHION', '#16171a', '#f1efe9', 1], ['化粧品', 'COSMETICS', '#f7e9ec', '#b0345a', 1], ['鐘錶', 'WATCHES', '#14231d', '#d9be7c', 0], ['粥麵', 'NOODLES & CONGEE', '#e9b32a', '#7a1410', 0],
  ['找換店', 'MONEY EXCHANGE', '#123a78', '#ffe14a', 1], ['海味', 'DRIED SEAFOOD', '#5e1713', '#f2d793', 0], ['餅店', 'BAKERY', '#efe1c3', '#6b3a17', 1], ['書局', 'BOOKS', '#2d4a3c', '#f3ead2', 0],
  ['電器', 'ELECTRONICS', '#e8e9ea', '#c0201b', 1], ['鞋', 'FOOTWEAR', '#3a3632', '#f6f1e6', 1], ['手信', 'SOUVENIRS', '#d5542a', '#fff6e2', 1], ['涼茶', 'HERBAL TEA', '#3f2a17', '#e8c877', 0],
  ['便利店', 'CONVENIENCE', '#f6f6f4', '#d0301f', 1], ['甜品', 'DESSERTS', '#e9f0e4', '#3f7f4a', 1], ['銀行', 'BANK', '#102b4e', '#f4f4f0', 1], ['手袋', 'HANDBAGS', '#efece5', '#1b1b1b', 1],
  ['燒味', 'ROAST MEAT', '#8f1a12', '#ffd95e', 0], ['按摩', 'FOOT MASSAGE', '#37264f', '#f4e3b2', 1], ['旅行社', 'TRAVEL', '#0e6f8a', '#ffffff', 1], ['超級市場', 'SUPERMARKET', '#1f7a3a', '#fff7cf', 1]];
function signTexture() { // 2 x 12 fascia boards
  const [c, x] = ctx2d(1024, 1020);
  SIGNS.forEach(([zh, en, bg, fg, sans], i) => {
    const X = (i % 2) * 512, Y = Math.floor(i / 2) * 85; x.save(); x.beginPath(); x.rect(X, Y, 512, 85); x.clip();
    const g = x.createLinearGradient(0, Y, 0, Y + 85); g.addColorStop(0, bg); g.addColorStop(1, bg); x.fillStyle = g; x.fillRect(X, Y, 512, 85);
    x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(X, Y, 512, 9); x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(X, Y + 76, 512, 9);
    x.fillStyle = fg; x.textBaseline = 'middle'; const left = i % 3 === 0, fam = sans ? FONT : SERIF;
    x.font = `900 52px ${fam}`; const wz = x.measureText(zh).width + (zh.length - 1) * 10; x.font = `700 22px ${FONT}`; const we = x.measureText(en).width;
    let p = X + (left ? 34 : 256 - (wz + 22 + we) / 2); x.font = `900 52px ${fam}`;
    for (const ch of zh) { x.fillText(ch, p, Y + 44); p += x.measureText(ch).width + 10; }
    x.font = `700 22px ${FONT}`; x.fillText(en, p + 12, Y + 47); x.restore();
  });
  return finish(c);
}
function bladeTexture() { // 8 x 1 projecting signs
  const [c, x] = ctx2d(1024, 512), L = [['藥房', '#0c7a45', '#fff'], ['押', '#a8120f', '#ffe9a0'], ['酒店', '#14233f', '#f3d98d'], ['金行', '#c79a2b', '#5b0c0c'], ['茶餐廳', '#f2efe6', '#b3211a'], ['眼鏡', '#1a5b9c', '#fff'], ['桑拿', '#5c1740', '#ffd9ec'], ['找換', '#f4cf1d', '#133a86']];
  L.forEach(([t, bg, fg], i) => {
    const X = i * 128; x.fillStyle = bg; x.fillRect(X, 0, 128, 512); x.strokeStyle = fg; x.lineWidth = 5; x.strokeRect(X + 9, 10, 110, 492);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; const n = t.length, s = Math.min(96, 440 / n); x.font = `900 ${s}px ${i % 2 ? SERIF : FONT}`;
    [...t].forEach((ch, k) => x.fillText(ch, X + 64, 256 + (k - (n - 1) / 2) * (440 / Math.max(n, 2)) * 0.98));
  });
  return finish(c);
}
function roomTexture() { // 4 x 2 back walls, 256 x 128 each: racks, shelves, counters
  const [c, x] = ctx2d(1024, 512), R = (i, k) => H(i * 3.1 + 7, k * 1.7 + 2);
  const pal = [['#e9e4da', '#2c2f36', '#8a8f98', '#b9a888'], ['#fbf6f1', '#d98aa0', '#f0c9cf', '#a9bfc4'], ['#dfe4ea', '#20242b', '#3a6fb0', '#cfd5dc'], ['#efe8d6', '#3f7f4a', '#c4552f', '#e2c04a'], ['#2a2420', '#d8b768', '#f4e6bf', '#8a6a3a'], ['#f0dfc0', '#8c3b1f', '#c98a4a', '#5a3320'], ['#f5f6f4', '#d23b2c', '#2f7fc0', '#f0c63a'], ['#e8e3dc', '#6a4a36', '#1f2226', '#b5894f']];
  for (let i = 0; i < 8; i++) {
    const X = (i % 4) * 256, Y = Math.floor(i / 4) * 256, P = pal[i]; x.save(); x.beginPath(); x.rect(X, Y, 256, 256); x.clip();
    x.fillStyle = P[0]; x.fillRect(X, Y, 256, 256);
    const gr = x.createLinearGradient(0, Y, 0, Y + 256); gr.addColorStop(0, 'rgba(255,250,235,.55)'); gr.addColorStop(1, 'rgba(60,45,30,.25)'); x.fillStyle = gr; x.fillRect(X, Y, 256, 256);
    if (i === 0 || i === 7) { // clothes on rails
      for (const ry of [70, 160]) { x.fillStyle = '#55504a'; x.fillRect(X + 14, Y + ry, 228, 3); for (let k = 0; k < 34; k++) { const w = 6 + 4 * R(i, k + ry), h = 52 + 18 * R(i, k * 2 + ry); x.fillStyle = [P[1], P[2], P[3], '#d9d4cb', '#7b3b38'][Math.floor(R(k, ry) * 5)]; x.fillRect(X + 18 + k * 6.5, Y + ry + 4, w, h); } }
    } else if (i === 5) { // tables and a service counter
      x.fillStyle = P[1]; x.fillRect(X, Y + 150, 256, 106); x.fillStyle = P[3]; x.fillRect(X + 20, Y + 130, 216, 24); for (let k = 0; k < 7; k++) { x.fillStyle = '#ffe2a0'; x.beginPath(); x.arc(X + 24 + k * 35, Y + 48, 8, 0, 7); x.fill(); x.fillStyle = P[2]; x.fillRect(X + 16 + k * 35, Y + 70 + 10 * R(i, k), 22, 34); }
    } else { // stocked shelves
      for (let s = 0; s < 6; s++) { const sy = Y + 26 + s * 37; let p = X + 10; while (p < X + 240) { const w = 5 + 13 * R(p, s + i), h = 12 + 18 * R(s * 9 + i, p); x.fillStyle = [P[1], P[2], P[3], '#f4f1ea', '#77706a'][Math.floor(R(p * 2, s * 3 + i) * 5)]; x.fillRect(p, sy + 32 - h, w, h); p += w + 1.5; } x.fillStyle = 'rgba(40,32,26,.75)'; x.fillRect(X + 6, sy + 32, 244, 3.5); x.fillStyle = 'rgba(255,244,214,.35)'; x.fillRect(X + 6, sy - 1, 244, 3); }
    }
    x.restore();
  }
  return finish(c);
}
function displayTexture() { // 4 window displays with alpha: what stands right behind the glass
  const [c, x] = ctx2d(1024, 256), skin = '#cfc7bb';
  const man = (X, b, col, col2, s = 1) => { x.fillStyle = skin; x.beginPath(); x.ellipse(X, b - 196 * s, 9 * s, 12 * s, 0, 0, 7); x.fill(); x.fillRect(X - 3, b - 188 * s, 6, 10); x.fillStyle = col; x.beginPath(); x.moveTo(X - 24 * s, b - 176 * s); x.quadraticCurveTo(X, b - 186 * s, X + 24 * s, b - 176 * s); x.lineTo(X + 17 * s, b - 100 * s); x.lineTo(X - 17 * s, b - 100 * s); x.fill(); x.fillRect(X - 29 * s, b - 172 * s, 9 * s, 68 * s); x.fillRect(X + 20 * s, b - 172 * s, 9 * s, 68 * s); x.fillStyle = col2; x.fillRect(X - 16 * s, b - 102 * s, 14 * s, 92 * s); x.fillRect(X + 2 * s, b - 102 * s, 14 * s, 92 * s); };
  man(50, 250, '#2e3440', '#b7a88c'); man(110, 250, '#8d2f34', '#22252b', 0.97); man(206, 250, '#d8d2c4', '#39414f');
  for (let k = 0; k < 9; k++) { x.fillStyle = ['#efe9dd', '#c9a25a', '#7d2b2b', '#2f3b4c'][k % 4]; x.fillRect(262 + k * 27, 190 - 30 * H(k, 3), 20, 30 + 30 * H(k, 3)); } x.fillStyle = '#4b3b2e'; x.fillRect(258, 220, 244, 36);
  x.fillStyle = '#e9e5dc'; x.fillRect(520, 60, 90, 150); x.fillStyle = '#c23a2c'; x.fillRect(528, 70, 74, 62); x.fillStyle = '#30343b'; x.fillRect(528, 142, 74, 8); x.fillRect(528, 158, 52, 8); man(700, 250, '#58684e', '#2a2622');
  for (let r = 0; r < 3; r++) for (let k = 0; k < 12; k++) { x.fillStyle = `hsl(${20 + 320 * H(k, r)},${30 + 40 * H(r, k)}%,${45 + 25 * H(k, 9)}%)`; x.fillRect(776 + k * 20, 150 + r * 36 - 10 * H(k, r + 4), 15, 26); } x.fillStyle = '#6c5a45'; for (let r = 0; r < 3; r++) x.fillRect(770, 176 + r * 36, 250, 5);
  return finish(c);
}

// ---------- shop bay ----------
let shop = null;
const U = { uSign: { value: null }, uBlade: { value: null }, uRoom: { value: null }, uShow: { value: null } };
function shopAssets() {
  if (shop) return shop;
  U.uSign.value = signTexture(); U.uBlade.value = bladeTexture(); U.uRoom.value = roomTexture(); U.uShow.value = displayTexture();
  const part = (g, k) => { g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
  // A box with only the faces somebody can see: f front, l/r sides, t top, b underside.
  const box = (x0, x1, y0, y1, z0, z1, k, faces = 'flrtb') => { const X = x1 - x0, Y = y1 - y0, Z = z1 - z0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, l = [];
    for (const f of faces) l.push(f === 'f' ? new THREE.PlaneGeometry(X, Y).translate(cx, cy, z1) : f === 'k' ? new THREE.PlaneGeometry(X, Y).rotateY(Math.PI).translate(cx, cy, z0) : f === 'l' ? new THREE.PlaneGeometry(Z, Y).rotateY(-Math.PI / 2).translate(x0, cy, cz) : f === 'r' ? new THREE.PlaneGeometry(Z, Y).rotateY(Math.PI / 2).translate(x1, cy, cz) : f === 't' ? new THREE.PlaneGeometry(X, Z).rotateX(-Math.PI / 2).translate(cx, y1, cz) : new THREE.PlaneGeometry(X, Z).rotateX(Math.PI / 2).translate(cx, y0, cz));
    return part(mergeGeometries(l), k); };
  const glass = part(new THREE.PlaneGeometry(1, 3.5).translate(0, 1.2, 0.10), 0), G = {};
  G.bay = mergeGeometries([glass, box(-0.5, -0.462, -0.5, 3.96, -0.1, 0.34, 1, 'flr'), box(0.462, 0.5, -0.5, 3.96, -0.1, 0.34, 1, 'flr'), box(-0.462, 0.462, 2.92, 3.84, -0.1, 0.44, 2, 'ftb'), box(-0.5, 0.5, 3.94, 4.06, -0.1, 1.45, 3)]);
  G.bayLite = mergeGeometries([glass, box(-0.5, -0.462, -0.5, 3.96, -0.1, 0.34, 1, 'f'), box(0.462, 0.5, -0.5, 3.96, -0.1, 0.34, 1, 'f'), box(-0.462, 0.462, 2.92, 3.84, -0.1, 0.44, 2, 'fb')]);
  G.blade = mergeGeometries([box(-0.11, 0.11, 0, 3.3, 0.35, 1.35, 4, 'flrb'), box(-0.03, 0.03, 0.25, 0.33, 0, 0.4, 1, 'lr'), box(-0.03, 0.03, 2.9, 2.98, 0, 0.4, 1, 'lr')]);
  G.bladeLite = box(-0.11, 0.11, 0, 3.3, 0.35, 1.35, 4, 'flr');
  // Signboard reaching out over the road on a steel frame, and the big
  // first-floor board that restaurants put above their neighbours' shops.
  G.reach = mergeGeometries([box(-0.12, 0.12, 0, 1.15, 0.55, 3.15, 5, 'flrb'), box(-0.035, 0.035, 1.15, 1.22, -0.05, 3.15, 1, 'lr'), box(-0.035, 0.035, -0.07, 0, -0.05, 3.15, 1, 'lrb'), box(-0.03, 0.03, 0, 1.2, 0.48, 0.55, 1, 'lr')]);
  G.reachLite = box(-0.12, 0.12, 0, 1.15, 0.55, 3.15, 5, 'flr');
  G.board = box(-0.5, 0.5, 0, 1, 0.05, 0.30, 6);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0 });
  patchRaw(mat, 'shop', U, {
    vhead: `attribute float aPart, iSeed; flat varying float vPart, vSeed, vW; varying vec3 vL, vD, vLN; varying vec2 vQ;`,
    vbegin: `#include <begin_vertex>
      vPart = aPart; vSeed = iSeed; vQ = uv; vLN = normal; vW = length(instanceMatrix[0].xyz); float sY = length(instanceMatrix[1].xyz);
      if (aPart > 2.5 && aPart < 3.5 && (fract(iSeed * 7.13) > 0.42 || iSeed >= 1.0)) transformed.z = min(transformed.z, 0.38); // most bays have no canopy
      vL = vec3((transformed.x + 0.5) * vW, transformed.y * sY, transformed.z);
      vec3 wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz, rel = wp - cameraPosition;
      vD = vec3(dot(rel, instanceMatrix[0].xyz) / vW, rel.y, dot(rel, instanceMatrix[2].xyz));`,
    fhead: `uniform sampler2D uSign, uBlade, uRoom, uShow; flat varying float vPart, vSeed, vW; varying vec3 vL, vD, vLN; varying vec2 vQ;
      vec3 shGlow; float shGlass;
      #define HOARD (vSeed >= 1.0)
      vec3 shHoard(float gy){ float h = fract(sin(floor(vSeed * 3.0) * 7.7 + 1.0) * 91.3); vec3 p = h < 0.5 ? vec3(0.055, 0.165, 0.105) : vec3(0.44, 0.45, 0.43); vec2 q = vL.xy; float ridge = abs(fract(q.x * 4.0) - 0.5); p *= (0.80 + 0.36 * smoothstep(0.12, 0.30, ridge)) * (0.84 + 0.3 * gy); p *= mix(0.55, 1.0, smoothstep(0.0, 0.5, q.y));
        p = mix(p, vec3(0.50, 0.50, 0.48), step(abs(q.y - 3.0), 0.05) + step(q.y, 0.16)); vec2 n = vec2(mod(q.x, 5.4) - 2.7, q.y - 1.75); // notices, a tender board
        p = mix(p, vec3(0.70, 0.70, 0.67), step(abs(n.x), 0.62) * step(abs(n.y), 0.45)); p = mix(p, vec3(0.10, 0.22, 0.45), step(abs(n.x), 0.56) * step(abs(n.y - 0.30), 0.07)); p = mix(p, vec3(0.16), step(abs(n.x), 0.5) * step(0.45, fract(n.y * 9.0)) * step(abs(n.y + 0.10), 0.26) * step(fract(n.x * 3.1 + floor(n.y * 9.0) * 0.37), 0.72)); return p; }
      float sh1(float k){ return fract(sin(vSeed * 91.7 + k * 47.3) * 43758.5); }
      vec3 shRoom(vec3 p, vec3 d){ // a 4.6 m deep room behind the pane
        const float DP = 4.6, HT = 3.0;
        float tz = DP / max(-d.z, 1e-3), tx = (d.x > 0.0 ? vW - p.x : -p.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), ty = (d.y > 0.0 ? HT - p.y : -p.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y);
        float t = min(tz, min(tx, ty)); vec3 q = p + d * t; float dep = clamp(-q.z / DP, 0.0, 1.0), id = floor(sh1(2.0) * 8.0);
        vec2 cell = vec2(mod(id, 4.0), 1.0 - floor(id / 4.0)); vec3 c;
        vec2 lu = tz <= min(tx, ty) ? vec2(q.x / vW, q.y / HT) : vec2(dep, q.y / HT);
        vec2 ru = (cell + clamp(lu, 0.01, 0.99)) * vec2(0.25, 0.5);
        if (ty < min(tx, tz)) c = d.y > 0.0 ? mix(vec3(0.72), vec3(2.4, 2.25, 1.95), step(0.72, fract(q.x * 0.8)) * step(0.6, fract(-q.z * 0.9))) : vec3(0.30, 0.26, 0.21) * (0.9 + 0.15 * step(0.5, fract(q.x * 1.6)));
        else c = textureLod(uRoom, ru, clamp(log2(length(vD) * 0.10), 0.0, 5.0)).rgb * (tz <= min(tx, ty) ? 1.0 : 0.72);
        c *= mix(1.0, 0.62, dep);
        float ts = 0.55 / max(-d.z, 1e-3); vec3 s = p + d * ts; // the display right behind the glass
        if (ts < t && s.x > 0.0 && s.x < vW) { vec2 su = vec2(fract(s.x / max(2.6, vW * 0.5)), s.y / 2.45); if (su.y < 1.0 && su.y > 0.0) { vec4 w = textureLod(uShow, vec2((floor(sh1(5.0) * 4.0) + clamp(su.x, 0.01, 0.99)) * 0.25, su.y), clamp(log2(length(vD) * 0.10), 0.0, 5.0)); c = mix(c, w.rgb * 0.85, w.a); } }
        return c; }`,
    color: `
      shGlow = vec3(0.0); shGlass = 0.0; float kind = sh1(1.0), nt = uNight; vec3 warm = mix(vec3(1.0, 0.86, 0.66), vec3(0.94, 0.97, 1.0), step(0.55, sh1(8.0)));
      vec3 stone = mix(vec3(0.30, 0.29, 0.28), mix(vec3(0.52, 0.49, 0.44), vec3(0.12, 0.12, 0.13), step(0.5, sh1(3.0))), step(0.33, sh1(4.0)));
      vec4 gn = texture2D(uNoise, vL.xy * 0.7);
      if (HOARD) diffuseColor.rgb = shHoard(gn.g);
      else if (vPart < 0.5) {
        float ex = min(vL.x, vW - vL.x), y = vL.y;
        if (kind < 0.10) { float r = fract(y * 9.0); diffuseColor.rgb = vec3(0.36, 0.37, 0.38) * (0.62 + 0.5 * smoothstep(0.0, 0.5, r) * smoothstep(1.0, 0.6, r)) * (0.85 + 0.3 * gn.g); } // roller shutter
        else if (kind > 0.90) { // backlit advertising panels
          vec2 a = vec2(fract(vL.x / 1.8), (y - 0.55) / 2.15), af = abs(a - 0.5); float pi = floor(vL.x / 1.8), in1 = step(af.x, 0.46) * step(af.y, 0.5), hh = fract(sin(pi * 12.9 + vSeed * 71.0) * 4375.5);
          vec3 A = mix(vec3(0.80, 0.16, 0.14), mix(vec3(0.10, 0.30, 0.56), vec3(0.92, 0.84, 0.70), step(0.66, hh)), step(0.33, hh)), ad = mix(A, A * 0.35 + 0.25, a.y) ; vec4 fig = textureLod(uShow, vec2((floor(hh * 4.0) + clamp((a.x - 0.5) * 0.62 + 0.5, 0.02, 0.98)) * 0.25, clamp(a.y * 1.02, 0.01, 0.99)), clamp(log2(length(vD) * 0.10), 0.0, 5.0));
          ad = mix(ad, fig.rgb, fig.a); ad = mix(ad, vec3(0.95), step(abs(a.y - 0.10), 0.022) * step(af.x, 0.30) + step(abs(a.y - 0.17), 0.012) * step(af.x, 0.22));
          diffuseColor.rgb = mix(stone * (0.85 + 0.25 * gn.r), ad * 0.5, in1); shGlow = ad * in1 * mix(0.38, 1.1, nt); }
        else if (kind < 0.17) { float dr = step(abs(vL.x - vW * 0.5), 1.0) * step(y, 2.5); diffuseColor.rgb = mix(stone * (0.85 + 0.25 * gn.r), vec3(0.05), dr * step(0.16, fract(vL.x * 7.0))); shGlow = vec3(1.0, 0.8, 0.5) * 0.10 * dr; } // stair entrance with a gate
        else {
          float door = step(abs(vL.x - vW * mix(0.3, 0.7, step(0.5, sh1(6.0)))), 0.85), sill = mix(0.08, 0.42, step(0.5, sh1(7.0))) * (1.0 - door);
          float mull = max(smoothstep(0.045, 0.03, abs(fract(vL.x / 1.75) - 0.5) * 1.75), smoothstep(0.05, 0.035, abs(y - 2.42))) * (1.0 - door * step(y, 2.38));
          float frame = max(max(mull, step(y, sill)), step(ex, 0.20));
          vec3 rm = shRoom(vec3(vL.x, y, 0.0), normalize(vD)) * warm;
          float poster = step(0.72, sh1(9.0)) * (1.0 - door) * step(abs(vL.x - vW * 0.84), 0.55) * step(abs(y - 1.5), 0.75);
          shGlow = rm * mix(0.62, 1.15, nt) * (1.0 - frame) * (1.0 - poster);
          diffuseColor.rgb = mix(vec3(0.012), mix(vec3(0.10, 0.10, 0.11), stone, step(y, sill)), frame);
          if (poster > 0.5) diffuseColor.rgb = mix(vec3(0.62, 0.20, 0.15), vec3(0.75, 0.70, 0.60), step(0.5, fract(y * 1.4 + sh1(11.0))));
          shGlass = (1.0 - frame) * (1.0 - poster) * (1.0 - 0.8 * door);
        }
      } else if (vPart < 1.5) diffuseColor.rgb = stone * (0.85 + 0.3 * gn.r);
      else if (vPart < 2.5) {
        float id = floor(sh1(12.0) * 24.0); vec2 cell = vec2(mod(id, 2.0), 11.0 - floor(id * 0.5));
        vec3 s = texture2D(uSign, (cell + (vLN.z > 0.5 ? vQ : vec2(0.01, 0.5))) * vec2(0.5, 1.0 / 12.0)).rgb;
        if (kind < 0.17) { diffuseColor.rgb = stone; } else { diffuseColor.rgb = s * 0.85; shGlow = s * (0.10 + 0.95 * nt) * step(0.5, vLN.z); if (vLN.y < -0.5) shGlow = warm * (0.25 + nt); }
      } else if (vPart < 3.5) { diffuseColor.rgb = vec3(0.46, 0.45, 0.42) * (0.85 + 0.3 * gn.g); if (vLN.y < -0.5) shGlow = warm * (0.5 + 3.0 * nt) * smoothstep(0.085, 0.06, length(vec2((fract(vL.x / 1.35) - 0.5) * 1.35, vL.z - 0.95))) + warm * 0.10 * nt; }
      else if (vPart > 4.5) { float id = floor(sh1(14.0) * 24.0); vec2 cell = vec2(mod(id, 2.0), 11.0 - floor(id * 0.5)); bool face = vPart > 5.5 ? vLN.z > 0.5 : abs(vLN.x) > 0.5;
        vec3 s = face ? texture2D(uSign, (cell + clamp(vQ, 0.01, 0.99)) * vec2(0.5, 1.0 / 12.0)).rgb : vec3(0.14); diffuseColor.rgb = s * 0.82; shGlow = s * (0.05 + 1.15 * nt) * (face ? 1.0 : 0.0); }
      else { vec3 s = abs(vLN.x) > 0.5 ? texture2D(uBlade, (vec2(floor(sh1(13.0) * 8.0), 0.0) + clamp(vQ, 0.01, 0.99)) * vec2(0.125, 1.0)).rgb : vec3(0.16); diffuseColor.rgb = s * 0.8; shGlow = s * (0.06 + 1.25 * nt) * step(0.5, abs(vLN.x)); }`,
    rough: `roughnessFactor = mix(roughnessFactor, 0.05, shGlass);`,
    glow: `totalEmissiveRadiance += shGlow * mix(1.0, 0.80, shGlass);`,
  });
  definePool('bay', G.bay, mat, { far: 380, swap: 60, lite: G.bayLite, near: 26, seed: 'iSeed' }); definePool('blade', G.blade, mat, { far: 380, swap: 70, lite: G.bladeLite, near: 30, seed: 'iSeed' });
  definePool('reach', G.reach, mat, { far: 380, swap: 70, lite: G.reachLite, near: 32, seed: 'iSeed' }); definePool('board', G.board, mat, { far: 380, seed: 'iSeed' });
  return (shop = { mat });
}

// What sticks out of the walls above the shops: window air-conditioners
// under the tenement windows (same grid as the facade shader), drain
// pipes, canvas awnings, and a bamboo scaffold on the odd building.
function buildRelief(walls, sideOf, indoors, road, rect) {
  const ac = [], pipe = [], awning = [], bamboo = [], net = [], seen = new Set(); let scaffolds = 0;
  for (const w of walls) {
    if (w.top < 9 || w.a1 - w.a0 < 5) continue;
    const mid = (w.a0 + w.a1) / 2, d = (w.d0 + w.d1) / 2, tx = w.nz, tz = -w.nx, cx = w.nx * d + tx * mid, cz = w.nz * d + tz * mid;
    if (closed(cx, cz) || rawShade(cx, cz, 3) > -6) continue;
    const q = sideOf(w), ox = w.nx * q, oz = w.nz * q, D = q > 0 ? w.d1 : w.d0;
    const r = road(cx + ox * 4, cz + oz * 4); if (r < -14 || indoors(cx + ox * 3, cz + oz * 3)) continue;
    const at = (t, out) => [w.nx * D + tx * t + ox * out, w.nz * D + tz * t + oz * out], yaw = Math.atan2(ox, oz), k = Math.round(Math.atan2(w.nx, w.nz) * 57.3 / 1.5), style = styleOf(k, d, w.top);
    const sg = -q; // the shader's wall axis runs along (-oz, ox)
    const inside = (x, z) => x >= rect[0] && x < rect[2] && z >= rect[1] && z < rect[3];
    if (style < 3) for (let i = Math.ceil(Math.min(w.a0 * sg, w.a1 * sg) / 2.9); i < Math.floor(Math.max(w.a0 * sg, w.a1 * sg) / 2.9); i++) {
      const col = H(i * 1.3 + k, Math.round(d)), a = (i + (col < 0.5 ? 0.34 : 0.66)) * 2.9 * sg, [x, z] = at(a, 0.2); if (!inside(x, z)) continue;
      const key = Math.round(x / 1.5) + ':' + Math.round(z / 1.5); if (seen.has(key)) continue; seen.add(key);
      const g = rawGround(x + ox, z + oz);
      for (let f = 0; f < 9 && 5.2 + (f + 1) * 3.25 < w.top; f++) { const h = H(i * 3.1 + f * 7.7, d + k); if (h < (style === 1 ? 0.66 : 0.36) * (f < 6 ? 1 : 0.7)) ac.push({ x, z, y: g + 5.2 + (f + 0.24) * 3.25 - 0.47, yaw, s: 0.95 + h * 0.3 }); else if (h > 0.955) { const p = at((i + 0.5) * 2.9 * sg, 0.02); awning.push({ x: p[0], z: p[1], y: g + 5.2 + (f + 0.72) * 3.25, yaw }); } }
      if (H(i, k + 5) < 0.16) { const p = at(i * 2.9 * sg, 0.1); pipe.push({ x: p[0], z: p[1], y: g + 4.3, yaw, sy: Math.min(24, w.top - 5) }); }
    }
    const L = w.a1 - w.a0;
    if (L > 9 && L < 34 && w.top > 14 && w.top < 60 && r > -7 && H(Math.round(cx / 9), Math.round(cz / 9)) < 0.055) { // repairs under way
      scaffolds++; const g = rawGround(cx + ox * 2, cz + oz * 2), hgt = Math.min(w.top - 1, 22) - 4.4;
      for (let t = w.a0 + 0.3; t < w.a1; t += 1.25) for (const o of [0.35, 1.05]) { const p = at(t, o + 0.1 * H(t, o)); bamboo.push({ x: p[0], z: p[1], y: g + 4.3 + hgt / 2, yaw, sy: hgt, lean: 0 }); }
      for (let y = 5; y < hgt + 4.3; y += 1.7) { const p = at(mid, 1.1); bamboo.push({ x: p[0], z: p[1], y: g + y, yaw, sx: L, lean: 1 }); }
      const p = at(mid, 1.2); net.push({ x: p[0], z: p[1], y: g + 4.5 + hgt / 2, yaw, sx: L, h: hgt });
    }
  }
  return { ac, pipe, awning, bamboo, net, scaffolds };
}

// Bays for one tile. Returns the meshes and the wall list the dressing
// pass can reuse.
export function buildFrontage(rect, { walls, indoors, covered, front, above }, owner) {
  shopAssets(); const bays = [], blades = [], reaches = [], boards = [], grid = new Map();
  const near = (x, z, tx, tz, wd, ox, oz) => { // an accepted bay on this wall, or a parallel one just in front of it
    const i = Math.floor(x / 6), j = Math.floor(z / 6);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get((i + a) + ':' + (j + b)) || []) {
      const ex = q[0] - x, ez = q[1] - z, par = Math.abs(q[2] * tx + q[3] * tz), al = Math.abs(ex * tx + ez * tz), off = Math.abs(ex * tz - ez * tx);
      if (par > 0.8 ? off < (q[5] * ox + q[6] * oz > 0 ? 4.5 : 0.9) && al < (wd + q[4]) / 2 - 0.35 : Math.hypot(ex, ez) < 1.6) return true;
    }
    return false;
  };
  const tall = new Set(), cands = [], road = (x, z) => rawShade(x, z, 0), open = streetSide(rect);
  // Outward is the side a walker can reach, then the side without a roof,
  // then the side nearer the road. One vote per wall, every 2.5 m along it:
  // an open arcade door must not turn a single bay inside out.
  const sideOf = (w) => {
    if (w.side) return w.side; const d = (w.d0 + w.d1) / 2, n = Math.max(2, Math.round((w.a1 - w.a0) / 2.5)); let v = 0;
    for (let k = 0; k < n; k++) { const a = w.a0 + (k + 0.5) / n * (w.a1 - w.a0), cx = w.nx * d + w.nz * a, cz = w.nz * d - w.nx * a, at = (f, e) => (f(cx + w.nx * e, cz + w.nz * e) ? 1 : 0) - (f(cx - w.nx * e, cz - w.nz * e) ? 1 : 0);
      for (const e of [1.7, 2.4, 3.2]) v += at(open, e); for (const e of [2.5, 4, 6]) v -= at(indoors, e) * 0.9;
      v += Math.sign(road(cx + w.nx * 3.4, cz + w.nz * 3.4) - road(cx - w.nx * 3.4, cz - w.nz * 3.4)) * 0.4; }
    return (w.side = v < 0 ? -1 : 1);
  };
  for (const w of walls) {
    const L = w.a1 - w.a0, n = Math.max(1, Math.round(L / 5.4)), wd = L / n, tx = w.nz, tz = -w.nx; // tangent in raw (x, z)
    for (let k = 0; k < n; k++) {
      const a = w.a0 + (k + 0.5) * wd, d = (w.d0 + w.d1) / 2, cx = w.nx * d + tx * a, cz = w.nz * d + tz * a;
      if (cx < rect[0] || cx >= rect[2] || cz < rect[1] || cz >= rect[3]) continue;
      if (w.top > 8) tall.add(Math.floor(cx / 7) + ':' + Math.floor(cz / 7));
      const q = sideOf(w); // outward
      const o = front(w, q, w.a0 + k * wd, w.a0 + (k + 1) * wd), x = w.nx * o + tx * a, z = w.nz * o + tz * a; // outermost skin of a layered wall
      cands.push({ x, z, tx, tz, wd, top: w.top, ox: w.nx * q, oz: w.nz * q, r: road(x + w.nx * q * 3.4, z + w.nz * q * 3.4) });
    }
  }
  const isTall = (x, z) => { const i = Math.floor(x / 7), j = Math.floor(z / 7); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (tall.has((i + a) + ':' + (j + b))) return true; return false; };
  for (const { x, z, tx, tz, wd, top, ox, oz, r } of cands.sort((a, b) => b.r - a.r)) { // street side first
    if (r < -14 || r > 3.4 || closed(x, z) || rawShade(x, z, 3) > -6 || near(x, z, tx, tz, wd, ox, oz)) continue;
    if (!(open(x + ox * 1.7, z + oz * 1.7) || open(x + ox * 2.6, z + oz * 2.6)) || rawDeck(x + ox, z + oz) !== null) continue;
    const roofed = top >= 5.5 || isTall(x, z) || covered(x - ox * 2.4, z - oz * 2.4) || covered(x - ox * 4.2, z - oz * 4.2);
    if (!roofed && (r < -5 || rawGround(x - ox * 3, z - oz * 3) > rawGround(x + ox * 1.5, z + oz * 1.5) + 0.9)) continue; // a garden or retaining wall keeps its stone
    const gs = [-0.45, 0, 0.45].map((e) => rawGround(x + ox * 0.9 + tx * wd * e, z + oz * 0.9 + tz * wd * e)), lo = Math.min(...gs), hi = Math.max(...gs);
    const sy = Math.min(1, (top - 0.03) / 4.08); if (hi - lo > 1.2 || sy < 0.76) continue;
    const key = Math.floor(x / 6) + ':' + Math.floor(z / 6); if (!grid.has(key)) grid.set(key, []); grid.get(key).push([x, z, tx, tz, wd, ox, oz]);
    const yaw = Math.atan2(ox, oz), seed = H(Math.round(x * 2), Math.round(z * 2)) + (roofed ? 0 : 1); // seed above 1: site hoarding, not a shop
    bays.push({ x, y: lo + 0.02, z, yaw, w: wd + 0.02, sy, seed, ox, oz });
    if (top > 9.5 && r > -11 && roofed && H(x * 1.7, z * 2.3) < 0.34 * (top > 60 ? 0.6 : 1)) boards.push({ x, y: lo + 4.25, z, yaw, w: wd * (0.72 + 0.26 * seed), sy: 1.25 + 0.7 * H(z, x * 2), seed: H(x, z + 7) });
  }
  // Projecting signs hang on any tall wall that looks onto a street, shop
  // below or not: blades at second to fifth floor, arms out over the road.
  // On a low podium with the tower behind they stand on its edge.
  const hung = new Map(), room = (x, z, y, rad) => { const i = Math.floor(x / 5), j = Math.floor(z / 5); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of hung.get((i + a) + ':' + (j + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < rad && Math.abs(q[2] - y) < 3.4) return false; const k = i + ':' + j; if (!hung.has(k)) hung.set(k, []); hung.get(k).push([x, z, y]); return true; };
  for (const { x, z, tx, tz, wd, top, ox, oz, r } of cands) {
    const ledge = top < 8.5; if ((ledge && (top < 3.6 || !isTall(x, z))) || r < -11 || r > 3.6 || closed(x, z) || rawShade(x, z, 3) > -6 || indoors(x + ox * 2.2, z + oz * 2.2) || rawDeck(x + ox * 1.5, z + oz * 1.5) !== null || road(x + ox * 7, z + oz * 7) < r - 2.5 || above(x + ox * 1.7, z + oz * 1.7)) continue; // buried behind an outer skin
    if (rawShade(x + ox * 1.5, z + oz * 1.5, 1) > -1.5) continue;
    const s = H(Math.round(x * 2), Math.round(z * 2)), e = (s - 0.5) * wd * 0.66, px = x + tx * e, pz = z + tz * e, yaw = Math.atan2(ox, oz), lo = rawGround(x + ox * 1.6, z + oz * 1.6), calm = top > 60 ? 0.62 : 1, arm = top > 9.5 && H(z * 2.3, x * 1.7) < 0.40 * calm;
    if (ledge && [-8, -4, 0, 4, 8].some((u) => [-6, 0, 2, 4].some((v) => rawShade(x + tx * u + ox * v, z + tz * u + oz * v, 1) > -1))) continue; // a low wall by the park is not a podium
    if (ledge) { const y = Math.max(4.3, top - 0.3); if (H(x * 5, z * 3) < 0.66 && room(px, pz, y, 3.2)) blades.push({ x: px, y: lo + y, z: pz, yaw, w: 1, sy: 0.8 + 0.6 * s, seed: H(s, 9) }); continue; }
    if (arm) { const y = 5.6 + 4.6 * H(z * 2, x); if (room(px, pz, y, 2.4)) reaches.push({ x: px, y: lo + y, z: pz, yaw, w: 1, sy: 1 + 0.75 * s, sz: 1 + 0.6 * s, seed: H(x + 3, z) }); }
    if (top > 18 && H(x * 0.9, z * 3.1) < 0.20 * calm) { // one storey-high sign a block: the accent the eye runs to down a long street
      const y = 12.5 + 7 * H(z * 0.7, x), big = 1.9 + 0.7 * s; if (y + big * 3.3 < top && room(px, pz, y, 8)) blades.push({ x: px, y: lo + y, z: pz, yaw, w: 1.5, sy: big, sz: 1.75, seed: H(x, s) }); }
    else if (top > 16 && H(x * 2.9, z * 0.9) < 0.12) { const y = 10.5 + 5 * H(x, z * 1.3); if (y + 4 < top && room(px, pz, y, 7)) boards.push({ x, y: lo + y, z, yaw, w: Math.min(9, wd * 1.7), sy: 2.1 + 0.9 * s, seed: H(z, x + 11) }); }
    for (let k = 0; k < 3; k++) { const y = 4.6 + k * 4.1 + 1.5 * H(z + k, x), sy = 0.72 + 0.5 * H(x * 2, z + k); if (y + sy * 3.3 > top || H(x + k * 5, z * 3) > [0.70, 0.56, 0.42][k] * calm || !room(px, pz, y, 1.7)) continue;
      blades.push({ x: px, y: lo + y, z: pz, yaw, w: 1, sy, seed: H(s, k + 1) }); }
  }
  // Arcades, bay windows and leaning glass have no flat wall at the shop
  // line. Walk in from the kerb instead and hang the sign on the first
  // thing that stands out over the pavement, facing the road.
  const park = (x, z) => rawShade(x, z, 1) > -1.5;
  for (let z = rect[1] + 1; z < rect[3]; z += 2) for (let x = rect[0] + 1; x < rect[2]; x += 2) {
    const s = road(x, z); if (s > 0.9 || s < -1.1) continue;
    const a = road(x + 2, z) - road(x - 2, z), b = road(x, z + 2) - road(x, z - 2), l = Math.hypot(a, b); if (l < 1) continue; const nx = a / l, nz = b / l; if (road(x + nx * 4.5, z + nz * 4.5) < 2.6) continue;
    let d = 0.4; while (d < 9 && !above(x - nx * d, z - nz * d)) d += 0.5; if (d >= 9 || d < 0.9) continue;
    const px = x - nx * (d - 0.35), pz = z - nz * (d - 0.35), h = H(x * 1.9, z * 2.7); if (h > 0.62 || closed(px, pz) || rawShade(px, pz, 3) > -6 || rawDeck(px, pz) !== null || park(px, pz) || park(px - nx * 4, pz - nz * 4) || ![1, 2, 3, 4, 5].some((k) => rawSolid(px - nx * k, pz - nz * k))) continue; // trees and walkways are not shop walls
    const g = rawGround(x, z), yaw = Math.atan2(nx, nz), y = 6.3 + 1.6 * H(z, x), reach = Math.min(1.7, 1 + Math.max(0, d - 1.5) * 0.14);
    if (h < 0.26) { if (room(px, pz, y, 4.6)) reaches.push({ x: px, y: g + y, z: pz, yaw, w: 1, sy: 1.1 + 0.8 * H(x, 3), sz: reach, seed: H(x + 3, z) }); }
    else if (room(px, pz, y, 3.6)) blades.push({ x: px, y: g + y, z: pz, yaw, w: 1, sy: 0.8 + 0.5 * H(x, 5), sz: 1 + 0.35 * H(z, 5), seed: H(x, z + 1) });
    if (h > 0.2 && above(px - nx * 0.7, pz - nz * 0.7, 1) && room(px, pz, 10.6, 3.6)) blades.push({ x: px, y: g + 10.6 + H(x, 8), z: pz, yaw, w: 1, sy: 0.8 + 0.4 * h, sz: 1 + 0.3 * h, seed: H(z, x + 1) });
  }
  const relief = buildRelief(walls, sideOf, indoors, road, rect);
  for (const [k, l] of [['bay', bays], ['blade', blades], ['reach', reaches], ['board', boards]]) fillPool(k, owner, l.map((t) => { const [x, y, z] = sceneOf(t.x, t.y, t.z); return { x, y, z, yaw: t.yaw, sx: t.w, sy: t.sy, sz: t.sz || 1, seed: t.seed }; }));
  return { bays, relief, stats: { bays: bays.length, blades: blades.length + reaches.length + boards.length, acs: relief.ac.length, scaffolds: relief.scaffolds } };
}
