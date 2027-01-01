// Static sun shadow: one orthographic depth map rendered once from the sun
// over everything on `layer`, then only read. The far half of a graded
// shadow setup: big static things live here, the renderer's own shadow map
// is left to the few moving or small things near the focus. Knows no city;
// size, reach and layer are parameters. The caller's shaders sample
// uniforms.uFar with uFarM (world -> clip); uFarC.w is 1 once it is valid.
import * as THREE from 'three';

export function createSunMap({ renderer, scene, layer, half, size, reach = 900, step = 90, uniforms: U }) {
  let rt = null, cam = null, mat = null, stamp = null, bakes = 0; const at = new THREE.Vector3(1e9, 0, 0), dir = new THREE.Vector3(), R = new THREE.Vector3(), L = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  return {
    stats: () => ({ bakes }),
    // Redrawn when the focus has moved `step` metres, `version` changed
    // (something was added or removed) or the sun has turned.
    update(focus, sun, version) {
      if (version === stamp && at.distanceToSquared(focus) < step * step && dir.dot(sun) > 0.9998) return false;
      R.crossVectors(UP, sun).normalize(); L.crossVectors(sun, R);
      if (!rt) {
        rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true }); rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedShortType);
        cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, reach * 2); cam.layers.set(layer); mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); U.uFar.value = rt.depthTexture;
      }
      stamp = version; at.copy(focus); dir.copy(sun); bakes++;
      cam.position.copy(focus).addScaledVector(sun, reach); cam.up.copy(L); cam.lookAt(focus.x, focus.y, focus.z); cam.updateMatrixWorld();
      const need = renderer.shadowMap.needsUpdate, prev = renderer.getRenderTarget(), ov = scene.overrideMaterial, bg = scene.background, fog = scene.fog;
      renderer.shadowMap.needsUpdate = false; scene.overrideMaterial = mat; scene.background = null; scene.fog = null;
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
      renderer.setRenderTarget(prev); scene.overrideMaterial = ov; scene.background = bg; scene.fog = fog; renderer.shadowMap.needsUpdate = need;
      U.uFarM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uFarC.value.w = 1; return true;
    },
  };
}
