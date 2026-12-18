// 47-bridge-traffic: decorative traffic on the Shenzhen Bay Bridge
// silhouette (uyu 2026-12-18). Pure ambient layer: tiny paper cars
// cross the distant deck in both directions with headlight/taillight
// dots, so the bay opening reads as a living crossing, not a still
// cut-out. Batched as two InstancedMesh (cars + light dots) = 2 draw
// calls, matrices written at 20 Hz (doves throttle convention).
// Deterministic per-car parameters (i% tables, no Math.random), so
// every load shows the same traffic pattern. No gameplay state read.
import * as THREE from 'three';

// Merge coloured boxes into one vertex-colour geometry (bakeParts
// shape, kept local like 43-doves so the module stays self-contained).
function mergeBoxes(parts) {
  const pos = [], col = [];
  const m = new THREE.Matrix4();
  for (const [w, h, d, color, x, y, z] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    m.makeTranslation(x, y, z);
    g.applyMatrix4(m);
    const p = g.attributes.position, c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

// Paper car silhouette, forward = +x, wheels on y=0. Body is baked
// near-white so the per-instance colour tints it; cabin/wheels are
// baked grey and darken under the same tint.
function carGeo() {
  return mergeBoxes([
    [1.15, 0.30, 0.46, 0xf4f1ea, 0, 0.24, 0],        // body
    [0.58, 0.26, 0.42, 0x8d99a4, -0.06, 0.50, 0],    // cabin
    [0.24, 0.16, 0.48, 0x3c4147, 0.38, 0.08, 0],     // wheel band f
    [0.24, 0.16, 0.48, 0x3c4147, -0.38, 0.08, 0],    // wheel band r
  ]);
}

// deckY: top surface of the bridge deck in the caller's local frame.
// span: half-length of the run; cars wrap at ±span (deck is 96 long,
// wrap inside the ends so cars never float past the silhouette).
// paper: material factory from the host scene (carries planet bend).
// Returns { group, update(nowMs), stats }.
export function createBridgeTraffic({ paper, deckY = 1.78, span = 46, count = 18 }) {
  const group = new THREE.Group();
  group.name = 'bridge-traffic';

  const carMat = paper(0xffffff);
  carMat.vertexColors = true;
  const cars = new THREE.InstancedMesh(carGeo(), carMat, count);
  cars.name = 'bridge-cars';
  cars.frustumCulled = false; // instances span the whole deck

  // Light dots: one small box per lamp, 2 headlights + 2 taillights
  // per car, tinted per instance (warm white front, red rear).
  const lampMat = paper(0xffffff);
  lampMat.vertexColors = true;
  // Night: lamps glow warm against the dimmed deck (48-night factor).
  lampMat.emissive = new THREE.Color(0xffd9a0);
  lampMat.emissiveIntensity = 0;
  const lamps = new THREE.InstancedMesh(
    mergeBoxes([[0.09, 0.09, 0.09, 0xffffff, 0, 0, 0]]), lampMat, count * 4);
  lamps.name = 'bridge-lamps';
  lamps.frustumCulled = false;

  // Muted paper palette; a couple of warm accents, mostly pale so the
  // traffic stays decoration at silhouette distance.
  const palette = [0xe8e2d4, 0xc9d4dc, 0xf0c8a0, 0xb9cdbd, 0xe3b7b0, 0xd8d5ce, 0xaec4cc, 0xf2e3c6];
  const fleet = [];
  for (let i = 0; i < count; i++) {
    const dir = i % 2 === 0 ? 1 : -1;              // half each way
    fleet.push({
      dir,
      lane: dir * 0.23,                            // deck depth 0.9, two lanes
      speed: 3.6 + (i % 5) * 0.7,                  // 3.6..6.4 m/s, staggered
      phase: ((i * 37.7) % (span * 2)) - span,     // deterministic spread
      scale: 0.85 + (i % 3) * 0.18,                // cars + a few larger
    });
    cars.setColorAt(i, new THREE.Color(palette[i % palette.length]));
    for (let k = 0; k < 4; k++) {
      lamps.setColorAt(i * 4 + k, new THREE.Color(k < 2 ? 0xffe9a8 : 0xe4574a));
    }
  }
  if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
  if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  group.add(cars, lamps);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(),
    e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  let lastWrite = -Infinity;
  let writes = 0;

  function write(nowMs) {
    const t = nowMs / 1000;
    for (let i = 0; i < count; i++) {
      const c = fleet[i];
      const run = span * 2;
      let x = (c.phase + c.dir * c.speed * t) % run;
      if (x > span) x -= run; else if (x < -span) x += run;
      // Face travel direction; slight deterministic bob so the row
      // does not read as a rigid conveyor.
      e.set(0, c.dir > 0 ? 0 : Math.PI, 0); q.setFromEuler(e);
      v.set(x, deckY + Math.sin(t * 2.1 + i * 1.7) * 0.012, c.lane);
      s.setScalar(c.scale);
      m.compose(v, q, s);
      cars.setMatrixAt(i, m);
      // Lamps ride the car matrix: front pair + rear pair.
      const fx = c.dir * 0.60 * c.scale, rx = -c.dir * 0.60 * c.scale;
      const ly = deckY + 0.26 * c.scale;
      for (let k = 0; k < 4; k++) {
        v.set(x + (k < 2 ? fx : rx), ly, c.lane + (k % 2 === 0 ? -0.15 : 0.15) * c.scale);
        s.setScalar(1);
        m.compose(v, q, s);
        lamps.setMatrixAt(i * 4 + k, m);
      }
    }
    cars.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    writes++;
  }
  write(0);

  return {
    group,
    // 20 Hz matrix writes; between writes the GPU replays the same
    // instances, so the per-frame CPU cost is one comparison.
    update(nowMs) {
      if (nowMs - lastWrite < 50) return;
      lastWrite = nowMs;
      write(nowMs);
    },
    setNight(n) { lampMat.emissiveIntensity = n * 0.85; },
    stats: { count, get writes() { return writes; } },
  };
}
