// 56-fish: shallow-reef schools + deep-water silhouettes
// (2026-12-18 fish prototype integrated). Orbit attractors with
// per-fish phase offsets (no boids, zero neighbour queries), tail
// wag in the vertex shader (phase from instance position, one time
// uniform), 20 Hz matrix writes. Design decision: the game sea is
// opaque paper, so shallow schools swim just above the sea surface
// under a translucent lagoon disc (#2bb8b0) and read as fish in
// clear shallows; deep fish are dark silhouettes on a deep disc
// with dorsal fins breaking the surface. Night: schools sink and
// slow. Rollback: ?nofish=1. Calls: 3 schools + 1 disc mesh = 4.
import * as THREE from 'three';
import { mergeColored, mergeGeos, vcMat, M4, smooth01 } from './51-geo.js';

function fishGeo() {
  // Diamond body + fork tail + dorsal fin, forward +z, 11 tris-ish.
  return mergeColored([
    [new THREE.ConeGeometry(0.16, 0.85, 4), 0xffffff, M4(0, 0, 0.1, Math.PI / 2, Math.PI / 4, 0, 0.62, 1, 1)],
    [new THREE.ConeGeometry(0.2, 0.42, 2), 0xd8dee2, M4(0, 0, -0.48, -Math.PI / 2, 0, 0, 0.16, 1, 1)],
    [new THREE.ConeGeometry(0.13, 0.3, 2), 0xc8d2d8, M4(0, 0.17, -0.05, 0, 0, 0, 0.18, 1, 1)],
  ]);
}
export function createFish({ paper, seedMgr, seaY, timeUniform }) {
  const group = new THREE.Group();
  group.name = 'fish';
  const rand = seedMgr.stream('fish');
  const stats = {};
  // Shallow lagoon / deep discs (one merged translucent mesh).
  const discGeos = [];
  const disc = (x, z, r, color, y) => {
    const g = new THREE.CircleGeometry(r, 26);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    const c = [];
    const col = new THREE.Color(color);
    for (let i = 0; i < g.attributes.position.count; i++) c.push(col.r, col.g, col.b);
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    discGeos.push(g);
  };
  disc(15.5, -18, 4.6, 0x2bb8b0, seaY + 0.17);   // tombolo shallows
  disc(20.5, 18, 4.4, 0x2bb8b0, seaY + 0.17);      // SE reef shallows
  disc(23, -25, 8.5, 0x1d4e68, seaY + 0.09);     // deep water NE
  const discMat = vcMat(paper, { opacity: 0.42 });
  discMat.depthWrite = false;
  const discs = new THREE.Mesh(mergeGeos(discGeos), discMat);
  discs.name = 'fish-discs';
  discs.renderOrder = 2;
  discs.frustumCulled = false;
  group.add(discs);

  const geo = fishGeo();
  const schools = [
    { name: 'sardine', n: 64, cx: 15.5, cz: -18, R: 3.1, y: seaY + 0.10, speed: 0.32, scale: 0.85, colors: [0xc8d6de, 0xaec6d4, 0xdde6ea] },
    { name: 'reef', n: 56, cx: 20.5, cz: 18, R: 3.5, y: seaY + 0.10, speed: 0.24, scale: 0.95, colors: [0xf2c230, 0x2bb8a0, 0xf28a4a, 0x3a7bd5] },
    { name: 'deep', n: 15, cx: 23, cz: -25, R: 6.2, y: seaY + 0.045, speed: 0.10, scale: 2.3, colors: [0x22384a, 0x2a4458, 0x1a2e3e] },
  ];
  const meshes = [];
  for (const sc of schools) {
    const mat = vcMat(paper);
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader) => {
      prev(shader);
      shader.uniforms.uSeaTime = timeUniform;
      shader.vertexShader = 'uniform float uSeaTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           float wagPh = instanceMatrix[3][0] * 1.9 + instanceMatrix[3][2] * 2.6;
           float wagW = smoothstep(0.25, -0.55, position.z);
           transformed.x += sin(uSeaTime * 7.0 + wagPh) * 0.14 * wagW;
         #endif`);
    };
    mat.customProgramCacheKey = () => 'planet-bend-fishwag';
    const im = new THREE.InstancedMesh(geo, mat, sc.n);
    im.name = 'fish-' + sc.name;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    const col = new THREE.Color();
    sc.fish = Array.from({ length: sc.n }, (_, i) => {
      col.setHex(sc.colors[i % sc.colors.length]).offsetHSL(0, 0, (rand() - 0.5) * 0.06);
      im.setColorAt(i, col);
      return {
        ph: rand() * Math.PI * 2,
        r: sc.R * (0.45 + rand() * 0.65),
        w: sc.speed * (0.8 + rand() * 0.45) * (rand() < 0.12 ? -1 : 1),
        bob: rand() * 9,
        s: sc.scale * (0.75 + rand() * 0.55),
      };
    });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
    meshes.push({ sc, im });
    stats[sc.name] = sc.n;
  }
  const dummy = new THREE.Object3D();
  let lastWrite = -Infinity;
  return {
    group, stats,
    update(nowMs, night = 0) {
      if (nowMs - lastWrite < 50) return;
      lastWrite = nowMs;
      const t = nowMs / 1000;
      const sink = smooth01((night - 0.3) / 0.4);
      for (const { sc, im } of meshes) {
        sc.fish.forEach((f, i) => {
          const a = f.ph + t * f.w * (1 - sink * 0.55);
          const x = sc.cx + Math.cos(a) * f.r;
          const z = sc.cz + Math.sin(a) * f.r * 0.82;
          const y = sc.y + Math.sin(t * 1.6 + f.bob) * 0.035 - sink * 0.09;
          const heading = Math.atan2(-Math.sin(a) * Math.sign(f.w), Math.cos(a) * 0.82 * Math.sign(f.w));
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, heading, Math.sin(t * 2.2 + f.bob) * 0.08);
          dummy.scale.set(f.s, f.s * 0.8, f.s);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
