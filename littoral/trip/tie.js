// The sea and the mind, tied both ways, and the two who stand at the border.
// Nothing in here draws or listens, so it can be played in Node
// (tools/test_littoral_trip.mjs).
//
//   mind -> sea   what is left of you decides how high the water stands (on the
//                 crossing) and how fast it comes back (in the ruins)
//   sea -> mind   high water wears you down a little every second, low water
//                 gives a little back
//
// Each arrow has somebody in front of it. Tudigong keeps the land: pass him
// with a stick of incense and the water weighs half as much on you. Shigandang
// keeps the shore: stand him up again and the sea stops at his feet, whatever
// you think of it. Neither has to be found, and neither closes a way.
import { clamp, lerp } from '../js/config.js';

export const SEA = { low: -1.1, high: 4.4 };      // the same two marks on every wall: today's low water, and the line
export const TIE = {
  wear: 0.11, mend: 0.05,                         // SAN per s with the water at the line, and at its lowest
  clock: [1.25, 0.85],                            // how fast the tide runs at SAN 0, and at SAN 100
  earth: 6, shade: 0.5,                           // SAN for stopping at the shrine; what is left of `wear` afterwards
  hold: 45,                                       // s the tide waits in front of the stone, once
  wade: 0.45,                                     // m more that the bike takes on this trip: room to be greedy in, with company (above.js)
};
// Where they stand. Same metres on the crossing and in the ruins.
export const GUARDS = {
  earth: { at: [-8.5, 124.6], stand: [-7.1, 124.6], turn: Math.PI / 2, r: 1.9, act: '上香', look: [0, 0.75] },
  stone: { at: [-6.6, 277.4], stand: [-5.4, 276.6], turn: Math.PI - 0.55, r: 2, act: '扶正石敢當', look: [0, 0.8] },
};

export const high = (level) => clamp((level - SEA.low) / (SEA.high - SEA.low)) * 2 - 1;     // -1 lowest .. 1 at the line
// SAN per second that the water at this level takes (or gives).
export function pull(level, earth = false) { const h = high(level); return h > 0 ? -TIE.wear * h * (earth ? TIE.shade : 1) : -TIE.mend * h; }
// Seconds of tide to a second of yours.
export const clock = (san) => lerp(...TIE.clock, clamp(san / 100));
