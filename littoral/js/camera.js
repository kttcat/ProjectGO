// Two views, one lens. Bodycam: strapped to the driver, always half a beat
// behind the van. Chase: the same camera, outside in the rain.
import * as THREE from 'three/webgpu';
import { CAMERA, clamp, damp, lerp, smooth } from './config.js';
import { BODY } from './vehicle.js';
import { INSIDE } from './van.js';

const RAD = Math.PI / 180;

export class Rig {
  constructor(camera) {
    this.cam = camera; camera.layers.enable(INSIDE);
    this.mode = 'bodycam';
    this.head = new THREE.Quaternion(); this.target = new THREE.Quaternion(); this.q = new THREE.Quaternion();
    this.flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3(); this.m = new THREE.Matrix4();
    this.off = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pos = new THREE.Vector3(); this.fresh = true; this.fov = 0;
  }

  kick(force) { this.vel.y -= force * 1.5; }
  cut() { this.fresh = true; }
  shift(x, y, z) { this.pos.x += x; this.pos.y += y; this.pos.z += z; }

  update(dt, pos, quat, van, bend, time) {
    const c = this.cam, sp = Math.abs(van.speed), fast = smooth(4, 30, sp);
    // Torso on a spring: thrown forward by the brakes, outwards by a bend.
    const ax = clamp(van.yawRate * van.speed, -8, 8), az = clamp(van.accel, -9, 9);
    for (let left = dt; left > 1e-6; left -= 1 / 60) { // small steps, or the spring blows up at low frame rates
      const h = Math.min(left, 1 / 60);
      this.vel.x += ((-ax * 0.0055 - this.off.x) * 95 - this.vel.x * 11) * h;
      this.vel.z += ((-az * 0.007 - this.off.z) * 95 - this.vel.z * 11) * h;
      this.vel.y += (-this.off.y * 240 - this.vel.y * 13) * h;
      this.off.addScaledVector(this.vel, h); this.off.clampScalar(-0.09, 0.09);
    }
    const n = (a, b) => Math.sin(time * a) * 0.6 + Math.sin(time * b + 1.7) * 0.4, hum = 0.0011 + fast * 0.0019;
    const wide = c.aspect > 1;
    let fov;
    if (this.mode === 'bodycam') {
      const turn = -bend * clamp(sp * 1.5, 0, 45) * CAMERA.lookAhead + van.steer * 0.32;
      this.e.set(0.035 - this.off.z * 0.35 + n(1.13, 2.9) * 0.0032 + n(31, 47) * hum, turn + n(0.71, 1.9) * 0.004, this.off.x * 0.5 + n(0.9, 2.3) * 0.0035 + n(27, 39) * hum * 0.6);
      this.target.copy(quat).multiply(this.q.setFromEuler(this.e));
      if (this.fresh) this.head.copy(this.target);
      this.head.slerp(this.target, 1 - Math.exp(-dt / CAMERA.lag));
      const [x, y, z] = CAMERA.mount;
      this.v.set(x + this.off.x, y - BODY.ride + this.off.y, z + this.off.z).applyQuaternion(quat);
      c.position.copy(pos).add(this.v);
      c.quaternion.copy(this.head).multiply(this.flip);
      const h = lerp(CAMERA.bodycamFov[0], CAMERA.bodycamFov[1], fast) * RAD;
      fov = wide ? 2 * Math.atan(Math.tan(h / 2) / c.aspect) / RAD : 78;
      fov = clamp(fov, 46, 84);
    } else {
      this.v.set(0, 0, 1).applyQuaternion(quat);
      const want = Math.atan2(this.v.x, this.v.z) + clamp(van.slip, 0, 0.5) * 0.15 * Math.sign(van.side || 1);
      if (this.fresh) { this.yaw = want; this.pos.copy(pos); }
      let d = (want - this.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * (1 - Math.exp(-dt / (CAMERA.lag * 1.9)));
      const back = (wide ? 6.3 : 8.2) + fast * 0.9 - this.off.z * 6, sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
      this.pos.y = this.fresh ? pos.y : damp(this.pos.y, pos.y, 0.12, dt);
      c.position.set(pos.x - sx * back, this.pos.y + 1.8 + this.off.y, pos.z - cz * back);
      const look = this.yaw - bend * clamp(sp, 0, 30) * CAMERA.lookAhead;
      this.v.set(c.position.x + Math.sin(look) * 20, this.pos.y + 0.1 + n(1.1, 2.7) * 0.03, c.position.z + Math.cos(look) * 20);
      c.up.set(n(0.8, 2.1) * 0.006, 1, 0);
      c.quaternion.setFromRotationMatrix(this.m.lookAt(c.position, this.v, c.up));
      fov = lerp(CAMERA.chaseFov[0], CAMERA.chaseFov[1], fast);
    }
    this.fresh = false;
    if (Math.abs(fov - this.fov) > 0.02) { this.fov = c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
