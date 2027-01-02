// Littoral V0.5 tuning table. Everything that changes the feel or the look
// of the drive lives here, so a value can be argued about without reading
// the systems that use it. Ranges are [low, high]: low = calm / slow,
// high = full dream / full speed.
export const VERSION = '2027-01-02-littoral-v0.5.2';

export const DRIVE = {
  steerSmooth: [0.12, 0.2],   // s, lag of the wheel behind the hands, by speed
  steerReturn: 1.5,           // centring runs this much quicker than turning in
  steerMax: 0.56,             // rad at walking pace
  steerLatAccel: 5.6,         // m/s2 the steering lock may ask for at speed
  yawInertia: 1.55,           // x a plain box of the same mass
  gripPeak: 0.84,             // friction at the best slip angle, wet road
  gripFalloff: 0.74,          // share of the peak that is left in a slide
  gripRear: 1.14,             // rear over front: the nose runs wide first
  gripPeakAngle: 0.13,        // rad, where the peak sits
  gripSlideAngle: 0.5,        // rad, where the falloff has finished
  weightTransfer: 1,          // x the moment that makes the body dive, squat and roll
  mass: 1850,                 // kg
  power: 82000,               // W
  driveForce: 6900,           // N at low speed
  brakeForce: 15500,          // N, all four wheels
  reverseSpeed: 6,            // m/s
  jointSpacing: 32,           // m between expansion joints
  impactImpulse: 0.65,        // joint strength
  impactScale: 0.25,          // joint strength -> m/s of body heave
};

// Dream pace. The van is still driven at an honest 100 km/h; the night slides
// past it `stretch` times faster, so 10.4 km takes about two minutes and the
// steering keeps the weight it had in V0.1. Near a landmark time thickens.
export const PACE = {
  stretch: [1.55, 3.9],      // at a landmark, on open road
  wake: [2, 15],              // m/s of real speed over which the stretch sets in
  ease: 170,                  // m to slide in and out of a slow stretch
  slow: [[2330, 2790], [4140, 4500], [6520, 6800], [8090, 8440]],
  call: 0.72,                 // x the stretch while somebody is on the phone
};

// Sites the chunks leave empty: [from s, to s, from u, to u, level ground].
export const SITES = {
  station: [-60, 330, 19, 62, 0],
  plaza: [-60, 300, 62, 260, 0],
  river: [1290, 1740, 27, 260, 0], // the Shing Mun River, pulled 200 m closer than it is
  stone1: [330, 730, -110, -9, 0], // bare hill, so that the stone stands against the sky
  atrium: [2085, 2215, 27, 120, 0],
  race: [2330, 2800, 24, 135, 0],
  stone2: [2890, 3280, -110, -9, 0],
  carousel: [4270, 4410, -52, -8, 1],
  ring: [4650, 4790, 30, 150, 0],
  stone3: [7040, 7460, -110, -9, 0],
  site: [8120, 8420, -62, -8, 1],
  camp: [10340, 10470, 26, 130, 0],
};

export const TASK = {
  count: 24, cols: 6, rows: 4, // one sign, cut into 24 pieces
  first: 330, gap: 408,       // m, where they hang
  warn: 200,                  // m, the ring opens this far ahead
  magnet: 62, reach: 4.9,     // m ahead and m sideways that a piece will lean to
  take: 2.3,                  // m sideways that counts as caught
};

export const GHOST = { gap: 155, from: 640, to: 9900 }; // red tail lights, always this far ahead
export const STALK = { from: 5040, to: 6330, ahead: 88, u: -33 }; // the block that keeps its distance
export const CALL = { at: 6960, rings: 9 };             // m, s
export const SCRAPE = [[8930, 0.55], [9120, 0.2], [9310, 0]]; // s, night left on the glass after that wipe

// V0.3. Yuen Chau Tsai: a slab on the water at the end of the road where the
// night is held back for a while. x runs along the road, z out to sea, both
// from one corner stone. V0.4 makes it longer: see corners.js.
export const CAMP = {
  s: 10386, u: 30, lift: 0.34,   // the stone: metres along the road, right of it, above it
  x: [-45, 56], z: [-3, 24],    // the slab
  pier: [-17.2, -14.4, 39],      // x from, x to, how far out
  water: -0.08,                  // against the road: high tide
  van: [-3, 12.6],
  box: 1400,                     // m before it: stand-in boxes (L0); the models (L2) only once parked
  hold: 150, warn: 25,           // s of safety, s of notice
  dawn: [0.4, 1],                // morning let in on arrival, when time is up
  walk: 2.5, eye: 1.6, seat: 1.12,
  gain: 1.7, fill: 2.1,          // x the candela the models ask for, x the sky's share while parked
  skip: 38,                      // SAN with ?camp: about what the road leaves
};

// What the road takes and what a camp gives back, 0..100.
export const SAN = {
  start: 80, floor: 5,
  road: 3.2, dream: 5,           // per km; the second times how far gone the night is
  hit: 5, piece: 0.4, answered: 5, missed: 7,
  sit: 0.06, cosy: 0.5,          // per s in a chair, and the extra share for each thing that makes it home
  again: 0.7,                    // x for each more shop, each more can
  hangover: 6,                   // per can, taken from tomorrow
  reach: 0.62,                   // x the pull on a sign piece with nothing left
};

export const EYES = {
  astig: [0.07, 0.42], can: 0.2, // full calm, nothing left; each can on top
  axis: 0.38,                    // rad, the meridian that focuses short
  veil: 0.25,                    // the faint filter, 0 = off
};

// V0.5. The further north, the less the night is only a place. `from` and
// `full` are shares of the way north (latitude, not odometer).
export const NORTH = {
  from: 0.08, full: 0.98, curve: 1.25,
  lift: 30,                      // m a remembered bit of city floats at the far end
  gap: 1.5,                      // m its rooms have drifted apart by then
  seen: [860, 560],              // m ahead: first light, all there
  after: 130,                    // m past it, when it is counted
  pearls: [0.3, 0.72],           // myth at which the harbour floor starts to glow, and glows
  lights: [0.4, 0.53],           // the same for the eight on the ridge: while it is dead ahead
  walk: [8450, 9900, 70],        // m of road over which they come down, and how far apart
};

// Four bits of city that are not from here. Pieces from..to are their rooms.
// s, u: where it stands beside the road. bay: where it ends up, in camp space.
export const MEMORY = [
  { name: '天井', from: 0, to: 4, s: 2150, u: 62, bay: [-92, 15, 176, 0.3], k: 1 },
  { name: '圓環', from: 5, to: 10, s: 4720, u: 92, bay: [-26, 27, 224, 0.1], k: 1 },
  { name: '斜街', from: 11, to: 17, s: 7560, u: 88, bay: [44, 18, 190, -0.15], k: 1 },
  { name: '彩屋', from: 18, to: 23, s: 9930, u: 88, bay: [84, 11, 152, -0.45], k: 1.4 },
];

// The stone that waits. Always on the next hill, each time turned a little
// further from the sea, and a little taller, as it is when a story is told
// again: [s, u, heading against the road, size].
export const STONE = [[700, -62, -2.1, 1.15], [3250, -64, -1.1, 1.6], [7430, -66, 0.1, 2.2]];

export const CAMERA = {
  lag: 0.16,                  // s, spring behind the body
  lookAhead: 0.3,             // share of the bend the head turns into
  mount: [-0.08, 1.28, 0.25], // bodycam, metres from the road under the van
  bodycamFov: [95, 116],      // deg, horizontal on landscape screens
  chaseFov: [60, 78],         // deg, vertical
};

export const LOOK = {
  roughAsphalt: [0.85, 0.55], // dry patch (0.85) -> soaked in the dream
  roughDamp: [0.5, 0.3],
  roughPuddle: [0.04, 0.04],  // standing water mirror (0.04)
  puddleCut: [0.68, 0.38],    // noise level that holds water (0.68 -> 0.38)
  dampDarken: 0.42,           // share of albedo lost when wet
  skyDreamGain: 1.15,
  wave: [1.1, 0.018],         // speed, amplitude of the dream swell
  barrel: [0.2, 0.34],
  aberration: [0.004, 0.009], // colour split at the edge; 0.019 doubled every window in the dream
  smear: 0.009,               // pull of full speed on the sides of the frame (was 0.019)
  bloomThreshold: 0.66,
  bloomStrength: [0.55, 1.35],
  bloomRadius: [0.62, 0.98],
  halation: [1.35, 0.8, 1.05],
  grain: [0.05, 0.095],
  shadowTint: [0x102e32, 0x2a1f3d],
  fog: [0x394156, 0x58467c],
  fogDawn: 0xb39fb0,
  fogGround: [0.019, 0.025], // per metre at road level, thins with height
  fogHigh: 0.003,            // per metre everywhere
  fogDepth: 15,               // m, height over which the ground fog thins
  fogBanks: [0.6, 0.95],     // drifting layers
  fogSea: 0.1,               // share of it that is left over the water
  sodium: 0xff9d3b,           // 2200 K
  led: 0xdceeff,              // LED through a warm white balance
  mint: 0x4ff0d0,             // lamps that have gone wrong
};

export const ROAD = {
  chunk: 80, ahead: 5, behind: 1, // 7 live chunks with the current one
  width: 11.5, lane: 3.5, lampGap: 40,
  rebase: 400,                    // m from the origin before the world shifts
};

const q = new URLSearchParams(globalThis.location?.search ?? '');
const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
const lite = (q.get('tier') || (coarse ? 'lite' : 'high')) === 'lite';
const num = (k) => (q.has(k) && Number.isFinite(+q.get(k)) ? +q.get(k) : null);

export const TIER = lite
  ? { name: 'lite', dpr: 1.25, mirror: 0.3, msaa: false, lamps: 4, rain: 140, trees: 12, bloom: 0.25, banks: 1, mist: 7, halos: 22, smear: 3 }
  : { name: 'high', dpr: 1.75, mirror: 0.6, msaa: true, lamps: 6, rain: 420, trees: 30, bloom: 0.5, banks: 3, mist: 16, halos: 44, smear: 7 };

export const DEBUG = {
  on: q.has('debug'),
  webgl: q.get('gpu') === 'webgl',  // force the WebGL2 backend
  dream: num('dream'),              // hold uDreamFactor
  start: num('s'),                  // start this many metres down the road
  still: q.has('still'),            // no frame loop, tests step by hand
  auto: q.has('auto'),              // the van drives itself, picks up the phone, sets up camp
  camp: q.has('camp'),              // skip the road, start at the camp
  finish: q.get('finish') !== '0',  // scans, sky light, AO, lamp air; 0 = as before
  pace: num('pace'),                // hold the stretch, 1 = honest speed
};

// Heavy picture, or a calm one for those who asked their system for less.
export const CALM = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, tau, dt) => lerp(a, b, 1 - Math.exp(-dt / Math.max(1e-4, tau)));
// Stable pseudo-random number for an integer, so a rebuilt chunk is identical.
export const hash = (n, k = 0) => {
  let h = Math.imul(n | 0, 374761393) + Math.imul(k | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
