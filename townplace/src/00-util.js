// 00-util: shared helpers (pure logic).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// --- Unified seed system (2026-12-18 seed prototype) ---
// Legacy streams stay bit-identical: a numeric seed's root is the
// number itself (trunc >>> 0, same as mulberry32's own coercion), so
// island/region/WFC/gfx scatter sequences and saves for seeds 1-20 do
// not move. String seeds (?seed=元朗) hash to a root; the label is
// kept for sharing and written into saves as seedLabel. New systems
// take named streams (stream('hydro')) instead of magic multipliers.
// The econ LCG deliberately does NOT follow the world seed (balance
// sequences unchanged; changing that is uyu's design call, not a bug).
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
// Integer combine (no float multiply: seed*2654435761 loses low bits
// once the product passes 2^53, i.e. seed > ~3.4e6).
export function combineSeed(root, salt) {
  let h = (root >>> 0) ^ Math.imul(salt >>> 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}
export class WorldSeedManager {
  constructor(input = 1) {
    this.label = String(input);
    this.isStringSeed = !(typeof input === 'number' && Number.isFinite(input));
    this.root = this.isStringSeed ? hashString(this.label) : (Math.trunc(input) >>> 0);
    this._streams = new Map();
  }
  stream(name) {
    if (!this._streams.has(name))
      this._streams.set(name, mulberry32(combineSeed(this.root, hashString(name))));
    return this._streams.get(name);
  }
  streamAt(name, cx, cz) {
    return mulberry32(combineSeed(this.root,
      combineSeed(hashString(name), (Math.imul(cx | 0, 374761393) + Math.imul(cz | 0, 668265263)) | 0)));
  }
  noise2d(name = 'noise') { return makeNoise2d(combineSeed(this.root, hashString(name))); }
  noise3d(name = 'noise3') { return makeNoise3d(combineSeed(this.root, hashString(name))); }
}
export function makeNoise2d(seed) {
  const s = seed | 0;
  const hash2 = (ix, iz) => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + s) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };
  noise.fbm = (x, z, oct = 3) => {
    let amp = 0.55, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise(x * f + i * 13.7, z * f + i * 7.3);
      norm += amp; amp *= 0.55; f *= 2.1;
    }
    return sum / norm;
  };
  return noise;
}
export function makeNoise3d(seed) {
  const s = seed | 0;
  const hash3 = (x, y, z) => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + s) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y, z) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const sm = (t) => t * t * (3 - 2 * t), sx = sm(fx), sy = sm(fy), sz = sm(fz);
    let r = 0;
    for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++)
      r += hash3(ix + dx, iy + dy, iz + dz) *
        (dx ? sx : 1 - sx) * (dy ? sy : 1 - sy) * (dz ? sz : 1 - sz);
    return r;
  };
}
