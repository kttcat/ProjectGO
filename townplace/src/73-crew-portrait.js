// 73-crew-portrait: the standing drawing of one crew member, as a puppet.
// Every part is a list of 3D points drawn flat: turn the head and the
// nose travels further than the ears. Redrawn twelve times a second, so
// the line breathes like a drawing on twos. No image files, no SDK.
// Parameter names, ranges and signs follow Live2D's standard list
// (docs.live2d.com, Standard Parameter List), so a real Cubism model can
// take this one's place without touching the dialogue.
// Two outfits: 'oil' (the yellow oilskin) and 'six' (the patched coat).
const W = 1000, H = 1320;
export const PORTRAIT_W = W, PORTRAIT_H = H;

// name: [min, rest, max]
export const PARAMS = {
  ParamAngleX: [-30, 0, 30], ParamAngleY: [-30, 0, 30], ParamAngleZ: [-30, 0, 30],
  ParamEyeLOpen: [0, 1, 1.3], ParamEyeROpen: [0, 1, 1.3], ParamEyeLSmile: [0, 0, 1], ParamEyeRSmile: [0, 0, 1],
  ParamEyeBallX: [-1, 0, 1], ParamEyeBallY: [-1, 0, 1],
  ParamBrowLY: [-1, 0, 1], ParamBrowRY: [-1, 0, 1], ParamBrowLAngle: [-1, 0, 1], ParamBrowRAngle: [-1, 0, 1],
  ParamMouthForm: [-1, 0, 1], ParamMouthOpenY: [0, 0, 1], ParamCheek: [0, 0, 1],
  ParamBodyAngleX: [-10, 0, 10], ParamBodyAngleZ: [-10, 0, 10], ParamBreath: [0, 0, 1],
  ParamArmRA: [-30, 0, 30], ParamArmLA: [-30, 0, 30],
  ParamHairFront: [-1, 0, 1], ParamHairSide: [-1, 0, 1], ParamHairBack: [-1, 0, 1],
};

// Faces he can make. Left and right are his own, as in Cubism.
export const FACES = {
  sleepy: { ParamEyeLOpen: 0.5, ParamEyeROpen: 0.44, ParamBrowLY: 0.1, ParamBrowRY: 0.25, ParamMouthForm: 0.05, ParamAngleZ: 5, ParamAngleY: -5 },
  awake: { ParamEyeLOpen: 1.12, ParamEyeROpen: 1.15, ParamBrowLY: 0.8, ParamBrowRY: 0.9, ParamMouthForm: -0.1, ParamMouthOpenY: 0.28, ParamAngleZ: -2, ParamAngleY: 4 },
  smile: { ParamEyeLOpen: 0.78, ParamEyeROpen: 0.78, ParamEyeLSmile: 0.55, ParamEyeRSmile: 0.55, ParamBrowLY: 0.35, ParamBrowRY: 0.35, ParamMouthForm: 0.95, ParamCheek: 0.7, ParamAngleZ: -5 },
  shy: { ParamEyeLOpen: 0.62, ParamEyeROpen: 0.6, ParamEyeBallX: 0.75, ParamEyeBallY: -0.3, ParamBrowLY: 0.3, ParamBrowRY: 0.1, ParamBrowLAngle: 0.5, ParamBrowRAngle: 0.5, ParamMouthForm: 0.35, ParamCheek: 1, ParamAngleZ: 7, ParamAngleX: 9 },
  low: { ParamEyeLOpen: 0.5, ParamEyeROpen: 0.5, ParamEyeBallY: -0.75, ParamEyeBallX: -0.2, ParamBrowLY: 0.1, ParamBrowRY: 0.1, ParamBrowLAngle: 0.85, ParamBrowRAngle: 0.85, ParamMouthForm: -0.5, ParamAngleY: -12, ParamAngleZ: 3 },
  asleep: { ParamEyeLOpen: 0, ParamEyeROpen: 0, ParamBrowLY: 0.15, ParamBrowRY: 0.3, ParamMouthForm: 0.25, ParamMouthOpenY: 0.12, ParamAngleZ: 13, ParamAngleY: -13 },
};

const LOOK = {
  oil: { coat: '#e6ab34', coatD: '#a8682d', coatL: '#f8d77c', lining: '#3e7f86', liningD: '#2a5566', shirt: '#f3e8cf', stripe: '#7fb9ab', trim: '#f3e8cf', button: '#a5673d', net: '#f0dfb6', cork: '#e57a2e' },
  six: { coat: '#f4e3c8', coatD: '#b99aa8', coatL: '#fffaf0', lining: '#eda6b0', liningD: '#b56c85', shirt: '#fffaf0', stripe: '#a9cbe8', trim: '#e7c36a', button: '#e7c36a', net: '#fff3d8', cork: '#f3a15f' },
};
// One cloth from each of the others, and the sixth from you.
export const SIX = [
  { from: 'stove', name: '灶姐', color: '#9fd3c2', dark: '#5d9a96' }, { from: 'helm', name: '老舵', color: '#8fb0d3', dark: '#5a74a6' },
  { from: 'lamp', name: '燈婆', color: '#c9b4e2', dark: '#8d78b4' }, { from: 'mute', name: '阿默', color: '#f2b0a4', dark: '#bb7280' },
  { from: 'net', name: '網仔', color: '#f2cf72', dark: '#bd8a4a' }, { from: 'me', name: '你', color: '#f3a15f', dark: '#bd6a4d' },
];
const INK = '#171a2b', SKIN = '#d79c6e', SKIN_D = '#a25f5a', SKIN_L = '#f3c795', SKIN_R = '#d4705a', HAIR = '#4a2f2c', HAIR_D = '#2a1d2c', HAIR_M = '#63402f', HAIR_L = '#98602f', TIP = '#e0ad62';
const BROW = '#33222a', RIM = '#9fe0e2';
const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Portrait {
  constructor(canvas = document.createElement('canvas'), scale = 1) {
    this.canvas = canvas; this.g = canvas.getContext('2d'); this.resize(scale);
    this.p = {}; this.to = {}; this.v = {}; for (const k in PARAMS) { this.p[k] = this.to[k] = PARAMS[k][1]; this.v[k] = 0; }
    this.t = 0; this.beat = 0; this.blink = 2; this.face = 'sleepy'; this.look = [0, 0]; this.talk = 0; this.skin = 'oil'; this.lines = 5; this.calm = false; this.nod = 0; this.sewn = false;
  }
  resize(scale) { this.k = scale; this.canvas.width = Math.round(W * scale); this.canvas.height = Math.round(H * scale); }

  // --- acting ---
  // Called every frame; returns true when there is a new drawing to show.
  update(dt) {
    this.t += dt; const f = FACES[this.face] ?? FACES.sleepy, t = this.t, still = this.calm ? 0.25 : 1, to = this.to;
    for (const k in PARAMS) to[k] = f[k] ?? PARAMS[k][1];
    to.ParamAngleX += this.look[0] * 17 + Math.sin(t * 0.43) * 3 * still; to.ParamAngleY += this.look[1] * 11 + Math.sin(t * 0.31 + 1) * 2 * still; to.ParamAngleZ += Math.sin(t * 0.37 + 2) * 1.6 * still;
    if (this.face !== 'shy' && this.face !== 'low') { to.ParamEyeBallX += this.look[0] * 0.85; to.ParamEyeBallY += this.look[1] * 0.7; }
    to.ParamBodyAngleX += to.ParamAngleX * 0.16; to.ParamBodyAngleZ += to.ParamAngleZ * 0.1; to.ParamArmRA += Math.sin(t * 0.9) * 5 * still; to.ParamArmLA += Math.sin(t * 0.7 + 1) * 4 * still;
    if (this.talk > 0) { this.talk -= dt; to.ParamMouthOpenY = Math.max(to.ParamMouthOpenY, 0.16 + 0.5 * Math.abs(Math.sin(t * 11.3)) * (0.5 + 0.5 * Math.sin(t * 4.1))); to.ParamAngleY += Math.sin(t * 5.2) * 1.8 * still; }
    if (this.nod > 0) { to.ParamAngleY -= 13 * this.nod; to.ParamEyeLOpen *= 1 - this.nod * 0.9; to.ParamEyeROpen *= 1 - this.nod * 0.86; }
    this.blink -= dt; if (this.blink < 0) this.blink = 1.8 + ((t * 7.13) % 1) * 3.4; const shut = this.blink < 0.13 && this.face !== 'asleep';
    for (const k in PARAMS) { const fast = k.startsWith('ParamEye') || k.startsWith('ParamMouth') ? 16 : k.startsWith('ParamBrow') ? 9 : 4.2; this.p[k] += (to[k] - this.p[k]) * Math.min(1, dt * fast); }
    if (shut) this.p.ParamEyeLOpen = this.p.ParamEyeROpen = Math.min(this.p.ParamEyeLOpen, 0.02);
    this.p.ParamBreath = 0.5 + 0.5 * Math.sin(t * (this.face === 'asleep' ? 1.1 : 1.7));
    // hair follows the head late and overshoots
    for (const [k, stiff, damp] of [['ParamHairFront', 52, 5.5], ['ParamHairSide', 34, 4.4], ['ParamHairBack', 22, 3.6]]) { const want = clamp(-(to.ParamAngleX - this.p.ParamAngleX) * 0.09 - this.p.ParamAngleZ * 0.02, -1, 1) + Math.sin(t * 1.3 + stiff) * 0.07 * still; this.v[k] += ((want - this.p[k]) * stiff - this.v[k] * damp) * Math.min(dt, 0.04); this.p[k] = clamp(this.p[k] + this.v[k] * Math.min(dt, 0.04), -1, 1); }
    const b = Math.floor(t * 12); if (b === this.beat) return false; this.beat = b; this.draw(); return true;
  }

  // --- pen and brush ---
  rnd(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  // Smooth closed or open curve through points; a point with a 1 behind it is a corner.
  trace(pts, closed = true) {
    const n = pts.length, out = [], at = (i) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), s = 0.17, h1 = b[2] ? 0 : s, h2 = c[2] ? 0 : s;
      const c1 = [b[0] + (c[0] - a[0]) * h1, b[1] + (c[1] - a[1]) * h1], c2 = [c[0] - (d[0] - b[0]) * h2, c[1] - (d[1] - b[1]) * h2], m = Math.max(2, Math.min(9, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 14)));
      for (let j = 0; j < m; j++) { const q = j / m, r = 1 - q; out.push([r * r * r * b[0] + 3 * r * r * q * c1[0] + 3 * r * q * q * c2[0] + q * q * q * c[0], r * r * r * b[1] + 3 * r * r * q * c1[1] + 3 * r * q * q * c2[1] + q * q * q * c[1]]); }
    }
    if (!closed) out.push(at(n - 1)); return out;
  }
  path(line, close = true) { const g = this.g; g.beginPath(); line.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); if (close) g.closePath(); }
  // A loaded pen: thick in the middle of the stroke, dry at the ends.
  pen(line, w, { color = INK, close = false, ends = 0.25, seed = 1 } = {}) {
    const g = this.g, n = line.length, L = [], R = [], j = this.beat % 3; if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const a = line[close ? (i - 1 + n) % n : Math.max(0, i - 1)], b = line[close ? (i + 1) % n : Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, u = i / (n - 1);
      const k = (close ? 0.82 + 0.36 * Math.sin(u * TAU * 2 + seed * 1.7) : ends + (1 - ends) * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.6) * (0.86 + 0.28 * this.rnd(i * 0.37 + seed * 3.1 + j)) * w / 2;
      L.push([line[i][0] - dy / l * k, line[i][1] + dx / l * k]); R.push([line[i][0] + dy / l * k, line[i][1] - dx / l * k]);
    }
    g.fillStyle = color; if (close) { g.beginPath(); for (const S of [L, [...R].reverse()]) { S.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); } g.fill(); } else { this.path([...L, ...R.reverse()]); g.fill(); }
  }
  // Fill a shape, then let `inside` paint only within it, then ink the edge.
  shape(pts, color, { ink = 7, inside = null, seed = 1, closed = true, raw = false } = {}) {
    const g = this.g, line = raw ? pts : this.trace(pts, closed); this.path(line); g.fillStyle = color; g.fill();
    if (inside) { g.save(); this.path(line); g.clip(); inside(line); g.restore(); }
    if (ink) this.pen(line, ink, { close: true, seed }); return line;
  }
  // Cold light from behind: the strip of a shape that its own shifted copy does not cover.
  rim(line, color, dx, dy = 0, a = 0.85) { const g = this.g; g.globalAlpha = a; g.fillStyle = color; g.beginPath(); for (const [ox, oy] of [[0, 0], [-dx, -dy]]) { line.forEach((q, i) => (i ? g.lineTo(q[0] + ox, q[1] + oy) : g.moveTo(q[0] + ox, q[1] + oy))); g.closePath(); } g.fill('evenodd'); g.globalAlpha = 1; }
  flat(pts, color, a = 1) { const g = this.g; g.globalAlpha = a; this.path(this.trace(pts)); g.fillStyle = color; g.fill(); g.globalAlpha = 1; }
  // Printed dots, the cheap ink of a comic, where light turns to shade.
  dots(x0, y0, x1, y1, color, size = 15, fall = null, a = 0.5) { const g = this.g; g.globalAlpha = a; g.fillStyle = color; g.beginPath(); for (let j = 0, y = y0; y < y1; y += size * 0.72, j++) for (let x = x0 + (j % 2) * size / 2; x < x1; x += size) { const r = size * 0.42 * (fall ? clamp(fall(x, y), 0, 1) : 0.7); if (r > 0.8) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } } g.fill(); g.globalAlpha = 1; }
  // Dry strokes along a direction: what makes flat cloth look painted.
  hatch(x, y, w, h, n, ang, color, a, len, wid, seed) { const g = this.g; g.strokeStyle = color; g.lineCap = 'round'; for (let i = 0; i < n; i++) { const r = this.rnd(i + seed), q = this.rnd(i * 1.9 + seed + 7), L = len * (0.5 + this.rnd(i * 2.3 + seed)), A = ang + (this.rnd(i * 3.1 + seed) - 0.5) * 0.35, px = x + r * w, py = y + q * h; g.globalAlpha = a * (0.45 + 0.55 * this.rnd(i * 5.7 + seed)); g.lineWidth = wid * (0.4 + this.rnd(i * 4.3 + seed)); g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.cos(A) * L * 0.5 + 4, py + Math.sin(A) * L * 0.5 - 4, px + Math.cos(A) * L, py + Math.sin(A) * L); g.stroke(); } g.globalAlpha = 1; }

  // --- the body ---
  draw() {
    const g = this.g, p = this.p, L = LOOK[this.skin]; g.setTransform(this.k, 0, 0, this.k, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = 'round';
    const br = p.ParamBreath, bx = p.ParamBodyAngleX, bz = p.ParamBodyAngleZ / 57.3;
    // body space: turns a little, leans from the hips, lifts with the breath
    const B = (x, y, z = 0) => { const a = bx / 57.3 * 1.6, X = x * Math.cos(a) + z * Math.sin(a), Y = y - br * 7 * clamp((1250 - y) / 500, 0, 1), d = Y - 1320; return [500 + X * Math.cos(bz) - d * Math.sin(bz), 1320 + X * Math.sin(bz) + d * Math.cos(bz)]; };
    const C = (x, y, z) => [...B(x, y, z), 1];
    // head space: origin between the eyes, z towards you
    const neck = B(0, 655, 20), yaw = (-13 + p.ParamAngleX) / 57.3, pit = -p.ParamAngleY / 57.3, rol = (p.ParamAngleZ + p.ParamBodyAngleZ * 0.4) / 57.3, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit), cr = Math.cos(rol), sr = Math.sin(rol);
    const F = (x, y, z = 0) => { const X = x * cy + z * sy, Z = -x * sy + z * cy, yy = y - 60, Y = yy * cp + Z * sp + 60 - 226, xr = X * cr - Y * sr, yr = X * sr + Y * cr; return [neck[0] + xr, neck[1] + yr]; };
    const K = (x, y, z) => [...F(x, y, z), 1];
    this.back(F, K, p); this.torso(B, C, L, p); this.head(F, K, p, L); this.front(B, C, L, p);
  }

  back(F, K, p) { // hair behind the head
    const s = p.ParamHairBack * 26, q = [[-172, -40, -60], [-184, -130, -60], [-130, -232, -40], [-30, -268, -20], [90, -252, -30], [176, -170, -60], [192, -50, -70], [182, 60, -80], [150 + s * 0.4, 132, -80], [118 + s, 190, -70], [70 + s, 150, -70], [0, 168, -80], [-80 + s, 150, -70], [-128 + s, 176, -60], [-150 + s * 0.4, 90, -60]].map((a) => F(...a));
    this.shape(q, HAIR_D, { ink: 8, seed: 3, inside: (edge) => { this.hatch(300, 220, 420, 420, 44, 1.5, HAIR, 0.5, 150, 9, 5); this.rim(edge, RIM, 10, 2, 0.6); } });
  }

  torso(B, C, L, p) {
    const g = this.g, six = this.skin === 'six';
    // neck and shirt
    this.shape([B(-66, 560, 30), B(-62, 650, 30), B(-96, 720, 30), B(0, 800, 40), B(104, 716, 20), B(66, 640, 20), B(74, 560, 10)], SKIN, { ink: 6, seed: 4, inside: () => { this.flat([B(-70, 560), B(90, 560), B(92, 650), B(30, 668), B(-52, 640)], SKIN_D, 0.85); this.flat([B(40, 640), B(110, 700), B(30, 790), B(20, 700)], SKIN_D, 0.5); } });
    this.shape([B(-150, 720, 30), B(-58, 716, 46), B(0, 772, 60), B(66, 712, 40), B(160, 716, 10), B(190, 1330), B(-190, 1330)], L.shirt, { ink: 6, seed: 5, inside: () => { g.strokeStyle = L.stripe; g.lineWidth = 17; for (let i = 0; i < 9; i++) { g.beginPath(); const a = B(-190, 792 + i * 52, 30), m = B(0, 826 + i * 52, 60), b = B(190, 786 + i * 52, 20); g.moveTo(...a); g.quadraticCurveTo(...m, ...b); g.stroke(); } this.flat([B(40, 720), B(200, 700), B(200, 1330), B(70, 1330)], '#6a5a90', 0.28); } });
    // coat: two big halves, open at the throat
    const fold = (pts, c, a) => this.flat(pts.map((q) => B(...q)), c, a);
    const cloth = (side) => (edge) => { const s = side, d = L.coatD; this.hatch(s < 0 ? 60 : 520, 690, 420, 640, 60, 1.45 + s * 0.16, L.coatL, 0.4, 230, 13, 9 + s); this.hatch(s < 0 ? 60 : 520, 760, 420, 560, 34, 1.5, d, 0.22, 200, 12, 31 + s);
      if (s > 0) { fold([[150, 690], [400, 760], [470, 1000], [470, 1330], [250, 1330], [262, 1040], [196, 850]], d, 0.62); fold([[90, 900], [150, 880], [132, 1330], [84, 1330]], d, 0.35); } else { fold([[-300, 820], [-262, 880], [-250, 1120], [-296, 1330], [-360, 1330], [-320, 1080]], d, 0.5); fold([[-116, 880], [-84, 900], [-92, 1330], [-140, 1330]], d, 0.35); fold([[-330, 760], [-210, 708], [-190, 760], [-300, 850]], L.coatL, 0.6); }
      this.dots(s < 0 ? 100 : 560, 760, s < 0 ? 470 : 960, 1320, d, 16, (x) => (s < 0 ? 0.55 - Math.abs(x - 250) / 190 : 1 - Math.abs(x - 690) / 120), 0.45); if (s > 0) this.rim(edge, RIM, 15, 5); };
    const left = [C(-96, 742, 40), B(-180, 700, 20), B(-292, 738, 0), B(-356, 850, -10), B(-384, 1010, -10), B(-398, 1180), C(-420, 1335), C(-70, 1335, 40), B(-74, 1100, 50), B(-64, 900, 60)];
    const right = [C(98, 738, 30), B(188, 694, 10), B(296, 728, -10), B(364, 838, -20), B(396, 1000, -20), B(412, 1180), C(430, 1335), C(64, 1335, 40), B(62, 1100, 50), B(58, 900, 60)];
    this.shape(right, L.coat, { ink: 9, seed: 6, inside: cloth(1) }); if (six) this.patches(right, B, 1); this.shape(left, L.coat, { ink: 9, seed: 7, inside: cloth(-1) }); if (six) this.patches(left, B, -1);
    // toggles: wood and rope, or gilt on the good coat
    for (let i = 0; i < 4; i++) { const y = 930 + i * 104, a = B(-98, y, 52), b = B(86, y - 6, 48); this.pen(this.trace([a, B(-10, y + 13, 62), b], false), 13, { ends: 0.8, seed: i }); this.pen(this.trace([a, B(-10, y + 13, 62), b], false), 7, { color: L.net, ends: 0.9, seed: i }); this.shape([B(-122, y - 15, 52), B(-78, y - 20, 54), B(-72, y + 11, 54), B(-118, y + 16, 52)], L.button, { ink: 5, seed: i }); }
    // collar
    const collar = (pts, sh, seed) => this.shape(pts, L.lining, { ink: 8, seed, inside: () => { for (let i = 0; i < 17; i++) { g.globalAlpha = 0.32; g.strokeStyle = L.liningD; g.lineWidth = 5; g.beginPath(); g.moveTo(...B(-330 + i * 40, 620)); g.lineTo(...B(-300 + i * 40, 900)); g.stroke(); } g.globalAlpha = 1; this.flat(sh, L.liningD, 0.6); if (six) this.pen(this.trace(pts.slice(2, 6), false), 9, { color: L.trim, ends: 0.6 }); } });
    collar([B(74, 640, -10), B(150, 648, -20), B(232, 694, -10), B(244, 760, 10), C(150, 872, 50), B(72, 812, 60), B(42, 800, 66), B(84, 730, 40)], [B(160, 640), B(260, 700), B(240, 790), B(150, 876), B(120, 800), B(176, 720)], 8);
    collar([B(-70, 648, 10), B(-148, 660, 0), B(-226, 708, 10), B(-236, 772, 24), C(-146, 884, 56), B(-70, 822, 62), B(-40, 806, 66), B(-82, 738, 46)], [B(-76, 720), B(-40, 806), B(-146, 886), B(-170, 850), B(-96, 800)], 9);
  }
  patches(edge, B, s) { // six cloths, big stitches, one seam still open
    const g = this.g; g.save(); this.path(this.trace(edge)); g.clip(); const P = s < 0 ? [[0, -400, 830, 190, 200], [2, -262, 1000, 160, 210], [4, -410, 1060, 170, 300], [3, -236, 1190, 190, 160]] : [[1, 210, 770, 210, 210], [3, 96, 960, 150, 190], [2, 240, 960, 200, 200], [0, 110, 1140, 160, 220], [5, 262, 1150, 190, 220]];
    for (const [c, x, y, w, h] of P) { const q = SIX[c], k = (i) => (this.rnd(c * 3 + i + s) - 0.5) * 26, pts = [[x + k(1), y + k(2), 0], [x + w + k(3), y + k(4), 0], [x + w + k(5), y + h + k(6), 0], [x + k(7), y + h + k(8), 0]].map((a) => [...B(...a), 1]), line = this.trace(pts);
      this.path(line); g.fillStyle = q.color; g.fill(); g.save(); this.path(line); g.clip(); const [cx, cy] = B(x, y); this.motif(c, cx, cy, w, h, q.dark); this.hatch(cx, cy, w, h, 16, 1.3, '#fffaf0', 0.3, 110, 10, c * 9 + s); g.restore();
      for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 24), open = c === 5 && i === 0 && !this.sewn; for (let j = 0; j < n; j++) { if (open && j > n * 0.45) continue; const u = (j + 0.5) / n, X = lerp(a[0], b[0], u), Y = lerp(a[1], b[1], u), nx = (b[1] - a[1]), ny = -(b[0] - a[0]), l = Math.hypot(nx, ny); this.pen([[X - nx / l * 9 + ny / l * 3, Y - ny / l * 9], [X + nx / l * 9, Y + ny / l * 9]], 5.5, { color: '#6b4258', ends: 0.7 }); } } }
    g.restore(); this.pen(this.trace(edge), 9, { close: true, seed: 6 + s });
  }
  motif(c, x, y, w, h, color) { const g = this.g; g.strokeStyle = g.fillStyle = color; g.globalAlpha = 0.55; g.lineWidth = 6; if (c === 0) for (let i = -2; i < 9; i++) { g.beginPath(); g.moveTo(x + i * 34, y - 10); g.lineTo(x + i * 34, y + h + 30); g.moveTo(x - 20, y + i * 34); g.lineTo(x + w + 30, y + i * 34); g.stroke(); } else if (c === 1) for (let i = 0; i < 9; i++) { g.beginPath(); for (let j = 0; j < 9; j++) g.arc(x + j * 34, y + i * 30, 13, Math.PI, 0); g.stroke(); } else if (c === 2) for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(x + (i % 6) * 38 + (Math.floor(i / 6) % 2) * 19, y + Math.floor(i / 6) * 42 + 14, 7, 0, TAU); g.fill(); } else if (c === 3) for (let i = -6; i < 12; i++) { g.beginPath(); g.moveTo(x + i * 30, y - 10); g.lineTo(x + i * 30 + 120, y + h + 20); g.stroke(); } else if (c === 5) { for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.beginPath(); g.arc(x + i * 46 + (j % 2) * 23, y + j * 42 + 20, 11, 0, TAU); g.stroke(); } } g.globalAlpha = 1; }

  // --- the face ---
  head(F, K, p, L) {
    const g = this.g, hs = p.ParamHairSide * 22;
    const ear = (s) => this.shape([F(s * 150, -18, -24), F(s * 182, -40, -40), F(s * 196, -6, -44), F(s * 180, 44, -38), F(s * 152, 62, -24)], SKIN, { ink: 7, seed: 11 + s, inside: () => { this.flat([F(s * 156, -10, -24), F(s * 180, -22, -40), F(s * 180, 14, -38), F(s * 160, 44, -24)], SKIN_R, 0.65); } });
    const near = p.ParamAngleX - 13 < 0 ? 1 : -1; ear(-near); ear(near);
    // skull: cheekbones wide, jaw cut with a knife
    const oval = [F(0, -196, 40), F(-96, -172, 40), F(-146, -96, 30), F(-154, -10, 24), F(-143, 62, 30), F(-122, 118, 44), F(-78, 170, 74), F(-30, 197, 92), F(26, 197, 92), F(76, 170, 74), F(122, 118, 44), F(144, 62, 30), F(154, -10, 24), F(146, -96, 30), F(96, -172, 40)];
    const shade = near; // the side turned away from the light
    this.shape(oval, SKIN, { ink: 9, seed: 12, inside: (edge) => {
      // planes: light forehead and cheekbone, warm middle, violet jaw
      this.flat([F(-120, -160, 70), F(40, -170, 90), F(20, -60, 120), F(-40, -44, 124), F(-130, -60, 70)], SKIN_L, 0.55);
      this.flat([F(shade * 96, -190, 60), F(shade * 170, -120, 20), F(shade * 172, 90, 20), F(shade * 110, 150, 40), F(shade * 30, 214, 90), F(shade * 62, 150, 96), F(shade * 104, 76, 84), F(shade * 124, 20, 60), F(shade * 112, -60, 70)], SKIN_D, 0.72);
      this.flat([F(-98, 58, 96), F(-40, 46, 124), F(0, 52, 140), F(40, 46, 124), F(98, 58, 96), F(84, 88, 92), F(28, 78, 124), F(-28, 78, 124), F(-84, 88, 92)], SKIN_R, 0.34 + p.ParamCheek * 0.34);
      for (const s of [1, -1]) this.flat([F(s * 70, 40, 106), F(s * 112, 34, 82), F(s * 120, 62, 72), F(s * 84, 82, 96)], SKIN_R, 0.3 + p.ParamCheek * 0.5);
      this.flat([F(-112, 26, 84), F(-76, 34, 104), F(-88, 52, 98), F(-118, 46, 76)], SKIN_L, 0.75);
      this.flat([F(-60, 158, 84), F(0, 148, 112), F(60, 158, 84), F(40, 176, 88), F(0, 178, 100), F(-40, 176, 88)], SKIN_L, 0.35);
      const e = F(shade * 78, 60, 84); this.dots(e[0] - 90, e[1] - 210, e[0] + 90, e[1] + 150, SKIN_D, 12, (x, y) => 0.85 - Math.abs(x - e[0]) / 46 - Math.max(0, (y - e[1]) / 260), 0.6);
      this.hatch(F(-140, -120, 50)[0], F(0, -160, 60)[1], 210, 120, 14, 0.15, SKIN_L, 0.35, 70, 8, 3);
      for (let i = 0; i < 17; i++) { const s = i % 2 ? 1 : -1, q = F(s * (44 + this.rnd(i) * 62), 46 + this.rnd(i * 3.3) * 34, 108 - this.rnd(i) * 20); g.globalAlpha = 0.5; g.fillStyle = '#8b4a3c'; g.beginPath(); g.arc(q[0], q[1], 2.6 + this.rnd(i * 7) * 1.8, 0, TAU); g.fill(); } g.globalAlpha = 1; this.rim(edge, RIM, 9, 4, 0.7);
    } });
    for (const s of [1, -1]) this.eye(F, p, s);
    // nose: a wedge with a lit bridge and a red end
    this.flat([F(shade * 14, -22, 122), F(shade * 20, 22, 138), F(shade * 38, 62, 124), F(shade * 26, 76, 128), F(0, 74, 158), F(shade * 4, 20, 158)], SKIN_D, 0.62);
    this.flat([F(-shade * 9, -20, 126), F(shade * 4, -20, 130), F(shade * 7, 40, 166), F(-shade * 12, 42, 164)], SKIN_L, 0.8);
    this.flat([F(-22, 44, 152), F(0, 34, 172), F(24, 46, 152), F(20, 68, 150), F(-18, 68, 150)], SKIN_R, 0.62); this.flat([F(-10, 42, 172), F(2, 38, 174), F(4, 48, 174), F(-8, 52, 172)], '#ffe6c2', 0.85);
    this.pen(this.trace([F(-34, 58, 128), F(-28, 72, 136), F(-12, 70, 152), F(0, 78, 158), F(14, 70, 152), F(30, 72, 136), F(36, 56, 126)], false), 7, { seed: 2, ends: 0.1 });
    this.pen(this.trace([F(shade * 12, -14, 128), F(shade * 15, 14, 142), F(shade * 26, 44, 138)], false), 4.5, { ends: 0, seed: 5 });
    this.mouth(F, p); this.brows(F, p); this.fringe(F, K, p, hs);
  }
  eye(F, p, s) { // s 1: his left, on the right of the page
    const g = this.g, L = s > 0 ? 'L' : 'R', open = p[`ParamEye${L}Open`], smile = p[`ParamEye${L}Smile`], X = (x) => s * (66 + x), z = (x) => 112 - Math.abs(x) * 0.34;
    const lidY = lerp(13 - smile * 9, -25, clamp(open, 0, 1.3)), lowY = 15 - smile * 15 * clamp(open * 1.6, 0, 1);
    const up = [[-36, 7], [-20, lerp(11, lidY + 4, 0.9)], [2, lidY], [24, lidY + 5], [41, 2 - smile * 3]].map(([x, y]) => F(X(x), y, z(x))), lo = [[41, 2 - smile * 3], [24, lowY - 3], [0, lowY + 1], [-20, lowY - 2], [-36, 7]].map(([x, y]) => F(X(x), y, z(x)));
    // socket, and the nights he has not slept
    this.flat([[-44, -10], [-20, -36], [14, -42], [46, -22], [52, 6], [30, 30], [-4, 36], [-34, 24]].map(([x, y]) => F(X(x), y, z(x) - 2)), SKIN_D, 0.5);
    this.flat([[-32, 18], [0, 23], [34, 15], [26, 33], [0, 40], [-24, 32]].map(([x, y]) => F(X(x), y, z(x))), '#7d5487', 0.42);
    if (open > 0.06) {
      const ball = [...this.trace(up, false), ...this.trace(lo, false)]; this.path(ball); g.fillStyle = '#f6ead2'; g.fill(); g.save(); this.path(ball); g.clip();
      const c = F(X(1 + s * p.ParamEyeBallX * 15), -4 - p.ParamEyeBallY * 11, 116), r = 23.5; g.fillStyle = '#24474e'; g.beginPath(); g.arc(c[0], c[1], r, 0, TAU); g.fill(); g.fillStyle = '#4f9a97'; g.beginPath(); g.arc(c[0], c[1] + 3, r * 0.8, 0, TAU); g.fill();
      g.fillStyle = '#a5dcc4'; g.beginPath(); g.ellipse(c[0] + 1, c[1] + 11, r * 0.52, r * 0.34, 0, 0, TAU); g.fill(); g.fillStyle = '#131526'; g.beginPath(); g.arc(c[0], c[1] - 1, r * 0.44, 0, TAU); g.fill();
      this.flat([[-44, -34], [46, -34], [44, lidY + 15], [0, lidY + 11], [-40, 14]].map(([x, y]) => F(X(x), y, z(x))), '#5b4a7a', 0.46); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(c[0] - 8, c[1] - 7, 5.6, 0, TAU); g.arc(c[0] + 9, c[1] + 8, 2.6, 0, TAU); g.fill(); g.restore();
    }
    // the lid is heavy: a slab of skin, then the lash line
    const top = [[-40, 4], [-20, -25], [6, -33], [30, -25], [47, -3]].map(([x, y]) => F(X(x), y + (open > 1 ? -5 : 0), z(x))); this.path([...this.trace(top, false), ...this.trace([...up].reverse(), false)]); g.fillStyle = '#c98562'; g.fill();
    this.pen(this.trace(top, false), 4, { ends: 0, seed: s + 4 }); this.pen(this.trace([...up, F(X(52), -5 - smile * 2, 90)], false), 11, { ends: 0.3, seed: s + 2 }); this.pen(this.trace(lo.slice(0, 4), false), 3.6, { ends: 0, seed: s + 3 });
    if (open < 0.06) for (let i = 0; i < 4; i++) { const a = F(X(14 + i * 9), 12 - i * 2, 106), b = F(X(20 + i * 11), 21 - i * 2, 102); this.pen([a, b], 4, { ends: 0.4 }); }
  }
  brows(F, p) { for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R', y = -62 - p[`ParamBrow${L}Y`] * 15, a = p[`ParamBrow${L}Angle`] * 15, q = [[22, y + 10 - a, 1], [48, y - 7 - a * 0.5], [84, y - 12 + a * 0.3], [118, y + 10 + a, 1], [84, y + 5 + a * 0.3], [48, y + 13 - a * 0.5], [26, y + 25 - a, 1]].map(([x, yy, c]) => [...F(s * x, yy, 126 - x * 0.45), c]); this.shape(q, BROW, { ink: 4, seed: 20 + s }); for (let i = 0; i < 5; i++) { const b = F(s * (34 + i * 16), y + 10 - a * (1 - i * 0.3), 118 - i * 7), c = F(s * (46 + i * 17), y - 9 - a * (1 - i * 0.3), 114 - i * 7); this.pen([b, c], 4, { color: HAIR_L, ends: 0.1 }); } } }
  mouth(F, p) {
    const g = this.g, f = p.ParamMouthForm, o = p.ParamMouthOpenY, w = 41 + f * 9 - o * 5, cy = 122, c = -f * 11, l = [[-w, cy + c, 106], [-18, cy - 4 - o * 6, 128], [0, cy - o * 5, 131], [18, cy - 4 - o * 6, 128], [w, cy + c, 106]].map((a) => F(...a)), b = [[w, cy + c, 106], [22, cy + 3 + o * 32 + f * 5, 126], [0, cy + 4 + o * 39 + f * 6, 129], [-22, cy + 3 + o * 32 + f * 5, 126], [-w, cy + c, 106]].map((a) => F(...a));
    const lo = o * 36 + f * 5; this.flat([F(-w * 0.72, cy + 3 + lo * 0.7, 116), F(0, cy + 5 + lo, 130), F(w * 0.72, cy + 3 + lo * 0.7, 116), F(20, cy + 19 + lo, 122), F(-20, cy + 19 + lo, 122)], '#c9604f', 0.8); this.flat([F(-w * 0.8, cy + c * 0.8, 110), F(-14, cy - 15 - o * 5, 128), F(0, cy - 11 - o * 5, 132), F(14, cy - 15 - o * 5, 128), F(w * 0.8, cy + c * 0.8, 110), F(0, cy + 2, 130)], '#a9504c', 0.7);
    if (o > 0.05) { const hole = [...this.trace(l, false), ...this.trace(b, false)]; this.path(hole); g.fillStyle = '#3a1626'; g.fill(); g.save(); this.path(hole); g.clip(); this.flat([F(-30, cy - 14, 118), F(30, cy - 14, 118), F(28, cy + 4 + o * 4, 120), F(-28, cy + 4 + o * 4, 120)], '#f8ecd6'); this.flat([F(-24, cy + 22 + o * 16, 118), F(0, cy + 15 + o * 16, 124), F(24, cy + 22 + o * 16, 118), F(0, cy + 56, 118)], '#d8707a'); g.restore(); this.pen(this.trace(b, false), 5, { ends: 0.2, seed: 8 }); }
    this.pen(this.trace([F(-w - 5, cy + c - f * 4, 102), ...l, F(w + 5, cy + c - f * 4, 102)], false), 7.5, { ends: 0.25, seed: 7 }); this.pen(this.trace([F(-15, cy + 25 + lo, 121), F(0, cy + 28 + lo, 123), F(15, cy + 25 + lo, 121)], false), 4.5, { ends: 0, seed: 9 });
  }
  fringe(F, K, p, hs) { // slept on one side, been in salt water, never met a comb
    const g = this.g, hf = p.ParamHairFront * 26;
    // a lock is a bent spine and a width that runs out: [root, bend, tip, width, sway, seed]
    const lock = ([r, c, t, w, k, seed]) => {
      const sw = k * (Math.abs(t[0]) > 140 ? hs : hf), sp = [...Array(10)].map((_, i) => { const u = i / 9, q = 1 - u, s = sw * u * u; return F(q * q * r[0] + 2 * q * u * c[0] + u * u * t[0] + s, q * q * r[1] + 2 * q * u * c[1] + u * u * t[1], q * q * r[2] + 2 * q * u * c[2] + u * u * t[2]); });
      const side = (d) => sp.map((q, i) => { const a = sp[Math.max(0, i - 1)], b = sp[Math.min(9, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, u = i / 9, h = w * 0.5 * (0.72 + 0.9 * u) * (1 - u ** 2.4) * d; return [q[0] - dy / l * h, q[1] + dx / l * h]; });
      const R = side(1), L = side(-1), mid = side(0.12), low = side(0.62), line = [...L, ...[...R].reverse()], z = sp[9], o = sp[0], gr = g.createLinearGradient(o[0], o[1], z[0], z[1]); gr.addColorStop(0, HAIR); gr.addColorStop(0.3, HAIR_M); gr.addColorStop(0.72, HAIR_L); gr.addColorStop(1, TIP);
      this.path(line); g.fillStyle = gr; g.fill(); g.save(); this.path(line); g.clip(); const dark = w > 0 && z[0] >= o[0] ? [L, mid] : [R, mid]; g.globalAlpha = 0.42; this.path([...dark[0], ...[...dark[1]].reverse()]); g.fillStyle = HAIR_D; g.fill(); g.globalAlpha = 1; const lit = z[0] >= o[0] ? low : side(-0.5); this.pen(lit.slice(2, 8), w * 0.2, { color: '#b9793f', ends: 0, seed }); this.pen(side(z[0] >= o[0] ? 0.3 : -0.2).slice(1, 9), 3.4, { color: INK, ends: 0, seed: seed + 2 }); g.restore();
      this.pen(L, 7.5, { ends: 0.2, seed }); this.pen(R, 7.5, { ends: 0.2, seed: seed + 1 }); };
    for (const q of [[[90, -206, 0], [236, -196, -10], [246, -84, -24], 74, 0.9, 44], [[-80, -214, 10], [-176, -246, 10], [-214, -150, 0], 62, 0.9, 45], [[30, -222, 10], [176, -300, 10], [238, -186, -10], 86, 0.9, 43], [[-20, -226, 20], [-120, -300, 30], [-186, -228, 20], 74, 0.8, 41], [[-30, -228, 20], [10, -322, 30], [-84, -322, 24], 62, 0.9, 47], [[0, -226, 20], [98, -336, 30], [172, -270, 20], 88, 0.8, 42], [[-6, -230, 30], [6, -330, 40], [74, -330, 36], 60, 1, 46]]) lock(q);
    const cap = [F(-158, -20, 10), F(-172, -96, 10), F(-140, -196, 20), F(-60, -250, 30), F(44, -256, 30), F(136, -206, 20), F(178, -104, 0), F(166, -10, -6), F(134, -78, 40), F(92, -124, 80), F(20, -136, 104), F(-50, -134, 104), F(-112, -110, 76), F(-142, -60, 40)];
    this.shape(cap, HAIR, { ink: 8, seed: 13, inside: () => { this.hatch(F(-170, 0)[0], F(0, -260)[1], 340, 170, 30, 1.1, HAIR_L, 0.4, 90, 10, 2); this.hatch(F(0, 0)[0], F(0, -260)[1], 190, 220, 30, 1.5, HAIR_D, 0.7, 90, 14, 8); } });
    for (const q of [[[20, -250, 20], [160, -236, 30], [176, -76, 10], 96, 0.4, 51], [[-24, -250, 20], [-156, -232, 30], [-168, -70, 20], 90, 0.4, 52], [[10, -254, 40], [110, -230, 80], [128, -110, 66], 84, 0.4, 53], [[-20, -254, 40], [-96, -230, 84], [-116, -104, 78], 80, 0.4, 54], [[6, -238, 70], [136, -196, 90], [112, -36, 88], 82, 1, 35], [[-46, -236, 70], [-128, -180, 100], [-82, -48, 104], 76, 1, 36], [[-22, -242, 80], [78, -196, 112], [58, -50, 116], 80, 1.1, 37], [[-26, -240, 80], [-58, -160, 122], [-18, -66, 124], 62, 1.1, 38]]) lock(q);
    // netting twine holds it, tied at the side
    const TW = '#f0dfb6', band = this.trace([F(-160, -84, 40), F(-112, -142, 84), F(0, -170, 118), F(108, -146, 88), F(168, -84, 30)], false); this.pen(band, 18, { ends: 0.9 }); this.pen(band, 10.5, { color: TW, ends: 0.95, seed: 3 }); for (let i = 3; i < band.length - 3; i += 3) this.pen([[band[i][0] - 3, band[i][1] - 5], [band[i][0] + 4, band[i][1] + 5]], 3, { color: '#a5814e', ends: 0.5 });
    for (const q of [[[44, -234, 50], [190, -184, 56], [150, 24, 48], 82, 0.8, 33], [[-62, -232, 50], [-182, -172, 66], [-130, 8, 64], 76, 0.8, 34], [[74, -222, 20], [238, -142, 0], [192, 84, -24], 84, 0.6, 32], [[-76, -226, 20], [-216, -130, 16], [-172, 74, 6], 74, 0.6, 31]]) lock(q);
    const kn = F(-104, -146, 92); for (const d of [-1, 1]) { const e = [[kn[0], kn[1]], [kn[0] - 22 + d * 9, kn[1] + 26], [kn[0] - 24 + d * 16 + hf * 0.6, kn[1] + 66 + d * 9]], ln = this.trace(e, false); this.pen(ln, 11, { ends: 0.6 }); this.pen(ln, 5.6, { color: TW, ends: 0.7 }); } this.shape([[kn[0] - 17, kn[1] - 11], [kn[0] + 9, kn[1] - 17], [kn[0] + 18, kn[1] + 8], [kn[0] - 9, kn[1] + 16]], TW, { ink: 6 });
  }

  // --- net, float, hands: everything in front ---
  front(B, C, L, p) {
    const g = this.g, aR = p.ParamArmRA, aL = p.ParamArmLA;
    // the net over his shoulders: a patch of diamonds hung between two curves
    const top = (u) => B(lerp(-330, 330, u), 735 + 62 * Math.sin(u * Math.PI) + 14 * Math.abs(u - 0.5), 50 * Math.sin(u * Math.PI)), low = (u) => B(lerp(-372, 372, u) + 10 * Math.sin(this.t * 0.9 + u * 5), 880 + 170 * Math.sin(u * Math.PI) ** 0.8 + 12 * Math.sin(u * 19), 60 * Math.sin(u * Math.PI)), at = (u, v) => { const a = top(u), b = low(u); return [lerp(a[0], b[0], v), lerp(a[1], b[1], v) + 12 * Math.sin(v * Math.PI) * Math.sin(u * 12)]; };
    const nu = 15, nv = 4, hole = (i, j) => (i > 9 && i < 13 && j > 1); const strand = (w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); for (let j = 0; j < nv; j++) for (let i = 0; i <= nu; i++) for (const d of [-1, 1]) { const o = (j % 2) * 0.5, u0 = (i + o) / nu, u1 = (i + o + d * 0.5) / nu; if (u0 > 1 || u1 < 0 || u1 > 1 || hole(i, j)) continue; g.moveTo(...at(u0, j / nv)); g.lineTo(...at(u1, (j + 1) / nv)); } g.stroke(); };
    strand(9.5, INK); strand(4.6, L.net); for (let j = 1; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = (i + (j % 2) * 0.5) / nu; if (u > 1 || hole(i, j)) continue; const q = at(u, j / nv); g.fillStyle = INK; g.beginPath(); g.arc(q[0], q[1], 7.4, 0, TAU); g.fill(); g.fillStyle = L.net; g.beginPath(); g.arc(q[0] - 0.8, q[1] - 0.8, 4.4, 0, TAU); g.fill(); }
    const edge = (f) => this.trace([...Array(15)].map((_, i) => f(i / 14)), false); for (const f of [top, low]) { this.pen(edge(f), 17, { ends: 0.85, seed: 2 }); this.pen(edge(f), 9, { color: L.net, ends: 0.9, seed: 4 }); }
    for (const u of [0.07, 0.22, 0.38, 0.6, 0.76, 0.92]) { const [x, y] = low(u), a = (u - 0.5) * 1.1, r = (dx, dy) => [x + dx * Math.cos(a) - dy * Math.sin(a), y + 8 + dx * Math.sin(a) + dy * Math.cos(a)]; this.shape([r(-24, -15), r(0, -20), r(24, -15), r(27, 8), r(0, 18), r(-27, 8)], L.cork, { ink: 7, seed: u * 20, inside: () => { this.flat([r(-20, -14), r(8, -18), r(0, -4), r(-22, -2)], '#ffd29a', 0.7); this.flat([r(4, 4), r(28, -6), r(26, 14), r(0, 18)], '#9c4534', 0.6); } }); }
    this.glass(B, L);
    // five lines: one to each of the others, all ending in his left hand
    const wr = [500 + 232 + aL * 0.9, 1092 - aL * 1.5 - p.ParamBreath * 4], LINES = ['#9fd3c2', '#8fb0d3', '#f2cf72', '#c9b4e2', '#f2b0a4'];
    this.sleeve(B, L, 1, wr);
    for (let i = 0; i < 5; i++) { if (i >= this.lines) break; const e = [[wr[0] - 24 + i * 12, wr[1] - 44], [wr[0] + 30 + i * 34, wr[1] - 120 - i * 30 + Math.sin(this.t * 1.1 + i) * 9], [1040, wr[1] - 30 - i * 128 + Math.sin(this.t * 0.8 + i * 2) * 14]], ln = this.trace(e, false); this.pen(ln, 9.5, { ends: 0.9, seed: i }); this.pen(ln, 5, { color: LINES[i], ends: 0.95, seed: i }); }
    this.fist(wr, 1, -0.28 + aL * 0.008, null);
    const wl = [500 - 222 + aR * 1.1, 1040 - aR * 1.6 - p.ParamBreath * 5]; this.sleeve(B, L, -1, wl); this.fist(wl, -1, 0.3 + aR * 0.012, L);
  }
  glass(B, L) { // the float in its knotted sling: the small light he carries
    const g = this.g, sw = Math.sin(this.t * 1.2) * 7, c = B(-4 + sw, 962, 70), r = 58; for (const s of [-1, 1]) { const ln = this.trace([B(s * 62, 800, 60), B(s * 44 + sw * 0.4, 860, 66), [c[0] + s * 14, c[1] - r - 8]], false); this.pen(ln, 11, { ends: 0.8 }); this.pen(ln, 5.5, { color: L.net, ends: 0.9 }); }
    const gl = g.createRadialGradient(c[0], c[1], r * 0.5, c[0], c[1], r * 2.5); gl.addColorStop(0, 'rgba(180,240,222,.5)'); gl.addColorStop(1, 'rgba(180,240,222,0)'); g.fillStyle = gl; g.fillRect(c[0] - r * 2.6, c[1] - r * 2.6, r * 5.2, r * 5.2);
    const ball = [...Array(12)].map((_, i) => { const a = i / 12 * TAU; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; }); this.shape(ball, '#8ad0c8', { ink: 8, seed: 3, inside: () => { const q = (dx, dy) => [c[0] + dx, c[1] + dy]; this.flat([q(-60, 10), q(-20, 34), q(40, 26), q(64, -10), q(60, 64), q(-50, 64)], '#3f8f98', 0.8); this.flat([q(-44, -30), q(-20, -50), q(12, -48), q(-16, -32), q(-36, -4)], '#f4fff4', 0.92); this.flat([q(24, 22), q(42, 4), q(38, 28), q(16, 42)], '#d4f6e2', 0.85); for (const [x, y, s] of [[10, -6, 7], [22, -18, 4], [-6, 12, 4]]) { g.strokeStyle = '#e9fff2'; g.lineWidth = 2.4; g.beginPath(); g.arc(c[0] + x, c[1] + y, s, 0, TAU); g.stroke(); } } });
    for (const a of [-0.62, 0.62]) { const ln = this.trace([[c[0], c[1] - r - 6], [c[0] + Math.sin(a) * r * 1.15, c[1] - 6], [c[0], c[1] + r + 6]], false); this.pen(ln, 9, { ends: 0.7 }); this.pen(ln, 4.4, { color: L.net, ends: 0.8 }); } for (const y of [-r - 8, r + 8]) this.shape([[c[0] - 12, c[1] + y - 7], [c[0] + 12, c[1] + y - 7], [c[0] + 12, c[1] + y + 7], [c[0] - 12, c[1] + y + 7]], L.net, { ink: 5 }); const tail = this.trace([[c[0], c[1] + r + 12], [c[0] - 7 - sw * 0.4, c[1] + r + 40], [c[0] + 3 - sw, c[1] + r + 66]], false); this.pen(tail, 13, { ends: 0.5 }); this.pen(tail, 7, { color: L.net, ends: 0.6 });
  }
  sleeve(B, L, s, w) { const d = L.coatD, el = B(s * 372, 1180, 0), up = B(s * 330, 940, 0); this.shape([up, [el[0] + s * 40, el[1] - 90], [el[0] + s * 34, el[1] + 70], [w[0] + s * 66, w[1] + 128], [w[0] - s * 52, w[1] + 92], [w[0] - s * 46, w[1] + 44], [w[0] + s * 50, w[1] + 30], [up[0] - s * 46, up[1] + 110]], L.coat, { ink: 9, seed: 15 + s, inside: (edge) => { this.hatch(Math.min(w[0], el[0]) - 60, w[1] - 40, 260, 260, 20, 0.5 * s, L.coatL, 0.45, 120, 13, 4 + s); this.flat([[w[0] - s * 30, w[1] + 96], [w[0] + s * 60, w[1] + 76], [el[0] + s * 50, el[1] - 30], [el[0] + s * 40, el[1] + 90], [w[0] + s * 50, w[1] + 150]], d, 0.6); for (const [u, v] of [[0.3, 0.2], [0.55, 0.05], [0.8, 0.25]]) { const a = [lerp(w[0], el[0], u), w[1] + 60 + v * 60]; this.pen(this.trace([a, [a[0] + s * 26, a[1] + 34], [a[0] + s * 30, a[1] + 80]], false), 5, { color: '#7a4a2c', ends: 0 }); } if (s > 0) this.rim(edge, RIM, 13, 4); if (this.skin === 'six') { const c = SIX[s > 0 ? 4 : 1], q = [[w[0] + s * 50, w[1] + 48], [w[0] + s * 130, w[1] + 30], [w[0] + s * 140, w[1] + 110], [w[0] + s * 64, w[1] + 124]]; this.flat(q.map((a) => [...a, 1]), c.color); for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; for (let j = 0; j < 4; j++) { const u = (j + 0.5) / 4, X = lerp(a[0], b[0], u), Y = lerp(a[1], b[1], u); this.pen([[X - 7, Y - 5], [X + 7, Y + 5]], 5, { color: '#6b4258', ends: 0.7 }); } } } } });
    this.shape([[w[0] - s * 58, w[1] + 42], [w[0] + s * 46, w[1] + 20], [w[0] + s * 58, w[1] + 62], [w[0] - s * 46, w[1] + 92]], L.lining, { ink: 7, seed: 18 + s, inside: () => this.flat([[w[0] - s * 50, w[1] + 72], [w[0] + s * 60, w[1] + 46], [w[0] + s * 60, w[1] + 70], [w[0] - s * 44, w[1] + 100]], L.liningD, 0.6) }); if (this.skin === 'six') this.pen([[w[0] - s * 56, w[1] + 46], [w[0] + s * 46, w[1] + 25]], 8, { color: L.trim, ends: 0.8 }); }
  fist(w, s, a, needle) { // knuckles towards you, thumb over the top
    const r = (x, y) => { const X = x * s; return [w[0] + X * Math.cos(a) - y * Math.sin(a), w[1] + X * Math.sin(a) + y * Math.cos(a)]; };
    if (needle) { // the shuttle: a flat tongue of bamboo wound with twine
      const n = [r(-8, 118), r(-13, -60), r(-16, -150), r(-2, -214), r(13, -150), r(10, -60), r(8, 118)]; this.shape(n, '#c98d4e', { ink: 7, seed: 21, inside: () => { this.flat([r(2, 120), r(0, -200), r(18, -150), r(14, 120)], '#8a5234', 0.6); this.flat([r(-3, -176), r(3, -176), r(4, -98), r(-5, -98)], INK, 0.95); this.flat([r(-1, -160), r(1.6, -160), r(1.6, -98), r(-1, -98)], '#e8b878'); } }); for (let i = 0; i < 4; i++) this.pen([r(-17, -66 + i * 11), r(14, -72 + i * 11)], 8, { color: i % 2 ? '#e0c48c' : '#f6ebcd', ends: 0.8 });
      const ln = this.trace([r(12, -62), r(70, -30), r(96, 40), B3(w, s)], false); this.pen(ln, 8, { ends: 0.8 }); this.pen(ln, 4, { color: '#f0dfb6', ends: 0.9 }); }
    this.shape([r(-44, -22), r(-30, -46), r(28, -50), r(48, -26), r(46, 30), r(24, 54), r(-32, 54), r(-48, 26)], SKIN, { ink: 8, seed: 22, inside: () => this.flat([r(20, -50), r(52, -30), r(50, 40), r(20, 60), r(10, 10)], SKIN_D, 0.55) });
    for (let i = 0; i < 4; i++) { const y = -34 + i * 22, k = [0, 6, 4, -4][i]; this.shape([r(-50 - k, y - 9), r(-20, y - 13), r(14, y - 9), r(20, y + 1), r(12, y + 11), r(-22, y + 12), r(-50 - k, y + 9), r(-58 - k, y)], SKIN, { ink: 5.5, seed: 23 + i, inside: () => { this.flat([r(-54 - k, y - 8), r(-20, y - 12), r(-10, y - 3), r(-50, y + 1)], SKIN_L, 0.7); this.flat([r(-56, y + 5), r(14, y + 5), r(20, y + 14), r(-50, y + 14)], SKIN_D, 0.5); if (i < 3) this.flat([r(-40, y - 7), r(-26, y - 9), r(-26, y + 5), r(-40, y + 5)], SKIN_R, 0.3); } }); }
    this.shape([r(34, 14), r(38, -24), r(16, -52), r(-16, -58), r(-34, -50), r(-30, -36), r(2, -32), r(14, -10)], SKIN, { ink: 6.5, seed: 28, inside: () => { this.flat([r(-30, -54), r(8, -54), r(20, -42), r(-24, -42)], SKIN_L, 0.7); this.flat([r(20, 20), r(44, -20), r(30, -34), r(14, -12)], SKIN_D, 0.4); } }); this.flat([r(-32, -52), r(-18, -55), r(-17, -41), r(-30, -40)], '#f0c9a4', 0.9);
    if (needle) this.pen([r(-40, 56), r(36, 52)], 6, { color: '#b9482c', ends: 0.8 }); else { this.pen([r(-42, 56), r(40, 50)], 15, { ends: 0.8 }); for (let i = 0; i < 5; i++) this.pen([r(-38 + i * 16, 56), r(-24 + i * 16, 50)], 9, { color: ['#9fd3c2', '#8fb0d3', '#f2cf72', '#c9b4e2', '#f2b0a4'][i], ends: 0.9 }); }
  }
}
const B3 = (w, s) => [w[0] + s * -210, w[1] - 30]; // where his thread joins the hole in the net
