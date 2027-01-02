// The van you sit in. Procedural stand-in: everything hangs off one rig in
// body space (x = left, y from the road, z = forward). The outside comes from
// vanshell.js, which the ghost ahead and the frame in the building site share.
import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, step, cameraPosition, color, dot, float, length, max, min, mix, normalLocal, normalWorld, normalize, positionWorld, smoothstep, texture, uv, vec2, vec3,
} from 'three/tsl';
import { Mesher, block } from './geo.js';
import { canvasTexture } from './textures.js';
import { lamps, makePaint, skin as shellSkin } from './vanshell.js';
import { BODY } from './vehicle.js';
import { U } from './uniforms.js';

export const INSIDE = 1; // camera layer the road mirror never sees
const DRIVER_X = -0.4;   // right-hand drive

const GLASS = { a: [0.76, 1.0, 1.44], top: 1.9, back: 0.86 };

function gauges() {
  return canvasTexture(1024, 384, (g, w, h) => {
    g.fillStyle = '#050302'; g.fillRect(0, 0, w, h);
    const dial = (x, y, r, n, label, red = 99) => {
      const glow = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      glow.addColorStop(0, '#1c0a03'); glow.addColorStop(1, '#3d1405');
      g.fillStyle = glow; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.strokeStyle = '#ff7a30'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
      g.fillStyle = '#ffb37a'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i <= n * 2; i++) {
        const a = Math.PI * (0.75 + 1.5 * i / (n * 2)), c = Math.cos(a), s = Math.sin(a), big = i % 2 === 0;
        g.strokeStyle = i / 2 >= red ? '#ff2a12' : '#ffb37a'; g.lineWidth = big ? 6 : 3;
        g.beginPath(); g.moveTo(x + c * r * 0.93, y + s * r * 0.93); g.lineTo(x + c * r * (big ? 0.78 : 0.85), y + s * r * (big ? 0.78 : 0.85)); g.stroke();
        if (big && r > 90) { g.font = `600 ${r * 0.17}px "Noto Sans HK", sans-serif`; g.fillText(String(i / 2 * (label === 'km/h' ? 20 : 1)), x + c * r * 0.6, y + s * r * 0.6); }
      }
      g.font = `500 ${r * 0.14}px "Noto Sans HK", sans-serif`; g.fillText(label, x, y + r * 0.42);
    };
    dial(330, 190, 168, 8, 'km/h'); dial(694, 190, 168, 6, 'x1000', 5); dial(90, 250, 66, 2, ''); dial(934, 250, 66, 2, '', 2);
  });
}

function stack() {
  return canvasTexture(512, 384, (g, w, h) => {
    g.fillStyle = '#040303'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0c1418'; g.fillRect(56, 120, 400, 92);
    g.fillStyle = '#b9e4f2'; g.font = '600 52px "JetBrains Mono", monospace'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('FM --.-', 80, 168);
    g.fillStyle = '#ff8b45'; g.font = '600 34px "JetBrains Mono", monospace'; g.fillText('3:59', 372, 62);
    for (let i = 0; i < 6; i++) { g.fillStyle = i === 2 ? '#ff3a1c' : '#ff9a55'; g.fillRect(72 + i * 64, 240, 38, 9); g.fillRect(72 + i * 64, 262, 38, 5); }
    g.strokeStyle = '#ff3a1c'; g.lineWidth = 7; g.beginPath(); g.moveTo(112, 40); g.lineTo(140, 86); g.lineTo(84, 86); g.closePath(); g.stroke();
    g.strokeStyle = '#ff9a55'; g.lineWidth = 5;
    for (const x of [120, 256, 392]) { g.beginPath(); g.arc(x, 328, 34, 2.4, 7); g.stroke(); }
  });
}

export function makeVan(scene, noise, drops) {
  const rig = new THREE.Group(), shell = new THREE.Group(), cabin = new THREE.Group(), mesh = (g, m, parent) => { const o = new THREE.Mesh(g, m); parent.add(o); return o; };
  scene.add(rig); rig.add(shell, cabin);
  const paint = makePaint();
  const trim = new THREE.MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.6 });
  const pane = new THREE.MeshStandardNodeMaterial({ color: 0x020304, roughness: 0.08, metalness: 0.2, side: THREE.DoubleSide });
  const lit = (hex, k) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = color(hex).mul(k); return m; };

  // Outside, chase view only.
  const parts = shellSkin(), tail = new Mesher(), head = new Mesher();
  lamps(tail, head);
  const stock = [mesh(parts.body, paint, shell), mesh(parts.glass, pane, shell), mesh(parts.trim, trim, shell)];
  const tailGlow = new THREE.MeshBasicNodeMaterial({ color: 0xff1a08 });
  mesh(tail.build(), tailGlow, shell); mesh(head.build(), lit(0xffe6c0, 5), shell);
  const plate = mesh(new THREE.PlaneGeometry(0.5, 0.12), lit(0xe8c84a, 0.25), shell);
  plate.position.set(0, 0.7, -2.335); plate.rotation.y = Math.PI;
  const tyre = new THREE.CylinderGeometry(BODY.radius, BODY.radius, 0.2, 24).rotateZ(Math.PI / 2), hub = new THREE.CylinderGeometry(0.18, 0.18, 0.21, 8).rotateZ(Math.PI / 2);
  const wheels = [0, 1, 2, 3].map(() => { const g = new THREE.Group(), t = mesh(tyre, trim, g); mesh(hub, new THREE.MeshStandardNodeMaterial({ color: 0x77797c, roughness: 0.4, metalness: 0.6 }), t); shell.add(g); return { g, t }; });
  const driver = new THREE.Group();
  mesh(new THREE.CapsuleGeometry(0.19, 0.36, 4, 12), trim, driver).position.y = 1.02;
  mesh(new THREE.SphereGeometry(0.115, 16, 12), trim, driver).position.y = 1.46;
  driver.position.set(DRIVER_X, 0, 0.12); shell.add(driver);

  // Inside.
  // Lit only by what comes through the windscreen. The lamp lights cast no
  // shadow, so a normal lit material would glow as if the roof were missing.
  const inside = (tone, gloss = 0.3) => {
    const m = new THREE.MeshBasicNodeMaterial(), n = normalLocal, sky = n.y.mul(0.55).add(n.z.mul(0.65)).mul(0.5).add(0.5).clamp(0, 1).pow(2);
    const graze = float(1).sub(abs(dot(normalize(cameraPosition.sub(positionWorld)), normalWorld))).pow(4).mul(gloss);
    m.colorNode = vec3(tone).mul(texture(noise, uv().mul(0.9)).g.mul(0.35).add(0.75)).mul(U.cabin).mul(sky.mul(3.4).add(0.16)).add(U.cabin.mul(graze).mul(0.06));
    return m;
  };
  const skin = inside(attribute('color', 'vec3'));
  const box = new Mesher(), box2 = new Mesher(), D = [0.014, 0.0135, 0.013], D2 = [0.024, 0.022, 0.021], CL = [0.05, 0.046, 0.042];
  block(box, 0, 0.93, 1.17, 1.66, 0.14, 0.62, D); block(box, 0, 0.74, 0.98, 1.62, 0.3, 0.3, D2);
  block(box, DRIVER_X, 1.07, 0.93, 0.44, 0.014, 0.2, D);                        // cluster hood
  block(box, 0.42, 0.9, 0.82, 0.46, 0.015, 0.02, D); block(box, 0, 0.62, 0.55, 0.3, 0.5, 0.7, D2); // glovebox edge, engine hump
  const beam = (a, b, w, t, c) => { // square bar between two points
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), f = B.clone().sub(A), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 0, 1)).normalize(), u = new THREE.Vector3().crossVectors(r, f).normalize();
    r.crossVectors(f, u).normalize();
    box.box(A.add(B).multiplyScalar(0.5).toArray(), r.multiplyScalar(w / 2).toArray(), u.multiplyScalar(t / 2).toArray(), f.multiplyScalar(0.5).toArray(), c);
  };
  for (const s of [1, -1]) {
    beam([s * 0.83, 1.0, 1.5], [s * 0.77, 1.93, 0.84], 0.085, 0.09, D);        // A pillar
    block(box, s * 0.84, 0.82, 0.3, 0.08, 0.5, 2.0, D2); block(box, s * 0.825, 1.08, 0.3, 0.1, 0.04, 2.0, D);
    block(box, s * 0.82, 1.5, -0.32, 0.07, 0.9, 0.16, D); block(box, s * 0.81, 1.9, 0.25, 0.1, 0.09, 1.3, D);
    block(box, s * 0.99, 1.22, 1.2, 0.17, 0.25, 0.08, D);                      // door mirror
    beam([s * 0.84, 1.12, 1.2], [s * 0.95, 1.18, 1.2], 0.03, 0.03, D);
  }
  block(box, 0, 1.955, 0.1, 1.7, 0.05, 1.5, CL); block(box, 0, 1.91, 0.83, 1.56, 0.06, 0.1, D);
  block(box, 0, 1.76, 0.86, 0.27, 0.075, 0.03, D); block(box, 0, 1.84, 0.87, 0.02, 0.1, 0.02, D);
  for (const s of [-0.3, 0.3]) { block(box, s, 1.865, 0.76, 0.5, 0.02, 0.17, CL); }    // sun visors
  block(box, 0.42, 0.55, 0.1, 0.5, 0.14, 0.52, CL); block(box, 0.42, 0.95, -0.2, 0.48, 0.74, 0.12, CL); // empty passenger seat
  mesh(box.build(), skin, cabin);

  // Instruments: orange bulbs at night, one fluorescent tube by morning.
  const tubeLit = (rgb) => { const grey = max(max(rgb.r, rgb.g), rgb.b); return mix(rgb, vec3(0.72, 0.98, 0.9).mul(grey.pow(0.8)).mul(0.95).add(vec3(0.016, 0.024, 0.021)).mul(U.tubeOn), U.tube); };
  const dials = gauges();
  const face = (w, h, map, k) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = tubeLit(texture(map).rgb.mul(k)); const o = mesh(new THREE.PlaneGeometry(w, h), m, cabin); o.rotation.order = 'YXZ'; o.rotation.y = Math.PI; return o; };
  const cluster = face(0.38, 0.1425, dials, 0.95);
  cluster.position.set(DRIVER_X, 0.985, 0.815); cluster.rotation.x = -0.3;
  const radio = face(0.2, 0.15, stack(), 0.85);
  radio.position.set(-0.02, 0.94, 0.8); radio.rotation.x = -0.45;
  const hot = new THREE.MeshBasicNodeMaterial(); hot.colorNode = tubeLit(color(0xff5a24).mul(2.6));
  const needle = (x, y, l) => { const p = new THREE.Group(), n = mesh(new THREE.BoxGeometry(0.0032, l, 0.001), hot, p); n.position.y = l / 2 - 0.006; p.position.set(x, y, 0.003); cluster.add(p); return p; };
  const px = (v) => (v / 1024 - 0.5) * 0.38, py = (v) => (0.5 - v / 384) * 0.1425;
  const nSpeed = needle(px(330), py(190), 0.053), nRev = needle(px(694), py(190), 0.053);
  needle(px(90), py(250), 0.024).rotation.z = 0.9; needle(px(934), py(250), 0.024).rotation.z = 0.1;

  // The phone in its cradle. It has one number in it.
  let pen; const glassText = canvasTexture(256, 448, (g) => { pen = g; });
  const phone = face(0.07, 0.1225, glassText, 1.25); phone.position.set(0.2, 1.06, 0.72); phone.rotation.x = -0.3; phone.rotation.y = Math.PI - 0.22;
  block(box2, 0, 0, -0.008, 0.08, 0.134, 0.012, D); block(box2, 0, -0.06, -0.03, 0.026, 0.05, 0.05, D); mesh(box2.build(), skin, phone);
  const dial = (mode) => {
    const g = pen, w = 256, h = 448, on = mode === 'ring' || mode === 'talk';
    g.fillStyle = on ? '#0e2a25' : '#020303'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.fillStyle = on ? '#dffcf2' : '#2a3a38';
    g.font = '600 30px "JetBrains Mono", monospace'; g.fillText('3:59', w / 2, 52);
    if (on) { g.font = '700 66px "Noto Sans HK", sans-serif'; g.fillText('屋企', w / 2, 178); g.font = '500 26px "Noto Sans HK", sans-serif'; g.fillText(mode === 'ring' ? '來電' : '接聽', w / 2, 226); g.fillStyle = mode === 'ring' ? '#35d07f' : '#d8452f'; g.beginPath(); g.arc(w / 2, 346, 46, 0, 7); g.fill(); }
    glassText.needsUpdate = true;
  };
  dial('idle');

  const cloth = inside(vec3(0.02, 0.021, 0.026), 0.1), flesh = inside(vec3(0.16, 0.085, 0.055), 0.2), rimMat = inside(vec3(0.016), 0.8);
  const column = new THREE.Group();
  column.position.set(DRIVER_X, 0.96, 0.62); column.rotation.x = -0.62 ; cabin.add(column);
  const hoop = new THREE.Group(); column.add(hoop);
  mesh(new THREE.TorusGeometry(0.19, 0.0135, 10, 40), rimMat, hoop);
  const spokes = new Mesher(); for (const a of [0, Math.PI, -Math.PI / 2]) { const c = Math.cos(a), n = Math.sin(a); spokes.box([c * 0.1, n * 0.1, 0.01], [c * 0.085, n * 0.085, 0], [-n * 0.014, c * 0.014, 0], [0, 0, 0.007], [1, 1, 1]); }
  mesh(spokes.build(), rimMat, hoop);
  mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.03, 20).rotateX(Math.PI / 2), rimMat, hoop);
  const arms = [1, -1].map((s) => { // sleeves follow the rim a little way, then the hands slide
    const g = new THREE.Group(), sleeve = mesh(new THREE.CapsuleGeometry(0.043, 0.3, 4, 10), cloth, g), hand = mesh(new THREE.SphereGeometry(0.043, 12, 10), flesh, g);
    hand.scale.set(0.8, 1.15, 0.8); cabin.add(g);
    return { s, sleeve, hand, elbow: new THREE.Vector3(DRIVER_X + s * 0.3, 0.86, 0.2) };
  });

  // Paper boat on the mirror: you came here by sea.
  const charm = new THREE.Group(); charm.position.set(0, 1.725, 0.85); cabin.add(charm);
  const boat = new Mesher(), W = [0.3, 0.28, 0.24], b = (x, y, z) => [x, y, z];
  const keel = -0.135, rim = -0.1, L = 0.042, Q = 0.016;
  const tri = (p, q, r) => { boat.quad(p, q, r, r, W); boat.quad(q, p, r, r, W); };
  for (const s of [1, -1]) { tri(b(-L, rim, 0), b(L, rim, 0), b(0, keel, s * Q)); tri(b(-L, rim, 0), b(0, rim + 0.002, s * Q), b(L, rim, 0)); tri(b(-0.02, rim, s * 0.006), b(0.02, rim, s * 0.006), b(0, rim + 0.036, 0)); }
  const paper = inside(vec3(0.5, 0.47, 0.4), 0); paper.side = THREE.DoubleSide;
  mesh(boat.build(), paper, charm);
  mesh(new THREE.BoxGeometry(0.0016, 0.07, 0.0016), trim, charm).position.y = -0.033;

  // Windscreen: grime outside the arcs, rain that the blades clear.
  const up = new THREE.Vector3(0, GLASS.top - GLASS.a[1], GLASS.back - GLASS.a[2]), GH = up.length(), GW = 1.52;
  const wm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const g = uv().mul(vec2(GW, GH)), pivots = [0.98, 0.34], R1 = 0.58;
  let inArc = float(0), rings = float(0), swept = float(0);
  for (const x of pivots) {
    const v = g.sub(vec2(x, -0.03)), r = length(v), ang = atan(v.y, v.x);
    const hit = smoothstep(R1, R1 - 0.012, r).mul(smoothstep(0.13, 0.15, r)).mul(smoothstep(0.2, 0.25, ang)).mul(smoothstep(2.9, 2.84, ang));
    rings = max(rings, hit.mul(texture(noise, vec2(r.mul(1.9), ang.mul(0.016).add(x))).g.pow(3)));
    inArc = max(inArc, hit); swept = max(swept, hit.mul(smoothstep(-0.02, 0.03, ang.sub(U.blade))));
  }
  const fresh = smoothstep(0.05, 2.1, U.wipe), rain = texture(drops, g.mul(1.15).add(vec2(0, U.time.mul(0.0035)))).b.mul(mix(float(1), fresh, inArc)), mist = texture(drops, g.mul(2.7)).b.mul(mix(float(0.8), fresh.mul(0.6), inArc));
  const grime = texture(noise, g.mul(1.4)).g.mul(0.55).add(0.2).mul(float(1).sub(inArc)).mul(smoothstep(0.62, 0.05, g.y).mul(0.4).add(0.35));
  const film = rings.mul(0.34).add(grime.mul(0.4));
  const dirt = min(film.mul(0.34).add(rain.mul(0.34)).add(mist.mul(0.1)), 0.8), lightOnIt = U.cabin.mul(film.mul(0.9).add(rain).add(mist.mul(0.45))).add(U.sky.mul(0.6)).mul(0.5);
  // Night that has dried onto the glass. Streaky where the rubber has been.
  const streak = texture(noise, vec2(g.x.mul(0.6), g.y.mul(5))).g, night = mix(U.film.z.mul(grime.add(0.75).min(1)), mix(U.film.x, U.film.y, swept.mul(smoothstep(0.02, 0.3, streak.add(0.18)))), inArc);
  // The instruments float in the lower glass, back to front.
  const at = vec2(g.x.sub(0.86).div(0.5), float(0.3).sub(g.y).div(0.2)), inside2 = step(0, at.x).mul(step(at.x, 1)).mul(step(0, at.y)).mul(step(at.y, 1));
  const ghost = tubeLit(texture(dials, vec2(float(1).sub(at.x), float(1).sub(at.y))).rgb).mul(inside2).mul(0.2);
  const tubes = smoothstep(0.011, 0.002, abs(g.y.sub(g.x.mul(0.06)).sub(0.43))).add(smoothstep(0.008, 0.001, abs(g.y.sub(g.x.mul(0.05)).sub(0.5))).mul(0.5)).mul(smoothstep(0.1, 0.16, g.x)).mul(smoothstep(0.86, 0.8, g.x)).mul(U.tube).mul(U.tubeOn).mul(0.34);
  const shine = ghost.add(vec3(0.72, 1, 0.9).mul(tubes)), veil = night.mul(0.95), cover = veil.add(dirt).sub(veil.mul(dirt));
  const a2 = max(cover, 0.001);
  wm.colorNode = mix(lightOnIt, vec3(0.012, 0.014, 0.03).add(lightOnIt.mul(0.1)), veil.div(a2).clamp(0, 1)).add(shine.div(max(a2, 0.25)));
  wm.opacityNode = max(cover, max(max(shine.r, shine.g), shine.b).min(1).mul(0.25)).min(0.97);
  const pg = new THREE.PlaneGeometry(GW, GH).translate(0, GH / 2, 0);
  const screen = mesh(pg, wm, cabin), tilt = Math.atan2(up.z, up.y);
  screen.position.set(0, GLASS.a[1], GLASS.a[2]); screen.rotation.set(tilt, Math.PI, 0, 'XYZ');
  screen.rotation.set(0, Math.PI, 0); screen.rotation.order = 'YXZ'; screen.rotation.x = -tilt; screen.renderOrder = 5;
  const blades = pivots.map((x) => {
    const arm = new THREE.Group(); arm.position.set(x - GW / 2, -0.03, -0.018); screen.add(arm);
    const rod = mesh(new THREE.BoxGeometry(0.36, 0.011, 0.008), trim, arm); rod.position.x = 0.18;
    const bl = mesh(new THREE.BoxGeometry(0.45, 0.014, 0.013), trim, arm); bl.position.x = 0.36;
    return arm;
  });
  cabin.traverse((o) => o.layers.set(INSIDE));

  // Dipped beam, aimed left and low. One wide light carries both lamps.
  const beamL = new THREE.SpotLight(0xffd9a6, 620, 170, 0.5, 0.85, 1.0), aim = new THREE.Object3D();
  beamL.position.set(0, 0.82, 1.9); aim.position.set(0.9, -0.1, 30); rig.add(beamL, aim); beamL.target = aim;
  const fill = new THREE.SpotLight(0xffd9a6, 42, 45, 1.0, 1, 1.2), aim2 = new THREE.Object3D();
  fill.position.copy(beamL.position); aim2.position.set(0.4, -0.3, 12); rig.add(fill, aim2); fill.target = aim2;

  const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), swing = { x: 0, z: 0, vx: 0, vz: 0 };
  const WIPE = 2.6, SWEEP = 1.15, LAP = Math.PI * 1.5;
  return {
    rig, shell, cabin, beam: beamL, beamPower: beamL.intensity, fill, fillPower: fill.intensity,
    wiperStart: false, dial,
    wiperHit: 0, // +1 / -1 on the frame a blade turns round
    // A modelled skin over the same hard points; lamps and turning wheels stay.
    dress(skin) { if (!skin) return; shell.add(skin); for (const o of [...stock, plate, driver]) o.visible = false; },
    view(bodycam) { shell.visible = !bodycam; cabin.visible = bodycam; },
    update(v, dt, time, flow, hurry) {
      const turn = v.steer * 6.5;
      hoop.rotation.z = -turn;
      // Dream speed is off the dial, so the needle goes round again.
      nSpeed.rotation.z = Math.PI * 0.75 - Math.abs(flow) * 3.6 / 160 * LAP + (flow > 45 ? Math.sin(time * 41) * 0.03 : 0);
      nRev.rotation.z = Math.PI * 0.75 - Math.min(6000, v.rpm) / 6000 * Math.PI * 1.5;
      tailGlow.color.setHex(0xff1a08).multiplyScalar(v.brake > 0.1 ? 5 : 1.1);
      for (let i = 0; i < 4; i++) {
        wheels[i].g.position.set(i % 2 ? -BODY.track - 0.03 : BODY.track + 0.03, BODY.ride - 0.2 - v.drop(i), i < 2 ? BODY.axle : -BODY.axle);
        wheels[i].g.rotation.y = i < 2 ? v.steer : 0; wheels[i].t.rotation.x = v.spin[i];
      }
      for (const a of arms) {
        const grip = (a.s > 0 ? 0.35 : Math.PI - 0.35), ang = grip + Math.max(-0.9, Math.min(0.9, turn)) ;
        t1.set(Math.cos(ang) * 0.19, Math.sin(ang) * 0.19, -0.012).applyEuler(column.rotation).add(column.position);
        a.hand.position.copy(t1);
        t2.copy(t1).sub(a.elbow); a.sleeve.position.copy(a.elbow).addScaledVector(t2, 0.44); a.sleeve.quaternion.setFromUnitVectors(Y, t2.normalize());
      }
      // Pendulum pushed by the same accelerations the driver feels.
      const ax = -v.yawRate * v.speed, az = -v.accel;
      for (let left = dt; left > 1e-6; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        swing.vx += (Math.max(-6, Math.min(6, az)) * 2.2 - swing.x * 70 - swing.vx * 1.5) * h; swing.x += swing.vx * h;
        swing.vz += (-Math.max(-6, Math.min(6, ax)) * 2.2 - swing.z * 70 - swing.vz * 1.5) * h; swing.z += swing.vz * h;
      }
      charm.rotation.set(-swing.x, 0.5 + swing.z, swing.z);

      // Faster once there is morning to uncover.
      this.wt = (this.wt ?? 0) + dt; if (this.wt >= (hurry ? 1.5 : WIPE)) this.wt = 0;
      const ph = this.wt, s = ph < SWEEP ? 0.5 - 0.5 * Math.cos(ph / SWEEP * Math.PI * 2) : 0, prev = this.ph ?? 0;
      this.wiperHit = prev < SWEEP / 2 && ph >= SWEEP / 2 ? 1 : prev < SWEEP && ph >= SWEEP ? -1 : 0;
      this.wiperStart = prev > ph; this.ph = ph;
      U.wipe.value = ph < SWEEP * 0.75 ? 0.5 + ph * 0.2 : ph - SWEEP * 0.75;
      U.blade.value = Math.PI - 0.16 - s * 2.66;
      for (const arm of blades) arm.rotation.z = U.blade.value;
    },
  };
}
