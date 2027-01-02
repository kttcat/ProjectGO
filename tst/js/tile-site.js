// Building sites in place of the survey models that came out broken.
//
// The 3D survey melts low glass buildings: walls fold, roofs tear, shop signs
// hang in the air. The few that stand in the opening view are listed in
// config.js (OPENING_SITES, raw-frame boxes) and become what Hong Kong puts
// round a building it is not ready to show: hoarding, bamboo, green net, a
// red-white-blue sheet on top, and a bare concrete frame inside. The street
// around them is untouched. Generic and fictional: no real works are claimed.
// ?sites=0 puts the survey models back.
//
// The frame and the bamboo are baked into the tile's one static mesh; net,
// hoarding and sheet share one canvas and one draw call per tile.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { renderer, params } from './engine.js';
import { rawGround, sceneOf } from './tile-ground.js';
import { patchProp } from './tile-look.js';
import { OPENING_SITES } from './config.js';
import { MANHUA } from './ink.js';

const SITES = MANHUA && params.get('sites') !== '0' ? OPENING_SITES : [];
const H = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const inSite = (x, z, pad = 0) => SITES.some(({ rect: r }) => x > r[0] - pad && x < r[2] + pad && z > r[1] - pad && z < r[3] + pad);
export const siteStats = { sites: 0, tris: 0 };

const FENCE = 2.7, LIFT = 1.85; // hoarding height, bamboo lift
// Canvas cells (u0, v0, u1, v1), v up.
const CELL = { net: [0, 0.5, 0.5, 1], fence: [0.5, 0.75, 0.75, 1], notice: [0.75, 0.75, 1, 1], sheet: [0.5, 0.5, 1, 0.75], banner: [0, 0.25, 1, 0.5], net2: [0, 0, 0.25, 0.25] };

function siteTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), F = '"Noto Sans TC","PingFang TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
  x.clearRect(0, 0, 1024, 1024);
  const at = ([u0, v0, u1, v1]) => [u0 * 1024, (1 - v1) * 1024, (u1 - u0) * 1024, (v1 - v0) * 1024];
  { // debris net: sagging cloth, darker where it folds, laced to the poles at the edges
    const [X, Y, W, Hh] = at(CELL.net), im = x.createImageData(W, Hh), d = im.data;
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      const u = i / W, v = j / Hh, sag = Math.sin(u * 9.4 + Math.sin(v * 5.1) * 1.3) * 0.5 + Math.sin(u * 21 + v * 6.0) * 0.28 + Math.sin(v * 12.6 + u * 3) * 0.22, seam = Math.min(u, 1 - u, v, 1 - v) < 0.012 ? 0.55 : 1, warp = (i % 4 === 0 || j % 4 === 0) ? 1.08 : 0.94;
      const l = (0.80 + 0.26 * sag) * seam * warp, k = (j * W + i) * 4; // the bamboo behind it reads through the cloth
      const bp = Math.max(1 - Math.abs(u + 0.012 * Math.sin(v * 7) - 0.25) * 62, 1 - Math.abs(u - 0.01 * Math.sin(v * 5) - 0.76) * 62, 1 - Math.abs(v + 0.02 * (u - 0.5) - 0.34) * 62, 1 - Math.abs(v - 0.02 * (u - 0.5) - 0.90) * 62, 1 - Math.abs(v * 0.9 - u * 0.62 - 0.12) * 80), b = 0.62 * Math.min(1, Math.max(0, bp) * 2.2);
      d[k] = (60 + (150 - 60) * b) * l; d[k + 1] = (134 + (126 - 134) * b) * l; d[k + 2] = (100 + (62 - 100) * b) * l; d[k + 3] = 255 * Math.min(0.97, 0.70 + 0.10 * (1 - sag) + 0.16 * b + (seam < 1 ? 0.25 : 0));
    }
    x.putImageData(im, X, Y);
  }
  const ribs = ([X, Y, W, Hh], base) => { x.fillStyle = base; x.fillRect(X, Y, W, Hh); const n = 12; for (let i = 0; i < n; i++) { const p = X + i * W / n; x.fillStyle = 'rgba(255,255,255,.13)'; x.fillRect(p, Y, W / n * 0.34, Hh); x.fillStyle = 'rgba(8,14,20,.36)'; x.fillRect(p + W / n * 0.62, Y, W / n * 0.16, Hh); }
    x.fillStyle = '#e9dfc8'; x.fillRect(X, Y + Hh * 0.05, W, Hh * 0.13); x.fillStyle = '#101820'; x.fillRect(X, Y + Hh * 0.18, W, 5); x.fillRect(X, Y, W, 7); x.fillRect(X, Y + Hh - 16, W, 16); };
  ribs(at(CELL.fence), '#155a3c');
  { const r = at(CELL.notice); ribs(r, '#155a3c'); const [X, Y] = r; x.fillStyle = '#101820'; x.fillRect(X + 26, Y + 62, 204, 150); x.fillStyle = '#f4ead2'; x.fillRect(X + 32, Y + 68, 192, 138); x.fillStyle = '#c8102e'; x.fillRect(X + 32, Y + 68, 192, 14);
    x.fillStyle = '#101820'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 46px ${F}`; x.fillText('地盤重地', X + 128, Y + 118); x.fillText('閒人免進', X + 128, Y + 172); }
  { const [X, Y, W, Hh] = at(CELL.sheet); x.fillStyle = '#ece6d8'; x.fillRect(X, Y, W, Hh); const S = 64; for (let i = 0; i < W / S; i++) { x.fillStyle = i % 2 ? 'rgba(24,62,150,.92)' : 'rgba(200,16,46,.92)'; x.fillRect(X + i * S + 6, Y, 22, Hh); x.fillRect(X + i * S + 34, Y, 5, Hh); } for (let j = 0; j < Hh / S; j++) { x.fillStyle = j % 2 ? 'rgba(200,16,46,.55)' : 'rgba(24,62,150,.55)'; x.fillRect(X, Y + j * S + 8, W, 18); } }
  { const [X, Y, W, Hh] = at(CELL.banner); x.fillStyle = '#c8102e'; x.fillRect(X, Y, W, Hh); x.strokeStyle = '#101820'; x.lineWidth = 16; x.strokeRect(X + 8, Y + 8, W - 16, Hh - 16); x.fillStyle = '#f4ead2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 168px ${F}`; x.fillText('安全第一', X + W / 2, Y + Hh / 2 + 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
}
let skinMat = null;
const skinMaterial = () => skinMat || (skinMat = patchProp(new THREE.MeshStandardMaterial({ map: siteTexture(), transparent: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0, forceSinglePass: true })));

// Returns { solid, skin, obstacles } for the sites whose centre lies in this tile, or null.
export function buildSites(rect) {
  const list = SITES.filter(({ rect: r }) => { const x = (r[0] + r[2]) / 2, z = (r[1] + r[3]) / 2; return x >= rect[0] && x < rect[2] && z >= rect[1] && z < rect[3]; }); if (!list.length) return null;
  const solid = [], skin = [], obstacles = [];
  const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(hex); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  for (const S of list) {
    const [x0, z0, x1, z1] = S.rect, W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = S.top, n0 = solid.length, n1 = skin.length, seed = H(Math.round(cx), Math.round(cz));
    const gs = []; for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) gs.push(rawGround(a, b)); const y0 = Math.min(...gs), rise = Math.max(...gs) - y0;
    const put = (l, g) => { const p = sceneOf(cx, y0, cz); l.push(g.translate(p[0], p[1], p[2])); };
    const box = (w, h, d, x, y, z, c) => put(solid, paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c));
    const pole = (ax, ay, az, bx, by, bz, r, k) => { const a = new THREE.Vector3(ax, ay, az), d = new THREE.Vector3(bx, by, bz).sub(a), L = d.length(); put(solid, paint(new THREE.CylinderGeometry(r * 0.86, r, L, 5, 1, true).translate(0, L / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(ax, ay, az), [0xc79a4e, 0xb58641, 0xd2a95f, 0xa67a3c][Math.floor(H(k, seed * 9) * 4)])); };
    const quad = (p, cell, flip) => { const g = new THREE.BufferGeometry(), c = CELL[cell], u = flip ? [c[2], c[0]] : [c[0], c[2]], e = 0.003; g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([u[0] + e, c[1] + e, u[1] - e, c[1] + e, u[1] - e, c[3] - e, u[0] + e, c[3] - e], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); put(skin, g.toNonIndexed()); };

    // the frame: columns, slabs, a lift core, starter bars over the last slab
    const inX = W / 2 - 1.6, inZ = D / 2 - 1.6, nx = Math.max(2, Math.round(inX * 2 / 5.2)), nz = Math.max(2, Math.round(inZ * 2 / 5.2)), floors = Math.max(1, Math.round((top - 1.2) / 3.4)), fh = (top - 1.0) / floors, G = 0x9a958a;
    for (let f = 1; f <= floors; f++) box(inX * 2 + 0.9, 0.26, inZ * 2 + 0.9, 0, f * fh, 0, f === floors ? 0xaaa498 : G);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const x = -inX + i * 2 * inX / nx, z = -inZ + j * 2 * inZ / nz; box(0.46, floors * fh, 0.46, x, floors * fh / 2, z, 0x8b867c); for (const [a, b] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) box(0.03, 0.85, 0.03, x + a, floors * fh + 0.5, z + b, 0x6b4630); }
    box(inX * 0.8, floors * fh - 0.1, inZ * 0.8, 0, floors * fh / 2, 0, 0x5b5750);

    // four sides: [start corner, direction, outward, length]
    const sides = [[[-W / 2, D / 2], [1, 0], [0, 1], W], [[W / 2, D / 2], [0, -1], [1, 0], D], [[W / 2, -D / 2], [-1, 0], [0, -1], W], [[-W / 2, -D / 2], [0, 1], [-1, 0], D]];
    sides.forEach(([o, t, n, L], s) => {
      const P = (a, y, out) => [o[0] + t[0] * a + n[0] * out, y, o[1] + t[1] * a + n[1] * out], np = Math.round(L / 2.5), pw = L / np;
      for (let i = 0; i < np; i++) { const [g0, g1] = [i, i + 1].map((j) => { const q = P(j * pw, 0, 0.02); return rawGround(cx + q[0], cz + q[2]) - y0 - 0.06; }); quad([P(i * pw, g0, 0.02), P((i + 1) * pw, g1, 0.02), P((i + 1) * pw, FENCE + rise, 0.02), P(i * pw, FENCE + rise, 0.02)], i % 4 === 1 ? 'notice' : 'fence'); } // foot on the pavement, head level
      const nb = Math.round(L / 1.55), bw = L / nb, lifts = Math.ceil((top + 1.1 - FENCE) / LIFT), head = FENCE - 0.5 + lifts * LIFT;
      for (let i = 0; i <= nb; i++) for (const out of [-0.28, -1.05]) { const e = 0.10 * (H(i, s + out) - 0.5); pole(...P(i * bw + e, out < -1 ? 0 : 1.6, out), ...P(i * bw - e, head + 0.35 + 0.75 * H(i * 3, s + 7), out), 0.052, i + s * 31); }
      for (let k = 0; k <= lifts; k++) { const y = FENCE - 0.5 + k * LIFT; for (const out of [-0.21, -1.12]) pole(...P(-0.45, y + 0.05, out), ...P(L + 0.45, y - 0.05, out), 0.05, k * 7 + s); if (k) for (let i = 0; i <= nb; i += 2) pole(...P(i * bw, y, 0.02), ...P(i * bw, y, -1.3), 0.04, k + i); if (k === lifts) for (let i = 0; i < 3; i++) put(solid, paint(new THREE.BoxGeometry(t[0] ? L : 0.22, 0.05, t[0] ? 0.22 : L).translate(...P(L / 2, y + 0.08, -0.42 - i * 0.24)), 0x8a6a42)); }
      for (let i = 0; i + 4 <= nb; i += 6) { pole(...P(i * bw, FENCE - 0.4, -0.16), ...P((i + 4) * bw, head, -0.16), 0.046, i); pole(...P((i + 4) * bw, FENCE - 0.4, -0.14), ...P(i * bw, head, -0.14), 0.046, i + 5); } // the cross braces
      // net on the outside up to the last lift but one, so the top stays bare bamboo
      const nh = head - LIFT * (lifts > 2 ? 1 : 0.55), nn = Math.round(L / 3.1), nw = L / nn, rows = Math.max(1, Math.round((nh - FENCE + 0.2) / 3.1)), rh = (nh - FENCE + 0.25) / rows;
      for (let i = 0; i < nn; i++) for (let j = 0; j < rows; j++) { if (j === rows - 1 && H(i + s * 5, seed * 7) > 0.90) continue; const b0 = 0.06 + 0.10 * H(i, s + j), y = FENCE - 0.25 + rise + j * rh; quad([P(i * nw, y, 0.06), P((i + 1) * nw, y, 0.06), P((i + 1) * nw, y + rh, 0.05), P(i * nw, y + rh, 0.05)].map((p, k) => (k < 2 ? [p[0] + n[0] * b0, p[1], p[2] + n[1] * b0] : p)), 'net', (i + j) % 2 === 1); }
      if (s === S.face) { const w = Math.min(7.6, L * 0.52), y = (FENCE + nh) / 2 - w / 8 + 0.3; quad([P(L / 2 - w / 2, y, 0.24), P(L / 2 + w / 2, y, 0.24), P(L / 2 + w / 2, y + w / 4, 0.22), P(L / 2 - w / 2, y + w / 4, 0.22)], 'banner'); }
      for (let a = 0.3; a < L; a += 0.8) { const p = P(a, 0, 0); obstacles.push([cx + p[0], cz + p[2], 0.34]); }
    });
    // the sheet: pitched, tied down short of the edge so the frame shows
    const a = inX * 0.92, b = inZ * 0.92, y = floors * fh + 1.5, r = y + 0.9, m = Math.max(1, Math.round(b / 2.4));
    for (let i = 0; i < m * 2; i++) { const u0 = -b + i * b / m, u1 = u0 + b / m, d0 = 0.16 * H(i, 3), d1 = 0.16 * H(i + 1, 3); quad([[-a, y - d0, u0], [0, r - d0, u0], [0, r - d1, u1], [-a, y - d1, u1]], 'sheet'); quad([[a, y - d1, u1], [0, r - d1, u1], [0, r - d0, u0], [a, y - d0, u0]], 'sheet'); }
    for (const e of [-1, 1]) for (let i = 0; i <= m; i++) pole(e * a, floors * fh, -b + i * 2 * b / m, e * a, y + 0.1, -b + i * 2 * b / m, 0.045, i);
    siteStats.sites++; for (const g of solid.slice(n0).concat(skin.slice(n1))) siteStats.tris += g.attributes.position.count / 3;
  }
  const mesh = new THREE.Mesh(mergeGeometries(skin), skinMaterial()); mesh.name = 'site-skin'; mesh.castShadow = false; mesh.receiveShadow = true;
  return { solid: mergeGeometries(solid), skin: mesh, obstacles };
}
