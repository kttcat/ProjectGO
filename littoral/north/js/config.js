// Littoral, the northern leg. The van, the road surface, the lens and the
// sound all come from ../../js. They read their numbers from config.js, and
// on this page the import map in index.html points that name here: what is
// written below replaces the first leg's value, everything else is shared.
export * from '../../js/config.js?first';
import { CAMP as CAMP1, LOOK as LOOK1, SAN as SAN1 } from '../../js/config.js?first';

export const VERSION = '2027-01-02-littoral-north-v0.2.1';

// Metres along the road. START is the Tolo Highway beside Yuen Chau Tsai;
// LINE is the stop line of the old control point at Lok Ma Chau.
export const START = 14;
export const LINE = 16400;

// The road is longer than the first one and emptier, so it goes by faster,
// except where there is somebody to listen to.
export const PACE = {
  stretch: [2.1, 5.2],
  wake: [2, 15],
  ease: 260,
  slow: [[6600, 8240], [9420, 11240], [15300, 16600]],
};

// Ground the road builder leaves empty: [from s, to s, from u, to u, level].
export const SITES = {
  stream: [6560, 8260, 20, 260, 0],    // the brook under Lung Shan
  post: [16330, 16900, -90, 90, 1],    // the control point and what is behind it
};

// Three place names, from south to north. Each asks for something else.
export const DRAGON = {
  wake: 5480,                          // first lights on the slope of Lung Shan
  down: [6560, 6860],                  // off the hill, into the brook
  road: [6960, 8020], off: 8240,       // over the lanes; gone
  ahead: [360, 34, 104],               // m from the van to its head: on the hill, coming down, leading
  gap: 3.3, n: 44,                     // m between two lights on its back, lights
  leap: 176, high: 8.5,                // m of road per leap, m at the top of one
  near: 1.6,                           // m either side that counts as under it
  san: 14,                             // for staying under it all the way
};
export const DRUM = {
  from: 9420, to: 11240,               // abreast of Ta Kwu Ling, 4.4 km off to the right
  every: 0.92,                         // s between two beats: about once a second, never a strobe
  fade: 0.24,                          // s a beat takes to go out again
  first: 9640, gap: 205, count: 8,     // the faces standing on the road
  reach: 1.7, seen: 265,               // m sideways that counts, m ahead they answer
  san: 1.6,
};
export const HORSE = {
  from: 15820, to: 16340, n: 13,       // riderless, all walking the same way
  calm: 11,                            // m/s of honest speed (40 km/h) they will put up with
  shy: 34,                             // m at which they notice
  again: 15440,                        // where the road starts over for those who did not stop
  stop: 6.2,                           // m/s over the line that still counts as stopping
  san: 12, loop: -4, bolt: -0.5,
};
export const BUS = { from: 420, to: 5700, gap: 92, gone: 6500 }; // the last shuttle, always just ahead

// The old control point, metres: x across (to the driver's left), z onwards
// from the stop line. Generic on purpose: nothing of the real one but its
// place on the map and the water behind it.
export const POST = { x: [-34, 34], z: [8, 32], roof: 6.4, lanes: 9, pitch: 7, water: 58, end: 86 };

// Metres past the line, once the form is stamped: where first light is seen,
// and where the night closes over the walker again.
// The door stands in the middle lane, half as wide as `half`.
export const OUT = { say: 25, z: 43.2, door: 43, half: 1.3, high: 3.1, deep: 7 };

// 0 is Yuen Chau Tsai, 1 the boundary, by latitude.
export const LATITUDE = { from: 0.05, full: 0.97, curve: 1.2 };
export const HOUR = { road: [0.05, 0.16], open: 1, take: 16 }; // dawn on the way, at the end, and s it takes to come

// Twice the distance for the same night, and three places that give back.
export const SAN = { ...SAN1, road: 1.5, dream: 1.9 };
// Two of the three names need a dark road, so standing water holds less sky.
export const LOOK = { ...LOOK1, skyDreamGain: 0.42 };
export const CAMP = { ...CAMP1, walk: 2.3 };
