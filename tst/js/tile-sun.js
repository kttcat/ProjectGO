// Building shadow of the ten-tile city: sun-map.js wired to this scene.
// Tiles, flyovers and bridges never enter the live shadow map; they are
// drawn once into a 640 m wide map (520 m on phones, where live shadows
// are off and this is the only one) and read everywhere. ?farsun=0 off.
import { renderer, scene, params, isMobile, liteLevel, getSunDir } from './engine.js';
import { charPos } from './state.js';
import { lookUniforms, LOOK_ON } from './tile-look.js';
import { createSunMap } from './sun-map.js';

export const SUN_LAYER = 3; // tile buildings, decks and bridges
const ON = LOOK_ON && params.get('farsun') !== '0', LOW = isMobile || liteLevel > 0;
const map = createSunMap({ renderer, scene, layer: SUN_LAYER, half: LOW ? 260 : 320, size: LOW ? 2048 : 4096, step: 80, uniforms: lookUniforms });
export const sunStats = map.stats;
export function updateFarSun(version) { if (ON && version) map.update(charPos, getSunDir(), version); } // version: changes whenever the set of loaded tiles does
