// Littoral, the crossing. The lens, the sky, the walker and the sound come
// from ../../js and read their numbers from config.js; on this page the import
// map in index.html points that name here, as the northern leg does.
export * from '../../js/config.js?first';
import { CAMP as CAMP1, LOOK as LOOK1, SAN as SAN1 } from '../../js/config.js?first';

export const VERSION = '2027-01-02-littoral-border-v0.1';

// The street is the south avenue of Ebb (../ebb/), walked at night. Same
// metres: x across it, z along it towards the sea, y up. Ebb's ground() falls
// from 3.4 m under the hall to -0.5 m at the harbour wall.
//
// The sea IS the mind: nothing else on this page says how you are doing.
export const SEA = {
  calm: -1.1,                     // SAN 100: Ebb's low water
  line: 4.4,                      // SAN 0: the mark Ebb's tide leaves on every wall
  wade: 1,                        // m of water a person will walk into
  ankle: 0.3, drain: 0.4,         // m that cost nothing; SAN per s for each metre above that
  tau: 2.6,                       // s the water takes to follow the mind
};
export const SAN = { ...SAN1, start: 55, from: [35, 75], floor: 5, found: 6 };

// Three places to be checked. y: floor; z: from, to; line: where the lanes are.
export const DECK = 5;
export const POSTS = [
  { id: 'hall', z: [96, 128], line: 120, half: 10 },
  { id: 'watch', z: [195.5, 212], line: 204, half: 10 },
  { id: 'dike', z: [270, 279], line: 275, half: 10 },
];
export const LANE = { x: 3.4, half: 1.25 };   // two of them, left and right of a booth
export const SWING = [22, 26, 20];            // SAN each lane gives or takes

// Between them, and after the last: street to walk, or water to cross.
// down/up: stairs [z at the top, z at the bottom]; deep: lowest spot, as z.
export const STREETS = [
  { id: 'school', down: [128, 133], up: [195.5, 188], deep: 188, tape: '1987/07/14', from: 23 * 3600 + 41 * 60 },
  { id: 'town', down: [212, 220.5], up: [270, 260.5], deep: 260, tape: '1987/07/14', from: 23 * 3600 + 56 * 60 },
  { id: 'shore', down: [279, 289.5], up: null, deep: 314, tape: '----/--/--', from: null },
];
export const STAIR = 4;                       // half width
export const KERB = 14.3;                     // as far as the arcades let you go
export const PIER = { x: [1.7, 6.1], z: [298, 303, 319], top: 0.95 };  // a low jetty: foot of the ramp, head of it, end
export const ENDS = { bike: [3.9, 313], out: 352 };

// One thing to find on the street and one only the water reaches, twice.
// at: where it is; r: how near. high: seen from the boat.
export const FINDS = {
  phone: { street: 0, high: false, at: [12.9, 158.2], look: [13.9, 1.45], r: 2.1, act: '接電話' },
  board: { street: 0, high: true, at: [-4, 166], look: [-20.6, 7], r: 7, act: '看黑板' },
  notice: { street: 1, high: false, at: [-9.7, 247], look: [-10.6, 1.6], r: 2.3, act: '讀牌子' },
  telly: { street: 1, high: true, at: [4, 238], look: [15.6, 5.1], r: 6, act: '看電視' },
};

export const BOAT = { speed: 2.5, eye: 1.5, deck: 0.3, near: 3.2 };
export const CAMP = { ...CAMP1, walk: 2.5, eye: 1.42 };  // worn on the chest

// A heavier body camera than the one in the van, and a darker night.
export const LOOK = {
  ...LOOK1, barrel: [0.36, 0.5], aberration: [0.008, 0.02], grain: [0.075, 0.11], bloomThreshold: 0.72, bloomStrength: [0.42, 0.8], skyDreamGain: 0.34,
  fog: [0x0e171d, 0x1a1a2c], shadowTint: [0x0c2a2c, 0x1c1a34],
};
export const WORN = { fov: 104, sway: 0.016, jolt: 0.02, lag: 0.1, expose: [0.82, 1.5], settle: 0.9 }; // deg across, rad, m, s; lens in the light, in the dark, s to adjust
export const FLICK = 5;                       // times a second a bad lamp may change; two changes are one flash, and three flashes are too many

const q = new URLSearchParams(globalThis.location?.search ?? '');
export const AUTO = q.has('auto') ? (q.get('auto') || 'zez') : null;   // z: believe the Chinese line, e: the English one
export const AT = q.has('at') ? q.get('at') : null;                    // start at: school, watch, town, dike, shore
