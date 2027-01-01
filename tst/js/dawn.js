// Dawn light (#383): ?dawn=1 holds the sun in the civil-dawn band,
// el -6..-3 deg (default -4.5; ?dawn=-6..-3 picks a point in it).
// Off unless asked for: no flag, ?dawn=0, ?dawn=off, an empty value or
// anything that is not a number leave day and night exactly as they are.
//
// The ten-tile city has its own sky, haze and light (tile-look.js), so
// there dawn is one more row in its palette: dawnLook(). The old two-tile
// map (?tiles=0) gets a sky dome and light values from initDawn().
//
// Mechanism reference: partmoor light.js (MIT, pin 46c566f), DAY_KEYS dawn
// rows: lock the elevation, not the clock hour. Independent implementation;
// values are trial numbers between an el=-6 and an el=-3 row.
import * as THREE from 'three';
import { scene, camera, renderer, hemi, sun, applyLighting, outdoor } from './engine.js';
import { setLightingAuto } from './state.js';

// null = off; otherwise the elevation in degrees.
export function parseDawn(raw) {
  const v = raw === null || raw === undefined ? '' : String(raw).trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'on') return -4.5;
  const n = Number(v);
  return v === '' || !Number.isFinite(n) || n >= 0 ? null : Math.min(-3, Math.max(-6, n));
}
const el = parseDawn(new URLSearchParams(location.search).get('dawn'));
const k = el === null ? 0 : (el + 6) / 3; // 0 at -6, 1 at -3
const mix = (a, b) => a + (b - a) * k;
const col = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), k);

// Street lights still on, windows half lit: between night (0) and day (1).
export const DAWN_DAYNESS = 0.38;
let look = null;
export function dawnLook(dayness) { // the ten-tile palette row, only while the lock holds
  if (el === null || dayness !== DAWN_DAYNESS) return null;
  return (look ||= {
    night: mix(0.90, 0.66), // lamps and windows
    sky: { zen: col(0x1a2750, 0x35528c), mid: col(0x4b4a74, 0x8a7f9c), hor: col(0xa0707a, 0xe7a886), sun: col(0xff8450, 0xffa668), cloud: col(0x8d6a80, 0xf0b8a0), shade: col(0x2c3355, 0x5d6285) },
    dir: new THREE.Vector3(0.94, 0.10, 0.34).normalize(), // glow low in the east, over Hung Hom
    hemi: mix(0.11, 0.24), hemiSky: col(0x7482b4, 0xb4b6d2), hemiGround: col(0x4a3f48, 0x7a6660),
    sun: mix(0.16, 0.55), sunColor: col(0xff9a6a, 0xffb27c), envI: mix(0.17, 0.31), exposure: mix(1.04, 1.0), fogNear: 40, fogFar: mix(520, 620),
  });
}

// el=-6 row -> el=-3 row for the two-tile map
const A = { zen: 0x1f2c52, hor: 0x5a5270, fog: 0x433e54, near: 260, far: 2200, hemi: 0.18, hemiSky: 0x5c6892, hemiGround: 0x221f28, exposure: 0.98, envI: 0.35, glow: 0.35 };
const B = { zen: 0x34497c, hor: 0xa07470, fog: 0x76606a, near: 340, far: 2600, hemi: 0.30, hemiSky: 0x9298ba, hemiGround: 0x3e343a, exposure: 0.94, envI: 0.45, glow: 0.65 };
let dome = null;
export function initDawn() {
  if (el === null) return;
  setLightingAuto(false); // solar lighting would overwrite the lock within 5 min
  applyLighting(DAWN_DAYNESS);
  console.info(`dawn: el=${el}deg held (?dawn=)`);
  if (outdoor.getObjectByName('sky-dome')) return; // ten tiles: dawnLook() did the rest
  const hor = col(A.hor, B.hor); scene.background = hor.clone();
  if (scene.fog) { scene.fog.color.copy(col(A.fog, B.fog)); scene.fog.near = mix(A.near, B.near); scene.fog.far = mix(A.far, B.far); }
  hemi.intensity = mix(A.hemi, B.hemi); hemi.color.copy(col(A.hemiSky, B.hemiSky)); hemi.groundColor.copy(col(A.hemiGround, B.hemiGround));
  sun.intensity = 0.12; sun.color.set(0x9db8ff); // the sun is still down: what is left is moonlight
  renderer.toneMappingExposure = mix(A.exposure, B.exposure); scene.environmentIntensity = mix(A.envI, B.envI);
  const e = THREE.MathUtils.degToRad(el);
  dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uZen: { value: col(A.zen, B.zen) }, uHor: { value: hor }, uGlow: { value: new THREE.Color(0xff8c5a) }, uGlowK: { value: mix(A.glow, B.glow) }, uSun: { value: new THREE.Vector3(Math.cos(e), Math.sin(e), 0) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uZen, uHor, uGlow, uSun; uniform float uGlowK; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float t = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHor, uZen, pow(t, 0.5)) + uGlow * uGlowK * (pow(s, 6.0) * 0.55 + pow(s, 48.0) * 0.7) * (1.0 - 0.6 * t);
        gl_FragColor = vec4(c, 1.0); }` }));
  dome.renderOrder = -1; dome.frustumCulled = false; scene.add(dome);
}
export function updateDawn() { if (dome) dome.position.copy(camera.position); }
