// Scanned surface detail for the ten-tile city: one compressed texture
// array shared with the other worlds (surfaces/, built by
// tools/surfaces/build_surfaces.py). R,G normal, B roughness, A albedo
// brightness x ambient occlusion with mean 0.5. Colour stays with the city;
// the scan only brings what a hand-written noise cannot: real grain.
//
// Phones and the lite profiles take the 256 px file (0.5 MB, 0.6 MB on the
// GPU). Until it arrives, or if it never does, `uScanOn` is 0 and every
// shader draws exactly what it drew before. ?finish=0 keeps it that way.
import * as THREE from 'three';
import { ktx2Loader, isMobile, liteLevel, params } from './engine.js';

export const FINISH_ON = params.get('finish') !== '0';
export const SCAN = { asphalt: 0, concrete: 1, granite: 2, plaster: 3, paint: 4, metal: 5, paper: 6 }; // layer order of the file
const LAYERS = 7;
const flat = new THREE.DataArrayTexture(new Uint8Array(LAYERS * 4).fill(128), 1, 1, LAYERS); // stands in until the file is here
flat.needsUpdate = true;
export const scanUniforms = { uScan: { value: flat }, uScanOn: { value: 0 } };
export const scanStats = { file: null, bytes: 0, error: null };

export async function loadSurfaces() {
  if (!FINISH_ON || scanStats.file) return;
  const file = `surfaces-${isMobile || liteLevel ? 256 : 512}.ktx2`;
  scanStats.file = file;
  try {
    const t = await ktx2Loader.loadAsync(new URL(`../../surfaces/${file}`, import.meta.url).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = isMobile ? 2 : 8; t.needsUpdate = true;
    for (const m of t.mipmaps) scanStats.bytes += m.data.byteLength;
    scanUniforms.uScan.value = t; scanUniforms.uScanOn.value = 1;
    flat.dispose();
  } catch (e) { scanStats.error = String(e && e.message || e); console.warn('surfaces: keeping the plain look', e); }
}
