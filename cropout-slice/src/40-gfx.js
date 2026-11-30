// 40-gfx: minimal Three.js r160 shell over the pure-logic core.
import * as THREE from 'three';
import { createIsland } from './10-island.js';
import { createEcon, stepEcon } from './20-econ.js';
import { createVillagers, stepWorld } from './30-ai.js';

const seed = Number(new URLSearchParams(location.search).get('seed') || 1);
const island = createIsland(seed);
const villagers = createVillagers(5, island.center);
const econ = createEcon(villagers.length, island);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d6);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 26, 22);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x446644, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(12, 20, 8);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.CylinderGeometry(13.5, 15, 1.2, 40),
  new THREE.MeshStandardMaterial({ color: 0x6fae5a })
);
ground.position.y = -0.6;
scene.add(ground);
const sea = new THREE.Mesh(
  new THREE.CircleGeometry(60, 40),
  new THREE.MeshStandardMaterial({ color: 0x2e6f9e })
);
sea.rotation.x = -Math.PI / 2;
sea.position.y = -1.1;
scene.add(sea);

const treeMeshes = new Map();
for (const t of island.trees) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x7a5230 }));
  trunk.position.y = 0.35;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0x2f7d32 }));
  crown.position.y = 1.35;
  g.add(trunk, crown);
  g.position.set(t.x, 0, t.z);
  scene.add(g);
  treeMeshes.set(t.id, g);
}
const bushMeshes = new Map();
for (const b of island.bushes) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd94f70 }));
  m.position.set(b.x, 0.3, b.z);
  scene.add(m);
  bushMeshes.set(b.id, m);
}
const monumentMesh = new THREE.Mesh(
  new THREE.BoxGeometry(1.4, 1, 1.4),
  new THREE.MeshStandardMaterial({ color: 0xb8b0a0 })
);
monumentMesh.position.set(island.monument.x, 0.1, island.monument.z);
scene.add(monumentMesh);

const villagerMeshes = villagers.map(() => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.5, 3, 8), new THREE.MeshStandardMaterial({ color: 0x3355cc }));
  scene.add(m);
  return m;
});

const hud = document.getElementById('hud');
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  stepWorld(island, econ, villagers, dt);
  stepEcon(econ, dt);
  for (const t of island.trees) treeMeshes.get(t.id).visible = t.alive;
  for (const b of island.bushes) bushMeshes.get(b.id).visible = b.food > 0;
  const h = 0.2 + (econ.monument / 100) * 3.2;
  monumentMesh.scale.y = h;
  monumentMesh.position.y = h / 2;
  villagers.forEach((v, i) => villagerMeshes[i].position.set(v.x, 0.5, v.z));
  hud.textContent =
    `seed ${seed} | t ${econ.time.toFixed(0)}s | food ${econ.food.toFixed(0)} | wood ${econ.wood} | monument ${econ.monument.toFixed(0)}%` +
    ` | gapFood ${econ.demand.gapFoodShare.toFixed(2)} | permit ${econ.monumentPermit ? 'Y' : 'N'} | tasks ${econ.stats.tasksCompleted}` +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '');
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
