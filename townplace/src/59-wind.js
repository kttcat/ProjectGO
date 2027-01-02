// 59-wind: shared wind field + dappled sunlight + sun glitter
// (uyu 2026-12-18 wind/dapple prototypes).
//
// One scrolling 2D gust map (128x128 tileable fBm baked into a
// 64KB DataTexture, seeded named stream) is the single source of
// truth: GPU consumers (grass tufts, miscanthus, tree crowns)
// sample it in-shader via inject(); CPU consumers (wind trails)
// bilinear-sample the same bytes with the same scrolling math, so
// grass waves, trails and shelter agree. Wind blows FROM the
// southeast monsoon TOWARD the northwest; gust fronts travel at
// 3.2 m/s across a 46 m period. Terrain shelter is baked per
// instance from heightAt (upwind taps minus windward slope) into
// an aShelter instanced attribute -- valley weak, ridge full.
// Consumers add no draw calls; wind trails +1, dapple +1,
// glitter +1.
//
// Dapple: discrete warm paper blobs inside each tree's cool
// fake-shadow disc (5/tree, one InstancedMesh, shader drift +
// breathing, night fade). Glitter: flat twinkling diamonds in a
// sun-reflection corridor toward the bay opening (time-domain
// twinkle is what faceted specular could not do at overview
// angle; caustics stay the shallow-water bottom pattern).
// Both follow the planet bend in-shader. Rollbacks: ?nowind=1
// (no field/trails, consumers unbent), ?nodapple=1 (no dapple
// or glitter). Main island only, like sky/habitat.
import * as THREE from 'three';
import { PBR } from './77-pbr-look.js';

const GS = 128;
const DIR = new THREE.Vector2(-0.83, -0.55).normalize(); // SE -> NW
const SPEED = 3.2; // gust front travel, m/s
const SCALE = 1 / 46; // gust field period, m
const BASE = 0.35;

export function createWind({ rand, heightAt, seaY, baseR, planetUniform, applyPlanetBend, dappleOn = true }) {
  const group = new THREE.Group();
  group.name = 'wind';

  // --- gust map bake (tileable fBm, generation-time once) ---
  const layers = [4, 8, 16, 32].map((p) => {
    const g = new Float32Array(p * p);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return { p, g, amp: 1 / p };
  });
  const sampleLayer = (L, u, v) => {
    const x = u * L.p, y = v * L.p;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), p = L.p;
    const at = (i, j) => L.g[(((j % p) + p) % p) * p + (((i % p) + p) % p)];
    return at(x0, y0) * (1 - sx) * (1 - sy) + at(x0 + 1, y0) * sx * (1 - sy)
      + at(x0, y0 + 1) * (1 - sx) * sy + at(x0 + 1, y0 + 1) * sx * sy;
  };
  const raw = new Float32Array(GS * GS);
  let gmin = 1e9, gmax = -1e9;
  for (let y = 0; y < GS; y++) for (let x = 0; x < GS; x++) {
    let s = 0, a = 0;
    for (const L of layers) { s += sampleLayer(L, x / GS, y / GS) * L.amp; a += L.amp; }
    s /= a; raw[y * GS + x] = s;
    if (s < gmin) gmin = s;
    if (s > gmax) gmax = s;
  }
  const gdata = new Uint8Array(GS * GS * 4);
  for (let i = 0; i < GS * GS; i++) {
    const n = (raw[i] - gmin) / (gmax - gmin);
    gdata[i * 4] = Math.round(Math.pow(n, 1.35) * 255); // R: gust strength
    gdata[i * 4 + 1] = Math.round(sampleLayer(layers[1], (i % GS) / GS, Math.floor(i / GS) / GS) * 255); // G: reserved dir variation
    gdata[i * 4 + 3] = 255;
  }
  const gustTex = new THREE.DataTexture(gdata, GS, GS);
  gustTex.wrapS = gustTex.wrapT = THREE.RepeatWrapping;
  gustTex.magFilter = gustTex.minFilter = THREE.LinearFilter;
  gustTex.needsUpdate = true;

  const uniforms = {
    uWindTime: { value: 0 },
    uGust: { value: gustTex },
    uWindDir: { value: DIR },
    uWindSpeed: { value: SPEED },
    uWindScale: { value: SCALE },
    uWindBase: { value: BASE },
    uWindAmp: { value: 1 },
  };

  // CPU mirror of the shader sample (same bytes, same scrolling).
  function gustAt(x, z, t) {
    const u = x * SCALE - DIR.x * SPEED * SCALE * t;
    const v = z * SCALE - DIR.y * SPEED * SCALE * t;
    const fx = (((u % 1) + 1) % 1) * GS - 0.5;
    const fy = (((v % 1) + 1) % 1) * GS - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const at = (i, j) => gdata[((((j % GS) + GS) % GS) * GS + (((i % GS) + GS) % GS)) * 4] / 255;
    return at(x0, y0) * (1 - tx) * (1 - ty) + at(x0 + 1, y0) * tx * (1 - ty)
      + at(x0, y0 + 1) * (1 - tx) * ty + at(x0 + 1, y0 + 1) * tx * ty;
  }
  // Terrain shelter from heightAt: march upwind, obstruction angle
  // minus local windward slope (facing the wind = exposed).
  function shelterRaw(x, z) {
    const h0 = heightAt(x, z);
    let block = 0;
    for (const d of [3, 6, 10]) {
      const hu = heightAt(x - DIR.x * d, z - DIR.y * d);
      block = Math.max(block, (hu - h0) / d);
    }
    const grad = (heightAt(x - DIR.x * 2, z - DIR.y * 2) - heightAt(x + DIR.x * 2, z + DIR.y * 2)) / 4;
    block = Math.max(0, block - Math.max(0, grad) * 0.95);
    return Math.min(1, Math.max(0.15, 1 - block * 3.4));
  }
  // Shelter prebaked to a 0.5m grid (external review 2026-12-18):
  // terrain is static, but updateTrails called shelterAt 180x17
  // times per 50ms tick, each 6 heightAt = ~18.5k heightAt/tick.
  // 0.5m grid over [-32,32]^2 (trails spawn +-26, advect a few
  // m); outside falls back to the raw march. Bilinear lookup.
  const SHELTER_EXT = 32, SHELTER_STEP = 0.5;
  const SHELTER_N = Math.round(SHELTER_EXT * 2 / SHELTER_STEP) + 1;
  const shelterGrid = new Float32Array(SHELTER_N * SHELTER_N);
  for (let j = 0; j < SHELTER_N; j++)
    for (let i = 0; i < SHELTER_N; i++)
      shelterGrid[j * SHELTER_N + i] = shelterRaw(i * SHELTER_STEP - SHELTER_EXT, j * SHELTER_STEP - SHELTER_EXT);
  function shelterAt(x, z) {
    if (x < -SHELTER_EXT || x > SHELTER_EXT || z < -SHELTER_EXT || z > SHELTER_EXT)
      return shelterRaw(x, z);
    const fx = (x + SHELTER_EXT) / SHELTER_STEP, fz = (z + SHELTER_EXT) / SHELTER_STEP;
    const ix = Math.min(SHELTER_N - 2, Math.floor(fx)), iz = Math.min(SHELTER_N - 2, Math.floor(fz));
    const tx = fx - ix, tz = fz - iz, o = iz * SHELTER_N + ix;
    return shelterGrid[o] * (1 - tx) * (1 - tz) + shelterGrid[o + 1] * tx * (1 - tz)
      + shelterGrid[o + SHELTER_N] * (1 - tx) * tz + shelterGrid[o + SHELTER_N + 1] * tx * tz;
  }
  const windAt = (x, z, t) => (BASE + gustAt(x, z, t)) * shelterAt(x, z);

  // Bake aShelter for an instanced geometry from instance xz list.
  function bakeShelter(geo, pts) {
    const sh = new Float32Array(pts.length);
    pts.forEach((p, i) => { sh[i] = shelterAt(p.x, p.z); });
    geo.setAttribute('aShelter', new THREE.InstancedBufferAttribute(sh, 1));
    return geo;
  }

  const GLSL = `
uniform float uWindTime, uWindSpeed, uWindScale, uWindBase, uWindAmp;
uniform vec2 uWindDir; uniform sampler2D uGust;
float gustSample(vec2 wp) {
  vec2 uv = wp * uWindScale - uWindDir * (uWindSpeed * uWindScale * uWindTime);
  float g1 = texture2D(uGust, uv).r;
  float g2 = texture2D(uGust, uv * 2.7 + 0.37).r;
  return g1 * 0.75 + g2 * 0.25;
}
`;
  // Inject wind bend into a paper() material. Must run after
  // applyPlanetBend (paper() already did): the offset is added to
  // planetWorld in world space, so instance rotation cannot
  // scatter the direction (prototype lesson) and the planet bend
  // still applies. Geometry must carry aShelter (bakeShelter).
  function inject(mat, { bend = 0.3, height = 1, waveTint = 0, key = 'wind' } = {}) {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader) => {
      if (prev) prev(shader);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = GLSL + '\nattribute float aShelter;\nvarying float vGustW;\n'
        + shader.vertexShader
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vec2 windIwp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
            #else
              vec2 windIwp = vec2(0.0);
            #endif
            float windGust = gustSample(windIwp);
            vGustW = windGust * aShelter;
            float windWgt = pow(clamp(position.y / ${height.toFixed(2)}, 0.0, 1.0), 1.6);
            float windBend = (uWindBase + windGust) * uWindAmp * aShelter * ${bend.toFixed(3)} * windWgt;`)
          .replace('vec4 planetWorld = modelMatrix * mvPosition;',
            `vec4 planetWorld = modelMatrix * mvPosition;
             planetWorld.xyz += vec3(uWindDir.x * windBend, -windBend * windBend * 0.35, uWindDir.y * windBend);`);
      if (waveTint) {
        shader.fragmentShader = 'varying float vGustW;\n' + shader.fragmentShader.replace(
          '#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb *= ${(1 - waveTint / 2).toFixed(3)} + vGustW * ${waveTint.toFixed(3)};`);
      }
    };
    mat.customProgramCacheKey = () => key;
    return mat;
  }

  const dummy = new THREE.Object3D();

  // --- stylized wind trails (+1 call, CPU advected, 20Hz) ---
  const TRAILS = 180;
  const trailGeo = new THREE.PlaneGeometry(1.6, 0.05);
  trailGeo.rotateX(-Math.PI / 2);
  const TRAIL = PBR ? 0.2 : 0.45; // quieter now that the water itself moves
  const trailMat = applyPlanetBend(new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: TRAIL, depthWrite: false,
  }));
  const trails = new THREE.InstancedMesh(trailGeo, trailMat, TRAILS);
  trails.name = 'wind-trails';
  trails.frustumCulled = false;
  trails.renderOrder = 3;
  const trailP = [];
  for (let i = 0; i < TRAILS; i++) {
    trailP.push({ x: (rand() - 0.5) * 52, z: (rand() - 0.5) * 52, y: 0.8 + rand() * 3.2, life: rand() });
  }
  group.add(trails);
  function updateTrails(t) {
    for (let i = 0; i < TRAILS; i++) {
      const p = trailP[i];
      let x = p.x, z = p.z;
      const steps = 16, age = ((t * 0.14 + p.life) % 1) * 7;
      for (let s = 0; s < steps; s++) {
        const tt = t - age + (age * s) / steps;
        const w = 0.6 + windAt(x, z, tt) * 2.6;
        x += DIR.x * w * age / steps;
        z += DIR.y * w * age / steps;
      }
      const w = windAt(x, z, t);
      dummy.position.set(x, Math.max(p.y, heightAt(x, z) + 0.5), z);
      dummy.rotation.set(0, Math.atan2(-DIR.y, DIR.x), 0);
      dummy.scale.set(0.4 + w * 1.5, 1, 1);
      dummy.updateMatrix();
      trails.setMatrixAt(i, dummy.matrix);
    }
    trails.instanceMatrix.needsUpdate = true;
  }
  updateTrails(0);

  // --- sun glitter (+1 call): corridor toward the bay opening ---
  let glitterMat = null;
  if (dappleOn) {
    const dia = new THREE.BufferGeometry();
    dia.setAttribute('position', new THREE.Float32BufferAttribute(
      [0, 0, 0.5, 0.09, 0, 0, 0, 0, -0.5, -0.09, 0, 0], 3));
    dia.setIndex([0, 1, 2, 0, 2, 3]);
    const N = 520;
    glitterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: uniforms.uWindTime, uFade: { value: 1 }, uPlanetBend: planetUniform },
      vertexShader: `
        attribute float aPhase; varying float vP;
        uniform float uTime, uPlanetBend;
        void main() {
          vP = aPhase; vec3 p = position;
          float tw = pow(0.5 + 0.5 * sin(uTime * 2.6 + aPhase * 40.0), 4.0);
          p.xz *= 0.35 + 1.15 * tw;
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          float d2 = dot(wp.xz, wp.xz);
          wp.y -= uPlanetBend * 9.0 * (1.0 - exp(-d2 / 512.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying float vP; uniform float uTime, uFade;
        void main() {
          float tw = pow(0.5 + 0.5 * sin(uTime * 2.6 + vP * 40.0), 4.0);
          gl_FragColor = vec4(vec3(1.0, 0.96, 0.82), (0.04 + 0.72 * tw) * uFade);
        }`,
    });
    const gl = new THREE.InstancedMesh(dia, glitterMat, N);
    gl.name = 'sun-glitter';
    gl.frustumCulled = false;
    gl.renderOrder = 2;
    const phases = new Float32Array(N);
    const dirx = -0.62, dirz = -0.78, perpx = 0.78, perpz = -0.62;
    for (let i = 0; i < N; i++) {
      const d = baseR + 4 + Math.pow(rand(), 1.7) * 80;
      const spread = (rand() + rand() - 1) * (3.5 + d * 0.16);
      dummy.position.set(dirx * d + perpx * spread, seaY + 0.13, dirz * d + perpz * spread);
      dummy.rotation.set(0, Math.atan2(dirx, dirz) + (rand() - 0.5) * 0.5, 0);
      const sc = 0.5 + rand() * 1.1;
      dummy.scale.set(sc, 1, sc);
      dummy.updateMatrix();
      gl.setMatrixAt(i, dummy.matrix);
      phases[i] = rand();
    }
    dia.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    group.add(gl);
  }

  // --- dappled sunlight (+1 call, built once trees are known) ---
  let dappleMat = null, dappleCount = 0;
  function buildDapple(trees) {
    if (!dappleOn || dappleMat || !trees.length) return null;
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, r = 0.5 * (0.75 + ((i * 37) % 10) / 22);
      pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    const blobGeo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    const per = 5, N = trees.length * per;
    dappleCount = N;
    dappleMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: uniforms.uWindTime, uFade: { value: 1 }, uPlanetBend: planetUniform },
      vertexShader: `
        attribute float aPhase; varying float vP; varying vec2 vAt;
        uniform float uTime, uPlanetBend;
        void main() {
          vP = aPhase; vec3 p = position; vAt = position.xy;
          p.x += sin(uTime * 0.9 + aPhase * 6.28) * 0.05;
          p.y += cos(uTime * 0.7 + aPhase * 6.28) * 0.04;
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          float d2 = dot(wp.xz, wp.xz);
          wp.y -= uPlanetBend * 9.0 * (1.0 - exp(-d2 / 512.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying float vP; varying vec2 vAt; uniform float uTime, uFade;
        void main() {
          float tw = 0.82 + 0.18 * sin(uTime * 1.3 + vP * 12.56);
          // Hard-edged and stacked five deep these read as torn paper round
          // every trunk. Light through leaves has no edge.
          float soft = ${PBR ? 'smoothstep(0.42, 0.05, length(vAt)) * 0.75' : '1.0'};
          gl_FragColor = vec4(vec3(1.0, 0.90, 0.60), 0.34 * tw * uFade * soft);
        }`,
    });
    const dap = new THREE.InstancedMesh(blobGeo, dappleMat, N);
    dap.name = 'dapple';
    dap.frustumCulled = false;
    dap.renderOrder = 2;
    const phases = new Float32Array(N);
    let idx = 0;
    for (const t of trees) {
      const gy = heightAt(t.x, t.z);
      for (let k = 0; k < per; k++) {
        const a = rand() * 6.28, rr = Math.sqrt(rand()) * 0.62;
        dummy.position.set(t.x + Math.cos(a) * rr, gy + 0.04, t.z + Math.sin(a) * rr * 0.85);
        dummy.rotation.set(-Math.PI / 2, 0, rand() * 6.28);
        const bs = 0.35 + rand() * 0.55;
        dummy.scale.set(bs, bs, 1);
        dummy.updateMatrix();
        dap.setMatrixAt(idx, dummy.matrix);
        phases[idx] = rand();
        idx++;
      }
    }
    blobGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    group.add(dap);
    return dap;
  }

  let lastTrailAt = -1e9;
  // Follows the day, not the clock: a paused night kept its sun flecks.
  function setLight(night = 0, golden = 0) {
    const dayFade = Math.max(0, 1 - night * 1.4);
    if (dappleMat) dappleMat.uniforms.uFade.value = dayFade;
    if (glitterMat) glitterMat.uniforms.uFade.value = dayFade * (0.75 + 0.6 * golden);
    trailMat.opacity = TRAIL * (1 - night * (PBR ? 0.8 : 0.55));
  }
  function update(now, night = 0, golden = 0) {
    const t = now / 1000;
    uniforms.uWindTime.value = t;
    if (now - lastTrailAt >= 50) { // trails 20Hz (prototype note)
      lastTrailAt = now;
      updateTrails(t);
    }
    setLight(night, golden);
  }

  // Shelter/gust stats for the measure harness (generation-time).
  let sMin = 9, sMax = 0, sSum = 0, sN = 0;
  for (let x = -18; x <= 18; x += 2) for (let z = -18; z <= 18; z += 2) {
    if (heightAt(x, z) < -0.5) continue;
    const s = shelterAt(x, z);
    sMin = Math.min(sMin, s); sMax = Math.max(sMax, s); sSum += s; sN++;
  }
  const stats = {
    trails: TRAILS, glitter: dappleOn ? 520 : 0,
    get dapple() { return dappleCount; },
    gustMean: +(BASE + 0.42).toFixed(2),
    shelter: { min: +sMin.toFixed(2), max: +sMax.toFixed(2), mean: +(sSum / Math.max(1, sN)).toFixed(2) },
    dir: [+DIR.x.toFixed(2), +DIR.y.toFixed(2)], frontSpeed: SPEED,
  };
  return { group, uniforms, inject, bakeShelter, buildDapple, setLight, update, gustAt, shelterAt, stats };
}
