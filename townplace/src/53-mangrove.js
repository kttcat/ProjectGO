// 53-mangrove: NE estuary mangrove set (2026-12-18 mangrove
// prototype integrated; habitat's simple wet-shore fringe stays,
// this is the detailed cluster). Arched two-segment prop roots
// (straight stilts read as houses — the arch is the tell),
// pneumatophore breathing-root carpet (tips break the surface at
// high tide), quantized mudflat height bands, propagules, and
// little egrets (black beak/legs, yellow feet) wading the flat.
// Trees + mudflat bake into one static mesh; pneumatophores one
// InstancedMesh; egrets one InstancedMesh at 20 Hz. Placement: NE
// shore sector, clear of village/river/bridge axis/lake/stacks;
// tombolo root is further north-east and stays clear.
// Rollback: ?nomangrove=1. Calls: 3.
import * as THREE from 'three';
import { mergeColored, mergeGeos, vcMat, M4, limb, smooth01, clamp01 } from './51-geo.js';

function mangroveTreeParts(rand, x, y, z, s, ry) {
  const parts = [];
  const cos = Math.cos(ry), sin = Math.sin(ry);
  const L = (lx, ly, lz) => new THREE.Vector3(
    x + (lx * cos + lz * sin) * s, y + ly * s, z + (-lx * sin + lz * cos) * s);
  // Prop roots: trunk base -> knee -> mud, two segments, knee wet-dark below.
  const roots = 7;
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + rand() * 0.5;
    const foot = L(Math.cos(a) * 1.05, -0.55, Math.sin(a) * 1.05);
    const knee = L(Math.cos(a) * 0.78, 0.42, Math.sin(a) * 0.78);
    const base = L(Math.cos(a) * 0.14, 1.15, Math.sin(a) * 0.14);
    parts.push(limb(foot, knee, 0.055 * s, 0.045 * s, 0x4a3d30, 4));
    parts.push(limb(knee, base, 0.045 * s, 0.04 * s, 0x6b5a48, 4));
  }
  const top = L((rand() - 0.5) * 0.5, 2.5, (rand() - 0.5) * 0.5);
  parts.push(limb(L(0, 1.0, 0), top, 0.14 * s, 0.09 * s, 0x6b5a48, 5));
  const greens = [0x1f6b4a, 0x27795a, 0x2e8a5c, 0x1a5c3e];
  const lobes = [[0, 3.05, 0, 1.25], [0.85, 2.7, 0.3, 0.9], [-0.8, 2.75, -0.25, 0.85], [0.15, 2.6, 0.8, 0.8], [-0.2, 3.35, -0.4, 0.75]];
  lobes.forEach(([lx, ly, lz, r], i) => {
    const p = L(lx, ly, lz);
    parts.push([new THREE.IcosahedronGeometry(r * s, 0), greens[i % 4],
      M4(p.x, p.y, p.z, 0, rand() * 3, 0, 1, 0.72, 1)]);
  });
  // Propagules: green pencils hanging from the canopy edge.
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2, rr = 0.7 + rand() * 0.7;
    const p = L(Math.cos(a) * rr, 2.25, Math.sin(a) * rr);
    parts.push([new THREE.ConeGeometry(0.05 * s, 0.55 * s, 4), 0x7fae4a,
      M4(p.x, p.y, p.z, Math.PI, 0, 0)]);
  }
  return parts;
}
function egretGeo() {
  return mergeColored([
    [new THREE.SphereGeometry(0.34, 7, 5), 0xf7f5ee, M4(0, 0.78, 0, 0, 0, 0, 0.78, 0.72, 1.35)],
    [new THREE.CylinderGeometry(0.07, 0.1, 0.6, 5), 0xf7f5ee, M4(0, 1.08, 0.4, 0.5, 0, 0)],
    [new THREE.CylinderGeometry(0.06, 0.07, 0.5, 5), 0xffffff, M4(0, 1.42, 0.52, -0.35, 0, 0)],
    [new THREE.SphereGeometry(0.14, 6, 5), 0xffffff, M4(0, 1.64, 0.64, 0, 0, 0, 0.8, 0.85, 1.25)],
    [new THREE.ConeGeometry(0.045, 0.55, 4), 0x22201c, M4(0, 1.62, 1.02, Math.PI / 2, 0, 0)],
    [new THREE.BoxGeometry(0.32, 0.05, 0.5), 0xe9e6da, M4(0, 0.86, -0.55, 0.35, 0, 0)],
    [new THREE.CylinderGeometry(0.03, 0.03, 0.78, 4), 0x22201c, M4(-0.11, 0.39, 0.03)],
    [new THREE.CylinderGeometry(0.03, 0.03, 0.78, 4), 0x22201c, M4(0.11, 0.39, -0.03)],
    [new THREE.BoxGeometry(0.2, 0.04, 0.28), 0xf2c230, M4(-0.11, 0.02, 0.1)],
    [new THREE.BoxGeometry(0.2, 0.04, 0.28), 0xf2c230, M4(0.11, 0.02, 0.04)],
  ]);
}

export function createMangrove({ paper, heightAt, seedMgr, seaY }) {
  const group = new THREE.Group();
  group.name = 'mangrove';
  const rand = seedMgr.stream('mangrove');
  const stats = {};
  // Mudflat patch: quantized height bands (wet mud -> dry mud ->
  // algae -> sand -> grass), following heightAt over the NE sector.
  const patchGeos = [];
  {
    const x0 = 5, x1 = 21, z0 = -20, z1 = -4, step = 0.8;
    const cols = Math.round((x1 - x0) / step) + 1, rows = Math.round((z1 - z0) / step) + 1;
    const P = [], C = [], idx = [];
    const bands = [0x5d4a38, 0x7a6248, 0x4a6b4a, 0xd6bd92, 0x7fc95e].map((h) => new THREE.Color(h));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const y = heightAt(x, z);
      P.push(x, Math.max(y, seaY - 0.5) + 0.035, z);
      const q = clamp01((y - (seaY + 0.1)) / 1.5);
      const bi = Math.min(4, Math.floor(q * 5));
      const c = bands[bi];
      C.push(c.r, c.g, c.b);
      if (i > 0 && j > 0) {
        // Mudflat only: cull dry land above the tide band, deep
        // water, and the inner island (patch-rectangle defect).
        const a = (j - 1) * cols + i - 1;
        const cx = x - step / 2, cz = z - step / 2;
        const ys = [P[a * 3 + 1], P[(a + 1) * 3 + 1], P[(a + cols) * 3 + 1], P[(a + cols + 1) * 3 + 1]];
        if (Math.max(...ys) < 0.62 && Math.max(...ys) > seaY - 0.3 && Math.hypot(cx, cz) > 13.2)
          idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(idx);
    const out = g.toNonIndexed();
    out.computeVertexNormals();
    patchGeos.push(out);
  }
  // Tree placement in the NE intertidal sector.
  const trees = [];
  let guard = 0;
  while (trees.length < 24 && guard++ < 6000) {
    const th = -1.22 + rand() * 0.92; // NE sector (x+, z-)
    const r = 15.0 + rand() * 5.2;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    const y = heightAt(x, z);
    if (y < seaY - 0.05 || y > 0.75) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.7)) continue;
    trees.push({ x, y, z, s: 0.8 + rand() * 0.45, ry: rand() * Math.PI * 2 });
  }
  const treeParts = [];
  for (const t of trees) treeParts.push(...mangroveTreeParts(rand, t.x, t.y, t.z, t.s, t.ry));
  patchGeos.push(mergeColored(treeParts));
  const staticMesh = new THREE.Mesh(mergeGeos(patchGeos), vcMat(paper));
  staticMesh.name = 'mangrove-static';
  staticMesh.frustumCulled = false;
  group.add(staticMesh);
  stats.trees = trees.length;
  stats.staticTris = staticMesh.geometry.attributes.position.count / 3;

  // Pneumatophores: double-segment spikes carpeting the flat round
  // the trees; tips stay above the tide line.
  {
    const spike = mergeColored([
      [new THREE.ConeGeometry(0.075, 0.55, 4), 0x4a3d30, M4(0, 0.2, 0)],
      [new THREE.ConeGeometry(0.045, 0.4, 4), 0x8a7a5c, M4(0, 0.62, 0)],
    ]);
    const N = 380;
    const im = new THREE.InstancedMesh(spike, vcMat(paper), N);
    im.name = 'pneumatophores';
    im.frustumCulled = false;
    const dummy = new THREE.Object3D();
    let placed = 0;
    guard = 0;
    while (placed < N && guard++ < N * 30) {
      const t = trees[(rand() * trees.length) | 0];
      if (!t) break;
      const a = rand() * Math.PI * 2, rr = 0.7 + Math.pow(rand(), 0.6) * 2.6;
      const x = t.x + Math.cos(a) * rr, z = t.z + Math.sin(a) * rr;
      const y = heightAt(x, z);
      if (y < seaY - 0.15 || y > 0.35) continue;
      const s = 0.7 + rand() * 0.7;
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set((rand() - 0.5) * 0.22, rand() * 3, (rand() - 0.5) * 0.22);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      im.setMatrixAt(placed++, dummy.matrix);
    }
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    stats.pneumatophores = placed;
  }

  // Egrets wading the flat: slow arc walk + sin^6 peck pulse.
  const NE = 5;
  const egrets = new THREE.InstancedMesh(egretGeo(), vcMat(paper), NE);
  egrets.name = 'mangrove-egrets';
  egrets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  egrets.frustumCulled = false;
  group.add(egrets);
  const spots = Array.from({ length: NE }, (_, i) => ({
    th: -1.05 + i * 0.17, r: 17.6 + (i % 3) * 0.9, ph: rand() * 9,
  }));
  const dummy = new THREE.Object3D();
  let lastWrite = -Infinity;
  return {
    group, stats,
    update(nowMs, night = 0) {
      if (nowMs - lastWrite < 50) return;
      lastWrite = nowMs;
      const t = nowMs / 1000;
      const still = smooth01((night - 0.35) / 0.35);
      spots.forEach((sp, i) => {
        const th = sp.th + Math.sin(t * 0.05 + sp.ph) * 0.05 * (1 - still);
        const x = Math.cos(th) * sp.r, z = Math.sin(th) * sp.r;
        const y = Math.max(heightAt(x, z), seaY - 0.25);
        const peck = Math.pow(Math.max(0, Math.sin(t * 0.8 + sp.ph * 2)), 6) * 0.55 * (1 - still);
        dummy.position.set(x, y, z);
        dummy.rotation.set(peck, -th + Math.PI / 2 + Math.sin(t * 0.11 + sp.ph) * 0.4, 0);
        dummy.scale.setScalar(0.62);
        dummy.updateMatrix();
        egrets.setMatrixAt(i, dummy.matrix);
      });
      egrets.instanceMatrix.needsUpdate = true;
    },
  };
}
