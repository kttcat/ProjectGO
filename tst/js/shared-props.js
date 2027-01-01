// Shared GLB models in place of the box-built street props (trial,
// ?sharedprops=1, default off; ?props=0 still turns all props off).
// street-props.js keeps deciding where things stand: a shared model
// takes over the instance matrices of the boxes it replaces, so spots,
// turns and ground heights are the same, as one InstancedMesh per mesh
// of the model. The boxes are hidden only once the model is there; if
// it cannot load they simply stay.
// Models are in metres with the origin on the ground. To swap one,
// change its line in MODELS.
// Rollback: drop the flag, or this file, ../vendor/meshmoor/ and the
// useSharedProps() call in engine.js.
import * as THREE from 'three';

const ON = new URLSearchParams(location.search).get('sharedprops') === '1';
const file = (name) => new URL(`../vendor/meshmoor/${name}`, import.meta.url).href;

// place: the part whose matrices are used; hide: the parts replaced.
const MODELS = [
  { url: file('bench_park.glb'), place: 'props-bench', hide: ['props-bench', 'props-benchLeg'] },
];

export async function useSharedProps(group, loader) {
  if (!ON) return;
  for (const { url, place, hide } of MODELS) {
    const spots = group.getObjectByName(place);
    if (!spots) continue;
    try {
      const { scene: model } = await loader.loadAsync(url);
      model.updateMatrixWorld(true);
      const parts = [];
      model.traverse((part) => { if (part.isMesh) parts.push(part); });
      for (const part of parts) {
        const mesh = new THREE.InstancedMesh(
          part.geometry.clone().applyMatrix4(part.matrixWorld), part.material, spots.count);
        mesh.name = `shared-${place}`;
        mesh.instanceMatrix.copy(spots.instanceMatrix);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const name of hide) group.getObjectByName(name).visible = false;
      console.log('[shared-props]', place, spots.count);
    } catch (err) {
      console.warn(`[shared-props] ${place} keeps its boxes`, err);
    }
  }
}
