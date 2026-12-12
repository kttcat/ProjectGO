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
export const BUILD_VERSION = '2026-12-12-split-7-player-engine';

// Single source for the asset host (GLBs live on R2, not in the
// repo); switch domain here.
export const R2_BASE = 'https://pub-416445574a884243bd824c17d0b5a289.r2.dev';

// DUAL_MAP_CENTER is the recenter pin for the dual-load map: the
// raw-coordinate centre roads.json / buildings-collision.json were
// baked for. It is NOT the terrain file's bbox centre — that sits
// ~2.48m away, enough to switch road/footprint collision off (see
// the DUAL-LOAD section in main.js). Set this to the centre your
// data files were baked with. Never "fix" it to a bbox centre.
export const DUAL_MAP_CENTER = new THREE.Vector3(-35.882, 0, 279.256);
