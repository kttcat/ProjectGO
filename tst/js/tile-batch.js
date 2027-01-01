// The ten-tile city's batcher: batch-kit.js wired to this scene.
import { createBatcher } from './batch-kit.js';
import { camera, outdoor, renderer, isMobile, liteLevel } from './engine.js';
import { charPos } from './state.js';

const LOW = isMobile || liteLevel > 0;
export const { batchAtlas, batchStatics, definePool, fillPool, dropPools, update: updateBatches, stats: batchStats } =
  createBatcher({ parent: outdoor, camera, renderer, focus: charPos, scale: LOW ? 0.6 : 1, minAngle: LOW ? 0.005 : 0.0034 });
