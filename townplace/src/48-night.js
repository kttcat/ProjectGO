// 48-night: night-mode sky layer (uyu 2026-12-18).
// SAO floor-007 buildSky lesson (independent check, sao-floor7 report):
// gradient sky sphere + sun/moon halo so the horizon never hard-cuts
// and day/night transitions stay smooth. Adapted to paper style:
// one BackSide dome shader (zenith->horizon gradient, dusk warm band,
// moon disc + halo in-shader), one Points star field, one InstancedMesh
// of warm house windows. +3 draw calls, all opacity driven by the
// night factor n (0 day .. 1 night) owned by 40-gfx; at n=0 every
// layer is invisible so the day scene is unchanged.
import * as THREE from 'three';
import { PBR } from './77-pbr-look.js';

export function createNight({ houseMeshes = [], applyPlanetBend = null, villageLights = false, externalSky = false } = {}) {
  const group = new THREE.Group();
  group.name = 'night';

  // Gradient dome. Transparent with alpha=n over the flat day
  // background: dusk cross-fades instead of snapping, and the horizon
  // colour sits close to the night fog colour so distant mountains
  // dissolve into it (no hard horizon line).
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    uniforms: {
      uNight: { value: 0 },
      uDusk: { value: 0 },
      uGolden: { value: 0 },
      uZenith: { value: new THREE.Color(0x0d1d33) },
      uHorizon: { value: new THREE.Color(0x2a4a66) },
      uDuskGlow: { value: new THREE.Color(0xd98a5a) },
      uMoonDir: { value: new THREE.Vector3(0.30, 0.16, -0.94).normalize() },
      uMoon: { value: new THREE.Color(0xf4ecd8) },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uResolution: { value: new THREE.Vector2(1, 1) },
    },
    // Per-fragment view ray + camera-following dome, same as
    // 58-sky: dome radius 170 centred on the origin plus camera
    // offset can exceed camera.far (200), and the far-clipped cap
    // showed the flat background as a hard-edged semicircle at
    // low angles; a vDir varying across behind-camera triangles
    // interpolates into giant facets, so the ray comes from
    // gl_FragCoord instead.
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform mat4 uInvProj, uCamWorld;
      uniform vec2 uResolution;
      uniform float uNight, uDusk, uGolden;
      uniform vec3 uZenith, uHorizon, uDuskGlow, uMoonDir, uMoon;
      void main() {
        vec2 ndc = gl_FragCoord.xy / uResolution * 2.0 - 1.0;
        vec4 vpos = uInvProj * vec4(ndc, 1.0, 1.0);
        vec3 vDir = normalize(mat3(uCamWorld) * (vpos.xyz / vpos.w));
        float h = clamp(vDir.y, -0.08, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(max(h, 0.0), 0.62));
        // Warm band hugging the horizon while crossing dusk/dawn.
        col = mix(col, uDuskGlow, uDusk * pow(1.0 - abs(vDir.y), 10.0) * 0.38);
        // Golden hour: warm peach horizon band + soft sun glow
        // toward the bay opening (-z), alpha driven below.
        vec3 goldSky = mix(vec3(1.0, 0.62, 0.30), vec3(1.0, 0.88, 0.66), pow(max(h, 0.0), 0.5));
        float sunAmt = pow(max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(-0.8, 0.0, -0.6))), 0.0), 3.0);
        goldSky += vec3(1.0, 0.55, 0.2) * sunAmt * pow(1.0 - abs(vDir.y), 6.0) * 0.55;
        col = mix(col, goldSky, uGolden * (1.0 - uNight));
        float md = max(dot(normalize(vDir), uMoonDir), 0.0);
        col += uMoon * (smoothstep(0.9994, 0.99975, md) * 0.95
                      + pow(md, 90.0) * 0.18); // disc + halo
        gl_FragColor = vec4(col, max(uNight, uGolden * 0.55));
        #include <colorspace_fragment>
      }`,
  });
  // externalSky (58-sky on): the multi-stop dome owns gradient +
  // moon; this dome stays hidden and only stars/windows/lights run.
  const dome = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 14), domeMat);
  dome.visible = !externalSky;
  dome.name = 'night-dome';
  dome.renderOrder = -2;
  dome.frustumCulled = false;
  dome.onBeforeRender = (renderer, scene, camera) => {
    dome.position.copy(camera.position);
    domeMat.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    domeMat.uniforms.uCamWorld.value.copy(camera.matrixWorld);
    renderer.getDrawingBufferSize(domeMat.uniforms.uResolution.value);
  };
  group.add(dome);

  // Stars: deterministic LCG hemisphere shell, no RNG state shared
  // with the sim. Points, 1 draw call, opacity = n.
  const STAR_N = 350;
  const pos = new Float32Array(STAR_N * 3);
  let s = 20261218;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < STAR_N; i++) {
    const az = rnd() * Math.PI * 2;
    const y = 0.14 + rnd() * 0.86; // above the mountain ring
    const r = Math.sqrt(1 - y * y) * 165;
    pos.set([Math.cos(az) * r, y * 165, Math.sin(az) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdfeaff, size: 2.0, sizeAttenuation: false,
    transparent: true, opacity: 0, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = 'night-stars';
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  group.add(stars);

  // Warm windows: two front panes per house, unlit basic material so
  // they glow against the dimmed toon walls. Matrices follow each
  // house transform once; unbuilt houses scale to zero.
  const winMat = new THREE.MeshBasicMaterial({
    color: 0xffc46b, transparent: true, opacity: 0, fog: false,
  });
  if (PBR) winMat.color.multiplyScalar(2.6); // brighter than white, so the glow pass picks the windows up
  if (applyPlanetBend) applyPlanetBend(winMat);
  const per = 4; // front pair + side pair, readable any angle
  const windows = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.17, 0.17, 0.02), winMat, Math.max(1, houseMeshes.length * per));
  windows.name = 'night-windows';
  windows.frustumCulled = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
    v = new THREE.Vector3(), sc = new THREE.Vector3(), local = new THREE.Vector3();
  let shownHouses = -1;
  function layoutWindows(houses) {
    if (houses === shownHouses) return;
    shownHouses = houses;
    houseMeshes.forEach((h, i) => {
      q.setFromEuler(h.rotation);
      [[-0.26, 0.49], [0.26, 0.49], [-0.49, 0], [0.49, 0]].forEach(([lx, lz], k) => {
        local.set(lx, 0.45, lz).applyQuaternion(q);
        v.copy(h.position).add(local);
        sc.setScalar(i < houses ? 1 : 0);
        const qk = k < 2 ? q : q.clone().multiply(
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)));
        m4.compose(v, qk, sc);
        windows.setMatrixAt(i * per + k, m4);
      });
    });
    windows.instanceMatrix.needsUpdate = true;
  }
  layoutWindows(0);
  group.add(windows);

  // Village-centre warm point lights (2026-12-18): 3 PointLights,
  // intensity follows the night factor. Resident in their own
  // always-visible group (NOT the toggling night group) so the
  // scene light count never changes at dusk -- no program
  // recompile hitch; daytime cost is the fragment light loop at
  // intensity 0. Flashlight/AO variants were evaluated and
  // rejected (no player avatar; cavity AO read as stains).
  // Rollback: ?nopointlights=1 (decided at load, count constant).
  const lights = new THREE.Group();
  lights.name = 'village-lights';
  const pointLights = [];
  if (villageLights && new URLSearchParams(location.search).get('nopointlights') !== '1') {
    [[0, 2.2, 0], [-4, 1.8, 3], [4, 1.8, -3]].forEach(([x, y, z]) => {
      const L = new THREE.PointLight(0xffb45e, 0, 9, 1.6);
      L.position.set(x, y, z);
      pointLights.push(L); lights.add(L);
    });
  }

  group.visible = false; // day: zero draw calls until dusk
  let factor = 0;
  return {
    group,
    lights,
    setFactor(n, houses = 0, g = 0) {
      factor = n;
      domeMat.uniforms.uNight.value = Math.min(1, n * 1.6); // gradient leads the cross-fade
      // Dusk glow peaks mid-crossing, gone at full day/night.
      domeMat.uniforms.uDusk.value = Math.sin(Math.PI * Math.min(1, Math.max(0, n)));
      starMat.opacity = n;
      winMat.opacity = n;
      domeMat.uniforms.uGolden.value = g;
      stars.visible = windows.visible = n > 0.001;
      group.visible = n > 0.001 || g > 0.001;
      pointLights.forEach((L) => { L.intensity = 14 * n; });
      layoutWindows(houses);
    },
    stats: { get factor() { return factor; }, stars: STAR_N, windows: houseMeshes.length * per, pointLights: pointLights.length },
  };
}
