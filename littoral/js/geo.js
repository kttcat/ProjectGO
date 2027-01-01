// Small mesh builder: quads and boxes into one buffer, placed in road
// coordinates. Everything a chunk shows is merged per material.
import * as THREE from 'three/webgpu';

export class Mesher {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; }
  get empty() { return !this.i.length; }

  vert(p, n, t, c) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.t.push(t[0], t[1]); this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  }

  // Corners counter-clockwise seen from the front; uv per corner or [w, h].
  quad(a, b, c, d, col, uv = [1, 1]) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = d[0] - a[0], y2 = d[1] - a[1], z2 = d[2] - a[2];
    const n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2], l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] /= l;
    const T = uv.length === 4 ? uv : [[0, 0], [uv[0], 0], [uv[0], uv[1]], [0, uv[1]]];
    const q = this.vert(a, n, T[0], col);
    this.vert(b, n, T[1], col); this.vert(c, n, T[2], col); this.vert(d, n, T[3], col);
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

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

// Axis-aligned box helper for vehicles: size and centre in metres, x = left.
export const block = (m, x, y, z, w, h, l, col, skip) =>
  m.box([x, y, z], [-w / 2, 0, 0], [0, h / 2, 0], [0, 0, l / 2], col, skip);
