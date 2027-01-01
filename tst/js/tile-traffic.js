// Moving traffic for the ten-tile city.
//
// Lanes are read off the carriageway itself: a path is traced at a steady
// distance from the kerb (kerb on the left, as in Hong Kong), so it
// follows every bend and turns left round the block into a closed loop.
// Where a street is too narrow or a lane simply ends, the path stays open
// and the last car waits there, as at a red light, until nobody is
// looking. Cars keep their distance, slow down for bends, stop at the
// crossings on a shared signal clock and for the player. Positions are
// generic -- no traffic data, no real routes. ?traffic=0 parks them all.
import * as THREE from 'three';
import { camera, outdoor, params, isMobile, liteLevel } from './engine.js';
import { charPos } from './state.js';
import { groundData, rawGround, rawSolid, rawShade, rawOf, sceneOf, setMovers } from './tile-ground.js';
import { lookUniforms } from './tile-look.js';

export const TRAFFIC_ON = params.get('traffic') !== '0';
const LOW = isMobile || liteLevel > 0, REACH = LOW ? 130 : 290, STEP = 1.5;
const H = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const CYCLE = 46; // s: 21 green, 2 clear, 21 for the other axis, 2 clear
export const signalSlot = (x, z) => Math.floor(H(Math.round(x / 70), Math.round(z / 70)) * 4); // junctions nearby share a clock
const green = (group, slot, t) => { const u = (t + slot * 11.5) % CYCLE; return group ? u > 23 && u < 43 : u < 20; };

const KIND = { // half length, half width, weight, top speed
  taxi: [2.3, 0.88, 0.34, 9.4], car: [2.3, 0.88, 0.27, 9.0], van: [2.4, 0.87, 0.17, 8.6], mini: [3.5, 1.02, 0.08, 8.8], bus: [6.0, 1.27, 0.09, 7.4], busY: [6.0, 1.27, 0.05, 7.4] };
const NAMES = Object.keys(KIND);

// ---------- lanes ----------
const sdf = (x, z) => rawShade(x, z, 0);
const grad = (x, z) => { const a = sdf(x + 1.6, z) - sdf(x - 1.6, z), b = sdf(x, z + 1.6) - sdf(x, z - 1.6), l = Math.hypot(a, b); return l < 0.25 ? null : [a / l, b / l]; };
function halfWidth(x, z, n) { // ride up to the middle of the road
  let best = sdf(x, z); for (let d = 1.2; d < 11; d += 1.2) { const s = sdf(x + n[0] * d, z + n[1] * d); if (s < best + 0.25) break; best = s; } return best;
}
const want = (half, lane) => (lane ? (half > 9.0 ? 7.7 : 0) : half < 3.3 ? 0 : Math.min(4.4, half - 1.5));
const tiles = new Map(); // tile -> paths
const used = new Map(), ukey = (x, z) => Math.floor(x / 4) * 8192 + Math.floor(z / 4);
const nearest = (x, z, tx, tz, r, skip) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of used.get(ukey(x + a * 4, z + b * 4)) || []) if (q[4] !== skip && Math.hypot(q[0] - x, q[1] - z) < r && (tx === undefined || q[2] * tx + q[3] * tz > 0.3)) return q; return null; };
export const nearLane = (x, z, r) => !!nearest(x, z, undefined, undefined, r, null);
function walk(x, z, lane, dir, id, limit) {
  const out = []; let n = grad(x, z), L = n && want(halfWidth(x, z, n), lane); if (!L) return out;
  for (let i = 0, d = null; i < limit; i++) {
    const tx = n[1] * dir, tz = -n[0] * dir; if (d && tx * d[0] + tz * d[1] < 0.72) break; // tighter than a car can turn
    d = [tx, tz]; let px = x + tx * STEP, pz = z + tz * STEP; n = grad(px, pz); if (!n) break;
    const w = want(halfWidth(px, pz, n), lane); if (!w) break; L += Math.max(-0.28, Math.min(0.28, w - L));
    const e = Math.max(-0.5, Math.min(0.5, L - sdf(px, pz))); px += n[0] * e; pz += n[1] * e;
    if (Math.abs(sdf(px, pz) - L) > 0.8 || rawSolid(px, pz) || rawShade(px, pz, 3) > -1.5) break;
    if (nearest(px, pz, d[0] * dir, d[1] * dir, 1.5, id)) break; // another path already runs here
    x = px; z = pz; out.push([x, z]);
    if (i > 24 && Math.hypot(x - out[0][0], z - out[0][1]) < 1.6) { out.closed = true; break; }
  }
  return out;
}
export function traceTraffic(name, rect) {
  if (!TRAFFIC_ON || tiles.has(name)) return;
  const D = groundData(), paths = [], cross = [];
  for (let i = 0; i < D.crossings.length; i += 7) { const c = D.crossings.subarray(i, i + 7); if (c[6] !== 32) cross.push([c[0], c[2], c[3], c[5], c[6]]); }
  for (const lane of LOW ? [0] : [0, 1]) for (let z = rect[1] + 3; z < rect[3]; z += 5) for (let x = rect[0] + 3; x < rect[2]; x += 5) {
    const s = sdf(x, z); if (s < 1.6 || s > 9) continue;
    const n = grad(x, z), L = n && want(halfWidth(x, z, n), lane); if (!L || Math.abs(s - L) > 2.6) continue;
    const sx = x + n[0] * (L - s), sz = z + n[1] * (L - s); if (rawSolid(sx, sz) || Math.abs(sdf(sx, sz) - L) > 0.6 || nearest(sx, sz, n[1], -n[0], 2.4, null)) continue;
    const id = name + paths.length, f = walk(sx, sz, lane, 1, id, 700); let pts = f;
    if (!f.closed) pts = [...walk(sx, sz, lane, -1, id, 400).reverse(), [sx, sz], ...f];
    if (pts.length < 34) continue;
    let mx = 0, mz = 0; for (const p of pts) { mx += p[0]; mz += p[1]; } mx /= pts.length; mz /= pts.length;
    if (mx < rect[0] || mx >= rect[2] || mz < rect[1] || mz >= rect[3]) continue; // the neighbour tile owns it
    paths.push(Object.assign(finish(pts, !!f.closed, id, cross, lane), { tile: name }));
  }
  tiles.set(name, paths);
  return paths.length;
}
function finish(pts, closed, id, cross, lane) {
  const N = pts.length, at = (i) => pts[closed ? (i + N) % N : Math.max(0, Math.min(N - 1, i))];
  const sm = pts.map((_, i) => [(at(i - 1)[0] + 2 * at(i)[0] + at(i + 1)[0]) / 4, (at(i - 1)[1] + 2 * at(i)[1] + at(i + 1)[1]) / 4]).map((p, i) => (rawSolid(p[0], p[1]) ? at(i) : p));
  const s = new Float32Array(N + 1); for (let i = 0; i < N; i++) { const a = sm[i], b = sm[(i + 1) % N]; s[i + 1] = s[i] + Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const len = closed ? s[N] : s[N - 1], lim = new Float32Array(N), box = [1e9, 1e9, -1e9, -1e9], stops = [];
  for (let i = 0; i < N; i++) {
    const a = sm[closed ? (i - 3 + N) % N : Math.max(0, i - 3)], b = sm[i], c = sm[closed ? (i + 3) % N : Math.min(N - 1, i + 3)];
    const u = Math.atan2(b[0] - a[0], b[1] - a[1]), v = Math.atan2(c[0] - b[0], c[1] - b[1]); let t = Math.abs(v - u); if (t > Math.PI) t = 2 * Math.PI - t;
    lim[i] = Math.max(2.6, Math.min(12, Math.sqrt(2.0 / Math.max(0.004, t / 4.5))));
    box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[0]); box[3] = Math.max(box[3], b[1]);
    const k = ukey(b[0], b[1]); if (!used.has(k)) used.set(k, []); const nx = sm[closed ? (i + 1) % N : Math.min(N - 1, i + 1)], m = Math.hypot(nx[0] - b[0], nx[1] - b[1]) || 1; used.get(k).push([b[0], b[1], (nx[0] - b[0]) / m, (nx[1] - b[1]) / m, id]);
  }
  for (const c of cross) { // where this lane runs over a pedestrian crossing
    if (Math.max(c[0], c[2]) < box[0] - 2 || Math.min(c[0], c[2]) > box[2] + 2 || Math.max(c[1], c[3]) < box[1] - 2 || Math.min(c[1], c[3]) > box[3] + 2) continue;
    const ex = c[2] - c[0], ez = c[3] - c[1];
    for (let i = 0; i + 1 < N; i++) { const p = sm[i], q = sm[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], det = dx * ez - dz * ex; if (Math.abs(det) < 1e-6) continue;
      const u = ((c[0] - p[0]) * ez - (c[1] - p[1]) * ex) / det, v = ((c[0] - p[0]) * dz - (c[1] - p[1]) * dx) / det; if (u < 0 || u > 1 || v < -0.05 || v > 1.05) continue;
      stops.push([s[i] + u * (s[i + 1] - s[i]) - 3.4, axisOf(ex, ez), signalSlot((c[0] + c[2]) / 2, (c[1] + c[3]) / 2), c[4]]); i += 4; }
  }
  return { pts: sm, s, len, lim, box, stops: stops.sort((a, b) => a[0] - b[0]), closed, id, lane, cars: null };
}
export const axisOf = (ex, ez) => (Math.abs(ex) > Math.abs(ez) ? 1 : 0); // crossing direction -> signal group of the road under it
export const lanePaths = () => [...tiles.values()].flat();
export function dropTraffic(name) {
  parked.delete(name); const l = tiles.get(name); if (!l) return; tiles.delete(name); const ids = new Set(l.map((p) => p.id));
  for (const [k, q] of used) { const r = q.filter((e) => !ids.has(e[4])); if (r.length) used.set(k, r); else used.delete(k); }
}

// ---------- cars ----------
function populate(P) {
  P.cars = []; let s = 4, i = 0; const wide = P.pts.reduce((a, p) => a + (sdf(p[0], p[1]) > 3.6 ? 1 : 0), 0) / P.pts.length > 0.7, seed = P.pts[0][0] + P.pts[0][1] * 3;
  while (s < P.len - 8) {
    let r = H(seed + i, i * 3.3), k = 0; while (k < NAMES.length - 1 && r > KIND[NAMES[k]][2]) r -= KIND[NAMES[k++]][2];
    if (!wide && NAMES[k].startsWith('bus')) k = 2; const K = KIND[NAMES[k]];
    P.cars.push({ k, s: s + K[0], v: 5, hl: K[0], vm: K[3] * (0.85 + 0.25 * H(i, seed)), seed: H(seed, i * 7.1), brk: 0, hid: false });
    s += K[0] * 2 + 3 + 21 * H(i * 1.7, seed + 2) ** 1.6; i++;
  }
  if (P.closed && P.cars.length > 1 && P.len - s < 0) P.cars.pop();
}
const idx = (P, s) => { const a = P.s; let lo = 0, hi = P.pts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= s) lo = m; else hi = m - 1; } return lo; };
function pos(P, s, out) {
  if (P.closed) s = ((s % P.len) + P.len) % P.len; else s = Math.max(0, Math.min(P.len - 0.01, s));
  const i = idx(P, s), a = P.pts[i], b = P.pts[P.closed ? (i + 1) % P.pts.length : Math.min(P.pts.length - 1, i + 1)], t = (s - P.s[i]) / Math.max(0.01, P.s[i + 1] - P.s[i]);
  out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; return i;
}
let assets = null, meshes = null, camR = [0, 0], fx = 0, fz = 0;
export function trafficAssets(get) { assets = get; }
const CAP = LOW ? [26, 22, 14, 6, 8, 4] : [90, 80, 50, 22, 24, 14], FARCAP = LOW ? 90 : 320, SWAP = LOW ? 34 : 52, CAST = 34;
// Kerbside vehicles share the moving ones' meshes: same draw, no lane.
const parked = new Map(); // tile -> [{ k, p, q, x, z, hl, col }]
const held = []; // spots somebody else's vehicle stands on: [x, z]
// A free kerbside space near (x, z), facing the way the traffic runs: for
// the player's own car. Nearest first, clear of crossings and moving lanes.
export function parkNear(x, z, reach = 120) {
  const D = groundData(), C = D.crossings; let best = null, bd = reach;
  for (let j = -reach; j <= reach; j += 2) for (let i = -reach; i <= reach; i += 2) {
    const d = Math.hypot(i, j); if (d >= bd) continue; const s = sdf(x + i, z + j); if (s < 0.3 || s > 2.6) continue;
    const n = grad(x + i, z + j); if (!n) continue; const px = x + i + n[0] * (1.25 - s), pz = z + j + n[1] * (1.25 - s), tx = n[1], tz = -n[0]; if (halfWidth(px, pz, n) < 4.6) continue;
    if (![-3, -1.5, 0, 1.5, 3].every((k) => Math.abs(sdf(px + tx * k, pz + tz * k) - 1.25) < 0.45 && !rawSolid(px + tx * k - n[0] * 2.4, pz + tz * k - n[1] * 2.4) && rawShade(px, pz, 3) < -4)) continue;
    let near = false; for (let k = 0; k < C.length && !near; k += 7) near = Math.min(Math.hypot(C[k] - px, C[k + 2] - pz), Math.hypot(C[k + 3] - px, C[k + 5] - pz)) < 9; if (near) continue;
    best = { x: px, z: pz, yaw: Math.atan2(tx, tz) }; bd = d;
  }
  if (best) held.push([best.x, best.z]); return best;
}
export function setParked(name, park) {
  const out = []; for (const [n, l] of Object.entries(park)) for (const t of l) { if (held.some((h) => Math.hypot(h[0] - t.x, h[1] - t.z) < KIND[n][0] + 3.2)) continue; const k = NAMES.indexOf(n); out.push({ k, x: t.x, y: t.y, z: t.z, yaw: t.yaw, hl: KIND[n][0], col: k === 1 ? PAINT[Math.floor(H(t.x, t.z) * PAINT.length)] : k === 2 ? PAINT[Math.floor(H(t.x, t.z) * 4)] : 0xffffff }); }
  parked.set(name, out);
}
const SIZE = [[1.0, 1.0, 1.0], [1.0, 1.0, 1.0], [0.98, 1.34, 1.04], [1.14, 1.75, 1.5], [1.43, 3.02, 2.58], [1.43, 3.02, 2.58]], HUE = [0xc4130b, 0, 0, 0xd8d0b2, 0xc41a10, 0xe3ae26]; // far stand-in, scaled from the saloon
function build() {
  const A = assets(), inst = (g, mat, cap, name) => { g.setAttribute('iBrk', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(g, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = name; m.frustumCulled = false; m.receiveShadow = true; m.count = 0; m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); outdoor.add(m); return m; };
  meshes = NAMES.map((n, k) => { const m = inst(A.geos[n].clone(), A.mat, CAP[k], 'traffic-' + n); m.castShadow = true; m.onBeforeShadow = () => { m.userData.all = m.count; m.count = m.userData.near || 0; }; m.onAfterShadow = () => { m.count = m.userData.all; }; return m; }); // the nearest are first in the buffer
  meshes.far = inst(A.geos.farCar.clone(), A.mat, FARCAP, 'traffic-far');
  const pad = new THREE.InstancedMesh(A.geos.pad, A.contact, 200); pad.frustumCulled = false; pad.count = 0; pad.name = 'traffic-pads'; pad.instanceMatrix.setUsage(THREE.DynamicDrawUsage); outdoor.add(pad); meshes.pad = pad;
}
const PA = [0, 0], PB = [0, 0], PC = [0, 0], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), C = new THREE.Color(), dirV = new THREE.Vector3();
const PAINT = [0xe4e4e0, 0xdadbd9, 0xb7babb, 0xc9c7bd, 0x4b5056, 0x5d6369, 0x8a8f94, 0x3d5a86, 0x8a3029, 0xe9e7df]; // pale metallics first: that is what is on these roads, and a near-black one reads as a hole
const unseen = (x, z) => { const dx = x - camR[0], dz = z - camR[1], d = Math.hypot(dx, dz); return d > 120 || (d > 14 && (dx * fx + dz * fz) / d < 0.1); };
function drive(P, dt, t, px, pz) {
  const cars = P.cars, n = cars.length;
  for (let i = 0; i < n; i++) {
    const c = cars[i]; if (c.hid) { // parked out of sight at the start of an open lane
      const last = cars.reduce((m, o) => (o.hid || o === c ? m : Math.min(m, o.s - o.hl)), 1e9); pos(P, c.hl, PA); if (last > c.hl * 2 + 5 && unseen(PA[0], PA[1])) { c.hid = false; c.s = c.hl; c.v = 5; } continue; }
    let gap = 1e9; for (let j = 1; j < n; j++) { const o = cars[(i + j) % n]; if (o.hid) continue; let d = o.s - c.s; if (P.closed) d = (d + P.len) % P.len; else if (d <= 0) continue; gap = Math.min(gap, d - c.hl - o.hl - 1.7); if (P.closed) break; }
    const ss = P.closed ? ((c.s % P.len) + P.len) % P.len : c.s, brake = c.v * c.v / 6.4;
    for (const st of P.stops) { let d = st[0] - ss - c.hl; if (P.closed && d < -P.len / 2) d += P.len; if (d > -0.6 && d < 40 && d + 1.2 > brake && !green(st[1] ^ 1, st[2], t)) { gap = Math.min(gap, d); break; } }
    if (!P.closed) { const d = P.len - ss - c.hl - 1; if (d < 1.5) { pos(P, ss, PA); if (unseen(PA[0], PA[1])) { c.hid = true; continue; } } gap = Math.min(gap, d); }
    const k = pos(P, ss, PA), a = P.pts[k], b = P.pts[P.closed ? (k + 1) % P.pts.length : Math.min(P.pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    const rx = px - PA[0], rz = pz - PA[1], f = rx * ux + rz * uz, lat = Math.abs(rx * uz - rz * ux); if (f > 0 && f < c.hl + 5 + c.v * 1.6 && lat < KIND[NAMES[c.k]][1] + 0.9) gap = Math.min(gap, f - c.hl - 1.6);
    let v = Math.min(c.vm, P.lim[k], P.lim[P.closed ? (k + 4) % P.pts.length : Math.min(P.pts.length - 1, k + 4)], gap <= 0.05 ? 0 : Math.sqrt(3.6 * gap) * 0.9);
    const old = c.v; c.v = v > c.v ? Math.min(v, c.v + 1.7 * dt) : Math.max(v, c.v - 5.5 * dt); c.brk += ((c.v < 0.4 || c.v < old - 0.6 * dt ? 1 : 0) - c.brk) * Math.min(1, dt * 6);
    c.s += c.v * dt; if (P.closed && c.s > P.len) { c.s -= P.len; }
  }
  if (!P.closed) cars.sort((a, b) => a.s - b.s);
}
let loud = 0; export const trafficLoud = () => loud; // how much moving traffic is heard here
export const trafficStats = () => ({ paths: [...tiles.values()].reduce((a, l) => a + l.length, 0), closed: [...tiles.values()].reduce((a, l) => a + l.filter((p) => p.closed).length, 0), metres: Math.round([...tiles.values()].reduce((a, l) => a + l.reduce((b, p) => b + p.len, 0), 0)), drawn: meshes ? meshes.reduce((a, m) => a + m.count, 0) : 0, far: meshes ? meshes.far.count : 0 });
export function updateTraffic(dt) {
  if ((!tiles.size && !parked.size) || !assets) return; if (!meshes) build();
  camera.getWorldDirection(dirV); fx = dirV.x; fz = dirV.z; const c0 = rawOf(camera.position.x, camera.position.z); camR = c0;
  const P0 = rawOf(charPos.x, charPos.z), t = lookUniforms.uTime.value, movers = [], show = []; loud = 0;
  const near = []; for (const l of tiles.values()) for (const P of l) { const dx = Math.max(P.box[0] - c0[0], 0, c0[0] - P.box[2]), dz = Math.max(P.box[1] - c0[1], 0, c0[1] - P.box[3]), d = Math.hypot(dx, dz); if (d < REACH) near.push([d, P]); }
  // In view (with a margin), or close enough to the player to throw a shadow into it.
  const hf = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + 0.2, fl = Math.hypot(fx, fz) || 1, cosF = fl < 0.35 ? -1 : Math.cos(Math.min(Math.PI, hf)), vx = fx / fl, vz = fz / fl;
  const see = (x, z, hl) => { const dx = x - c0[0], dz = z - c0[1], d = Math.hypot(dx, dz); return d > REACH ? 0 : Math.hypot(x - P0[0], z - P0[1]) < CAST ? 1 : d < hl + 3 || (dx * vx + dz * vz) / d > cosF - hl / d ? 2 : 0; };
  for (const [, P] of near) {
    if (!P.cars) { populate(P); for (let k = 0; k < 60; k++) drive(P, 0.25, t - 15 + k * 0.25, 1e9, 1e9); } // settle the queues before the first look
    drive(P, dt, t, P0[0], P0[1]);
    for (const c of P.cars) {
      if (c.hid) continue; pos(P, c.s, PC); const d = Math.hypot(PC[0] - c0[0], PC[1] - c0[1]), w = see(PC[0], PC[1], c.hl); if (d < REACH) loud += (c.v / 8) * (c.hl > 4 ? 2.2 : 1) / (1 + d * d / 30); if (!w) continue;
      pos(P, c.s + c.hl * 0.62, PA); pos(P, c.s - c.hl * 0.62, PB); const x = (PA[0] + PB[0]) / 2, z = (PA[1] + PB[1]) / 2, ya = rawGround(PA[0], PA[1]), yb = rawGround(PB[0], PB[1]), yaw = Math.atan2(PA[0] - PB[0], PA[1] - PB[1]);
      show.push({ d: w === 1 ? d - 1000 : d, k: c.k, x, y: (ya + yb) / 2, z, yaw, pitch: -Math.atan2(ya - yb, c.hl * 1.24), brk: c.brk, hl: c.hl, col: c.k === 1 ? PAINT[Math.floor(c.seed * PAINT.length)] : c.k === 2 ? PAINT[Math.floor(c.seed * 4)] : 0xffffff });
      if (Math.abs(x - P0[0]) < 9 && Math.abs(z - P0[1]) < 9) for (let u = -c.hl + 0.9; u <= c.hl - 0.8; u += 1.1) movers.push([x + Math.sin(yaw) * u, z + Math.cos(yaw) * u, KIND[NAMES[c.k]][1]]);
    }
  }
  setMovers(movers);
  for (const l of parked.values()) for (const c of l) { const w = see(c.x, c.z, c.hl); if (w) { const d = Math.hypot(c.x - c0[0], c.z - c0[1]); show.push({ ...c, d: w === 1 ? d - 1000 : d, pitch: 0, brk: 0 }); } }
  show.sort((a, b) => a.d - b.d); const n = NAMES.map(() => 0), cast = NAMES.map(() => 0); let nf = 0, np = 0;
  for (const c of show) {
    const d = c.d < -400 ? c.d + 1000 : c.d, full = d < SWAP && n[c.k] < CAP[c.k]; if (!full && nf >= FARCAP) continue;
    p.set(...sceneOf(c.x, c.y, c.z)); e.set(c.pitch, c.yaw, 0); q.setFromEuler(e);
    const m = full ? meshes[c.k] : meshes.far, i = full ? n[c.k]++ : nf++; if (full && c.d < 0) cast[c.k] = i + 1;
    m.setMatrixAt(i, M.compose(p, q, full ? one : sc.set(...SIZE[c.k]))); m.geometry.attributes.iBrk.setX(i, c.brk); m.setColorAt(i, C.setHex(full ? c.col : HUE[c.k] || c.col));
    if (d < 60 && np < 200) { p.y += 0.035; sc.set(KIND[NAMES[c.k]][1] * 2.75, 1, c.hl * 2.2); meshes.pad.setMatrixAt(np++, M.compose(p, q, sc)); }
  }
  const flush = (m, k) => { m.count = k; m.visible = k > 0; for (const a of [m.instanceMatrix, m.geometry.attributes.iBrk, m.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; } };
  meshes.forEach((m, k) => { m.userData.near = cast[k]; flush(m, n[k]); }); flush(meshes.far, nf); flush(meshes.pad, np);
}
