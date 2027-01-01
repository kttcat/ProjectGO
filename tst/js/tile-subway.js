// Pedestrian subways: the enterable interior of the ten-tile city.
// Centre lines, floor levels, stairs and ramps are the official 3D
// Pedestrian Network (types Subway / Staircase / Escalator / Ramp);
// width, height, tiling and fittings are generic -- the network gives
// lines, not a room survey. Walk down a stair head to enter, walk up to
// leave (tile-ground.js updateUnder). Built once, drawn only while the
// player is below; the whole city is switched off for that time.
import * as THREE from 'three';
import { SUN_LAYER } from './tile-sun.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, outdoor } from './engine.js';
import { charPos } from './state.js';
import { groundData, rawGround, sceneOf, subAt, subwayHeads, updateUnder, isUnder, SUB_HALF, SUB_TALL } from './tile-ground.js';
import { patchProp } from './tile-look.js';

let group = null, kiosks = null, was = false;

function wallMaterial(floor) { // lining: light comes from the strip overhead, computed per pixel
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    vertexShader: 'attribute vec3 aL; varying vec3 vL, vP; void main(){ vL = aL; vP = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vL, vP; // vL: along, across/up, kind (0 floor, 1 wall, 2 ceiling, 3 stair)
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float grid(vec2 p, vec2 s, float w){ vec2 f = abs(fract(p / s) - 0.5) * s, e = s * 0.5 - f, a = fwidth(p) + 1e-4; vec2 g = smoothstep(vec2(w) - a, vec2(w) + a, e); return mix(1.0, min(g.x, g.y), 1.0 - smoothstep(0.25, 0.7, max(a.x / s.x, a.y / s.y))); }
    void main(){
      float d = length(vP - cameraPosition), strip = abs(fract(vL.x / 4.0) - 0.5) * 4.0; // distance to lamp centre along
      vec3 c; float spec = 0.0, lamp;
      if (vL.z < 0.5) { vec2 s = vec2(0.6); vec2 id = floor(vL.xy / s); c = vec3(0.34,0.335,0.32) * (0.9 + 0.16 * h(id)) * (0.93 + 0.14 * h(floor(vL.xy * 90.0))); c *= mix(0.62, 1.0, grid(vL.xy, s, 0.004));
        float tact = step(abs(vL.y), 0.3) * step(0.5, fract(vL.x / 40.0)) * 0.0; lamp = 2.9; spec = 0.10; }
      else if (vL.z < 1.5) { vec2 s = vec2(0.30, 0.15); vec2 id = floor(vL.xy / s); vec3 tile = mix(vec3(0.72,0.70,0.64), vec3(0.66,0.645,0.60), h(id));
        float band = smoothstep(0.99, 1.0, vL.y) * smoothstep(1.21, 1.2, vL.y); tile = mix(tile, vec3(0.10,0.22,0.30), band); tile = mix(tile, vec3(0.16,0.16,0.165), step(vL.y, 0.15));
        c = tile * mix(0.58, 1.0, grid(vL.xy, s, 0.0035)); lamp = max(0.35, ${SUB_TALL.toFixed(1)} - vL.y); spec = 0.06; }
      else if (vL.z < 2.5) { c = vec3(0.46) * mix(0.5, 1.0, grid(vL.xy, vec2(1.2, 0.6), 0.006)); lamp = 1.1; }
      else { c = vec3(0.33,0.325,0.31) * (0.9 + 0.2 * h(floor(vL.xy * 60.0))); c = mix(c, vec3(0.62,0.48,0.10), smoothstep(0.045, 0.04, fract(vL.x / 0.3) * 0.3)); lamp = 2.6; }
      float lit = 0.34 + 1.5 / (1.0 + 0.55 * (strip * strip + lamp * lamp * 0.55));
      c *= lit * vec3(1.0, 0.965, 0.90);
      c += spec * pow(max(0.0, 1.0 - strip / 1.6), 2.0) * vec3(1.0, 0.97, 0.9);
      if (vL.z > 0.5 && vL.z < 1.5) c *= mix(0.62, 1.0, smoothstep(0.0, 0.45, vL.y)) * mix(0.75, 1.0, smoothstep(0.0, 0.3, ${SUB_TALL.toFixed(1)} - vL.y));
      c = mix(c, vec3(0.20, 0.20, 0.19), smoothstep(18.0, 90.0, d) * 0.7);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

function build() {
  const S = groundData().subways, g = new THREE.Group(), pos = [], lab = [], idx = [], lights = [], rails = [], ads = [];
  const H = SUB_HALF, T = SUB_TALL;
  const quad = (p, l) => { const o = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(...sceneOf(...p[i])); lab.push(...l[i]); } idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); };
  const inside = (x, z, y, skip) => { // is this wall piece standing in another corridor?
    for (let i = 0; i < S.length; i += 7) {
      if (i === skip) continue;
      const dx = S[i + 3] - S[i], dz = S[i + 5] - S[i + 2], L2 = dx * dx + dz * dz || 1e-6, t = ((x - S[i]) * dx + (z - S[i + 2]) * dz) / L2;
      const q = Math.max(0, Math.min(1, t)), d = Math.hypot(x - S[i] - dx * q, z - S[i + 2] - dz * q);
      if (d < H - 0.06 && Math.abs(S[i + 1] + (S[i + 4] - S[i + 1]) * q - y) < 2) return true;
    }
    return false;
  };
  let along = 0;
  for (let i = 0; i < S.length; i += 7) {
    const [ax, ay, az, bx, by, bz, type] = S.subarray(i, i + 7), L = Math.hypot(bx - ax, bz - az); if (L < 0.15) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux, steep = type === 12 || type === 8, rise = by - ay;
    const P = (s, o, h) => [ax + ux * s + nx * o, ay + rise * Math.max(0, Math.min(1, s / L)) + h, az + uz * s + nz * o];
    const ext = 0.02; // floors/ceilings run under the joints; the cull opens the walls there
    if (steep) { const n = Math.max(1, Math.round(Math.abs(rise) / 0.155)); for (let k = 0; k < n; k++) { // real treads and risers
      const s0 = L * k / n, s1 = L * (k + 1) / n, y0 = ay + rise * (k + (rise > 0 ? 1 : 0)) / n - ay, f = (s, o, h) => [ax + ux * s + nx * o, ay + h, az + uz * s + nz * o];
      const a = along + k * 0.3; quad([f(s0, H, y0), f(s0, -H, y0), f(s1, H, y0), f(s1, -H, y0)], [[a, H, 3], [a, -H, 3], [a + 0.3, H, 3], [a + 0.3, -H, 3]]);
      const sr = rise > 0 ? s0 : s1, lo = y0 - Math.abs(rise) / n; quad([f(sr, H, lo), f(sr, -H, lo), f(sr, H, y0), f(sr, -H, y0)], [[a + 0.1, H, 3], [a + 0.1, -H, 3], [a + 0.29, H, 3], [a + 0.29, -H, 3]]); } }
    else quad([P(-ext, H, 0), P(-ext, -H, 0), P(L + ext, H, 0), P(L + ext, -H, 0)], [[along, H, 0], [along, -H, 0], [along + L, H, 0], [along + L, -H, 0]]);
    quad([P(-ext, H, T), P(-ext, -H, T), P(L + ext, H, T), P(L + ext, -H, T)], [[along, H, 2], [along, -H, 2], [along + L, H, 2], [along + L, -H, 2]]);
    for (const side of [1, -1]) for (let s = 0, n = Math.max(1, Math.round(L / 0.4)); s < n; s++) {
      const s0 = L * s / n, s1 = L * (s + 1) / n, m = P((s0 + s1) / 2, side * H, 0);
      if (inside(m[0], m[2], m[1], i)) continue;
      quad([P(s0, side * H, -0.05), P(s1, side * H, -0.05), P(s0, side * H, T), P(s1, side * H, T)], [[along + s0, 0, 1], [along + s1, 0, 1], [along + s0, T, 1], [along + s1, T, 1]]);
    }
    for (const e of [0, 1]) { // round joint: disc of floor + ceiling, and its back wall where nothing continues
      const x = e ? bx : ax, y = e ? by : ay, z = e ? bz : az, seg = 16;
      const top = y > rawGround(x, z) - 0.9;
      for (let k = 0; k < seg; k++) {
        const a0 = k / seg * 6.2832, a1 = (k + 1) / seg * 6.2832, c = (a, h) => [x + Math.cos(a) * H, y + h, z + Math.sin(a) * H];
        if (!steep) quad([[x, y, z], c(a0, 0), [x, y, z], c(a1, 0)], [[along, 0, 0], [along + Math.cos(a0) * H, Math.sin(a0) * H, 0], [along, 0, 0], [along + Math.cos(a1) * H, Math.sin(a1) * H, 0]]);
        quad([[x, y + T, z], c(a0, T), [x, y + T, z], c(a1, T)], [[along, 0, 2], [along, H, 2], [along, 0, 2], [along, H, 2]]);
        const am = (a0 + a1) / 2, wx = x + Math.cos(am) * (H - 0.01), wz = z + Math.sin(am) * (H - 0.01);
        if (!top && !inside(wx, wz, y, -1) && subAt(wx, wz, y).d > H - 0.08) quad([c(a0, -0.05), c(a1, -0.05), c(a0, T), c(a1, T)], [[k * 0.75, 0, 1], [k * 0.75 + 0.75, 0, 1], [k * 0.75, T, 1], [k * 0.75 + 0.75, T, 1]]);
      }
    }
    for (let s = 2 - (along % 4 + 4) % 4; s < L; s += 4) { if (s < 0) continue; const p = P(s, 0, T - 0.05), b = new THREE.BoxGeometry(0.16, 0.05, 1.25); b.rotateY(Math.atan2(ux, uz)); b.translate(...sceneOf(...p)); lights.push(b); }
    if (!steep && L > 9) for (let s = 4.5; s < L - 3; s += 9) { const side = Math.floor(s / 9) % 2 ? 1 : -1, m = P(s, side * H, 0); if (!inside(m[0], m[2], m[1], i)) ads.push([P(s, side * (H - 0.05), 1.95), Math.atan2(-nx * side, -nz * side), ads.length]); }
    if (steep || type === 11) for (const side of [1, -1]) { const p = P(L / 2, side * (H - 0.09), 0.92), b = new THREE.CylinderGeometry(0.025, 0.025, Math.hypot(L, rise), 8); b.rotateX(Math.PI / 2 - Math.atan2(rise, L)); b.rotateY(Math.atan2(ux, uz)); b.translate(...sceneOf(...p)); rails.push(b); }
    along += L;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aL', new THREE.Float32BufferAttribute(lab, 3)); geo.setIndex(idx); geo.computeBoundingSphere();
  g.add(new THREE.Mesh(geo, wallMaterial()));
  if (lights.length) g.add(new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.95), fog: false })));
  if (rails.length) g.add(new THREE.Mesh(mergeGeometries(rails), new THREE.MeshStandardMaterial({ color: 0xaab0b4, roughness: 0.35, metalness: 0.8 })));
  for (const [p, yaw, n] of ads) { // light boxes: plain colour fields, no invented brands
    const c = document.createElement('canvas'); c.width = 96; c.height = 64; const x = c.getContext('2d'), G = x.createLinearGradient(0, 0, 96, 64), hue = [205, 28, 160, 345, 48][n % 5];
    G.addColorStop(0, `hsl(${hue},38%,62%)`); G.addColorStop(1, `hsl(${hue + 24},42%,36%)`); x.fillStyle = G; x.fillRect(0, 0, 96, 64); x.fillStyle = 'rgba(255,255,255,.82)'; x.fillRect(10, 44, 42, 4); x.fillRect(10, 51, 28, 3);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.15), new THREE.MeshBasicMaterial({ map: t, fog: false })); m.position.set(...sceneOf(...p)); m.rotation.y = yaw; g.add(m);
  }
  g.visible = false; g.name = 'subways'; scene.add(g); group = g;
  buildKiosks(subwayHeads().map(([x, z, ox, oz]) => { const L = Math.hypot(x - ox, z - oz) || 1; return { x, z, ux: (x - ox) / L, uz: (z - oz) / L }; }).filter((h, i, a) => !a.slice(0, i).some((o) => Math.hypot(o.x - h.x, o.z - h.z) < 2.5)));
}

// Street side of a stair head: dark well, parapet, roof and the blue sign.
function signTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#0d4a8f'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#fff'; x.textBaseline = 'middle';
  x.font = '700 54px "Noto Sans TC","Microsoft JhengHei",sans-serif'; x.fillText('行人隧道', 120, 46); x.font = '600 30px Arial,sans-serif'; x.fillText('Subway', 120, 96);
  x.lineWidth = 9; x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(20, 40); x.lineTo(44, 40); x.lineTo(44, 62); x.lineTo(68, 62); x.lineTo(68, 84); x.lineTo(94, 84); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function buildKiosks(heads) {
  kiosks = new THREE.Group(); kiosks.name = 'subway-entrances';
  const solid = [], dark = [], metal = [], plates = [], sign = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.25 }); sign.emissiveMap = sign.map;
  for (const h of heads) {
    const gy = rawGround(h.x, h.z), yaw = Math.atan2(h.ux, h.uz), W = SUB_HALF, LEN = 4.6; // u points out of the stair
    const add = (list, o, up, back, sx, sy, sz) => { const b = new THREE.BoxGeometry(sx, sy, sz); b.rotateY(yaw); b.translate(...sceneOf(h.x - h.ux * back - h.uz * o, gy + up, h.z - h.uz * back + h.ux * o)); list.push(b); };
    add(dark, 0, 0.03, LEN / 2 + 0.35, W * 2 - 0.1, 0.02, LEN - 0.5);
    for (const s of [1, -1]) { add(solid, s * W, 0.55, LEN / 2, 0.16, 1.1, LEN); add(metal, s * W, 1.9, 0.25, 0.1, 1.7, 0.1); add(metal, s * W, 1.9, LEN - 0.2, 0.1, 1.7, 0.1); }
    add(solid, 0, 1.35, LEN, W * 2, 2.7, 0.16); add(metal, 0, 2.78, LEN / 2 - 0.2, W * 2 + 0.7, 0.12, LEN + 0.9);
    plates.push(new THREE.PlaneGeometry(2.4, 0.6).rotateY(yaw).translate(...sceneOf(h.x + h.ux * 0.28, gy + 2.45, h.z + h.uz * 0.28)));
  }
  if (plates.length) kiosks.add(new THREE.Mesh(mergeGeometries(plates), sign));
  const mk = (l, o) => { if (l.length) { const m = new THREE.Mesh(mergeGeometries(l), patchProp(new THREE.MeshStandardMaterial(o))); m.receiveShadow = true; m.layers.enable(SUN_LAYER); kiosks.add(m); } };
  const tint = (l, c) => { const k = new THREE.Color(c); for (const g of l) { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); } return l; };
  mk([...tint(solid, 0x8f8b82), ...tint(metal, 0x59636a), ...tint(dark, 0x0b0c0d)], { vertexColors: true, roughness: 0.75, metalness: 0.05 });
  outdoor.add(kiosks);
}

export function initSubway() {
  if (!groundData().subways.length) return;
  setTimeout(() => { try { build(); } catch (e) { console.warn('[subway] skipped', e); } }, 2500);
}
export function updateSubway(onFoot) {
  if (!group) return;
  const u = updateUnder(charPos, onFoot);
  if (u === was) return;
  was = u; group.visible = u; outdoor.visible = !u;
}
export const subwayVisible = () => isUnder();
