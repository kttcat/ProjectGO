// 5A tile phone test (?tile5a=1, default off): loads the 5A
// atlas4096 ETC1S GLB from R2 next to spawn so a real phone can
// measure KTX2 transcode / FPS / OOM before any streaming work.
// Default off = zero download, behaviour unchanged. Placement is
// a test placement (tile centre pinned to spawn, ground at y=0),
// NOT the formal HK1980 sheet alignment. Map data: HKSAR Lands
// Department 3D-BIT00 via CSDI (credit line already in index.html).
import * as THREE from 'three';
import { scene, loader, SPAWN_RAW, isAtlasLoaded, params } from './engine.js';
import { modelCenter } from './state.js';
import { R2_BASE } from './config.js';

const TILE5A_URL = () => R2_BASE + '/tst/tiles/5a-atlas4096-etc1s.glb';

export function initTile5a() {
  if (params.get('tile5a') !== '1') return;
  // Wait for the atlas half of dual-load: starting an 18.8MB GLB
  // decode beside it competes for the same CPU/memory budget.
  const t0 = performance.now();
  const timer = setInterval(() => {
    if (!isAtlasLoaded()) {
      if (performance.now() - t0 > 120000) clearInterval(timer);
      return;
    }
    clearInterval(timer);
    loader.load(TILE5A_URL(), (gltf) => {
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const center = box.getCenter(new THREE.Vector3());
      // Test placement: tile centre at spawn (scene coords =
      // raw - modelCenter), ground plane at y=0.
      root.position.x += (SPAWN_RAW.x - modelCenter.x) - center.x;
      root.position.z += (SPAWN_RAW.z - modelCenter.z) - center.z;
      root.position.y -= box.min.y;
      scene.add(root);
      window.__tile5a = { loaded: true, at: performance.now() };
    }, undefined, (err) => {
      // Degrade quietly: demo keeps running without the tile.
      console.warn('[tile5a] load failed, continuing without tile', err);
      window.__tile5a = { loaded: false, error: String(err && err.message || err) };
    });
  }, 500);
}
