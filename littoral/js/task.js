// A road sign was cut into 24 pieces and they are drifting over the road.
// A ring opens 200 m ahead of each one, a piece leans towards the van when
// it is close, and the sign puts itself together at the end of the road.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, mix, normalWorld, positionWorld, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl';
import { ROAD, TASK, clamp, hash, lerp, smooth } from './config.js';
import { HOME, signRect } from './signs.js';
import { U } from './uniforms.js';
import { INSIDE } from './van.js';

// Where piece i hangs. Kept clear of the slow lane, which has traffic in it.
export const pieceAt = (i) => ({ s: TASK.first + i * TASK.gap + hash(i, 201) * 60 - 30, u: [0, ROAD.lane, 0, ROAD.lane, -1.7][Math.floor(hash(i, 202) * 5)] });

const POOL = 3;
export class Task {
  constructor(scene, route, sheet, sign) {
    this.route = route; this.sign = sign; this.got = new Set();
    this.pieces = Array.from({ length: TASK.count }, (_, i) => ({ i, ...pieceAt(i), cell: (i * 7 + 3) % TASK.count, state: 0 })); // 0 waiting, 1 called, 2 caught, 3 missed
    // One ragged plate, its picture chosen per instance.
    const shape = new THREE.Shape([[-0.62, -0.4], [-0.1, -0.5], [0.55, -0.36], [0.64, 0.12], [0.5, 0.46], [0.02, 0.4], [-0.5, 0.5], [-0.66, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false }), p = g.attributes.position, t = g.attributes.uv;
    for (let i = 0; i < p.count; i++) t.setXY(i, clamp(p.getX(i) / 1.32 + 0.5), clamp(p.getY(i) + 0.5));
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 2), 2); g.setAttribute('aCell', this.cell);
    const [x0, y0, x1, y1] = signRect(HOME), size = vec2((x1 - x0) / TASK.cols, (y1 - y0) / TASK.rows), m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, forceSinglePass: true, fog: false });
    const face = texture(sheet, attribute('aCell', 'vec2').add(uv().mul(size))).rgb, rim = float(1).sub(normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs()).pow(2);
    m.colorNode = face.mul(1.5).add(vec3(0.3, 1, 0.85).mul(rim.mul(0.8).add(0.06)));
    this.plate = new THREE.InstancedMesh(g, m, POOL);
    const rg = new THREE.PlaneGeometry(2, 2), rm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(POOL), 1); rg.setAttribute('aGlow', this.glow);
    const q = uv().sub(0.5).mul(2), r = q.length(), a = q.y.atan(q.x), dash = step(0.3, a.mul(24 / 6.2832).add(U.time.mul(2)).fract());
    const ring = smoothstep(0.06, 0, r.sub(0.86).abs()).add(smoothstep(0.014, 0.004, r.sub(0.97).abs()).mul(dash)).add(smoothstep(0.86, 0.1, r).mul(0.045));
    rm.colorNode = mix(vec3(0.31, 0.94, 0.82), vec3(1, 0.7, 0.35), U.dawn).mul(ring).mul(attribute('aGlow', 'float')).mul(1.9);
    this.ring = new THREE.InstancedMesh(rg, rm, POOL);
    for (const o of [this.plate, this.ring]) { o.frustumCulled = false; o.layers.set(INSIDE); o.renderOrder = 4; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); }
    this.o = new THREE.Object3D(); this.p = {};
  }

  restart() { this.got.clear(); for (const c of this.pieces) { c.state = 0; delete c.at; } this.sign.set(this.got); }
  // Starting half way: what is behind us was never ours.
  skipTo(s) { for (const c of this.pieces) if (c.s < s) c.state = c.state || 3; }
  next(s) { return this.pieces.find((c) => c.state < 2 && c.s > s - 3); }

  // `moved` is metres of road covered since the last call.
  update(dt, S, origin, H, sound) {
    let n = 0;
    for (const c of this.pieces) {
      if (c.state > 1 && !c.fly) continue;
      const d = c.s - S.s;
      if (c.fly) { c.fly += dt * 3.4; if (c.fly > 1.999) c.fly = 0; }
      else if (d > 330) break;
      if (!c.state && d < TASK.warn && d > 0) { c.state = 1; sound.warn(c.u - S.u, this.got.size); }
      c.at ??= { u: c.u, h: 1.75 };
      const pull = c.state === 1 && Math.abs(c.u - S.u) < TASK.reach * (this.pull?.() ?? 1) ? 1 - smooth(8, TASK.magnet, d) : 0;
      if (!c.fly) { c.at.u = lerp(c.u, S.u, pull); c.at.h = lerp(1.85 + Math.sin(S.time * 1.3 + c.i) * 0.22, 1.3, pull); }
      if (c.state < 2 && d < 1.5) {
        if (d > -14 && Math.abs(c.at.u - S.u) < TASK.take) { c.state = 2; c.fly = 1; this.got.add(c.cell); this.sign.set(this.got); sound.catch(this.got.size); this.onCatch?.(c); }
        else { c.state = 3; sound.miss(); continue; }
      }
      if (n >= POOL || c.state === 3) continue;
      const fly = c.fly ? c.fly - 1 : 0, at = c.fly ? S.s + 3.2 - fly * 1.7 : c.s, o = this.o, p = this.route.place(at, c.fly ? lerp(S.u, S.u + 0.5, fly) : c.at.u, c.fly ? 1.35 - fly * 0.35 : c.at.h, this.p), yaw = Math.atan2(p.fx, p.fz);
      o.position.set(p.x - origin.x, p.y - origin.y, p.z - origin.z);
      o.rotation.set(Math.sin(S.time * 0.9 + c.i) * 0.25, yaw + Math.PI + Math.sin(S.time * 0.7 + c.i * 2) * 0.55 * (1 - pull), Math.sin(S.time * 0.5 + c.i) * 0.3); o.scale.setScalar(c.fly ? 0.34 * (1 - fly * 0.9) : 1.5 - pull * 0.45); o.updateMatrix();
      this.plate.setMatrixAt(n, o.matrix);
      const [x0, y0, x1, y1] = signRect(HOME); this.cell.setXY(n, x0 + (c.cell % TASK.cols) * (x1 - x0) / TASK.cols, y1 - (Math.floor(c.cell / TASK.cols) + 1) * (y1 - y0) / TASK.rows);
      // The ring opens at 200 m and closes on the piece.
      const open = c.state === 1 ? smooth(TASK.warn, TASK.warn - 26, d) : 0;
      o.rotation.set(0, yaw + Math.PI, 0); o.scale.setScalar(Math.max(0.001, c.fly ? 0.001 : lerp(1.7, 5.4, clamp(d / TASK.warn)) * (0.4 + 0.6 * open))); o.updateMatrix();
      this.ring.setMatrixAt(n, o.matrix); this.glow.setX(n, open * (0.3 + 0.7 * smooth(4, 60, d)) * (0.75 + 0.25 * Math.sin(S.time * (d < 90 ? 16 : 8))));
      const soft = smooth(6, 70, d); if (!c.fly) H.add(o.position.x, o.position.y, o.position.z, 3 + open * 5 * soft, (0.3 + open * 0.3) * soft, 0.95 * soft, 0.8 * soft, 0.06);
      n++;
    }
    for (const o of [this.plate, this.ring]) { o.count = Math.max(1, n); o.visible = n > 0; o.instanceMatrix.needsUpdate = true; }
    this.cell.needsUpdate = this.glow.needsUpdate = true;
  }
}
