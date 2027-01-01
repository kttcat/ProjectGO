// Walkable ground, wall mask, decks and shading map for the ten-tile
// city (tiles.js). Data: tst/tiles-ground.bin.gz, baked offline by
// tools/tst-bake from the tile geometry itself plus the official 3D
// Pedestrian Network (Lands Department / CSDI) -- so feet, wheels,
// camera and the drawn road surface all read one height field.
//
// The ten tiles carry no INFRASTRUCTURE layer: every carriageway is a
// hole in the mesh. tile-street.js draws the missing surface from the
// same arrays. engine.js delegates its ground/collision queries here
// while the ten tiles are active (setSurfaceProvider).
//
// Frames: raw x = E-835625, z = 817700-N. Scene = raw - modelCenter,
// scene y = raw y + model.position.y (the frameModel shift).
import { model, modelCenter } from './state.js';
import { DUAL_MAP_CENTER } from './config.js';

const URL_BIN = './tiles-ground.bin.gz';
const STEP_UP = 1.7;      // reach of one step onto a deck / stair flight (m)
const EDGE_DROP = 1.35;   // a deck edge higher than this acts as a railing

export const tileGround = { ready: false, error: null };
let D = null;             // decoded data

const cx = () => (model ? modelCenter.x : DUAL_MAP_CENTER.x);
const cz = () => (model ? modelCenter.z : DUAL_MAP_CENTER.z);
const dy = () => (model ? model.position.y : 3.678867);
export const rawOf = (x, z) => [x + cx(), z + cz()];
export const sceneOf = (rx, ry, rz) => [rx - cx(), ry + dy(), rz - cz()];

function undelta(u8, nx, nz) { // row delta, low/high byte planes -> metres
  const n = nx * nz, out = new Float32Array(n);
  for (let j = 0, k = 0; j < nz; j++) {
    let a = 0;
    for (let i = 0; i < nx; i++, k++) { a = (a + u8[k] + (u8[n + k] << 8)) & 0xffff; out[k] = a / 100 - 20; }
  }
  return out;
}

function decode(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x54535447) throw new Error('tiles-ground: bad magic');
  const hl = dv.getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  const at = (k) => buf.slice(8 + hl + h.sections[k][0], 8 + hl + h.sections[k][0] + h.sections[k][1]);
  const { nx, nz } = h, hx = nx / 2, hz = nz / 2;
  const sh = new Uint8Array(at('shade')), m = hx * hz, shade = new Uint8Array(m * 4);
  for (let c = 0; c < 4; c++) for (let j = 0, k = 0; j < hz; j++) {
    let a = 0;
    for (let i = 0; i < hx; i++, k++) { a = (a + sh[c * m + k]) & 255; shade[k * 4 + c] = a; }
  }
  const db = at('decks'), nd = new DataView(db).getUint32(0, true);
  const gap = new Uint32Array(db, 4, nd), dh = new Uint16Array(db, 4 + nd * 4, nd), dk = new Uint8Array(db, 4 + nd * 6, nd);
  const deck = new Map(); // cell index -> raw height; ~60k cells, sparse
  const deckKind = new Map();
  for (let i = 0, c = 0; i < nd; i++) { c += gap[i]; deck.set(c, dh[i] / 100 - 20); deckKind.set(c, dk[i]); }
  const ground = undelta(new Uint8Array(at('ground')), hx, hz);
  // The height field dives to the sea bed over the last two metres of
  // quay. Carry the quay level out past the edge instead, so the drawn
  // pavement, the railing and the feet all stay up to the drop.
  let open = []; const done = new Uint8Array(hx * hz), seaOf = (k) => shade[k * 4 + 3]; // 128 = shoreline, ~10.6 per metre
  for (let j = 1; j < hz - 1; j++) for (let i = 1, k = j * hx + 1; i < hx - 1; i++, k++) { const a = seaOf(k); if (a > 104 && a < 180) open.push(k); else if (a <= 104) done[k] = 1; }
  for (let pass = 0; pass < 4 && open.length; pass++) {
    const rest = [], set = [];
    for (const k of open) { let n = 0, v = 0; for (const o of [-1, 1, -hx, hx, -hx - 1, -hx + 1, hx - 1, hx + 1]) if (done[k + o]) { n++; v += ground[k + o]; } if (n) set.push([k, v / n]); else rest.push(k); }
    for (const [k, v] of set) { ground[k] = v; done[k] = 1; } open = rest;
  }
  return {
    ...h, hx, hz, shade, deck, deckKind, ground,
    top: undelta(new Uint8Array(at('top')), hx, hz),
    solid: new Uint8Array(at('solid')),
    fillY: undelta(new Uint8Array(at('fillY')), nx / 4 + 1, nz / 4 + 1),
    fillQ: new Uint8Array(at('fillQ')),
    bridges: new Float32Array(at('bridges')),     // 10 per segment
    crossings: new Float32Array(at('crossings')), // 7 per segment
    subways: new Float32Array(at('subways')),     // 7 per segment: official pedestrian subways
  };
}

export async function loadTileGround(timeoutMs = 20000) {
  if (D) return true;
  if (typeof DecompressionStream === 'undefined') { tileGround.error = 'no DecompressionStream'; return false; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(URL_BIN, { signal: ctrl.signal });
    if (!r.ok) throw new Error(URL_BIN + ' ' + r.status);
    let body = r.body;
    // A server may already have inflated it (Content-Encoding: gzip).
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
    const buf = gz ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : bytes.buffer;
    D = decode(buf);
    tileGround.ready = true;
    return true;
  } catch (e) {
    tileGround.error = e && e.message ? e.message : String(e);
    console.warn('[tile-ground] failed, falling back to the two-tile city', e);
    return false;
  } finally { clearTimeout(timer); }
}
export const groundData = () => D;
// Same shape as engine.js's footGrid, for the callers that read bits.
export const footGridAdapter = () => ({ cell: 1, originX: D.x0 - DUAL_MAP_CENTER.x, originZ: D.z0 - DUAL_MAP_CENTER.z, nx: D.nx, nz: D.nz, bits: D.solid });

// ---------- raw-frame samplers ----------
function bilinear(f, rx, rz) { // 2 m cell centres
  const fx = Math.min(D.hx - 1.001, Math.max(0, (rx - D.x0) / 2 - 0.5)), fz = Math.min(D.hz - 1.001, Math.max(0, (rz - D.z0) / 2 - 0.5));
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * D.hx + i;
  return (f[k] * (1 - tx) + f[k + 1] * tx) * (1 - tz) + (f[k + D.hx] * (1 - tx) + f[k + D.hx + 1] * tx) * tz;
}
export const KERB = 0.13; // kerb height, baked into the field as a 2 m ramp
// Sharpen that ramp back into a step at the carriageway edge.
export const rawGround = (rx, rz) => {
  const s = rawShade(rx, rz, 0), g = bilinear(D.ground, rx, rz);
  return s > 1 || s < -1 ? g : g + KERB * (s / 2 + 0.5) - (s > 0 ? KERB : 0);
};
const cellAt = (rx, rz) => {
  const i = Math.floor(rx - D.x0), j = Math.floor(rz - D.z0);
  return i < 0 || j < 0 || i >= D.nx || j >= D.nz ? -1 : j * D.nx + i;
};
const solidCell = (c) => c < 0 || (D.solid[c >> 3] >> (c & 7)) & 1;
export const rawSolid = (rx, rz) => !!solidCell(cellAt(rx, rz));
export const rawTop = (rx, rz) => {
  const i = Math.floor((rx - D.x0) / 2), j = Math.floor((rz - D.z0) / 2);
  return i < 0 || j < 0 || i >= D.hx || j >= D.hz ? 0 : D.top[j * D.hx + i];
};
// shade channels: 0 carriageway SDF, 1 green SDF (+-12 m), 2 sky view 0..1, 3 sea SDF
export function rawShade(rx, rz, ch) { // bilinear, matches the GPU sample
  const fx = Math.min(D.hx - 1.001, Math.max(0, (rx - D.x0) / 2 - 0.5)), fz = Math.min(D.hz - 1.001, Math.max(0, (rz - D.z0) / 2 - 0.5));
  const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = (j * D.hx + i) * 4 + ch, w = D.hx * 4, s = D.shade;
  const v = ((s[k] * (1 - tx) + s[k + 4] * tx) * (1 - tz) + (s[k + w] * (1 - tx) + s[k + w + 4] * tx) * tz) / 255;
  return ch === 2 ? v : (v * 2 - 1) * 12;
}
export function rawDeck(rx, rz) { // smooth over the 1 m cells, null = none
  const fx = rx - D.x0 - 0.5, fz = rz - D.z0 - 0.5, i = Math.floor(fx), j = Math.floor(fz);
  const own = D.deck.get(cellAt(rx, rz));
  if (own === undefined) return null;
  let s = 0, w = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const h = D.deck.get((j + a) * D.nx + i + b);
    if (h === undefined || Math.abs(h - own) > 1.2) continue;
    const q = (a ? fz - j : 1 - fz + j) * (b ? fx - i : 1 - fx + i);
    s += h * q; w += q;
  }
  return w > 1e-4 ? s / w : own;
}

// ---------- street furniture and parked vehicles: circles in an 8 m hash ----------
const obst = new Map(), okey = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
export function addObstacles(owner, list) { // [[rx, rz, r], ...]
  for (const o of list) { const k = okey(o[0], o[1]); if (!obst.has(k)) obst.set(k, []); obst.get(k).push([...o, owner]); }
}
export function dropObstacles(owner) {
  for (const [k, l] of obst) { const n = l.filter((o) => o[3] !== owner); if (n.length) obst.set(k, n); else obst.delete(k); }
}
export function nearObstacle(x, z, r) {
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of obst.get(okey(x + a * 8, z + b * 8)) || []) if (Math.hypot(x - o[0], z - o[1]) < o[2] + r) return true;
  return false;
}
let movers = []; // moving cars near the player, refreshed every frame by tile-traffic.js
export function setMovers(l) { movers = l; }
function pushObstacles(p, radius) {
  let hit = false;
  for (const o of movers) {
    const dx = p.x - o[0], dz = p.z - o[1], m = o[2] + radius, d = Math.hypot(dx, dz);
    if (d >= m || d < 1e-4) continue;
    p.x = o[0] + dx / d * m; p.z = o[1] + dz / d * m; hit = true;
  }
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of obst.get(okey(p.x + a * 8, p.z + b * 8)) || []) {
    const dx = p.x - o[0], dz = p.z - o[1], m = o[2] + radius, d2 = dx * dx + dz * dz;
    if (d2 >= m * m || d2 < 1e-9) continue;
    const d = Math.sqrt(d2); p.x = o[0] + dx / d * m; p.z = o[1] + dz / d * m; hit = true;
  }
  return hit;
}

// ---------- pedestrian subways (walkable interior below the street) ----------
export const SUB_HALF = 1.9, SUB_TALL = 2.9;
let under = false;
export const isUnder = () => under;
// Corridor containing (rx, rz) whose floor is nearest y; null = solid rock.
export function subAt(rx, rz, y, half = SUB_HALF) {
  const S = D.subways; let best = null;
  for (let i = 0; i < S.length; i += 7) {
    const dx = S[i + 3] - S[i], dz = S[i + 5] - S[i + 2], L2 = dx * dx + dz * dz || 1e-6;
    const t = Math.max(0, Math.min(1, ((rx - S[i]) * dx + (rz - S[i + 2]) * dz) / L2));
    const px = S[i] + dx * t, pz = S[i + 2] + dz * t, d = Math.hypot(rx - px, rz - pz);
    const fy = S[i + 1] + (S[i + 4] - S[i + 1]) * t, e = Math.max(0, d - half) * 10 + Math.abs(fy - y);
    if (!best || e < best.e) best = { e, d, y: fy, px, pz, seg: i };
  }
  return best;
}
let heads = null; // street ends of the stairs, ramps and escalators
export function subwayHeads() {
  if (heads) return heads;
  heads = [];
  const S = D.subways;
  for (let i = 0; i < S.length; i += 7) for (const e of [0, 3]) {
    const x = S[i + e], y = S[i + e + 1], z = S[i + e + 2], f = 3 - e;
    if (y > rawGround(x, z) - 0.9 && S[i + f + 1] < y - 1) heads.push([x, z, S[i + f], S[i + f + 2]]);
  }
  return heads;
}
// Called once per frame: stepping onto a stair head goes below, walking
// back up to it comes out. No teleport, no loading screen.
export function updateUnder(pos, onFoot) {
  if (!D || !D.subways.length) return false;
  const rx = pos.x + cx(), rz = pos.z + cz(), y = pos.y - dy(), g = rawGround(rx, rz);
  let hd = Infinity;
  for (const h of subwayHeads()) hd = Math.min(hd, Math.hypot(h[0] - rx, h[1] - rz));
  const s = subAt(rx, rz, under ? y : g - 1);
  if (!under) under = onFoot && Math.abs(y - g) < 0.7 && hd > 0.9 && hd < 4.5 && s.d < SUB_HALF - 0.2 && s.y < g - 0.3 && s.y > g - 2.4;
  else if (!onFoot || hd < 0.6 || s.y > g - 0.15) under = false;
  return under;
}

// ---------- engine provider (scene frame) ----------
export const surface = {
  ground(x, z) { return rawGround(x + cx(), z + cz()) + dy(); },
  // Highest standable surface not above the feet: street, then decks
  // within one step, then a roof the player is landing on.
  walk(x, z, refY) {
    const rx = x + cx(), rz = z + cz(), o = dy();
    if (under) return subAt(rx, rz, refY - o).y + o;
    let h = rawGround(rx, rz) + o;
    const d = rawDeck(rx, rz);
    if (d !== null && d + o > h && d + o <= refY + STEP_UP) h = d + o;
    const t = rawTop(rx, rz);
    if (t > 0 && t + o > h && t + o <= refY + 1.2 && solidCell(cellAt(rx, rz))) h = t + o;
    return h;
  },
  // Circle vs 1 m wall cells, same push-out contract as the old grid.
  collide(pos, radius) {
    let rx = pos.x + cx(), rz = pos.z + cz(), hit = false;
    if (under) {
      const s = subAt(rx, rz, pos.y - dy()), lim = SUB_HALF - radius;
      if (s.d <= lim) return false;
      pos.x = s.px + (rx - s.px) / s.d * lim - cx(); pos.z = s.pz + (rz - s.pz) / s.d * lim - cz();
      return true;
    }
    if (rawSolid(rx, rz)) { // inside a wall: nearest free cell, never stuck
      const f = nearestFree(rx, rz, 30);
      if (f) { rx = f[0]; rz = f[1]; hit = true; }
    }
    const q = { x: rx, z: rz };
    if ((obst.size || movers.length) && pushObstacles(q, radius)) { rx = q.x; rz = q.z; hit = true; }
    for (let iter = 0; iter < 3; iter++) {
      let pushed = false;
      for (let j = Math.floor(rz - radius - D.z0); j <= Math.floor(rz + radius - D.z0); j++) {
        for (let i = Math.floor(rx - radius - D.x0); i <= Math.floor(rx + radius - D.x0); i++) {
          if (i < 0 || j < 0 || i >= D.nx || j >= D.nz || !solidCell(j * D.nx + i)) continue;
          const qx = Math.max(D.x0 + i, Math.min(rx, D.x0 + i + 1)), qz = Math.max(D.z0 + j, Math.min(rz, D.z0 + j + 1));
          const ex = rx - qx, ez = rz - qz, e2 = ex * ex + ez * ez;
          if (e2 >= radius * radius || e2 < 1e-9) continue;
          const e = Math.sqrt(e2); rx = qx + ex / e * radius; rz = qz + ez / e * radius;
          pushed = hit = true;
        }
      }
      if (!pushed) break;
    }
    pos.x = rx - cx(); pos.z = rz - cz();
    return hit;
  },
  // Camera: march the sight line through the building mass and decks.
  clampCamera(target, desired) {
    const ox = target.x + cx(), oz = target.z + cz(), o = dy();
    const dx = desired.x - target.x, dY = desired.y - target.y, dz = desired.z - target.z, len = Math.hypot(dx, dY, dz);
    if (len < 1e-6) return;
    if (under) { // stay inside the tunnel lining
      let s = 0.3;
      for (; s <= len; s += 0.25) {
        const t = s / len, y = target.y + dY * t - o, c = subAt(ox + dx * t, oz + dz * t, y - 1.5);
        if (c.d > SUB_HALF - 0.35 || y > c.y + SUB_TALL - 0.25 || y < c.y + 0.3) break;
      }
      const t = Math.min(1, Math.max(0.5, s - 0.25) / len);
      desired.x = target.x + dx * t; desired.y = target.y + dY * t; desired.z = target.z + dz * t;
      return;
    }
    let stop = len, started = false;
    const dt = rawDeck(ox, oz), above = dt !== null && target.y > dt + o;
    for (let s = 0.3; s <= len; s += 0.35) {
      const t = s / len, rx = ox + dx * t, rz = oz + dz * t, y = target.y + dY * t - o;
      const inWall = rawSolid(rx, rz) && y < rawTop(rx, rz);
      if (!started) { if (!inWall) started = true; else if (s < 2) continue; }
      if (inWall) { stop = Math.max(0.6, s - 0.45); break; }
      const d = rawDeck(rx, rz);
      if (d !== null && d - rawGround(rx, rz) > 2.2 && (above ? y < d + 0.25 : y > d - 0.9 && target.y - o < d - 0.5)) { stop = Math.max(0.6, s - 0.45); break; }
    }
    if (stop < len) { const t = stop / len; desired.x = target.x + dx * t; desired.y = target.y + dY * t; desired.z = target.z + dz * t; }
    const g = this.ground(desired.x, desired.z) + 0.45;
    if (desired.y < g) desired.y = g;
  },
  // Flying and walking on decks/roofs: walls up to their real height,
  // and deck edges behave like the railing that stands there.
  resolve(prev, pos) {
    if (under) { const f = this.walk(pos.x, pos.z, pos.y); pos.y = Math.min(pos.y, f + SUB_TALL - 2); return this.collide(pos, 0.4); }
    const o = dy(), dist = Math.hypot(pos.x - prev.x, pos.z - prev.z), n = Math.max(1, Math.ceil(dist / 0.4));
    const pd = rawDeck(prev.x + cx(), prev.z + cz());
    const onDeck = pd !== null && Math.abs(prev.y - pd - o) < 0.3 && Math.abs(pos.y - prev.y) < 0.25;
    const bad = (x, z) => {
      const rx = x + cx(), rz = z + cz();
      if (rawSolid(rx, rz) && rawShade(rx, rz, 3) < 0 && pos.y - o < rawTop(rx, rz) - 1.2) return true;
      return onDeck && rawDeck(rx, rz) === null && this.walk(x, z, prev.y) < prev.y - EDGE_DROP;
    };
    if (bad(prev.x, prev.z)) return false; // already inside: let the player out
    let x = prev.x, z = prev.z, hit = false;
    const sx = (pos.x - prev.x) / n, sz = (pos.z - prev.z) / n;
    for (let i = 0; i < n; i++) {
      if (!bad(x + sx, z + sz)) { x += sx; z += sz; continue; }
      hit = true;
      if (!bad(x + sx, z)) x += sx; else if (!bad(x, z + sz)) z += sz; else break;
    }
    pos.x = x; pos.z = z;
    return hit;
  },
};

// Nearest cell a 0.4 m body can stand in, or null.
export function nearestFree(rx, rz, maxR = 40) {
  const ok = (x, z) => !rawSolid(x, z) && !rawSolid(x + 1, z) && !rawSolid(x - 1, z) && !rawSolid(x, z + 1) && !rawSolid(x, z - 1);
  const bx = Math.floor(rx) + 0.5, bz = Math.floor(rz) + 0.5;
  let best = null, bd = Infinity;
  for (let r = 0; r <= maxR && !(best && bd < (r - 1) * (r - 1)); r++) {
    for (let a = -r; a <= r; a++) for (const [x, z] of [[bx + a, bz - r], [bx + a, bz + r], [bx - r, bz + a], [bx + r, bz + a]]) {
      const d = (x - rx) ** 2 + (z - rz) ** 2;
      if (d < bd && ok(x, z)) { bd = d; best = [x, z]; }
    }
  }
  return best;
}
