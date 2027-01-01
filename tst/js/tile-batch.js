// The ten-tile city's batcher: batch-kit.js wired to this scene.
import { createBatcher, createPropCuller } from './batch-kit.js';
import { scene, camera, outdoor, renderer, isMobile, liteLevel } from './engine.js';
import { charPos } from './state.js';

const LOW = isMobile || liteLevel > 0;
export const { batchAtlas, batchStatics, definePool, fillPool, dropPools, update, stats: batchStats } =
  createBatcher({ parent: outdoor, camera, renderer, focus: charPos, scale: LOW ? 0.6 : 1, minAngle: LOW ? 0.005 : 0.0034 });
const cullProps = createPropCuller(scene, camera, { far: LOW ? 60 : 110, skip: [outdoor], fine: /Eyelash|^fine-/, fineFar: 4, still: (o) => { for (let p = o; p; p = p.parent) if (p.name === 'place-props' || p.name === 'baker-batch') return true; return false; }, layer: 3 }); // layer 3: tile-sun.js
export const propVersion = () => cullProps.version;
export function updateBatches() { update(); cullProps.update(performance.now()); }
