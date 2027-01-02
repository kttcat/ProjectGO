// 52-hydro: generation-time hydrology field (2026-12-18 hydrology
// prototype integrated). Priority-flood depression filling + D8
// steepest-descent routing + flow accumulation baked once at startup
// over heightAt (same source as terrain/landings); runtime is zero
// simulation — only tide/flood visual response moves.
// Outputs from the one field: stream ribbons (width by log
// accumulation), springs (stream heads), cascades (drop > 0.35),
// riffles (drop 0.10-0.35, foam stones), estuary widening into
// lagoon #2bb8b0 where streams meet the shore, wetland discs +
// reeds on low mid-accumulation cells. Domain is the outer ring
// (village core, river band, approach, road arms, expansion
// clusters and the lake are masked out — streams never cross
// gameplay). ?tide=-1..1 pins water level, ?flood=1 shows the
// pre-baked wide-ribbon response (same field, width x1.85).
// Streams, springs, cascades and wetlands are draped: every vertex
// stands on its own ground height and the rims fade (51-geo). Only the
// estuary pools at sea level are flat and move with the tide; when the
// tide moved all of them, the inland ones sank into the grass twice a
// cycle and came back as scraps.
// Rollback: ?nohydro=1 (40-gfx flag). Calls: streams 1 + tide
// discs 1 + foam/stones/reeds 1 (+1 flood ribbon when shown).
import * as THREE from 'three';
import { mergeColored, mergeGeos, drapedDisc, drapedRibbon, vcMat, M4, smooth01, clamp01 } from './51-geo.js';

export function bakeHydroField(heightAt, seaY, riverMouth = () => 1) {
  const t0 = performance.now();
  const N = 51, EXT = 19, step = (EXT * 2) / (N - 1);
  const idx = (i, j) => j * N + i;
  const H = new Float32Array(N * N), mask = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -EXT + i * step, z = -EXT + j * step;
    H[idx(i, j)] = heightAt(x, z);
    const r = Math.hypot(x, z);
    let m = r > 6.6 && r < 19.4;
    if (Math.hypot(x + 10.5, z + 9.5) < 4.4) m = false; // lake
    if (Math.hypot(x - 12.2, z + 9.8) < 2.8) m = false; // temple terrace (57)
    if (Math.abs(z - 7.2) < 1.7 && Math.abs(x) < 13.5) m = false; // river
    if (riverMouth(x, z) < 0.3) m = false; // the river's last stretch to the sea
    if (Math.abs(x - 3.5) < 1.2 && z > 3.5) m = false; // approach
    if (Math.abs(z) < 1.1 && Math.abs(x) < 10) m = false; // road arms
    if (Math.abs(Math.abs(x) - 9.5) < 3.2 && Math.abs(z) < 6.0) m = false; // expansion
    mask[idx(i, j)] = m ? 1 : 0;
  }
  // Priority-flood: seed from mask boundary / shore cells, fill
  // depressions so every cell drains.
  const filled = new Float32Array(H);
  const seen = new Uint8Array(N * N);
  const heap = []; // [h, cell] min-heap
  const push = (h, c) => {
    heap.push([h, c]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let m = i; const l = i * 2 + 1, r = l + 1;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  let filledCells = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (!mask[idx(i, j)]) continue;
    const edge = DIRS.some(([di, dj]) => {
      const a = i + di, b = j + dj;
      return a < 0 || b < 0 || a >= N || b >= N || !mask[idx(a, b)];
    });
    if (edge || H[idx(i, j)] < seaY + 0.25) { seen[idx(i, j)] = 1; push(H[idx(i, j)], idx(i, j)); }
  }
  while (heap.length) {
    const [h, c] = pop();
    const ci = c % N, cj = (c / N) | 0;
    for (const [di, dj] of DIRS) {
      const a = ci + di, b = cj + dj;
      if (a < 0 || b < 0 || a >= N || b >= N) continue;
      const n = idx(a, b);
      if (!mask[n] || seen[n]) continue;
      seen[n] = 1;
      filled[n] = Math.max(H[n], h + 0.001);
      if (filled[n] > H[n] + 0.001) filledCells++;
      push(filled[n], n);
    }
  }
  // D8 receiver: steepest descent on the filled surface.
  const recv = new Int32Array(N * N).fill(-1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = idx(i, j);
    if (!mask[c]) continue;
    let best = 0;
    for (const [di, dj] of DIRS) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= N || b >= N) continue;
      const n = idx(a, b);
      if (!mask[n]) continue;
      const slope = (filled[c] - filled[n]) / Math.hypot(di, dj);
      if (slope > best) { best = slope; recv[c] = n; }
    }
  }
  // Flow accumulation in descending filled-height order.
  const acc = new Float32Array(N * N).fill(1);
  const order = [];
  for (let c = 0; c < N * N; c++) if (mask[c]) order.push(c);
  order.sort((a, b) => filled[b] - filled[a]);
  let maxAcc = 0;
  for (const c of order) {
    if (recv[c] >= 0) acc[recv[c]] += acc[c];
    if (acc[c] > maxAcc) maxAcc = acc[c];
  }
  return {
    N, EXT, step, H, filled, mask, recv, acc, maxAcc, filledCells,
    bakeMs: Math.round(performance.now() - t0),
    xy: (c) => [-EXT + (c % N) * step, -EXT + ((c / N) | 0) * step],
  };
}

export function createHydro({ paper, water = (m) => m, riverMouth, heightAt, seedMgr, seaY, tidePin = null, floodOn = false }) {
  const group = new THREE.Group();
  group.name = 'hydro';
  const rand = seedMgr.stream('hydro');
  const F = bakeHydroField(heightAt, seaY, riverMouth);
  const { N, mask, recv, acc, H } = F;
  // Stream threshold: adaptive so every seed gets a readable network
  // without flooding the ring (prototype acc>=42 on a 97x97 grid).
  const accs = [];
  for (let c = 0; c < N * N; c++) if (mask[c]) accs.push(acc[c]);
  accs.sort((a, b) => b - a);
  const thresh = Math.max(7, accs[Math.min(240, accs.length - 1)] || 7);
  const isStream = (c) => mask[c] && acc[c] >= thresh;
  const upstream = new Int32Array(N * N);
  for (let c = 0; c < N * N; c++) if (isStream(c) && recv[c] >= 0 && isStream(recv[c])) upstream[recv[c]]++;
  let streamCells = 0;
  for (let c = 0; c < N * N; c++) if (isStream(c)) streamCells++;

  const lag = new THREE.Color(0x2bb8b0), pale = new THREE.Color(0x9fd8d2), spring = new THREE.Color(0xbfeee8);
  const widthOf = (c, wide) => (0.16 + 0.30 * Math.log10(Math.max(1, acc[c] / thresh) + 1)) * (wide ? 1.85 : 1)
    * (H[c] < 0.25 ? 1.7 : 1); // estuary widening
  const colorOf = (c) => H[c] < 0.25
    ? lag.clone().lerp(pale, 0.15)
    : pale.clone().lerp(lag, clamp01(acc[c] / (thresh * 6)) * 0.7);

  // Trace ribbons from stream heads, longest accumulation first;
  // visited cells are not re-traced (tributaries join visually).
  const heads = [];
  for (let c = 0; c < N * N; c++) if (isStream(c) && upstream[c] === 0) heads.push(c);
  heads.sort((a, b) => acc[b] - acc[a]);
  const visited = new Uint8Array(N * N);
  const streamGeos = [], floodGeos = [], tideGeos = [], foamParts = [];
  let springs = 0, cascades = 0, riffles = 0;
  const onGround = (lift) => (x, z) => Math.max(heightAt(x, z), seaY) + lift;
  const disc = (x, z, r, color, lift = 0.075) => streamGeos.push(drapedDisc(x, z, r, color, onGround(lift), { phase: x * 1.7 + z }));
  for (const head of heads) {
    if (visited[head]) continue;
    const cells = [];
    let c = head, guard = 0;
    while (c >= 0 && isStream(c) && guard++ < 90) {
      cells.push(c);
      if (visited[c] && c !== head) break;
      visited[c] = 1;
      c = recv[c];
    }
    if (cells.length < 3) continue;
    springs++;
    const [sx, sz] = F.xy(cells[0]);
    disc(sx, sz, 0.5, spring, 0.085);
    const pts = cells.map((cc) => {
      const [x, z] = F.xy(cc);
      return { x, y: Math.max(H[cc], seaY + 0.02) + 0.07, z, w: widthOf(cc, false), c: cc };
    });
    // Light smoothing against D8 right angles (prototype limitation):
    // one Chaikin pass on positions, widths/heights follow.
    const sm = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      sm.push({ x: a.x * 0.72 + b.x * 0.28, y: a.y * 0.72 + b.y * 0.28, z: a.z * 0.72 + b.z * 0.28, w: a.w, c: a.c });
      sm.push({ x: a.x * 0.28 + b.x * 0.72, y: a.y * 0.28 + b.y * 0.72, z: a.z * 0.28 + b.z * 0.72, w: b.w, c: b.c });
    }
    sm.push(pts[pts.length - 1]);
    sm.forEach((p, i) => { p.w *= smooth01(0.25 + i / 4); }); // a stream starts thin
    streamGeos.push(drapedRibbon(sm, (t, i) => colorOf(sm[i].c), onGround(0.07)));
    floodGeos.push(drapedRibbon(sm.map((p) => ({ ...p, w: p.w * 1.85 })), (t, i) => colorOf(sm[i].c), onGround(0.11)));
    // Cascades / riffles from cell-to-cell drop.
    for (let i = 0; i + 1 < cells.length; i++) {
      const drop = H[cells[i]] - H[cells[i + 1]];
      const [x, z] = F.xy(cells[i + 1]);
      const y = Math.max(H[cells[i + 1]], seaY) + 0.1;
      if (drop > 0.35) {
        cascades++;
        disc(x, z, 0.55, new THREE.Color(0xffffff), 0.09);
      } else if (drop > 0.10 && riffles < 90) {
        riffles++;
        for (let s = 0; s < 3; s++) {
          const a = rand() * Math.PI * 2, rr = rand() * 0.35;
          foamParts.push([new THREE.DodecahedronGeometry(0.13 + rand() * 0.12, 0),
            s ? 0x8a8d84 : 0xfdf6e9,
            M4(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr, rand() * 3, rand() * 3, 0, 1, 0.65, 1)]);
        }
      }
    }
    // Estuary disc where the stream reaches the shore.
    const last = cells[cells.length - 1];
    if (H[last] < 0.35) {
      const [x, z] = F.xy(last);
      tideGeos.push(drapedDisc(x, z, 1.0, lag, () => seaY + 0.16, { phase: x + z * 1.3 }));
    }
  }
  // Wetland discs + reeds: low cells with moderate accumulation.
  let wetlands = 0;
  for (let c = 0; c < N * N && wetlands < 42; c++) {
    if (!mask[c] || H[c] < seaY + 0.15 || H[c] > seaY + 0.95) continue;
    if (acc[c] < thresh * 0.35 || acc[c] > thresh * 2.2) continue;
    if ((c * 2654435761 >>> 0) % 7 !== 0) continue; // deterministic thinning
    const [x, z] = F.xy(c);
    disc(x, z, 0.85 + rand() * 0.5, lag.clone().lerp(new THREE.Color(0x4a6b4a), 0.45), 0.06);
    for (let s = 0; s < 6; s++) {
      const a = rand() * Math.PI * 2, rr = 0.3 + rand() * 0.6;
      foamParts.push([new THREE.ConeGeometry(0.06, 0.85, 4), s % 2 ? 0x5d9a4a : 0x9db86a,
        M4(x + Math.cos(a) * rr, H[c] + 0.38, z + Math.sin(a) * rr, (rand() - 0.5) * 0.4, a, (rand() - 0.5) * 0.4)]);
    }
    wetlands++;
  }

  const wet = (opacity) => {
    const m = vcMat(paper, { double: true, opacity });
    m.depthWrite = false; // layers of thin water, no fighting over depth
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
    return water(m, { scale: 0.3, lean: 0.28, rough: 0.16, key: 'stream' });
  };
  const waterMat = wet(0.94);
  if (streamGeos.length) {
    const m = new THREE.Mesh(mergeGeos(streamGeos), waterMat);
    m.name = 'hydro-streams'; m.frustumCulled = false;
    group.add(m);
  }
  let floodMesh = null;
  if (floodGeos.length) {
    floodMesh = new THREE.Mesh(mergeGeos(floodGeos), waterMat);
    floodMesh.name = 'hydro-flood';
    floodMesh.frustumCulled = false;
    floodMesh.visible = floodOn;
    group.add(floodMesh);
  }
  let tideMesh = null;
  if (tideGeos.length) {
    tideMesh = new THREE.Mesh(mergeGeos(tideGeos), wet(0.88));
    tideMesh.name = 'hydro-tide';
    tideMesh.frustumCulled = false;
    group.add(tideMesh);
  }
  if (foamParts.length) {
    const m = new THREE.Mesh(mergeColored(foamParts), vcMat(paper));
    m.name = 'hydro-riffle';
    m.frustumCulled = false;
    group.add(m);
  }
  const stats = {
    bakeMs: F.bakeMs, filledCells: F.filledCells, maxAcc: Math.round(F.maxAcc),
    thresh: Math.round(thresh), streamCells, springs, cascades, riffles, wetlands,
  };
  return {
    group, stats, field: F,
    update(nowMs) {
      if (!tideMesh) return;
      const tide = tidePin !== null ? tidePin : Math.sin(nowMs / 90000) * 0.55;
      tideMesh.position.y = tide * 0.16;
    },
  };
}
