// Long-range sun shadow for the ten-tile city.
//
// The live shadow map follows the player and ends 60 m away; past that
// every wall used to stand in full sun, which is what made the far end of
// a street look like cardboard. This renders the tile buildings once from
// the sun into a depth map 900 m across and hands it to the tile-look
// shaders, which use it wherever the live map does not reach (everywhere,
// when live shadows are off -- phones get building shadows this way). It
// is drawn again only when the player has moved 120 m, a tile arrives or
// leaves, or the sun has turned. ?farsun=0 switches it off.
import * as THREE from 'three';
import { renderer, scene, params, isMobile, liteLevel, getSunDir, shadowsOn, camera } from './engine.js';
import { charPos } from './state.js';
import { lookUniforms as U, LOOK_ON } from './tile-look.js';

export const SUN_LAYER = 3; // tile buildings and decks
const ON = LOOK_ON && params.get('farsun') !== '0', LOW = isMobile || liteLevel > 0, HALF = LOW ? 300 : 450, N = LOW ? 1024 : 2048;
let rt = null, cam = null, mat = null, stamp = -1, bakes = 0; const at = new THREE.Vector3(1e9, 0, 0), dir = new THREE.Vector3(), R = new THREE.Vector3(), L = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export const sunStats = () => ({ bakes });
export function updateFarSun(version) { // version: changes whenever the set of loaded tiles does
  if (!ON || !version) return;
  const sun = getSunDir(); R.crossVectors(UP, sun).normalize(); L.crossVectors(sun, R);
  U.uFarC.value.set(charPos.x, charPos.y, charPos.z, rt ? 1 : 0); const camH = camera.position.y - charPos.y;
  U.uFarR.value.set(R.x, R.y, R.z, shadowsOn ? (camH > 90 ? 120 : camH > 45 ? 90 : 60) : -1); U.uFarU.value.set(L.x, L.y, L.z, 0);
  if (version === stamp && at.distanceToSquared(charPos) < 14400 && dir.dot(sun) > 0.9998) return;
  if (!rt) {
    rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: true }); rt.depthTexture = new THREE.DepthTexture(N, N, THREE.UnsignedIntType);
    cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 2400); cam.layers.set(SUN_LAYER); mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); U.uFar.value = rt.depthTexture;
  }
  stamp = version; at.copy(charPos); dir.copy(sun); bakes++;
  cam.position.copy(charPos).addScaledVector(sun, 1200); cam.up.copy(L); cam.lookAt(charPos.x, charPos.y, charPos.z); cam.updateMatrixWorld();
  const need = renderer.shadowMap.needsUpdate, prev = renderer.getRenderTarget(), ov = scene.overrideMaterial, bg = scene.background, fog = scene.fog;
  renderer.shadowMap.needsUpdate = false; scene.overrideMaterial = mat; scene.background = null; scene.fog = null;
  renderer.setRenderTarget(rt); renderer.render(scene, cam);
  renderer.setRenderTarget(prev); scene.overrideMaterial = ov; scene.background = bg; scene.fog = fog; renderer.shadowMap.needsUpdate = need;
  U.uFarM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uFarC.value.w = 1;
}
