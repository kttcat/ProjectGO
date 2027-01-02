// A few cars, slow lane only. The fast lane stays empty.
import * as THREE from 'three/webgpu';
import { ROAD, hash } from './config.js';
import { stand } from './finish.js';
import { Mesher, block } from './geo.js';
import { profile } from './vanshell.js';

const LANE = -ROAD.lane, N = 4, BACK = 90, FRONT = 400;
const SHADES = [0x23262b, 0x6d6f70, 0x3b1210, 0x1b2430];

export class Traffic {
  constructor(scene, route, RAPIER, world) {
    this.route = route;
    const body = profile([[-2.1, 0.32], [2.1, 0.32], [2.16, 0.62], [1.3, 0.86], [0.55, 1.36], [-1.05, 1.4], [-1.75, 0.98], [-2.16, 0.92]], 1.72);
    const dark = new Mesher(), glow = new Mesher(), K = [1, 1, 1];
    block(dark, 0, 1.1, -0.2, 1.66, 0.34, 1.9, K);
    for (const x of [0.78, -0.78]) for (const z of [1.35, -1.35]) block(dark, x, 0.31, z, 0.2, 0.62, 0.62, K);
    for (const x of [0.66, -0.66]) { block(glow, x, 0.8, -2.18, 0.32, 0.13, 0.05, [3.6, 0.12, 0.04]); block(glow, x, 0.62, 2.16, 0.3, 0.13, 0.05, [5, 4.4, 3.4]); }
    block(glow, 0, 0.55, -2.2, 0.42, 0.1, 0.02, [0.5, 0.42, 0.12]);
    const make = (g, m) => { const o = new THREE.InstancedMesh(g, m, N); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; scene.add(o); return o; };
    this.meshes = [
      make(body, new THREE.MeshStandardNodeMaterial({ roughness: 0.32, metalness: 0.2 })),
      make(dark.build(), new THREE.MeshStandardNodeMaterial({ color: 0x050506, roughness: 0.25 })),
      make(glow.build(), new THREE.MeshBasicNodeMaterial({ vertexColors: true })),
    ];
    this.cars = Array.from({ length: N }, (_, i) => {
      this.meshes[0].setColorAt(i, new THREE.Color(SHADES[i]));
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.86, 0.62, 2.1).setTranslation(0, 0.72, 0).setFriction(0.3), b);
      return { s: 130 + i * 92, v: 16.5 + hash(i, 5) * 2.5, b, n: i };
    });
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = {}; this.up = new THREE.Vector3(0, 1, 0);
    this.one = new THREE.Vector3(1, 1, 1); this.at = new THREE.Vector3();
  }

  restart(s) { this.cars.forEach((c, i) => { c.s = s + 90 + i * 95; }); }

  // `k` is the dream stretch: everybody on this road is in the same dream.
  step(s, dt, k = 1) {
    for (const c of this.cars) {
      let ahead = Infinity;
      for (const o of this.cars) if (o !== c && o.s > c.s) ahead = Math.min(ahead, o.s - c.s);
      c.s += (ahead < 24 ? c.v * 0.7 : c.v) * dt * k;
      if (c.s < s - BACK || c.s > s + FRONT + 60) { // recycle beyond the fog
        c.n += N;
        let t = s + FRONT - hash(c.n, 31) * 60;
        while (this.cars.some((o) => o !== c && Math.abs(o.s - t) < 45)) t += 45;
        c.s = t;
      }
    }
  }

  place(origin, teleport = false) {
    this.cars.forEach((c, i) => {
      const p = this.route.place(c.s, LANE, 0, this.p), x = p.x - origin.x, y = p.y - origin.y, z = p.z - origin.z;
      this.q.setFromAxisAngle(this.up, Math.atan2(p.fx, p.fz));
      if (teleport) { c.b.setTranslation({ x, y, z }, true); c.b.setRotation(this.q, true); }
      c.b.setNextKinematicTranslation({ x, y, z }); c.b.setNextKinematicRotation(this.q);
      this.m.compose(this.at.set(x, y, z), this.q, this.one);
      for (const o of this.meshes) o.setMatrixAt(i, this.m);
      stand(i + 1, x, z, p.fx, p.fz);
    });
    for (const o of this.meshes) o.instanceMatrix.needsUpdate = true;
  }
}
