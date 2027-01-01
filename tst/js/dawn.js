// Dawn sky trial (#383, 2027-01-01): ?dawn=1 locks the sun
// elevation to the civil-dawn band el -6..-3 deg (default -4.5,
// ?dawn=-6..-3 picks a point in the band). Default off: without
// the flag this module only reads the URL and touches nothing,
// so the baseline day/night lighting is untouched. Rollback is
// removing the flag; deleting this file + the importmap entry +
// the two wiring lines in main.js removes it fully.
//
// Mechanism reference: partmoor light.js (MIT, pin 46c566f)
// DAY_KEYS dawn rows / createDaylight apply(el, dir) — lock el,
// not clock hour. This is an independent re-implementation for
// the tst preset stack (ACES + RoomEnvironment envI + fog walls),
// not a vendor copy: values below are trial numbers (parked,
// uyu decides), interpolated between the el=-6 and el=-3 rows
// measured in the 2027-01-01 sandbox trial.
//
// Patch check vs three r187 (text anchors in the shipped
// three.module.js, 2027-01-01): filmColor anchor hit,
// layeredHaze anchors hit (vFogDepth), softShadowEdge anchor
// MISS ('return shadow;\n\t}' not in r187) — so this trial uses
// none of the shader patches; sky dome + preset values only.
import * as THREE from 'three';
import { scene, camera, renderer, hemi, sun } from './engine.js';
import { setLightingAuto } from './state.js';

const raw = new URLSearchParams(location.search).get('dawn');
const el = raw === null ? null
  : THREE.MathUtils.clamp(raw === '1' ? -4.5 : parseFloat(raw) || -4.5, -6, -3);

// el=-6 row -> el=-3 row (trial values, parked)
const A = { zen: 0x1f2c52, hor: 0x5a5270, fog: 0x433e54, near: 260, far: 2200,
  hemi: 0.18, hemiSky: 0x5c6892, hemiGround: 0x221f28, sun: 0.0,
  exposure: 0.98, envI: 0.35, glow: 0.35 };
const B = { zen: 0x34497c, hor: 0xa07470, fog: 0x76606a, near: 340, far: 2600,
  hemi: 0.30, hemiSky: 0x9298ba, hemiGround: 0x3e343a, sun: 0.0,
  exposure: 0.94, envI: 0.45, glow: 0.65 };

let dome = null;

export function initDawn() {
  if (el === null) return;
  const k = (el + 6) / 3; // 0 at -6, 1 at -3
  const mix = (a, b) => a + (b - a) * k;
  const col = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), k);

  // Solar auto-lighting would overwrite the lock within 5 min.
  setLightingAuto(false);

  const hor = col(A.hor, B.hor);
  scene.background = hor.clone();
  if (scene.fog) {
    scene.fog.color.copy(col(A.fog, B.fog));
    scene.fog.near = mix(A.near, B.near);
    scene.fog.far = mix(A.far, B.far);
  }
  hemi.intensity = mix(A.hemi, B.hemi);
  hemi.color.copy(col(A.hemiSky, B.hemiSky));
  hemi.groundColor.copy(col(A.hemiGround, B.hemiGround));
  // Sun still below horizon in this band: moonlight carries,
  // warm glow comes from the dome shader only.
  sun.intensity = 0.12;
  sun.color.set(0x9db8ff);
  renderer.toneMappingExposure = mix(A.exposure, B.exposure);
  scene.environmentIntensity = mix(A.envI, B.envI);

  // Sky dome: zenith/horizon gradient + east glow, one draw,
  // follows the camera (updateDawn). fog:false, depthWrite off.
  const elRad = THREE.MathUtils.degToRad(el);
  dome = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uZen: { value: col(A.zen, B.zen) },
        uHor: { value: hor },
        uGlow: { value: new THREE.Color(0xff8c5a) },
        uGlowK: { value: mix(A.glow, B.glow) },
        uSun: { value: new THREE.Vector3(Math.cos(elRad), Math.sin(elRad), 0).normalize() },
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uZen, uHor, uGlow, uSun; uniform float uGlowK; varying vec3 vD;
        void main(){ vec3 d = normalize(vD); float t = max(d.y, 0.0);
          vec3 c = mix(uHor, uZen, pow(t, 0.5));
          float s = max(dot(d, uSun), 0.0);
          c += uGlow * uGlowK * (pow(s, 6.0) * 0.55 + pow(s, 48.0) * 0.7) * (1.0 - 0.6 * t);
          gl_FragColor = vec4(c, 1.0); }`,
    }));
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);
  console.info(`dawn trial: el=${el}deg locked (?dawn=)`);
}

export function updateDawn() {
  if (dome) dome.position.copy(camera.position);
}
