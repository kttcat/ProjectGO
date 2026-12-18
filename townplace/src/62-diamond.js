// 62-diamond: Diamond Hill concept landmark (uyu approved siting B
// 2026-12-18: west range inner foot (-13.8, 1.8), crystals facing
// south-east toward the village). CONCEPT landmark, not real
// geography: the real Diamond Hill is not here; the click-inspect
// label in 40-gfx says so in-game. Grey rock cone (R4.2 H6.0, sunk
// 1.4 into the slope, peak y~4.7 level with the E/W ridges) + 64
// instanced crystals + gyroid vein shader (fragment emissive,
// day 0.38 / night 1.35; crystals 0.85 / 1.9). Scatter exclusion
// radius 5.4 is enforced by the scatter owners (40-gfx grass /
// shrub / miscanthus, 44-wfc decor, 49-habitat blocked()); three
// framing pines are placed explicitly on the clearing rim here so
// the frame survives the exclusion. Visual only: no econ, no save,
// no collision (foot r~13.9 is outside the gameplay square).
// Rollback: ?nodiamond=1 (40-gfx flag; exclusion lifts with it).
// Draw calls: rock 1 + crystals 1 + framing pines 1 = 3.
import * as THREE from 'three';
import { mergeColored, vcMat, M4, limb } from './51-geo.js';

export const DIAMOND = { x: -13.8, z: 1.8, clearR: 5.4, face: 0.7 };
export const inDiamondClearing = (x, z) =>
  Math.hypot(x - DIAMOND.x, z - DIAMOND.z) < DIAMOND.clearR;

// Deterministic value noise for the rock silhouette (prototype
// shape, fixed across seeds like the approved siting shots).
const hash3 = (x, y, z) => {
  let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const s = (t) => t * t * (3 - 2 * t), sx = s(fx), sy = s(fy), sz = s(fz);
  let r = 0;
  for (const [dx, dy, dz] of [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]])
    r += hash3(ix + dx, iy + dy, iz + dz) * (dx ? sx : 1 - sx) * (dy ? sy : 1 - sy) * (dz ? sz : 1 - sz);
  return r;
}

export function createDiamond({ paper, heightAt, seedMgr, planetUniform }) {
  const group = new THREE.Group();
  group.name = 'diamond-hill-concept';
  const veinUniform = { value: 0.38 };

  // Planet bend (same world-space drop as 40-gfx applyPlanetBend)
  // composed with the gyroid vein emissive; one onBeforeCompile
  // per material, unique cache keys (gyroid report lesson).
  const inject = (mat, key, vein) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPlanetBend = planetUniform;
      if (vein) shader.uniforms.uVein = veinUniform;
      shader.vertexShader = 'uniform float uPlanetBend;\n'
        + (vein ? 'varying vec3 vObj;\n' : '')
        + shader.vertexShader
          .replace('#include <begin_vertex>',
            '#include <begin_vertex>' + (vein ? '\nvObj = position;' : ''))
          .replace('#include <project_vertex>', `vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vec4 planetWorld = modelMatrix * mvPosition;
        float planetD2 = dot( planetWorld.xz, planetWorld.xz );
        planetWorld.y -= uPlanetBend * 9.0 * ( 1.0 - exp( -planetD2 / 512.0 ) );
        mvPosition = viewMatrix * planetWorld;
        gl_Position = projectionMatrix * mvPosition;`);
      if (vein) {
        shader.fragmentShader = 'uniform float uVein;\nvarying vec3 vObj;\n'
          + shader.fragmentShader.replace('#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
        { vec3 p = vObj * 2.6 + 4.0;
          float gv = sin(p.x)*cos(p.y) + sin(p.y)*cos(p.z) + sin(p.z)*cos(p.x);
          float vein = pow(max(0.0, 1.0 - abs(gv) / 0.09), 1.6);
          float fade = smoothstep(1.9, 0.6, vObj.y);
          totalEmissiveRadiance += vec3(0.35, 0.8, 1.0) * vein * fade * uVein; }`);
      }
    };
    mat.customProgramCacheKey = () => key;
    return mat;
  };

  // Grey rock cone, noise-displaced, vertex-colour strata.
  const R = 4.2, H = 6.0;
  const g = new THREE.ConeGeometry(R, H, 44, 14, false).toNonIndexed();
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z), ang = Math.atan2(z, x), h = (y + H / 2) / H;
    if (r > 0.01) {
      const n = vnoise(Math.cos(ang) * 2 + 7, y * 0.8, Math.sin(ang) * 2);
      const nr = r * (1 + (n - 0.5) * 0.36 * (1 - h * 0.7));
      x *= nr / r; z *= nr / r; p.setXYZ(i, x, y, z);
    }
    const rocky = vnoise(x * 2.0 + 3, y * 2.0, z * 2.0);
    const c = h > 0.80 ? [0.80, 0.84, 0.88] : rocky > 0.60 ? [0.47, 0.46, 0.44]
      : h < 0.25 ? [0.38, 0.48, 0.38] : [0.46, 0.49, 0.46];
    col.set(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const rockMat = inject(new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.95, emissive: 0x000000,
  }), 'diamond-gyroid-vein', true);
  const ground = heightAt(DIAMOND.x, DIAMOND.z);
  const baseY = Math.max(ground, -1.25) - 1.4; // sink into the slope
  const hill = new THREE.Mesh(g, rockMat);
  hill.name = 'diamond-rock';
  hill.position.set(DIAMOND.x, baseY + H / 2, DIAMOND.z);
  hill.frustumCulled = false;
  group.add(hill);

  // 64 crystals: elongated octahedra, half-buried, biased to the
  // south-east face (toward village + default camera).
  const cg = new THREE.OctahedronGeometry(1, 0);
  cg.scale(0.30, 1, 0.30);
  const cm = inject(new THREE.MeshStandardMaterial({
    color: 0xbfeaff, emissive: 0x55c8ff, emissiveIntensity: 0.85,
    roughness: 0.15, flatShading: true, transparent: true, opacity: 0.95,
  }), 'diamond-crystals', false);
  const N = 64;
  const inst = new THREE.InstancedMesh(cg, cm, N);
  inst.name = 'diamond-crystals';
  inst.frustumCulled = false;
  const rand = seedMgr.stream('diamond');
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const r1 = rand(), r2 = rand(), r3 = rand(), r4 = rand();
    const ang = DIAMOND.face + (r1 - 0.5) * 2.6;
    const h = 0.10 + r2 * 0.72;
    const rr = R * (1 - h) * 0.94;
    const cx = Math.sin(ang) * rr, cz = Math.cos(ang) * rr, cy = h * H;
    const normal = new THREE.Vector3(Math.sin(ang) * 0.72, 0.7, Math.cos(ang) * 0.72).normalize();
    Q.setFromUnitVectors(up, normal);
    Q.multiply(new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(r3 - 0.5, 0, r4 - 0.5).normalize(), r3 * 0.5));
    const s = 0.24 + r4 * 0.38;
    S.set(s, s * (1.3 + r2), s);
    V.set(DIAMOND.x + cx - normal.x * 0.10, baseY + cy - 0.08, DIAMOND.z + cz - normal.z * 0.10);
    M.compose(V, Q, S);
    inst.setMatrixAt(i, M);
  }
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);

  // Framing pines on the clearing rim (E / SE / S): kept on purpose
  // while scatter inside clearR is excluded (siting report: a few
  // pines frame the hill from the default south camera).
  const pineParts = [];
  const pineAt = (x, z, sc, lean) => {
    const y = heightAt(x, z);
    pineParts.push(limb(new THREE.Vector3(x, y - 0.1, z),
      new THREE.Vector3(x + 0.48 * sc * lean, y + 3.2 * sc, z), 0.15 * sc, 0.08 * sc, 0x7a5c42));
    [[0.52, 3.3, 1.8], [0.72, 3.9, 1.38], [0.86, 4.4, 0.9]].forEach(([ox, oy, r], i) => {
      pineParts.push([new THREE.ConeGeometry(r * sc, 0.52 * sc, 7),
        [0x2c6b3e, 0x35784a, 0x2c6b3e][i],
        M4(x + ox * sc * lean, y + oy * sc, z, 0, i * 0.7, 0.06 * lean)]);
    });
  };
  // Rim spots sit south/west of the crystal face and stay small:
  // east-rim pines would stack on the gameplay trees that already
  // fringe the clearing's east side in the overview camera.
  pineAt(-10.4, 5.9, 0.62, 1);  // south-east rim
  pineAt(-16.2, 6.0, 0.68, -1); // south-west rim
  pineAt(-18.6, -1.6, 0.6, -1); // west rim, behind the hill
  const pines = new THREE.Mesh(mergeColored(pineParts), vcMat(paper));
  pines.name = 'diamond-framing-pines';
  pines.frustumCulled = false;
  group.add(pines);

  const stats = {
    x: DIAMOND.x, z: DIAMOND.z, clearR: DIAMOND.clearR, crystals: N,
    ground: +ground.toFixed(2), peakY: +(baseY + H).toFixed(2),
    rockTris: p.count / 3, crystalTris: N * 8,
    pineTris: pines.geometry.attributes.position.count / 3,
  };
  return {
    group, stats,
    // Day values are the prototype's converged emissives; night
    // lifts both so the hill glows without outshining village lamps.
    setNight(n) {
      veinUniform.value = 0.38 + (1.35 - 0.38) * n;
      cm.emissiveIntensity = 0.85 + (1.9 - 0.85) * n;
    },
  };
}
