// 46-reef-cloud: iso-surface ambient props (uyu 2026-12-18).
// Shore reef rocks use dual contouring (QEF, sharp paper facets,
// ~1/3 the tris of marching at the same grid); clouds use marching
// contouring over a metaball SDF (smooth smin fusion parametric
// geometry cannot seam). Both geometries are baked once at startup
// and instanced: +2 draw calls total. Rollback: ?noreefcloud=1.

const smin = (a, b, k) => {
  const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k));
  return b * (1 - h) + a * h - k * h * (1 - h);
};
// World-seeded noise (seed ticket): SEED_OFF set by createReefCloud
// from the world seed so reef/cloud shapes differ per world; 0 =
// legacy unseeded shapes (?noseednoise=1 in 40-gfx).
let SEED_OFF = 0;
const hash3 = (x, y, z) => {
  let h = (x * 374761393 + y * 668265263 + z * 1274126177 + SEED_OFF) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const s = (t) => t * t * (3 - 2 * t), sx = s(fx), sy = s(fy), sz = s(fz);
  let r = 0;
  for (const [dx, dy, dz, w] of [
    [0, 0, 0, (1 - sx) * (1 - sy) * (1 - sz)], [1, 0, 0, sx * (1 - sy) * (1 - sz)],
    [0, 1, 0, (1 - sx) * sy * (1 - sz)], [1, 1, 0, sx * sy * (1 - sz)],
    [0, 0, 1, (1 - sx) * (1 - sy) * sz], [1, 0, 1, sx * (1 - sy) * sz],
    [0, 1, 1, (1 - sx) * sy * sz], [1, 1, 1, sx * sy * sz],
  ]) r += hash3(ix + dx, iy + dy, iz + dz) * w;
  return r;
};

// Reef: three smin-merged displaced ellipsoids, clipped by facet
// planes so dual contouring has sharp ridges to preserve.
const REEF_PLANES = [[0.8, 0.5, 0.3, 1.05], [-0.7, 0.6, -0.2, 0.95], [0.2, -0.9, 0.4, 0.62], [-0.3, 0.4, 0.85, 0.95], [0.5, 0.2, -0.85, 0.92]];
const reefSDF = (x, y, z) => {
  let d = Math.hypot(x / 1.15, y / 0.55, z / 0.8) - 1 + (vnoise(x * 2.4 + 3, y * 2.4, z * 2.4) - 0.5) * 0.4;
  d = smin(d, Math.hypot((x - 0.9) / 0.6, (y + 0.15) / 0.45, (z - 0.3) / 0.55) - 1 + (vnoise(x * 3 + 7, y * 3, z * 3) - 0.5) * 0.35, 0.35);
  d = smin(d, Math.hypot((x + 0.85) / 0.5, (y + 0.2) / 0.4, (z + 0.35) / 0.5) - 1, 0.3);
  for (const [a, b, c, w] of REEF_PLANES) {
    const l = Math.hypot(a, b, c);
    d = Math.max(d, (a * x + b * y + c * z) / l - w);
  }
  return d;
};

// Cloud: five metaball puffs, flat base cut.
const sph = (x, y, z, c, r) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
const cloudSDF = (x, y, z) => {
  let d = sph(x, y, z, [0, 0, 0], 0.85);
  d = smin(d, sph(x, y, z, [-0.95, -0.12, 0.1], 0.58), 0.45);
  d = smin(d, sph(x, y, z, [0.95, -0.1, -0.05], 0.62), 0.45);
  d = smin(d, sph(x, y, z, [0.35, 0.42, 0.15], 0.55), 0.4);
  d = smin(d, sph(x, y, z, [-0.4, 0.35, -0.2], 0.48), 0.4);
  return Math.max(d, -(y + 0.42));
};

const CORN = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const lerpP = (a, va, b, vb) => {
  const t = va / (va - vb);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};

function gridOf(f, min, max, n) {
  const d = [(max[0] - min[0]) / n, (max[1] - min[1]) / n, (max[2] - min[2]) / n];
  const val = new Float32Array((n + 1) ** 3);
  const idx = (i, j, k) => i + (n + 1) * (j + (n + 1) * k);
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++)
    val[idx(i, j, k)] = f(min[0] + i * d[0], min[1] + j * d[1], min[2] + k * d[2]);
  const P = (i, j, k) => [min[0] + i * d[0], min[1] + j * d[1], min[2] + k * d[2]];
  return { val, idx, P, d, n };
}

const grad = (f, p) => {
  const e = 1e-3;
  const g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]),
    f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]),
    f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)];
  const l = Math.hypot(g[0], g[1], g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
};

// Dual contouring: one QEF vertex per sign-change cell, quad per
// sign-change grid edge. QEF solved by normal equations + reg,
// clamped into the cell (qef audit: SVD not worth it).
function dualContour(f, min, max, n) {
  const { val, idx, P, d } = gridOf(f, min, max, n);
  const cellVert = new Map(), verts = [];
  const key = (i, j, k) => i + ',' + j + ',' + k;
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cv = CORN.map((c) => val[idx(i + c[0], j + c[1], k + c[2])]);
    const cross = [];
    for (const [a, b] of EDGES) if ((cv[a] < 0) !== (cv[b] < 0))
      cross.push(lerpP(P(i + CORN[a][0], j + CORN[a][1], k + CORN[a][2]), cv[a],
        P(i + CORN[b][0], j + CORN[b][1], k + CORN[b][2]), cv[b]));
    if (!cross.length) continue;
    const c = [0, 1, 2].map((a) => cross.reduce((s, p) => s + p[a], 0) / cross.length);
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bb = [0, 0, 0], reg = 0.01;
    for (const p of cross) {
      const nn = grad(f, p);
      const ndp = nn[0] * p[0] + nn[1] * p[1] + nn[2] * p[2];
      for (let r = 0; r < 3; r++) {
        for (let s = 0; s < 3; s++) A[r][s] += nn[r] * nn[s];
        bb[r] += nn[r] * ndp;
      }
    }
    for (let r = 0; r < 3; r++) { A[r][r] += reg; bb[r] += reg * c[r]; }
    const M = A.map((row, r) => [...row, bb[r]]);
    for (let col = 0; col < 3; col++) {
      let piv = col;
      for (let r = col + 1; r < 3; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      [M[col], M[piv]] = [M[piv], M[col]];
      for (let r = 0; r < 3; r++) {
        if (r === col) continue;
        const fac = M[r][col] / M[col][col];
        for (let s = col; s < 4; s++) M[r][s] -= fac * M[col][s];
      }
    }
    let v = [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
    const lo = P(i, j, k);
    v = v.map((x, a) => Math.min(Math.max(x, lo[a]), lo[a] + d[a]));
    cellVert.set(key(i, j, k), verts.length);
    verts.push(v);
  }
  const indices = [];
  // Quad around each sign-change edge, wound by the sign direction.
  const quad = (cells, flip) => {
    const ids = cells.map(([i, j, k]) => cellVert.get(key(i, j, k)));
    if (ids.some((x) => x === undefined)) return;
    if (flip) indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    else indices.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
  };
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i < n; i++) {
    if ((val[idx(i, j, k)] < 0) === (val[idx(i + 1, j, k)] < 0)) continue;
    quad([[i, j - 1, k - 1], [i, j, k - 1], [i, j, k], [i, j - 1, k]], val[idx(i, j, k)] < 0);
  }
  for (let k = 0; k <= n; k++) for (let j = 0; j < n; j++) for (let i = 0; i <= n; i++) {
    if ((val[idx(i, j, k)] < 0) === (val[idx(i, j + 1, k)] < 0)) continue;
    quad([[i - 1, j, k - 1], [i - 1, j, k], [i, j, k], [i, j, k - 1]], val[idx(i, j, k)] < 0);
  }
  for (let k = 0; k < n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    if ((val[idx(i, j, k)] < 0) === (val[idx(i, j, k + 1)] < 0)) continue;
    quad([[i - 1, j - 1, k], [i, j - 1, k], [i, j, k], [i - 1, j, k]], val[idx(i, j, k)] < 0);
  }
  return { verts, indices };
}

export function createReefCloud({ THREE, paper, seaY, shoreR = 15, seedOff = 0, clouds = true }) {
  SEED_OFF = seedOff | 0;
  const group = new THREE.Group();
  // Reef geometry (dual contouring), vertex-coloured: wet dark base,
  // warm grey body, mossy top.
  const reef = dualContour(reefSDF, [-2, -0.9, -1.3], [2, 0.9, 1.3], 14);
  const reefGeo = new THREE.BufferGeometry();
  const rpos = [], rcol = [];
  const cWet = new THREE.Color(0x6e6257), cRock = new THREE.Color(0x9a8d7a), cMoss = new THREE.Color(0x7d9b6a);
  for (const v of reef.verts) {
    rpos.push(v[0], v[1], v[2]);
    const c = v[1] < -0.15 ? cWet : v[1] > 0.28 ? cMoss : cRock;
    rcol.push(c.r, c.g, c.b);
  }
  reefGeo.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
  reefGeo.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
  reefGeo.setIndex(reef.indices);
  const reefMat = paper(0xffffff); reefMat.vertexColors = true;
  const REEFS = 9;
  const reefMesh = new THREE.InstancedMesh(reefGeo, reefMat, REEFS);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < REEFS; i++) {
    const a = (i / REEFS) * Math.PI * 2 + (hash3(i, 7, 1) - 0.5) * 0.5;
    const r = shoreR + 0.9 + hash3(i, 3, 9) * 1.6; // offshore of the waterline (big-island shoreR)
    dummy.position.set(Math.cos(a) * r, seaY + 0.32, Math.sin(a) * r);
    dummy.rotation.set(0, hash3(i, 5, 2) * Math.PI * 2, 0);
    const s = 0.55 + hash3(i, 11, 4) * 0.6;
    dummy.scale.set(s, s * (0.7 + hash3(i, 13, 6) * 0.5), s);
    dummy.updateMatrix();
    reefMesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(reefMesh);

  // Metaball clouds are superseded by 58-sky cumulus; clouds:false
  // (sky on) skips this mesh entirely. ?nosky=1 restores it.
  const CLOUDS = 5;
  let cloudMesh = null, cloudSeeds = [], cloudTris = 0;
  if (clouds) {
  // Cloud geometry (metaball SDF, dual contouring), basic white so
  // warm light does not read as stone (marching2 audit).
  const cloud = dualContour(cloudSDF, [-2, -0.7, -1.2], [2, 1.3, 1.2], 13);
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.Float32BufferAttribute(cloud.verts.flat(), 3));
  cloudGeo.setIndex(cloud.indices);
  cloudTris = cloud.indices.length / 3;
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  const CLOUDS = 5;
  cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUDS);
  cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cloudSeeds = [];
  for (let i = 0; i < CLOUDS; i++) {
    cloudSeeds.push({
      // North backdrop only (big-island ticket): full-circle orbit
      // put clouds in the south foreground of the pulled-back
      // default camera, DOF-blurring a white/pink wash over the
      // whole island. Oscillate over the bay instead.
      a: -Math.PI / 2 + (hash3(i, 21, 3) - 0.5) * 1.9,
      r: 26 + hash3(i, 23, 5) * 14,
      y: 18 + hash3(i, 29, 7) * 6,
      s: 0.8 + hash3(i, 31, 9) * 0.55,
      speed: 0.004 + hash3(i, 37, 11) * 0.004,
    });
  }
  group.add(cloudMesh);
  }
  const update = (nowMs) => {
    if (!cloudMesh) return;
    for (let i = 0; i < CLOUDS; i++) {
      const c = cloudSeeds[i];
      const a = c.a + Math.sin(nowMs * 0.001 * c.speed * 6) * 0.35; // sway, stay north
      dummy.position.set(Math.cos(a) * c.r, c.y, Math.sin(a) * c.r);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(c.s, c.s * 0.72, c.s);
      dummy.updateMatrix();
      cloudMesh.setMatrixAt(i, dummy.matrix);
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return {
    group, update,
    stats: { reefTris: reef.indices.length / 3, cloudTris, reefs: REEFS, clouds: cloudMesh ? CLOUDS : 0 },
  };
}
