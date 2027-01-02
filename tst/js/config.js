// ============================================================
// City config — fork me.
// ============================================================
// The knobs a fork needs to point this demo at another city live
// here, in one file. Everything else under js/ is engine/game code
// that should not need touching to swap the map.
//
// To fork to another city: rebake the data files (roads.json,
// buildings-collision.json, buildings-aabb.json and the GLBs) for
// your map, host the GLBs, then set the three values below.

import * as THREE from 'three';

// Build label, shown on the main menu + the HUD stats line.
// Bump on every push.
export const BUILD_VERSION = '2027-01-02-hk-manhua';

// Single source for the asset host (GLBs live on R2, not in the
// repo); switch domain here.
export let R2_BASE = 'https://pub-416445574a884243bd824c17d0b5a289.r2.dev';

// Ticket B: manifest.yaml (assets.baseUrl / origin.recenterPin)
// overrides these built-in defaults before any init runs; a failed
// manifest load keeps the defaults above (see manifest.js).
export function applyManifestConfig(m) {
  if (!m) return;
  if (m.assets && typeof m.assets.baseUrl === 'string') R2_BASE = m.assets.baseUrl;
  const pin = m.origin && m.origin.recenterPin;
  if (Array.isArray(pin) && pin.length === 3) DUAL_MAP_CENTER.set(pin[0], pin[1], pin[2]);
}

// DUAL_MAP_CENTER is the recenter pin for the dual-load map: the
// raw-coordinate centre roads.json / buildings-collision.json were
// baked for. It is NOT the terrain file's bbox centre — that sits
// ~2.48m away, enough to switch road/footprint collision off (see
// the DUAL-LOAD section in main.js). Set this to the centre your
// data files were baked with. Never "fix" it to a bbox centre.
export const DUAL_MAP_CENTER = new THREE.Vector3(-35.882, 0, 279.256);

// Camera yaw of the first view (radians; the camera looks along -sin, -cos).
export const SPAWN_YAW = 0.66;

// Survey models that came out broken and stand in the first view: each box
// [x0, z0, x1, z1] (raw frame, metres) is emptied and becomes a building site
// (tile-site.js). top: height of the scaffold in metres; face: which side
// carries the banner, 0 +z, 1 +x, 2 -z, 3 -x. Leave the list empty for none.
export const OPENING_SITES = [
  { name: 'glass pavilion in front of the start', rect: [199.4, 419.2, 218.6, 441.4], top: 7.2, face: 0 },
  { name: 'folded pavilion behind the start', rect: [216.4, 481.8, 231.0, 509.6], top: 10.6, face: 2 },
];
