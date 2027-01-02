// 58-sky: procedural sky + cloudscape (uyu 2026-12-18 sky prototype).
// Multi-stop gradient dome (5 stops, day/dusk/night palettes lerped
// by uPhase 0=day 1=dusk 2=night) replaces the flat day background
// and the 48-night dome; 48-night keeps its star Points, warm
// windows and village lights (externalSky mode hides only its dome,
// so stars/moon are never built twice -- the moon disc lives here
// now, same direction/colour as 48-night had). Cumulus clusters and
// one far-sea cumulonimbus are InstancedMesh puffs (icosahedron
// detail 0, 20 tris) with instance-colour top/base shading; they
// replace the 46-reef-cloud metaball clouds. +3 draw calls, minus
// the old cloud mesh = net +2. Cloud material is fog:false (clouds
// sit beyond the fog far plane; fog would wash them to fog colour)
// and tinted per phase instead. Rollback: ?nosky=1 (flat background
// + 48-night dome + metaball clouds; the 48 dome shares the
// camera-following fix below, so rollback is the old sky minus
// its far-plane semicircle).
import * as THREE from 'three';
import { PBR, SKY_STOPS } from './77-pbr-look.js';

const STOPS = ['-0.08', '0.02', '0.18', '0.45', '1.0']; // GLSL floats, not ints
// Palettes anchored to existing roles so the dome never fights the
// fog: day horizon = PALETTE sky/fog cream, dusk = golden sky/fog
// roles, night = 48-night zenith/horizon + night fog role.
const PALETTES = PBR ? SKY_STOPS : {
  day: [0xfdf3e3, 0xeaf3f2, 0xbfe0ee, 0x8fc3e4, 0x6aa8d8],
  dusk: [0xf7c489, 0xffd9a3, 0xf2b183, 0xc98a9a, 0x6d7fb0],
  night: [0x1b3049, 0x2a4a66, 0x1d3550, 0x14263f, 0x0d1d33],
};

export function createSky({ rand }) {
  const group = new THREE.Group();
  group.name = 'sky';

  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uPhase: { value: 0 },
      uDay: { value: PALETTES.day.map((h) => new THREE.Color(h)) },
      uDusk: { value: PALETTES.dusk.map((h) => new THREE.Color(h)) },
      uNight: { value: PALETTES.night.map((h) => new THREE.Color(h)) },
      // Low sun toward the bay opening (west-northwest, -z), matching
      // the golden-hour sun swing in 40-gfx applyNight.
      uSunDir: { value: new THREE.Vector3(-0.8, 0.16, -0.6).normalize() },
      // Same moon as 48-night's dome had (direction + colour).
      uMoonDir: { value: new THREE.Vector3(0.30, 0.16, -0.94).normalize() },
      uMoon: { value: new THREE.Color(0xf4ecd8) },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    // The view direction is rebuilt per fragment from gl_FragCoord
    // (no varying): a varying interpolated across dome triangles
    // that cross behind the camera blows up into giant salmon
    // facets (measured, SwiftShader), and the z=w depth pin has
    // the same failure. The dome mesh follows the camera
    // (onBeforeRender below): radius 178 centred on the origin
    // plus camera offset exceeded camera.far (200) at
    // low/zoomed-out angles, and the far-clipped cap showed the
    // flat scene.background as a hard-edged giant semicircle.
    // Centred on the camera the farthest dome point is 178 < 200
    // at every angle, and the fragment ray keeps the gradient
    // horizon and sun/moon fixed in world direction.
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform mat4 uInvProj, uCamWorld;
      uniform vec2 uResolution;
      uniform float uPhase;
      uniform vec3 uDay[5], uDusk[5], uNight[5];
      uniform vec3 uSunDir, uMoonDir, uMoon;
      vec3 stopCol(int i) {
        vec3 c = mix(uDay[i], uDusk[i], clamp(uPhase, 0.0, 1.0));
        return mix(c, uNight[i], clamp(uPhase - 1.0, 0.0, 1.0));
      }
      void main() {
        vec2 ndc = gl_FragCoord.xy / uResolution * 2.0 - 1.0;
        vec4 vpos = uInvProj * vec4(ndc, 1.0, 1.0);
        vec3 vDir = normalize(mat3(uCamWorld) * (vpos.xyz / vpos.w));
        float h = vDir.y;
        vec3 col = stopCol(0);
        col = mix(col, stopCol(1), smoothstep(${STOPS[0]}, ${STOPS[1]}, h));
        col = mix(col, stopCol(2), smoothstep(${STOPS[1]}, ${STOPS[2]}, h));
        col = mix(col, stopCol(3), smoothstep(${STOPS[2]}, ${STOPS[3]}, h));
        col = mix(col, stopCol(4), smoothstep(${STOPS[3]}, ${STOPS[4]}, h));
        float dayF = 1.0 - clamp(uPhase, 0.0, 1.0);
        float duskF = 1.0 - abs(uPhase - 1.0);
        float nightF = clamp(uPhase - 1.0, 0.0, 1.0);
        // Sun disc + halo (day/dusk), warm dusk glow toward the bay.
        float sd = max(dot(normalize(vDir), uSunDir), 0.0);
        col += vec3(1.0, 0.85, 0.6) * pow(sd, 350.0) * 1.1 * (dayF + duskF);
        col += vec3(1.0, 0.62, 0.38) * pow(sd, 8.0) * 0.30 * duskF;
        col += vec3(1.0, 0.9, 0.7) * pow(sd, 24.0) * 0.14 * dayF;
        // Moon disc + halo (night). Stars stay 48-night Points.
        float md = max(dot(normalize(vDir), uMoonDir), 0.0);
        col += uMoon * (smoothstep(0.9994, 0.99975, md) * 0.95
                      + pow(md, 90.0) * 0.18) * nightF;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(178, 28, 16), domeMat);
  dome.name = 'sky-dome';
  dome.renderOrder = -3; // behind 48-night stars (-1) and windows
  dome.frustumCulled = false;
  // Centre on the camera every render (paused included); takes
  // effect next frame's matrixWorld, one frame of camera travel
  // is far inside the 200-178 far-plane margin.
  dome.onBeforeRender = (renderer, scene, camera) => {
    dome.position.copy(camera.position);
    domeMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    domeMat.uniforms.uCamWorld.value.copy(camera.matrixWorld);
    renderer.getDrawingBufferSize(domeMat.uniforms.uResolution.value);
  };
  group.add(dome);

  // --- Clouds: one puff geometry, two InstancedMeshes. ---
  // Instance colour carries the day shading (white top, cool grey
  // base); material colour/emissive carry the phase tint, aligned to
  // golden (0xffd9a3 sky) and night (0x9db8e8 hemi) roles.
  const puffGeo = new THREE.IcosahedronGeometry(1, 0); // 20 tris
  const cloudMat = new THREE.MeshStandardMaterial({
    flatShading: true, roughness: 1, metalness: 0, fog: false,
    emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.5,
  });
  const C_TOP = new THREE.Color(0xffffff), C_MID = new THREE.Color(0xe8eef6),
    C_BASE = new THREE.Color(0xaebfd4);
  function buildClouds(specs) {
    const mats = [], cols = [];
    for (const c of specs) {
      const puffs = [];
      const baseN = 5 + Math.floor(rand() * 3);
      for (let i = 0; i < baseN; i++) {
        const t = i / (baseN - 1) - 0.5;
        puffs.push({ x: t * 3.4, y: 0, z: (rand() - 0.5) * 1.1, r: 0.85 - Math.abs(t) * 0.55 + rand() * 0.2, shade: 0 });
      }
      const midN = 4 + Math.floor(rand() * 3);
      for (let i = 0; i < midN; i++) {
        const t = i / (midN - 1) - 0.5;
        puffs.push({ x: t * 2.2, y: 0.62, z: (rand() - 0.5) * 0.9, r: 0.8 - Math.abs(t) * 0.4 + rand() * 0.2, shade: 0.55 });
      }
      puffs.push({ x: (rand() - 0.5) * 0.8, y: 1.18, z: 0, r: 0.78, shade: 1 });
      if (c.tower) { // cumulonimbus: stacked tower + anvil cap
        for (let lvl = 0; lvl < 4; lvl++) {
          const y = 1.5 + lvl * 0.78, w = 1.15 - lvl * 0.16;
          for (let i = 0; i < 4; i++)
            puffs.push({ x: (rand() - 0.5) * w, y: y + rand() * 0.3, z: (rand() - 0.5) * w * 0.7, r: 0.85 - lvl * 0.08, shade: 0.35 + lvl * 0.15 });
        }
        for (let i = 0; i < 7; i++) {
          const t = i / 6 - 0.5;
          puffs.push({ x: t * 4.2, y: 4.85, z: (rand() - 0.5) * 1.2, r: 0.95, flat: 0.55, shade: 0.9 });
        }
      }
      for (const p of puffs) {
        mats.push({
          x: c.x + p.x * c.scale, y: c.y + p.y * c.scale, z: c.z + p.z * c.scale,
          sx: p.r * c.scale * 1.25, sy: p.r * c.scale * (p.flat || 0.72),
          sz: p.r * c.scale, rot: rand() * Math.PI,
        });
        const col = C_BASE.clone().lerp(C_MID, Math.min(1, p.shade + 0.25))
          .lerp(C_TOP, Math.max(0, p.shade - 0.4));
        if (c.tower && p.shade < 0.4) col.multiplyScalar(0.72); // storm-dark base
        cols.push(col);
      }
    }
    const im = new THREE.InstancedMesh(puffGeo, cloudMat, mats.length);
    const d = new THREE.Object3D();
    mats.forEach((m, i) => {
      d.position.set(m.x, m.y, m.z);
      d.scale.set(m.sx, m.sy, m.sz);
      d.rotation.set(0, m.rot, 0);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      im.setColorAt(i, cols[i]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    return { mesh: im, puffs: mats.length };
  }

  // Cumulus field: ring + north heroes, south camera corridor kept
  // clear (default camera sits south looking north; a cloud there
  // would wash the whole island, same lesson as the metaball sway).
  const cumulus = [];
  for (let i = 0; i < 15; i++) {
    const a = rand() * Math.PI * 2, r = 58 + rand() * 58;
    let cx = Math.cos(a) * r, cz = Math.sin(a) * r - 18;
    if (cz > 12 && Math.abs(cx) < 46) cx = (cx < 0 ? -1 : 1) * (46 + rand() * 22);
    cumulus.push({ x: cx, y: 20 + rand() * 14, z: cz, scale: 3.0 + rand() * 2.6 });
  }
  cumulus.push(
    { x: -38, y: 24, z: -68, scale: 4.6 },
    { x: 32, y: 28, z: -84, scale: 5.4 },
    { x: -64, y: 21, z: -34, scale: 3.8 },
  );
  const cu = buildClouds(cumulus);
  cu.mesh.name = 'sky-cumulus';
  group.add(cu.mesh);
  // One cumulonimbus far east over the sea: a weather landmark, not
  // a resident over the village (prototype design call, reversible).
  const cb = buildClouds([{ x: 86, y: 16, z: -102, scale: 4.8, tower: true }]);
  cb.mesh.name = 'sky-cumulonimbus';
  group.add(cb.mesh);

  const TINT = {
    day: new THREE.Color(0xffffff), dusk: new THREE.Color(0xffe3c4),
    night: new THREE.Color(0x54677f),
  };
  const EMISSIVE = {
    day: new THREE.Color(0xffffff), dusk: new THREE.Color(0xffd9b0),
    night: new THREE.Color(0x8aa4c8),
  };
  let phase = 0;
  return {
    group,
    // n = 48-night night factor, g = golden factor (40-gfx owns
    // both). phase: golden lifts day->dusk, night lifts dusk->night,
    // continuous through dawn/dusk crossings.
    setPhase(n, g) {
      phase = Math.min(2, Math.max(0, g * (1 - n) + 2 * n));
      domeMat.uniforms.uPhase.value = phase;
      const t1 = Math.min(1, phase), t2 = Math.max(0, phase - 1);
      cloudMat.color.copy(TINT.day).lerp(TINT.dusk, t1).lerp(TINT.night, t2);
      cloudMat.emissive.copy(EMISSIVE.day).lerp(EMISSIVE.dusk, t1).lerp(EMISSIVE.night, t2);
      cloudMat.emissiveIntensity = (0.5 - 0.05 * t1) * (1 - t2) + 0.07 * t2;
    },
    // Whole-field slow drift: two position writes, zero matrix work.
    update(nowMs) {
      const t = nowMs / 1000;
      cu.mesh.position.x = Math.sin(t * 0.02) * 2.2;
      cb.mesh.position.x = Math.sin(t * 0.013 + 2) * 1.4;
    },
    stats: {
      get phase() { return phase; },
      cumulusPuffs: cu.puffs, cumulonimbusPuffs: cb.puffs,
      cloudTris: (cu.puffs + cb.puffs) * 20,
    },
  };
}
