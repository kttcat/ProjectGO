// 63-valley (renamed from 55-valley 2026-12-18, 55 collided with 55-save): valley mist + stepped stream + leading lines
// (2026-12-18 valleymist + leading prototypes integrated).
//  - Local valley mist: soft noise-drifted bands over the lake/west
//    valley and east valley only (full-field height fog stays
//    rejected — it greyed the whole island). Alpha capped 0.30,
//    driven by the golden-hour factor (dawn/dusk), ?mist=1 pins it.
//  - Stepped stream down the east slope with a meandering stone
//    path, boulders and sheltered deep-green valley woods (corridor
//    kept clear of the stream and path).
//  - Leading line: meandering stepping-stone axis south shore ->
//    bridge -> village -> monument -> north shore, with three
//    frame-tree pairs at three depths (forced-perspective funnel).
//    Purely visual; villager dispatch paths unchanged.
// Rollbacks: ?nomist=1 ?novalley=1 ?noleading=1. Calls: mist 1 +
// stream water 1 + merged static 1 = 3.
import * as THREE from 'three';
import { mergeColored, mergeGeos, ribbonGeo, vcMat, M4, limb, smooth01, clamp01 } from './51-geo.js';

export function createValley({ paper, heightAt, seedMgr, seaY, flags, timeUniform, planetUniform, mistPin = null }) {
  const group = new THREE.Group();
  group.name = 'valley';
  const rand = seedMgr.stream('valley');
  const stats = {};
  const staticParts = [];
  const waterGeos = [];

  if (flags.valley) {
    // Stepped stream: east slope to SE shore, monotonic tiers.
    const A = [11.8, -2.5], B = [17.8, 5.0];
    const pts = [];
    let prevY = Infinity;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = A[0] + (B[0] - A[0]) * t + Math.sin(t * 6.0) * 0.55;
      const z = A[1] + (B[1] - A[1]) * t + Math.cos(t * 5.0) * 0.45;
      let y = Math.max(heightAt(x, z), seaY + 0.05);
      y = Math.min(y, prevY - 0.015);
      prevY = y;
      pts.push({ x, y: y + 0.07, z, w: 0.5 + t * 0.55 });
    }
    const lag = new THREE.Color(0x2bb8b0), pale = new THREE.Color(0xbfeee8);
    waterGeos.push(ribbonGeo(pts, (t) => lag.clone().lerp(pale, Math.pow(Math.abs(Math.sin(t * Math.PI * 7)), 3) * 0.6)));
    // Stone path alongside (west bank), boulders flanking.
    pts.forEach((p, i) => {
      if (i % 1 === 0) {
        const px = p.x - 0.95, pz = p.z + 0.25;
        staticParts.push([new THREE.CylinderGeometry(0.34, 0.4, 0.09, 7), i % 2 ? 0xd8c9a3 : 0xcbb98f,
          M4(px, heightAt(px, pz) + 0.05, pz, 0, rand() * 3, 0)]);
      }
      if (i % 2 === 0) {
        const bx = p.x + 0.8 + rand() * 0.5, bz = p.z + (rand() - 0.5) * 0.9;
        const s = 0.3 + rand() * 0.45;
        staticParts.push([new THREE.DodecahedronGeometry(s, 0), i % 4 ? 0x8a8d84 : 0x6d7a52,
          M4(bx, heightAt(bx, bz) + s * 0.35, bz, rand() * 3, rand() * 3, 0, 1, 0.75, 1)]);
      }
    });
    // Sheltered valley woods: deep-green high canopy, east valley,
    // clear of expansion cluster (x<11.4), stream corridor and river.
    let woods = 0, guard = 0;
    while (woods < 34 && guard++ < 3000) {
      const x = 11.6 + rand() * 5.6, z = -6.5 + rand() * 12.5;
      const y = heightAt(x, z);
      if (y < 0.05 || y > 2.6) continue;
      if (Math.abs(z - 7.2) < 1.6) continue;
      let nearStream = false;
      for (const p of pts) if (Math.hypot(p.x - x, p.z - z) < 1.7) { nearStream = true; break; }
      if (nearStream) continue;
      const s = 0.85 + rand() * 0.5;
      staticParts.push(limb(new THREE.Vector3(x, y, z), new THREE.Vector3(x + 0.15 * s, y + 1.7 * s, z), 0.11 * s, 0.08 * s, 0x5d4a38, 5));
      staticParts.push([new THREE.IcosahedronGeometry(1.05 * s, 0), woods % 3 ? 0x1f5c3a : 0x27704a,
        M4(x + 0.15 * s, y + 2.35 * s, z, 0, rand() * 3, 0, 1, 0.9, 1)]);
      staticParts.push([new THREE.IcosahedronGeometry(0.72 * s, 0), 0x2e7d46,
        M4(x + 0.7 * s, y + 1.95 * s, z + 0.3 * s, 0, rand() * 3, 0, 1, 0.85, 1)]);
      woods++;
    }
    stats.valleyWoods = woods;
  }

  if (flags.leading) {
    // Central axis stepping stones (meandered, gap at the bridge).
    const axis = [[0.9, 16.8], [0.2, 13.5], [0.5, 10.8], [0, 8.6], [0, 5.8], [-0.5, 2.8], [0, -0.6], [0, -2.5], [0.6, -6], [0.1, -9.5], [0.5, -12.8], [0, -15.8]];
    let stones = 0;
    for (let i = 0; i + 1 < axis.length; i++) {
      const [ax, az] = axis[i], [bx, bz] = axis[i + 1];
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.85));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const x = ax + (bx - ax) * t + (rand() - 0.5) * 0.22;
        const z = az + (bz - az) * t + (rand() - 0.5) * 0.22;
        if (z > 6.1 && z < 8.4) continue; // river/bridge gap
        const y = heightAt(x, z);
        if (y < seaY + 0.3) continue;
        staticParts.push([new THREE.CylinderGeometry(0.36, 0.42, 0.09, 7), stones % 2 ? 0xe6d29a : 0xd8c9a3,
          M4(x, y + 0.055, z, 0, rand() * 3, 0)]);
        stones++;
      }
    }
    // Frame-tree pairs at three depths.
    const pairs = [[12.5, 2.5], [2.8, 2.7], [-5.5, 2.5]];
    for (const [z, off] of pairs) for (const sx of [-1, 1]) {
      const x = sx * off + (rand() - 0.5) * 0.3, zz = z + (rand() - 0.5) * 0.4;
      const y = heightAt(x, zz);
      const s = 1.05 + rand() * 0.25;
      staticParts.push(limb(new THREE.Vector3(x, y, zz), new THREE.Vector3(x, y + 1.9 * s, zz), 0.13 * s, 0.09 * s, 0x5d4a38, 5));
      staticParts.push([new THREE.IcosahedronGeometry(1.15 * s, 0), 0x1f5c3a,
        M4(x, y + 2.7 * s, zz, 0, rand() * 3, 0, 1, 0.95, 1)]);
      staticParts.push([new THREE.IcosahedronGeometry(0.8 * s, 0), 0x27704a,
        M4(x + sx * 0.55 * s, y + 2.2 * s, zz + 0.3, 0, rand() * 3, 0, 1, 0.85, 1)]);
    }
    stats.axisStones = stones;
  }

  if (staticParts.length) {
    const m = new THREE.Mesh(mergeColored(staticParts), vcMat(paper));
    m.name = 'valley-static';
    m.frustumCulled = false;
    group.add(m);
    stats.staticTris = m.geometry.attributes.position.count / 3;
  }
  if (waterGeos.length) {
    const m = new THREE.Mesh(mergeGeos(waterGeos), vcMat(paper, { double: true }));
    m.name = 'valley-stream';
    m.frustumCulled = false;
    group.add(m);
  }

  // Local valley mist: merged soft bands, one shader, alpha <= 0.30.
  let mistMat = null;
  if (flags.mist) {
    const geos = [];
    const band = (x, y, z, rx, rz, ry = 0) => {
      const g = new THREE.CircleGeometry(1, 24);
      g.rotateX(-Math.PI / 2);
      g.scale(rx, 1, rz);
      g.rotateY(ry);
      g.translate(x, y, z);
      geos.push(g.index ? g.toNonIndexed() : g);
    };
    band(-10.5, 1.5, -8.5, 7.5, 4.5, 0.5);   // lake / west valley
    band(-11.5, 2.5, -7, 6, 3.6, 0.5);
    band(14.2, 1.9, 0.5, 4.6, 6.5, -0.4);    // east valley
    band(14.8, 2.9, 1.5, 3.8, 5.2, -0.4);
    band(0, 1.7, -13.5, 6.5, 3.2, 0);        // north bay mouth low band
    const merged = (() => {
      let total = 0;
      for (const g of geos) total += g.attributes.position.count;
      const P = new Float32Array(total * 3), U = new Float32Array(total * 2);
      let o = 0;
      for (const g of geos) { P.set(g.attributes.position.array, o * 3); U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(P, 3));
      out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      return out;
    })();
    mistMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: timeUniform, uPlanetBend: planetUniform, uMist: { value: mistPin ?? 0 } },
      vertexShader: `
        uniform float uPlanetBend;
        varying vec3 vW;
        varying vec2 vRim; // 0 in the middle of a band, 1 on its edge
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float d2 = dot(wp.xz, wp.xz);
          wp.y -= uPlanetBend * 9.0 * (1.0 - exp(-d2 / 512.0));
          vW = wp.xyz; vRim = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform float uMist;
        varying vec3 vW;
        varying vec2 vRim;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          vec2 p = vW.xz * 0.16 + vec2(uTime * 0.016, uTime * 0.007);
          float n = noise(p) * 0.62 + noise(p * 2.3 - uTime * 0.01) * 0.38;
          float a = smoothstep(0.38, 0.85, n) * 0.30 * uMist;
          a *= smoothstep(1.0, 0.35, length(vRim)); // without this the band ends in a hard ellipse
          gl_FragColor = vec4(vec3(0.98, 0.97, 0.94), a);
        }`,
    });
    const mist = new THREE.Mesh(merged, mistMat);
    mist.name = 'valley-mist';
    mist.renderOrder = 4;
    mist.frustumCulled = false;
    group.add(mist);
  }
  return {
    group, stats,
    // golden: dawn/dusk factor; night suppresses (mist reads day/dusk).
    update(golden, night) {
      if (!mistMat) return;
      mistMat.uniforms.uMist.value = mistPin !== null ? mistPin
        : clamp01(golden * 1.15) * (1 - night * 0.75);
    },
  };
}
