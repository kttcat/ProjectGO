// 00-util: shared helpers (pure logic).
// Single build version for Townplace: index.html ?v= refs, the
// importmap submodule mappings, sw.js shell and the diagnostic
// export must all carry this exact string (tools/check_wiring.mjs
// check 7). Bump on every Townplace code change.
export const BUILD_VERSION = '2027-01-01-townplace-material-palette';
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
  // Simplex option for new systems (2026-12-18 simplex audit):
  // isotropic, continuous gradient; legacy value streams above are
  // untouched bit-for-bit, so ground mottling/saves do not move.
  simplex2d(name = 'simplex') { return makeSimplex2d(combineSeed(this.root, hashString(name))); }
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

// Seeded 2D simplex noise (Gustavson): permutation table shuffled by
// mulberry32(seed) Fisher-Yates, so the field is a pure function of
// the seed. Returns noise(x, z) in ~[-1, 1] with .fbm01(x, z) in
// ~[0, 1] using the same octave weights/offsets as makeNoise2d.fbm.
// Feature scale is finer than value noise at the same frequency:
// multiply frequency by ~0.6 to match existing patch sizes.
export function makeSimplex2d(seed) {
  const rand = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  const perm = new Uint8Array(512), permMod12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; permMod12[i] = perm[i] % 12; }
  const grad = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  const noise = (xin, yin) => {
    let n0 = 0, n1 = 0, n2 = 0;
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2, x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) { const g = grad[permMod12[ii + perm[jj]]]; t0 *= t0; n0 = t0 * t0 * (g[0] * x0 + g[1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) { const g = grad[permMod12[ii + i1 + perm[jj + j1]]]; t1 *= t1; n1 = t1 * t1 * (g[0] * x1 + g[1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) { const g = grad[permMod12[ii + 1 + perm[jj + 1]]]; t2 *= t2; n2 = t2 * t2 * (g[0] * x2 + g[1] * y2); }
    return 70 * (n0 + n1 + n2); // ~[-1, 1]
  };
  noise.fbm01 = (x, z) => 0.5 + 0.5 * (0.55 * noise(x, z)
    + 0.30 * noise(x * 2.1 + 13.7, z * 2.1 + 7.3)
    + 0.15 * noise(x * 4.3 + 31.1, z * 4.3 + 17.9));
  return noise;
}
