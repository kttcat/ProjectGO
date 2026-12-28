// AllWeatherJS weather (2026-12-22). Vendored subset, MIT, pin
// commit 8e715ffa6f6e8761f96f9fff88a0ad16f54db00a (see
// ../vendor/allweatherjs/LICENSE). Peer range three >=0.185.1
// <0.188: TST stays on r187 while this is in; upgrading three
// past r187 means removing or forking this module first.
//
// Gated: ?weather=rain|cloudy, default off. Off = this file
// loads nothing (the vendored modules are dynamic-imported only
// when the flag is on), so the baseline demo is untouched.
// Rollback is removing the flag; deleting this file + the vendor
// folder + the three wiring lines in main.js removes it fully.
// Same wind: weather state drives sky clouds, precipitation
// slant, and canopy bend on the street-trees InstancedMesh.
import * as THREE from 'three';
import { scene, camera, renderer, groundHeight, isAtlasLoaded } from './engine.js';

const params = new URLSearchParams(location.search);
const phase = params.get('weather');
const quality = params.get('wq') === 'low' ? 'low' : 'medium';
let weather = null, sky = null, drops = null, canopyMat = null;
const windU = { uWind: { value: new THREE.Vector2(0, 0) }, uTime: { value: 0 }, uGust: { value: 0 } };
const eye = new THREE.Vector3();

export async function initWeather() {
  if (phase !== 'rain' && phase !== 'cloudy') return;
  try {
    // Wait for the atlas: sky trace competing with GLB decode
    // stalls load (trial: rain phase timed out at 300s).
    for (let i = 0; i < 600 && !isAtlasLoaded(); i++) {
      await new Promise(r => setTimeout(r, 500));
    }
    const [{ createWeather, presets }, { createWeatherSky }, { createPrecipitation }] =
      await Promise.all([
        import('../vendor/allweatherjs/weather.js'),
        import('../vendor/allweatherjs/sky.js'),
        import('../vendor/allweatherjs/precipitation.js'),
      ]);
    weather = createWeather({
      seed: 2885, hour: 15, direction: 90, // wind towards +X (east)
      preset: phase === 'cloudy'
        ? { ...presets.cloudy, clouds: 0.72, speed: 9, rain: 0 }
        : { ...presets.rain, clouds: 0.78, speed: 9, rain: 0.92 },
    });
    sky = await createWeatherSky({ scene, renderer, camera, quality });
    drops = createPrecipitation({
      scene, quality,
      groundAt: (x, z) => groundHeight(x, z) || 0,
    });
  } catch (e) {
    // Weather is decoration: a failure here must never break
    // the demo. Baseline sky/lighting stay as they were.
    console.warn('weather disabled:', e);
    weather = sky = drops = null;
    canopyMat = null; // allow re-inject if weather is retried
  }
}

function injectCanopy() {
  const group = scene.getObjectByName('street-trees');
  if (!group || group.children.length < 2) return;
  const canopy = group.children[1]; // trunks, canopies (trees.js)
  const mat = canopy.material;
  // Keyed on the material, not a one-shot flag: if street-trees is
  // rebuilt with a fresh material, the wind bend must re-inject.
  if (mat === canopyMat) return;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, windU);
    sh.vertexShader = 'uniform vec2 uWind;\nuniform float uTime;\nuniform float uGust;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float hf = clamp((position.y - 2.6) / 3.0, 0.0, 1.0);
        transformed.xz += uWind * 0.055 * hf * hf * (0.75 + 0.45 * uGust)
          + vec2(sin(uTime * 1.7 + position.x * 2.1 + position.z), cos(uTime * 1.3 + position.y)) * 0.03 * hf;`);
  };
  mat.needsUpdate = true;
  canopyMat = mat;
}

export function updateWeather(dt) {
  if (!weather || !sky) return;
  injectCanopy();
  const state = weather.update(dt, camera.getWorldPosition(eye));
  windU.uWind.value.set(state.windX, state.windZ);
  windU.uTime.value = state.time;
  windU.uGust.value = state.wind;
  sky.update(state);
  drops.update(camera, state, dt);
}
