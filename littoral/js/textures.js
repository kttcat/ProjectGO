// Textures made in code at boot, no image files. One 512 px noise sheet
// feeds the road, sky, glass, walls and film grain.
import * as THREE from 'three/webgpu';

const N = 512;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Tiling value noise summed over octaves.
function fbm(seed, cells, octaves, gain = 0.5) {
  const out = new Float32Array(N * N);
  let amp = 1;
  for (let o = 0; o < octaves; o++, cells *= 2, amp *= gain) {
    const r = rng(seed + o * 101), g = Float32Array.from({ length: cells * cells }, r), k = cells / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = y0 * cells, b = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const fx = x * k, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const top = g[a + x0] + (g[a + x1] - g[a + x0]) * sx, low = g[b + x0] + (g[b + x1] - g[b + x0]) * sx;
        out[y * N + x] += amp * (top + (low - top) * sy);
      }
    }
  }
  return out;
}

// Spread values evenly over 0..1, so a cut at 0.65 wets 35 % of the road.
function flatten(a) {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const B = 4096, h = new Float32Array(B + 1), k = (B - 1) / (hi - lo);
  for (const v of a) h[((v - lo) * k | 0) + 1]++;
  for (let i = 1; i <= B; i++) h[i] += h[i - 1];
  return a.map((v) => h[((v - lo) * k | 0) + 1] / a.length);
}

function sheet(data, mips = true) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// r: pools, g: patches, b: white noise, a: fine cracks
export function makeNoise() {
  const pools = flatten(fbm(11, 6, 5, 0.48)), patch = flatten(fbm(29, 16, 4)), vein = fbm(47, 9, 5, 0.55), white = rng(5);
  let mid = 0;
  for (const v of vein) mid += v / vein.length;
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    d[i * 4] = pools[i] * 255; d[i * 4 + 1] = patch[i] * 255; d[i * 4 + 2] = white() * 255;
    d[i * 4 + 3] = Math.max(0, 1 - Math.abs(vein[i] - mid) * 55) * 255;
  }
  return sheet(d);
}

// Crushed stone: rg = slope, b = height
export function makeAggregate() {
  const a = fbm(83, 64, 3, 0.7), d = new Uint8Array(N * N * 4), at = (x, y) => a[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = 128 + Math.max(-127, Math.min(127, (at(x - 1, y) - at(x + 1, y)) * 150));
    d[i + 1] = 128 + Math.max(-127, Math.min(127, (at(x, y - 1) - at(x, y + 1)) * 150));
    d[i + 2] = Math.min(255, a[y * N + x] / 2.19 * 255); d[i + 3] = 255;
  }
  return sheet(d);
}

// Rain on glass: rg = lens offset, b = how much drop is here
export function makeDrops() {
  const r = rng(301), d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { d[i * 4] = d[i * 4 + 1] = 128; d[i * 4 + 3] = 255; }
  for (let k = 0; k < 620; k++) {
    const big = k < 46, R = big ? 6 + r() * 11 : 1.3 + r() * 2.8, cx = r() * N, cy = r() * N, tall = big ? 1 + r() * 0.7 : 1;
    for (let y = -Math.ceil(R * tall); y <= R * tall; y++) for (let x = -Math.ceil(R); x <= R; x++) {
      const q = (x * x) / (R * R) + (y * y) / (R * R * tall * tall);
      if (q > 1) continue;
      const i = ((((cy + y) | 0) + N) % N * N + (((cx + x) | 0) + N) % N) * 4, w = Math.sqrt(1 - q);
      d[i] = 128 - x / R * 120; d[i + 1] = 128 - y / (R * tall) * 120; d[i + 2] = Math.max(d[i + 2], 255 * w);
    }
  }
  return sheet(d);
}

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Four roadside trees, leaf clumps on real forks, cut out by alpha.
export function makeTrees() {
  const t = canvasTexture(1024, 512, (g, w, h) => {
    for (let k = 0; k < 4; k++) {
      const r = rng(700 + k * 13), x0 = 128 + k * 256, tips = [];
      const limb = (x, y, a, l, t, n) => {
        const x1 = Math.min(x0 + 104, Math.max(x0 - 104, x + Math.cos(a) * l)), y1 = y + Math.sin(a) * l;
        g.strokeStyle = '#4a4036'; g.lineWidth = t; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke();
        if (n < 3) tips.push([x1, y1]);
        if (n) for (let i = 0; i < 2 + (r() > 0.5); i++) limb(x1, y1, a + (r() - 0.5) * 1.5, l * (0.66 + r() * 0.2), t * 0.66, n - 1);
      };
      limb(x0, h, -Math.PI / 2 + (r() - 0.5) * 0.2, 105 + r() * 50, 13, 4);
      for (const [x, y] of tips) for (let i = 0; i < 13; i++) {
        const q = r(), px = x + (r() - 0.5) * 62, py = Math.max(8, y + (r() - 0.5) * 48);
        if (Math.abs(px - x0) > 120) continue;
        g.fillStyle = `hsl(${74 + q * 40} ${14 + q * 12}% ${13 + q * 17}%)`;
        g.beginPath(); g.ellipse(px, py, 3 + r() * 6, 2 + r() * 3, r() * 3, 0, 7); g.fill();
      }
    }
  });
  t.generateMipmaps = true;
  return t;
}
