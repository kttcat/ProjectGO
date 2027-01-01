// Van physics on Rapier's ray-cast vehicle. No three.js in here: the same
// file runs in Node for the handling test (tools/test_littoral.mjs).
// Body frame: +Z forward, +Y up, so the driver's right is -X.
import { DRIVE, clamp, lerp, damp, smooth } from './config.js';

export const DT = 1 / 60;
export const BODY = { hx: 0.84, hy: 0.72, hz: 2.05, ride: 0.775, axle: 1.25, track: 0.73, radius: 0.33 };
const REST = 0.34, G = 9.81;
const GEARS = [0, 15, 9, 6.1, 4.5, 3.5]; // overall ratio x 10 rad/s per m/s, for sound

export class Vehicle {
  constructor(RAPIER, world, knobs = DRIVE) {
    this.R = RAPIER; this.world = world; this.k = knobs;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setCcdEnabled(true).setAngularDamping(0.35).setCanSleep(false));
    this.hull = world.createCollider(RAPIER.ColliderDesc.cuboid(BODY.hx, BODY.hy, BODY.hz)
      .setTranslation(0, 0.18, -0.1).setDensity(0).setFriction(0.25).setRestitution(0.08), this.body);
    const m = knobs.mass, w = 2 * BODY.hx, h = 2 * BODY.hy, l = 2 * BODY.hz;
    const com = { x: 0, y: -0.2, z: 0.06 };
    this.body.setAdditionalMassProperties(m, com,
      { x: m / 12 * (h * h + l * l), y: m / 12 * (w * w + l * l) * knobs.yawInertia, z: m / 12 * (w * w + h * h) * 1.25 },
      { x: 0, y: 0, z: 0, w: 1 }, true);
    this.ctl = world.createVehicleController(this.body);
    for (let i = 0; i < 4; i++) { // 0 front left, 1 front right, 2 rear left, 3 rear right
      const x = i % 2 ? -BODY.track : BODY.track, z = i < 2 ? BODY.axle : -BODY.axle;
      this.ctl.addWheel({ x, y: -0.2, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, BODY.radius);
      this.ctl.setWheelSuspensionStiffness(i, 24);
      this.ctl.setWheelSuspensionCompression(i, 2.5);
      this.ctl.setWheelSuspensionRelaxation(i, 3.1);
      this.ctl.setWheelMaxSuspensionTravel(i, 0.2);
      this.ctl.setWheelMaxSuspensionForce(i, 30000);
      this.ctl.setWheelSideFrictionStiffness(i, 0.85);
    }
    this.input = { steer: 0, gas: 0, brake: 0, hand: 0 };
    this.reset();
  }

  reset(p = { x: 0, y: 0, z: 0 }, fx = 0, fz = 1, speed = 0) {
    const a = Math.atan2(fx, fz);
    this.body.setTranslation({ x: p.x, y: p.y + BODY.ride, z: p.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }, true);
    this.body.setLinvel({ x: fx * speed, y: 0, z: fz * speed }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(this, { steer: 0, steerVel: 0, speed, side: 0, slip: 0, gear: 1, rpm: 800, gas: 0, brake: 0, yawRate: 0, load: 0, shift: 0, accel: 0, pull: [0, 0] });
    this.spin = [0, 0, 0, 0];
  }

  axes() {
    const { x, y, z, w } = this.body.rotation();
    return {
      fwd: [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
      left: [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
      up: [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    };
  }

  // Rises to gripPeak at gripPeakAngle, then eases down: a slide loses grip
  // slowly enough that lifting off and steering into it brings the van back.
  grip(angle) {
    const k = this.k, a = Math.abs(angle);
    if (a < k.gripPeakAngle) return k.gripPeak * lerp(0.86, 1, Math.sin(a / k.gripPeakAngle * Math.PI / 2));
    return k.gripPeak * lerp(1, k.gripFalloff, smooth(k.gripPeakAngle, k.gripSlideAngle, a));
  }

  // Heave from an expansion joint under one axle (+1 front, -1 rear).
  // Fades out above uDreamFactor 0.5 and vanishes at 0.6 (uncanny smoothness).
  joint(axle, dream = 0) {
    const fade = 1 - smooth(0.5, 0.6, dream);
    if (fade <= 0.001) return 0;
    const k = this.k, t = this.body.translation(), { fwd } = this.axes();
    const dv = k.impactImpulse * k.impactScale * smooth(3, 24, Math.abs(this.speed)) * fade;
    const r = axle * BODY.axle;
    this.body.applyImpulseAtPoint({ x: 0, y: dv * k.mass * 0.5, z: 0 },
      { x: t.x + fwd[0] * r, y: t.y, z: t.z + fwd[2] * r }, true);
    return dv;
  }

  // Small pulse (0.25) when tyres cross cat's eyes at x = +/-1.8 m.
  stud(side, dream = 0) {
    const fade = 1 - smooth(0.5, 0.6, dream);
    if (fade <= 0.001) return 0;
    const k = this.k, t = this.body.translation(), { left } = this.axes();
    const dv = 0.25 * k.impactScale * smooth(3, 24, Math.abs(this.speed)) * fade;
    const r = -side * BODY.track;
    this.body.applyImpulseAtPoint({ x: 0, y: dv * k.mass * 0.4, z: 0 },
      { x: t.x + left[0] * r, y: t.y, z: t.z + left[2] * r }, true);
    return dv;
  }

  // One fixed step; the caller steps the world afterwards.
  update(dream = 0) {
    const k = this.k, I = this.input, c = this.ctl, v = this.body.linvel(), w = this.body.angvel();
    const { fwd, left } = this.axes();
    const before = this.speed;
    this.speed = v.x * fwd[0] + v.y * fwd[1] + v.z * fwd[2];
    this.side = v.x * left[0] + v.y * left[1] + v.z * left[2];
    this.yawRate = w.y;
    this.accel = (this.speed - before) / DT;
    const abs = Math.abs(this.speed);

    // Steering: a critically damped follower. It starts late, which is the
    // half beat of delay, and unwinds steerReturn times quicker.
    // In a slide the lock opens up and the front wheels trail into the
    // direction of travel like a real castor, so a slide can be caught.
    const drift = Math.atan2(this.side, Math.max(3, abs)) * smooth(4, 9, abs) * (this.speed > 0 ? 1 : 0);
    const loose = smooth(0.04, 0.16, Math.abs(drift));
    const lock = Math.min(k.steerMax, Math.atan(2 * BODY.axle * k.steerLatAccel / Math.max(1, abs * abs)) * 1.15 + Math.abs(drift) * 0.8);
    const want = clamp(I.steer * lock + drift * 0.75 * loose, -k.steerMax, k.steerMax);
    const back = Math.abs(want) < Math.abs(this.steer) || want * this.steer < 0;
    const om = 2.2 / (lerp(k.steerSmooth[0], k.steerSmooth[1], smooth(5, 28, abs)) / (back ? k.steerReturn : 1));
    this.steerVel += (om * om * (want - this.steer) - 2 * om * this.steerVel) * DT;
    this.steer += this.steerVel * DT;
    this.steerN = this.steer / k.steerMax;

    // Pedals. The brake pedal becomes reverse once the van has stopped.
    this.gas = damp(this.gas, I.gas, I.gas > this.gas ? 0.22 : 0.1, DT);
    this.brake = damp(this.brake, I.brake, 0.09, DT);
    let drive = this.gas * Math.min(k.driveForce, k.power / Math.max(4, abs)), brake = 0;
    if (this.speed < -0.5 && I.gas > 0.1) { brake = k.brakeForce * 0.6; drive = 0; }
    if (I.brake > 0.05) {
      if (this.speed > 0.6) { brake = this.brake * k.brakeForce; drive = 0; }
      else drive = -this.brake * k.driveForce * 0.55 * (1 - smooth(k.reverseSpeed * 0.7, k.reverseSpeed, -this.speed));
    } else if (I.gas < 0.05) brake = abs < 0.5 ? 900 : 260;  // parked / engine braking

    // Automatic box, only heard.
    const wheelRpm = (g) => 820 + abs * GEARS[g] * 9.6;
    this.shift = Math.max(0, this.shift - DT);
    if (!this.shift && this.speed > 1) {
      if (wheelRpm(this.gear) > lerp(2500, 4400, this.gas) && this.gear < 5) { this.gear++; this.shift = 0.45; }
      else if (this.gear > 1 && wheelRpm(this.gear - 1) < lerp(1900, 3300, this.gas)) { this.gear--; this.shift = 0.45; }
    }
    this.rpm = damp(this.rpm, Math.min(5200, wheelRpm(this.gear)) + this.gas * 260, 0.12, DT);
    this.load = damp(this.load, this.shift > 0.2 ? 0.1 : this.gas, 0.1, DT);

    const slipAt = (z) => Math.atan2(this.side + w.y * z, Math.max(3, abs));
    const front = slipAt(BODY.axle) - this.steer * Math.sign(this.speed || 1), rear = slipAt(-BODY.axle);
    this.slip = Math.max(Math.abs(front), Math.abs(rear)) * smooth(2, 6, abs);
    const floaty = smooth(0.6, 0.9, dream);
    for (let i = 0; i < 4; i++) {
      const f = i < 2, hand = f ? 0 : I.hand;
      c.setWheelSuspensionStiffness(i, lerp(24, 13, floaty));
      c.setWheelSuspensionCompression(i, lerp(2.5, 1.5, floaty));
      c.setWheelSuspensionRelaxation(i, lerp(3.1, 1.9, floaty));
      c.setWheelSteering(i, f ? this.steer : 0);
      c.setWheelEngineForce(i, f ? 0 : drive / 2);
      c.setWheelBrake(i, (brake * (f ? 0.32 : 0.18) + hand * 2600) * DT);
      c.setWheelFrictionSlip(i, this.grip(f ? front : rear) * (f ? 1 : k.gripRear) * (1 - 0.6 * hand));
    }
    // Weight transfer. The ray-cast wheels push almost at the centre of mass,
    // so the moment of the body above them is added here: nose down under
    // braking, tail down under power, outside down in a bend.
    const along = clamp(this.accel, -9, 9), across = clamp(w.y * this.speed, -9, 9);
    this.pull[0] = damp(this.pull[0], along, 0.09, DT);
    this.pull[1] = damp(this.pull[1], across, 0.12, DT);
    const arm = k.mass * 0.62 * k.weightTransfer * DT * (this.grounded() > 1 ? 1 : 0);
    const tp = -this.pull[0] * arm, tr = this.pull[1] * arm * 0.62;
    this.body.applyTorqueImpulse({ x: left[0] * tp + fwd[0] * tr, y: 0, z: left[2] * tp + fwd[2] * tr }, true);

    // Tyres scrubbing sideways resist the spin of the body.
    this.body.applyTorqueImpulse({ x: 0, y: -w.y * k.mass * 2.4 * loose * DT, z: 0 }, true);

    // Air and rolling drag.
    const drag = 2.0 * abs + 13 * G * 0.1;
    this.body.applyImpulse({ x: -v.x * drag * DT, y: 0, z: -v.z * drag * DT }, true);
    c.updateVehicle(DT, undefined, undefined, (col) => col.handle !== this.hull.handle && !col.isSensor());
    for (let i = 0; i < 4; i++) this.spin[i] += this.speed * DT / BODY.radius * (i > 1 && I.hand > 0.5 ? 0.1 : 1);
  }

  grounded() { let n = 0; for (let i = 0; i < 4; i++) n += this.ctl.wheelIsInContact(i) ? 1 : 0; return n; }
  drop(i) { return this.ctl.wheelSuspensionLength(i) ?? REST; }

  // Keep the van where it is relative to everything else when the world moves.
  shiftBy(x, y, z) {
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x + x, y: t.y + y, z: t.z + z }, true);
  }
}
