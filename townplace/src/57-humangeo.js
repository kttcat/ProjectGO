// 57-humangeo: human-geography settlement set (2026-12-18 humangeo
// prototype integrated), gated as mid-game unlocks per uyu's
// 前中期 ruling — nothing is given at the opening, and no gate
// blocks main progress (purely visual, econ untouched):
//  stage 1 (houses>=2 or growthStage>=1): seawall arc on the south
//    shore with landing steps, five stilt houses over the water
//    (stone footings, decks, warm windows), boats/crates/net racks.
//  stage 2 (roadLevel>=1 or earthworks built): six contour terraces
//    on the SW slope (alternating paddy water / green), stone trail
//    from the seawall up to the village, lamp posts.
//  stage 3 (shrine built or monument>=50): village Tin Hau temple
//    on NE high ground — design decision: HK form (grey hard-gable
//    tile roof, ridge ornaments, red walls/pillars, stone platform)
//    instead of the prototype's Japanese shrine form; reversible.
//    Volumetric light beam fades in at golden hour only.
// ?humangeo=0..3 pins the stage for measurement; ?nohumangeo=1
// rollback. Calls: 0 at opening, +1 per stage, +1 beam = 4 late.
import * as THREE from 'three';
import { mergeColored, vcMat, M4, limb, clamp01 } from './51-geo.js';

export function createHumangeo({ paper, heightAt, seedMgr, seaY, stagePin = null }) {
  const group = new THREE.Group();
  group.name = 'humangeo';
  const rand = seedMgr.stream('humangeo');
  const stats = {};
  const stageMeshes = [];

  // --- stage 1: seawall + stilt houses + props ---
  {
    const parts = [];
    // Seawall: arc of stone blocks following the south shore.
    for (let i = 0; i < 30; i++) {
      const th = 0.32 + (i / 29) * 0.95; // SE -> S arc
      const r = 19.6;
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      const landing = i === 8 || i === 21;
      parts.push([new THREE.BoxGeometry(1.35, landing ? 0.5 : 1.05, 0.8),
        i % 3 ? 0x8a8d84 : 0x74786f,
        M4(x, seaY + (landing ? 0.42 : 0.72), z, 0, -th + Math.PI / 2, 0)]);
      parts.push([new THREE.BoxGeometry(1.45, 0.18, 0.95), 0xa8a79b,
        M4(x, seaY + (landing ? 0.72 : 1.32), z, 0, -th + Math.PI / 2, 0)]);
      if (landing) for (let s = 0; s < 3; s++) {
        const rr = r + 0.7 + s * 0.55;
        parts.push([new THREE.BoxGeometry(1.1, 0.22, 0.55), 0x979b90,
          M4(Math.cos(th) * rr, seaY + 0.55 - s * 0.3, Math.sin(th) * rr, 0, -th + Math.PI / 2, 0)]);
      }
    }
    // Stilt houses over the water inside the seawall arc.
    const houseAt = (th, r, s) => {
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      const ry = -th + Math.PI / 2;
      const cos = Math.cos(ry), sin = Math.sin(ry);
      const L = (lx, ly, lz) => new THREE.Vector3(x + (lx * cos + lz * sin) * s, ly * s, z + (-lx * sin + lz * cos) * s);
      for (const [lx, lz] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]]) {
        const foot = L(lx, seaY - 0.5, lz), top = L(lx, seaY + 1.55, lz);
        parts.push(limb(foot, top, 0.09 * s, 0.08 * s, 0x6b5a48, 5));
        const fp = L(lx, seaY + 0.05, lz);
        parts.push([new THREE.DodecahedronGeometry(0.3 * s, 0), 0x83877e, M4(fp.x, fp.y, fp.z, 0, rand() * 3, 0, 1, 0.6, 1)]);
      }
      const deck = L(0, seaY + 1.62, 0);
      parts.push([new THREE.BoxGeometry(2.3 * s, 0.14 * s, 1.9 * s), 0xa9825e, M4(deck.x, deck.y, deck.z, 0, ry, 0)]);
      const body = L(0, seaY + 2.35, -0.1);
      parts.push([new THREE.BoxGeometry(1.8 * s, 1.35 * s, 1.45 * s), 0xf7ead1, M4(body.x, body.y, body.z, 0, ry, 0)]);
      const roof = L(0, seaY + 3.35, -0.1);
      parts.push([new THREE.ConeGeometry(1.55 * s, 0.85 * s, 4), 0xc96f4a, M4(roof.x, roof.y, roof.z, 0, ry + Math.PI / 4, 0, 1, 1, 0.82)]);
      const win = L(0.45, seaY + 2.4, 0.66);
      parts.push([new THREE.BoxGeometry(0.42 * s, 0.5 * s, 0.06), 0xffd98a, M4(win.x, win.y, win.z, 0, ry, 0)]);
      const win2 = L(-0.45, seaY + 2.4, 0.66);
      parts.push([new THREE.BoxGeometry(0.42 * s, 0.5 * s, 0.06), 0xffd98a, M4(win2.x, win2.y, win2.z, 0, ry, 0)]);
    };
    [0.42, 0.62, 0.82, 1.02, 1.18].forEach((th, i) => houseAt(th, 21.3, 0.92 + (i % 3) * 0.12));
    // Boats: tapered hull + mast + sail, moored off the seawall.
    for (let i = 0; i < 4; i++) {
      const th = 0.5 + i * 0.22, r = 23.2 + (i % 2) * 1.1;
      const x = Math.cos(th) * r, z = Math.sin(th) * r, ry = rand() * Math.PI * 2;
      parts.push([new THREE.CylinderGeometry(0.32, 0.55, 2.4, 5), i % 2 ? 0x8a6a4a : 0x6d7a8a,
        M4(x, seaY + 0.22, z, Math.PI / 2, ry, 0, 1, 1, 0.55)]);
      parts.push(limb(new THREE.Vector3(x, seaY + 0.3, z), new THREE.Vector3(x, seaY + 2.3, z), 0.05, 0.04, 0x6b5a48, 4));
      parts.push([new THREE.ConeGeometry(0.75, 1.7, 2), 0xf7ead1,
        M4(x + Math.cos(ry) * 0.4, seaY + 1.35, z + Math.sin(ry) * 0.4, 0, ry, 0.12, 0.14, 1, 1)]);
    }
    // Crates, barrels, net racks on the seawall walk.
    for (let i = 0; i < 16; i++) {
      const th = 0.4 + rand() * 0.8, r = 19.0;
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      if (i % 3 === 2) {
        parts.push(limb(new THREE.Vector3(x - 0.7, seaY + 1.35, z), new THREE.Vector3(x - 0.7, seaY + 2.5, z), 0.05, 0.05, 0x6b5a48, 4));
        parts.push(limb(new THREE.Vector3(x + 0.7, seaY + 1.35, z), new THREE.Vector3(x + 0.7, seaY + 2.5, z), 0.05, 0.05, 0x6b5a48, 4));
        parts.push([new THREE.BoxGeometry(1.5, 0.95, 0.04), 0xb8a888, M4(x, seaY + 1.95, z, 0, -th + Math.PI / 2, 0)]);
      } else if (i % 2) {
        parts.push([new THREE.CylinderGeometry(0.3, 0.34, 0.62, 7), 0xa9825e, M4(x, seaY + 1.66, z)]);
      } else {
        parts.push([new THREE.BoxGeometry(0.58, 0.58, 0.58), 0xc9a17a, M4(x, seaY + 1.64, z, 0, rand() * 3, 0)]);
      }
    }
    const m = new THREE.Mesh(mergeColored(parts), vcMat(paper));
    m.name = 'humangeo-stage1';
    m.frustumCulled = false;
    group.add(m);
    stageMeshes.push(m);
  }

  // --- stage 2: terraces + stone trail + lamps ---
  {
    const parts = [];
    // Six contour terraces on the SW slope, alternating paddy/green.
    for (let tier = 0; tier < 6; tier++) {
      const r = 13.2 + tier * 0.95;
      for (let i = 0; i < 9; i++) {
        const th = 2.35 + (i / 8) * 0.75; // SW sector
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        const y = heightAt(x, z);
        if (y < seaY + 0.4) continue;
        parts.push([new THREE.BoxGeometry(1.9, 0.34, 1.0), 0x8a7a5c,
          M4(x, y + 0.1, z, 0, -th + Math.PI / 2, 0)]);
        parts.push([new THREE.BoxGeometry(1.78, 0.1, 0.88),
          tier % 2 ? 0x8fe0d6 : 0x6fbf5a,
          M4(x, y + 0.3, z, 0, -th + Math.PI / 2, 0)]);
      }
    }
    // Stone trail: seawall -> village east edge, lamp posts.
    const trail = [[8.5, 16.8], [7.2, 13.5], [6.0, 10.8], [5.0, 8.6], [4.6, 6.2]];
    let lamps = 0;
    for (let i = 0; i + 1 < trail.length; i++) {
      const [ax, az] = trail[i], [bx, bz] = trail[i + 1];
      const n = Math.round(Math.hypot(bx - ax, bz - az) / 0.8);
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const x = ax + (bx - ax) * t + (rand() - 0.5) * 0.2;
        const z = az + (bz - az) * t + (rand() - 0.5) * 0.2;
        const y = heightAt(x, z);
        if (y < seaY + 0.3) continue;
        parts.push([new THREE.CylinderGeometry(0.34, 0.4, 0.09, 7), k % 2 ? 0xd8c9a3 : 0xcbb98f,
          M4(x, y + 0.055, z, 0, rand() * 3, 0)]);
        if (k % 5 === 2) {
          parts.push(limb(new THREE.Vector3(x + 0.75, y, z), new THREE.Vector3(x + 0.75, y + 1.7, z), 0.06, 0.05, 0x4a4238, 5));
          parts.push([new THREE.BoxGeometry(0.34, 0.42, 0.34), 0xffd98a, M4(x + 0.75, y + 1.9, z)]);
          parts.push([new THREE.ConeGeometry(0.34, 0.26, 4), 0x5d4a38, M4(x + 0.75, y + 2.24, z, 0, Math.PI / 4, 0)]);
          lamps++;
        }
      }
    }
    const m = new THREE.Mesh(mergeColored(parts), vcMat(paper));
    m.name = 'humangeo-stage2';
    m.frustumCulled = false;
    group.add(m);
    stageMeshes.push(m);
    stats.trailLamps = lamps;
  }

  // --- stage 3: Tin Hau temple on NE high ground + light beam ---
  const TEMPLE = { x: 12.2, z: -9.8 };
  let beamMat = null;
  {
    const parts = [];
    const baseY = heightAt(TEMPLE.x, TEMPLE.z);
    const ry = -0.65; // face the bay / village axis
    const cos = Math.cos(ry), sin = Math.sin(ry);
    // 1.35x so the roof clears the habitat canopy (first shot: the
    // temple drowned in outer-ring trees at authored size).
    const TS = 1.35;
    const L = (lx, ly, lz) => new THREE.Vector3(
      TEMPLE.x + (lx * cos + lz * sin) * TS, baseY + ly * TS, TEMPLE.z + (-lx * sin + lz * cos) * TS);
    const box = (lx, ly, lz, sx, sy, sz, color, rx = 0, rz = 0) => {
      const p = L(lx, ly, lz);
      parts.push([new THREE.BoxGeometry(sx * TS, sy * TS, sz * TS), color, M4(p.x, p.y, p.z, rx, ry, rz)]);
    };
    box(0, 0.25, 0, 4.6, 0.5, 3.8, 0x979b90);            // stone platform
    box(0, 0.58, 0, 4.0, 0.18, 3.2, 0xa8a79b);
    box(0, 1.55, -0.35, 3.0, 1.8, 2.1, 0xb84a3a);       // red walls
    box(0, 1.45, 0.72, 1.1, 1.5, 0.1, 0x3a2e28);        // doorway
    for (const sx of [-1.35, 1.35]) {                     // front pillars
      const p = L(sx, 1.55, 0.85);
      parts.push(limb(new THREE.Vector3(p.x, baseY + 0.65 * TS, p.z), new THREE.Vector3(p.x, baseY + 2.55 * TS, p.z), 0.14 * TS, 0.14 * TS, 0xc0392b, 6));
    }
    // Hard gable tile roof: two slabs + ridge + ridge ornaments.
    box(-0.95, 2.95, -0.35, 2.15, 0.16, 2.9, 0x5d6a72, 0, 0.52);
    box(0.95, 2.95, -0.35, 2.15, 0.16, 2.9, 0x66747c, 0, -0.52);
    box(0, 3.5, -0.35, 0.34, 0.3, 3.0, 0x4a565e);
    for (const lz of [-1.75, 1.05]) {
      const p = L(0, 3.85, lz);
      parts.push([new THREE.ConeGeometry(0.24 * TS, 0.62 * TS, 5), 0xd9a441, M4(p.x, p.y, p.z, lz < 0 ? -0.5 : 0.5, ry, 0)]);
    }
    for (let s = 0; s < 4; s++) box(0, 0.42 - s * 0.13, 1.95 + s * 0.42, 1.5, 0.16, 0.45, 0xa8a79b); // steps
    for (const sx of [-2.1, 2.1]) {                       // stone lanterns
      const p = L(sx, 0, 1.7);
      const gy = heightAt(p.x, p.z);
      parts.push(limb(new THREE.Vector3(p.x, gy, p.z), new THREE.Vector3(p.x, gy + 1.05, p.z), 0.11, 0.09, 0x979b90, 5));
      parts.push([new THREE.BoxGeometry(0.42, 0.4, 0.42), 0xffd98a, M4(p.x, gy + 1.28, p.z, 0, ry, 0)]);
      parts.push([new THREE.ConeGeometry(0.42, 0.3, 4), 0x83877e, M4(p.x, gy + 1.62, p.z, 0, ry + Math.PI / 4, 0)]);
    }
    const m = new THREE.Mesh(mergeColored(parts), vcMat(paper));
    m.name = 'humangeo-stage3';
    m.frustumCulled = false;
    group.add(m);
    stageMeshes.push(m);
    stats.templeBaseY = +baseY.toFixed(2);

    // Volumetric beam: additive cone, rim+vertical fade, golden only.
    beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uBeam: { value: 0 } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * normal;
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uBeam;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          float rim = abs(dot(normalize(vN), normalize(vV)));
          float a = pow(rim, 1.6) * smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.62), a * 0.34 * uBeam);
        }`,
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 13, 18, 1, true), beamMat);
    beam.name = 'humangeo-beam';
    beam.position.set(TEMPLE.x - 2.2, baseY + 8.2, TEMPLE.z - 1.2);
    beam.rotation.z = 0.32;
    beam.renderOrder = 5;
    beam.frustumCulled = false;
    group.add(beam);
    stageMeshes.push(beam); // index 3, gated with stage 3
  }

  const stageOf = (econ) => {
    if (stagePin !== null) return stagePin;
    let s = 0;
    if ((econ.houses ?? 1) >= 2 || (econ.growthStage ?? 0) >= 1) s = 1;
    if ((econ.roadLevel ?? 0) >= 1 || (econ.built && econ.built.earth)) s = Math.max(s, 2);
    if ((econ.built && econ.built.shrine) || (econ.monument ?? 0) >= 50) s = 3;
    return s;
  };
  let curStage = -1;
  return {
    group, stats,
    get stage() { return curStage; },
    update(econ, golden, night) {
      const s = stageOf(econ);
      if (s !== curStage) {
        curStage = s;
        stageMeshes[0].visible = s >= 1;
        stageMeshes[1].visible = s >= 2;
        stageMeshes[2].visible = s >= 3;
        stageMeshes[3].visible = s >= 3;
      }
      if (beamMat) beamMat.uniforms.uBeam.value =
        s >= 3 ? clamp01(golden * 1.2) * (1 - night) : 0;
    },
  };
}
