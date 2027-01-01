// Littoral V0.1 tuning table. Everything that changes the feel or the look
// of the drive lives here, so a value can be argued about without reading
// the systems that use it. Ranges are [low, high]: low = calm / slow,
// high = full dream / full speed.
export const VERSION = '2027-01-01-littoral-v0.1';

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

export const CAMERA = {
  lag: 0.16,                  // s, spring behind the body
  lookAhead: 0.3,             // share of the bend the head turns into
  mount: [-0.08, 1.28, 0.25], // bodycam, metres from the road under the van
  bodycamFov: [95, 110],      // deg, horizontal on landscape screens
  chaseFov: [60, 70],         // deg, vertical
};

export const LOOK = {
  roughAsphalt: [0.85, 0.55], // dry patch (0.85) -> soaked in the dream
  roughDamp: [0.5, 0.3],
  roughPuddle: [0.04, 0.04],  // standing water mirror (0.04)
  puddleCut: [0.68, 0.38],    // noise level that holds water (0.68 -> 0.38)
  dampDarken: 0.42,           // share of albedo lost when wet
  skyDreamGain: 1.15,
  wave: [1.1, 0.018],         // speed, amplitude of the dream swell
  barrel: [0.18, 0.26],
  aberration: [0.0025, 0.0085],
  bloomThreshold: 0.72,
  bloomStrength: [0.35, 0.95],
  bloomRadius: [0.45, 0.92],
  halation: [1.18, 0.88, 1.25],
  grain: [0.045, 0.085],
  shadowTint: [0x102e32, 0x2a1f3d],
  fog: [0x07090e, 0x1c1429],
  fogDensity: [0.0046, 0.0062],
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
  ? { name: 'lite', dpr: 1.25, mirror: 0.3, msaa: false, lamps: 4, rain: 140, trees: 14, bloom: 0.25 }
  : { name: 'high', dpr: 1.75, mirror: 0.6, msaa: true, lamps: 6, rain: 420, trees: 34, bloom: 0.5 };

export const DEBUG = {
  on: q.has('debug'),
  webgl: q.get('gpu') === 'webgl',  // force the WebGL2 backend
  dream: num('dream'),              // hold uDreamFactor
  start: num('s'),                  // start this many metres down the road
  still: q.has('still'),            // no frame loop, tests step by hand
};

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
