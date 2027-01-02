// Small mesh builder: quads and boxes into one buffer, placed in road
// coordinates. Everything a chunk shows is merged per material.
import * as THREE from 'three/webgpu';

export class Mesher {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; this.e = []; }
  get empty() { return !this.i.length; }
  take(m) { const k = this.p.length / 3; for (const a of 'pntce') for (const v of m[a]) this[a].push(v); for (const v of m.i) this.i.push(k + v); return this; }

  // e: size of the face in metres, [0, 0] where there is no edge to wear.
  vert(p, n, t, c, e = [0, 0]) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.t.push(t[0], t[1]); this.c.push(c[0], c[1], c[2]); this.e.push(e[0], e[1]);
    return this.p.length / 3 - 1;
  }

  // Corners counter-clockwise seen from the front; uv per corner or [w, h].
  quad(a, b, c, d, col, uv = [1, 1]) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = d[0] - a[0], y2 = d[1] - a[1], z2 = d[2] - a[2];
    const n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2], l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] /= l;
    const T = uv.length === 4 ? uv : [[0, 0], [uv[0], 0], [uv[0], uv[1]], [0, uv[1]]];
    const e = uv.length === 4 ? undefined : uv, q = this.vert(a, n, T[0], col, e);
    this.vert(b, n, T[1], col, e); this.vert(c, n, T[2], col, e); this.vert(d, n, T[3], col, e);
    this.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
  }

  // o centre; r, u, f half-extent vectors (right, up, forward).
  box(o, r, u, f, col, skip = '') {
    const P = (a, b, c) => [0, 1, 2].map((k) => o[k] + r[k] * a + u[k] * b + f[k] * c);
    const R = 2 * Math.hypot(...r), H = 2 * Math.hypot(...u), F = 2 * Math.hypot(...f);
    if (!skip.includes('f')) this.quad(P(1, -1, 1), P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1), col, [R, H]);
    if (!skip.includes('b')) this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), col, [R, H]);
    if (!skip.includes('r')) this.quad(P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), col, [F, H]);
    if (!skip.includes('l')) this.quad(P(-1, -1, 1), P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), col, [F, H]);
    if (!skip.includes('t')) this.quad(P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), col, [R, F]);
    if (!skip.includes('d')) this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, -1, -1), P(-1, -1, -1), col, [R, F]);
  }

  // wear: also hand over the face sizes, for finish.js.
  build(wear = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (wear) g.setAttribute('face', new THREE.Float32BufferAttribute(this.e, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

// The same mesher, in road coordinates around an anchor.
export function roadFrame(route, A) {
  const q = {};
  const P = (s, u, h = 0) => { route.place(s, u, h, q); return [q.x - A.x, q.y - A.y, q.z - A.z]; };
  const axes = (s, r, h, f) => { route.at(s, q); return [[-q.fz * r, 0, q.fx * r], [0, h, 0], [q.fx * f, 0, q.fz * f]]; };
  // Box at (s, u), centred h above the road: w across, t tall, l along.
  const put = (m, s, u, h, w, t, l, col, skip) => m.box(P(s, u, h), ...axes(s, w / 2, t / 2, l / 2), col, skip);
  return { P, axes, put };
}

// Square bar between two points.
export function bar(m, a, b, w, col) {
  const f = [0, 1, 2].map((k) => (b[k] - a[k]) / 2), l = Math.hypot(...f) || 1, d = f.map((v) => v / l);
  const side = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const r = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]], n = Math.hypot(...r);
  for (let k = 0; k < 3; k++) r[k] *= w / 2 / n;
  const u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  m.box([0, 1, 2].map((k) => a[k] + f[k]), r, u, f, col);
}

// Skin over a row of ellipses: [x, y, z, rx, ry] with the ring in the plane
// across the given axis. Smooth normals, closed ends.
export function loft(m, rings, col, n = 10, axis = 'z') {
  const base = m.p.length / 3, R = rings.length;
  rings.forEach(([x, y, z, a, b], i) => {
    for (let k = 0; k <= n; k++) {
      const t = k / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const p = axis === 'z' ? [x + c * a, y + s * b, z] : [x + c * a, y, z + s * b];
      const nn = axis === 'z' ? [c / a, s / b, 0] : [c / a, 0, s / b], l = Math.hypot(...nn);
      m.vert(p, nn.map((v) => v / l), [k / n, i], typeof col === 'function' ? col(i, p) : col);
    }
  });
  const flip = axis === 'z' ? (rings[R - 1][2] > rings[0][2]) : (rings[R - 1][1] < rings[0][1]);
  for (let i = 0; i < R - 1; i++) for (let k = 0; k < n; k++) {
    const a = base + i * (n + 1) + k, b = a + 1, c = a + n + 1, d = c + 1;
    if (flip) m.i.push(a, b, c, b, d, c); else m.i.push(a, c, b, b, c, d);
  }
}

// Axis-aligned box helper for vehicles: size and centre in metres, x = left.
export const block = (m, x, y, z, w, h, l, col, skip) =>
  m.box([x, y, z], [-w / 2, 0, 0], [0, h / 2, 0], [0, 0, l / 2], col, skip);
