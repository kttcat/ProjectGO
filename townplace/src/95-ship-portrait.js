// 95-ship-portrait: the crew's own pictures, taken of the crew (?region=ship).
// Nobody drew these by hand: the same bodies that stand on deck (83) are
// posed, lit by their own lamps and photographed once, then cut out like
// stickers. Change a coat in 83 and the portrait changes with it. One
// picture per frame at most, and none that nobody asked for.
import * as THREE from 'three';
import { Build, createRig, inkMaterial, paintMaterial } from './82-ship-paint.js';
import { embody, person, pose } from './83-ship-models.js';

// full: the whole person; bust: face and shoulders. [w, h] in pixels.
const SIZE = { full: [600, 900], bust: [440, 440] };
// pose: a pose from 83, then joints moved by hand. turn: which way they face.
const HOLD = {
  stove: { pose: 'stand', turn: -0.34, set: { armR: [-0.55, 0, -0.16], foreR: [-1.75, 0, 0.3], armL: [0.3, 0, 0.62], foreL: [-1.25, 0, -1.05], head: [0.04, 0.16, -0.05] } },
  helm: { pose: 'stand', turn: 0.3, set: { armR: [-0.35, 0, -0.1], foreR: [-1.95, 0, 0.75], armL: [0.28, 0, 0.2], foreL: [-0.3, 0, -0.2], head: [-0.06, -0.2, 0.03] } },
  net: { pose: 'stand', turn: -0.22, set: { armR: [-0.5, 0, -0.62], foreR: [-1.55, 0, -0.1], armL: [-0.32, 0, 0.22], foreL: [-0.9, 0, -0.35], head: [0.02, 0.18, 0.15] } },
  lamp: { pose: 'stand', turn: 0.3, set: { armR: [-0.95, 0, -0.14], foreR: [-1.1, 0, 0.1], armL: [0.28, 0, 0.1], foreL: [-1, 0, -0.6], head: [-0.2, -0.16, 0] } },
  mute: { pose: 'stand', turn: -0.26, set: { armR: [-0.62, 0, -0.06], foreR: [-1.5, 0, 0.7], armL: [-0.58, 0, 0.06], foreL: [-1.55, 0, -0.75], head: [-0.03, 0.2, 0.02] } },
  chum: { pose: 'stand', turn: 0.28, set: { armR: [-0.5, 0, -0.42], foreR: [-2.3, 0, 0.55], armL: [0.2, 0, 0.42], foreL: [-1.3, 0, -0.9], head: [-0.05, -0.16, -0.08] } },
};

// Something in the right hand, so each of them can be told apart in the dark.
function thing(id) {
  const b = new Build(70 + id.length), WOOD = 0x8a5530, IRON = 0x3c4450, GOLD = 0xe7c36a;
  if (id === 'stove') { b.bar([0, -0.14, 0], [0, 0.42, 0], 0.014, WOOD, { seg: 6 }); b.ball(0.075, 0, 0.46, 0.03, 0xdcd6c4, { sy: 0.55, rx: 0.5, gloss: 0.5 }); }
  else if (id === 'net') { b.ball(0.085, 0, 0.1, 0.03, 0xa8dcd6, { detail: 2, smooth: true, gloss: 0.8 }); for (const q of [0, 1.05, 2.1]) b.add(new THREE.TorusGeometry(0.088, 0.006, 4, 16), new THREE.Matrix4().makeRotationY(q).setPosition(0, 0.1, 0.03), 0xc9a86c, { ink: 0.3 }); }
  else if (id === 'lamp') { b.bar([0, 0.03, 0], [0, -0.2, 0], 0.007, IRON, { ink: 0.4 }); b.cyl(0.03, 0.1, 0.06, 0, -0.2, 0, IRON, { seg: 8 }); b.cyl(0.075, 0.085, 0.17, 0, -0.31, 0, 0xffd27a, { glow: 1, seg: 8 }); b.cyl(0.095, 0.08, 0.04, 0, -0.42, 0, IRON, { seg: 8 }); }
  else if (id === 'chum') { b.box(0.085, 0.14, 0.06, 0, 0.05, 0.03, 0x8fcdbb, { rz: 0.05 }); b.box(0.06, 0.06, 0.012, 0, 0.07, 0.064, 0xfff3d8, { ink: 0.3 }); for (let i = 0; i < 3; i++) b.box(0.05, 0.007, 0.014, 0, 0.052 + i * 0.018, 0.068, IRON, { ink: 0 }); b.ball(0.014, 0.03, 0.0, 0.066, GOLD, { ink: 0.3 }); for (let i = 0; i < 9; i++) b.bar([Math.sin(i * 1.9) * 0.02, -0.03 - i * 0.045, Math.cos(i * 1.9) * 0.02], [Math.sin(i * 1.9 + 1.9) * 0.02, -0.075 - i * 0.045, Math.cos(i * 1.9 + 1.9) * 0.02], 0.009, IRON, { seg: 5, ink: 0.3 }); }
  else return null;
  return b.done();
}

// worn(id): what they have on today, if it is not the usual (see 74-crew-figure).
export function createPortraits(gl, brush, worn = () => null) {
  const rig = createRig(brush), paint = paintMaterial(rig), ink = inkMaterial(rig), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.5, 30);
  // a soft key from the left, lilac in the shade, a warm edge: kinder than the weather on deck
  rig.uSun.value.set(0.55, 0.62, 0.72).normalize(); rig.uKey.value.setRGB(1.14, 1.06, 0.97); rig.uShade.value.setRGB(0.54, 0.5, 0.69); rig.uSky.value.setRGB(0.18, 0.2, 0.3); rig.uRim.value.setRGB(0.34, 0.27, 0.24); rig.uFogFar.value = 9000; rig.uDots.value = 0.42; rig.uPx.value = 1.4;
  const seen = new Map(), todo = [], ears = new Set();

  function shoot(id, kind) {
    const [w, h] = SIZE[kind], hold = HOLD[id], p = embody(person(id, worn(id)), paint, ink), o = p.look, g = p.group; pose(p, hold.pose, 0.4, 1); p.bones.lids.position.copy(p.bones.lids.userData.rest); p.bones.lids.position.z -= 0.03;
    for (const [j, r] of Object.entries(hold.set)) p.bones[j].rotation.set(...r);
    const made = thing(id), held = []; if (made) { const k = new THREE.Group(); k.add(new THREE.Mesh(made.paint, paint), new THREE.Mesh(made.ink, ink)); k.position.set(0, -0.165 * o.h - 0.075, 0.03); p.bones.foreR.add(k); held.push(k); }
    g.rotation.y = hold.turn; scene.add(g); scene.updateMatrixWorld(true);
    if (made) { const k = held[0]; k.parent.getWorldQuaternion(k.quaternion).invert(); k.updateMatrixWorld(true); } // upright, whatever the arm does
    const top = o.h + (o.style === 'bun' ? 0.2 : 0.1), tall = top * 0.55 + 1.06; cam.aspect = w / h;
    if (kind === 'full') { const d = tall / 2 / Math.tan(cam.fov * Math.PI / 360); cam.position.set(0, tall * 0.54, d); cam.lookAt(0, tall / 2 - 0.1, 0); } else { const v = new THREE.Vector3(); p.bones.head.getWorldPosition(v); const d = 0.4 * (o.style === 'straw' ? 1.16 : 1) / Math.tan(cam.fov * Math.PI / 360); cam.position.set(v.x, v.y + 0.12, v.z + d); cam.lookAt(v.x, v.y + Math.min(0.1, (top - v.y) * 0.3), v.z); }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); rig.uInk.value = kind === 'full' ? 1.35 : 1.7;
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), old = gl.getRenderTarget(), c = gl.getClearColor(new THREE.Color()), a = gl.getClearAlpha(), px = new Uint8Array(w * h * 4);
    gl.setRenderTarget(rt); gl.setClearColor(0, 0); gl.clear(); gl.render(scene, cam); gl.readRenderTargetPixels(rt, 0, 0, w, h, px); gl.setRenderTarget(old); gl.setClearColor(c, a);
    rt.dispose(); scene.remove(g); g.traverse((e) => { e.geometry?.dispose(); e.skeleton?.dispose?.(); });
    return sticker(px, w, h, kind === 'full' ? 7 : 8);
  }
  // Cut out with a white edge, the way a sticker is.
  function sticker(px, w, h, edge) {
    const make = () => Object.assign(document.createElement('canvas'), { width: w, height: h }), cut = make(), q = cut.getContext('2d'), img = q.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * 4, d = (y * w + x) * 4, al = px[s + 3]; if (!al) continue; for (let k = 0; k < 3; k++) img.data[d + k] = Math.min(255, px[s + k] * 255 / al); img.data[d + 3] = al; } // edges were mixed with nothing: undo it
    q.putImageData(img, 0, 0); const white = make(), b = white.getContext('2d'); b.drawImage(cut, 0, 0); b.globalCompositeOperation = 'source-in'; b.fillStyle = '#fffaf5'; b.fillRect(0, 0, w, h);
    const out = make(), o = out.getContext('2d'); for (let i = 0; i < 20; i++) o.drawImage(white, Math.cos(i / 20 * 6.2832) * edge, Math.sin(i / 20 * 6.2832) * edge); o.drawImage(cut, 0, 0);
    return new Promise((done) => { if (out.toBlob) out.toBlob((f) => done(f ? URL.createObjectURL(f) : out.toDataURL()), 'image/png'); else done(out.toDataURL()); });
  }
  return {
    // url or null; asking for one that is not there puts it in the queue
    get(id, kind) { const key = `${id}.${kind}`; if (!seen.has(key)) { seen.set(key, null); todo.push(key); } return seen.get(key); },
    hear(f) { ears.add(f); return () => ears.delete(f); },
    // once a frame, from the loop that owns the renderer
    work() { const key = todo.shift(); if (!key) return; const [id, kind] = key.split('.'); shoot(id, kind).then((url) => { seen.set(key, url); ears.forEach((f) => f()); }); },
    get left() { return todo.length; },
  };
}
