// ProjectGO entrance gallery: four procedural rooms on one WebGL canvas.
// Each room renders into its own render target; a composite pass blends
// the outgoing and incoming room with a noise wipe, then adds grain and
// vignette so the four rooms read as one hung exhibition.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';

const canvas = document.getElementById('stage');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
const DPR = Math.min(devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(DPR);

const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

function skyDome(top, mid, bottom, sunDir, sunColor, sunPow) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) },
        bot: { value: new THREE.Color(bottom) }, sunDir: { value: (sunDir || new THREE.Vector3(0, -1, 0)).normalize() },
        sunC: { value: new THREE.Color(sunColor || 0x000000) }, sunP: { value: sunPow || 0 }
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 top,mid,bot,sunDir,sunC; uniform float sunP; varying vec3 vP;
        void main(){ float h=vP.y; vec3 c = h>0. ? mix(mid,top,pow(clamp(h,0.,1.),.6)) : mix(mid,bot,clamp(-h*4.,0.,1.));
        float s=max(dot(vP,sunDir),0.); c += sunC*(pow(s,sunP)+pow(s,6.)*.25); gl_FragColor=vec4(c,1.); }`
    })
  );
}

function cloudTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const x = 30 + rand() * 68, y = 44 + rand() * 40, r = 18 + rand() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const CLOUD = cloudTexture();
function cloud(scene, x, y, z, s, color, opacity) {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: CLOUD, color, transparent: true, opacity, depthWrite: false, fog: false }));
  m.position.set(x, y, z); m.scale.set(s, s * 0.55, 1); scene.add(m); return m;
}

/* ---------- I. TST: city rhythms at night ---------- */
function roomTST() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0b1024, 0.011);
  scene.add(skyDome(0x03040c, 0x141a3a, 0x0b1024, new THREE.Vector3(0.3, 0.02, -1), new THREE.Color(0x3a1d48), 4));
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 900);

  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 } }]),
    vertexShader: `#include <common>
      #include <fog_pars_vertex>
      varying vec3 vW; varying vec3 vN; varying float vSeed;
      void main(){ vec4 w = modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz;
        vN = normalize(mat3(modelMatrix*instanceMatrix)*normal); vSeed = instanceMatrix[3].x*1.7+instanceMatrix[3].z*3.1;
        vec4 mvPosition = viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <fog_pars_fragment>
      uniform float time; varying vec3 vW; varying vec3 vN; varying float vSeed;
      float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
      void main(){
        vec3 base = vec3(.035,.04,.075) + vec3(.02,.02,.05)*vN.y;
        vec2 f = abs(vN.x)>.5 ? vW.zy : vW.xy; f.x += vSeed; vec2 cell = floor(f*vec2(1.1,1.35)); vec2 g = fract(f*vec2(1.1,1.35));
        float win = step(.18,g.x)*step(g.x,.82)*step(.25,g.y)*step(g.y,.8)*(1.-step(.5,vN.y));
        float r = h(cell+vSeed); float lit = step(.58, r + .08*sin(time*.35 + r*40.));
        vec3 warm = mix(vec3(1.,.72,.38), vec3(.75,.88,1.), step(.82,h(cell*1.3)));
        vec3 c = base + win*lit*warm*(.6+.5*r);
        c += vec3(.5,.15,.55)*pow(max(0.,1.-vW.y/6.),3.)*.12;
        gl_FragColor = vec4(c,1.);
        #include <fog_fragment>
      }`
  });
  const blocks = [];
  for (let gx = -11; gx <= 11; gx++) for (let gz = -14; gz <= 0; gz++) {
    if (gx % 4 === 0 || gz % 5 === 0) continue;
    if (rand() < 0.12) continue;
    const back = (-gz) / 14;
    let hgt = 4 + rand() * 10 + back * 22 * rand();
    if (rand() < 0.04) hgt = 38 + rand() * 30;
    blocks.push([gx * 5.2 + rand(), gz * 5.2, 3 + rand() * 1.6, hgt, 3 + rand() * 1.6]);
  }
  const inst = new THREE.InstancedMesh(geo, mat, blocks.length);
  const m4 = new THREE.Matrix4();
  blocks.forEach((b, i) => { m4.makeScale(b[2], b[3], b[4]); m4.setPosition(b[0], 0, b[1]); inst.setMatrixAt(i, m4); });
  scene.add(inst);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshBasicMaterial({ color: 0x07091a }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -50; scene.add(ground);

  // harbour: light columns reflected from the skyline
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 120), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } }, fog: false,
    vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
    fragmentShader: `uniform float time; varying vec2 vU; varying vec3 vW;
      float h(float x){ return fract(sin(x*91.7)*4375.5); }
      void main(){ float col = floor(vW.x*.9); float on = step(.55,h(col));
        float ripple = sin(vW.z*2.3 + time*1.6 + sin(vW.x*.7)*2.)*.5+.5;
        float fade = exp(-(vW.z-8.)*.05);
        vec3 c = vec3(.02,.03,.07) + on*ripple*fade*mix(vec3(1.,.65,.3),vec3(.9,.3,.8),h(col+3.))*.45;
        c += vec3(.06,.05,.14)*fade; gl_FragColor=vec4(c,1.); }`
  }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.05, 66); scene.add(water);

  // traffic: light streaks along the avenues
  const N = 260;
  const car = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), N);
  const cars = [];
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const lane = Math.floor(rand() * 4), dirn = rand() < 0.5 ? 1 : -1;
    cars.push({ x: rand() * 140 - 70, z: -lane * 26 + 4 + (dirn > 0 ? 0.8 : -0.8), v: dirn * (6 + rand() * 8) });
    car.setColorAt(i, col.set(dirn > 0 ? 0xff5a4a : 0xfff1d6));
  }
  scene.add(car);
  // neon blades
  const neonColors = [0xff3d9a, 0x38e1ff, 0xffb347, 0xb56bff];
  const neons = [];
  for (let i = 0; i < 18; i++) {
    const b = blocks[Math.floor(rand() * blocks.length)];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 3 + rand() * 4), new THREE.MeshBasicMaterial({ color: neonColors[i % 4], fog: true }));
    m.position.set(b[0] - b[2] / 2 + rand() * b[2], 3 + rand() * Math.min(b[3] - 4, 10), b[1] + b[4] / 2 + 0.05);
    scene.add(m); neons.push(m);
  }
  return {
    scene, camera,
    update(t, dt, px, py) {
      mat.uniforms.time.value = t; water.material.uniforms.time.value = t;
      cars.forEach((c, i) => { c.x += c.v * dt; if (c.x > 75) c.x -= 150; if (c.x < -75) c.x += 150; m4.makeTranslation(c.x, 0.5, c.z); car.setMatrixAt(i, m4); });
      car.instanceMatrix.needsUpdate = true;
      neons.forEach((n, i) => { n.visible = Math.sin(t * (1 + i * 0.3) + i) > -0.85; });
      const a = Math.sin(t * 0.05) * 0.18 + px * 0.08;
      camera.position.set(Math.sin(a) * 40, 7 + py * 3 + Math.sin(t * 0.13) * 0.5, 92);
      camera.lookAt(Math.sin(a) * 12, 16, -30);
    }
  };
}

/* ---------- II. Littoral: the dream of a non-place ---------- */
function roomLittoral() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf4d3e2, 30, 230);
  scene.add(skyDome(0x9fb3f2, 0xf6cfe0, 0xf4d3e2, new THREE.Vector3(-0.4, 0.12, -1), new THREE.Color(0xfff2c8), 24));
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshBasicMaterial({ color: 0xa9dcb2 }));
  field.rotation.x = -Math.PI / 2; scene.add(field);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ color: 0xb9d8ef }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(-230, 0.02, -120); scene.add(sea);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 600, 1, 1), new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 } }]),
    vertexShader: `#include <common>
      #include <fog_pars_vertex>
      varying vec2 vU; void main(){ vU=uv; vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <fog_pars_fragment>
      uniform float time; varying vec2 vU;
      void main(){ float y = vU.y*600. - time*9.; vec3 c = vec3(.70,.67,.78);
        float dash = step(.5,fract(y/8.))*step(abs(vU.x-.5),.012);
        float edge = step(abs(abs(vU.x-.5)-.44),.01);
        c = mix(c, vec3(1.,.97,.9), max(dash,edge)); gl_FragColor=vec4(c,1.);
        #include <fog_fragment>
      }`
  }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.03, -290); scene.add(road);

  const lamps = [];
  const pole = new THREE.MeshBasicMaterial({ color: 0x8d87a6 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 6, 6), pole); p.position.y = 3; g.add(p);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), pole); arm.position.set(-0.8, 6, 0); g.add(arm);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), glow); l.position.set(-1.5, 5.85, 0); g.add(l);
    g.position.set(5.6, 0, -i * 22); scene.add(g); lamps.push(g);
  }
  // a door standing alone in the field: the dreamcore threshold
  const door = new THREE.Group();
  const frameM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [[-0.75, 1.3, 0.14, 2.6], [0.75, 1.3, 0.14, 2.6], [0, 2.6, 1.64, 0.14]].forEach(([x, y, w, h]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), frameM); b.position.set(x, y, 0); door.add(b);
  });
  const light = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 2.5), new THREE.MeshBasicMaterial({ color: 0xfff8e0, fog: false }));
  light.position.set(0, 1.25, 0.01); door.add(light);
  door.position.set(-16, 0, -46); door.rotation.y = 0.5; scene.add(door);
  // red van silhouette, far ahead, never reached
  const van = new THREE.Group();
  const vb = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.6, 4.2), new THREE.MeshBasicMaterial({ color: 0xd2464f }));
  vb.position.y = 1.1; van.add(vb);
  const vw = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.5, 0.05), new THREE.MeshBasicMaterial({ color: 0x3b3550 }));
  vw.position.set(0, 1.45, 2.11); van.add(vw);
  van.position.set(2.1, 0, -70); scene.add(van);
  const clouds = [];
  for (let i = 0; i < 22; i++) clouds.push(cloud(scene, rand() * 500 - 250, 28 + rand() * 60, -100 - rand() * 280, 60 + rand() * 90, i % 3 ? 0xffffff : 0xffe4f0, 0.9));
  return {
    scene, camera, lowres: 0.38,
    update(t, dt, px, py) {
      road.material.uniforms.time.value = t;
      lamps.forEach(g => { g.position.z += 9 * dt; if (g.position.z > 8) g.position.z -= 16 * 22; });
      clouds.forEach((c, i) => { c.position.x += (0.6 + (i % 4) * 0.2) * dt; if (c.position.x > 260) c.position.x = -260; });
      van.position.z = -70 + Math.sin(t * 0.2) * 2;
      camera.position.set(-1.8 + px * 1.2, 1.7 + py * 0.5 + Math.sin(t * 1.7) * 0.03, 6);
      camera.lookAt(-1 + px * 3, 2.4, -60);
    }
  };
}

/* ---------- III. Townplace: archipelago of currents ---------- */
function roomTownplace() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x062630, 60, 190);
  scene.add(skyDome(0x031319, 0x0b3a45, 0x062630));
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshBasicMaterial({ color: 0x072c36 }));
  sea.rotation.x = -Math.PI / 2; scene.add(sea);

  const N = 14000, pos = new Float32Array(N * 3), seed = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { seed[i * 3] = rand() * 200 - 100; seed[i * 3 + 1] = rand() * 140 - 70; seed[i * 3 + 2] = rand(); }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, px: { value: DPR } },
    vertexShader: `uniform float time, px; attribute vec3 seed; varying float vA; varying float vT;
      vec2 flow(vec2 p){ return vec2(1.2 + .6*sin(p.y*.07), .9*sin(p.x*.05+p.y*.03) + .5*cos(p.x*.11)); }
      void main(){ float life = fract(seed.z + time*.05); vec2 p = seed.xy;
        for(int i=0;i<6;i++){ p += flow(p)*life*6.; }
        p.x = mod(p.x+100., 200.)-100.;
        vA = sin(life*3.1416); vT = seed.z;
        vec4 mv = modelViewMatrix*vec4(p.x,.15,p.y,1.); gl_Position=projectionMatrix*mv;
        gl_PointSize = px*(2.+3.*vA)*(90./-mv.z); }`,
    fragmentShader: `varying float vA; varying float vT; void main(){ vec2 d=gl_PointCoord-.5; float a = smoothstep(.5,0.,length(d))*vA;
        vec3 c = mix(vec3(.35,.95,.9), vec3(.98,.86,.62), step(.93,vT)); gl_FragColor=vec4(c*a*1.4,a); }`
  });
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 300);
  scene.add(new THREE.Points(pg, pm));

  scene.add(new THREE.HemisphereLight(0xcdeff0, 0x0b2a30, 1.4));
  const sun = new THREE.DirectionalLight(0xffe7c4, 2.2); sun.position.set(40, 60, 20); scene.add(sun);
  const paper = new THREE.MeshStandardMaterial({ color: 0xf1e6d2, flatShading: true, roughness: 1 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0xc9705a, flatShading: true, roughness: 1 });
  const islands = [];
  const spots = [[-38, -18, 7], [-8, -30, 5], [24, -14, 9], [46, 10, 5], [10, 16, 6], [-26, 18, 4.5], [-52, 4, 3.5]];
  spots.forEach(([x, z, r]) => {
    const g = new THREE.Group();
    const land = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.25, 1.6, 7), paper); land.position.y = 0.4; g.add(land);
    const n = Math.floor(r / 1.6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.28 + rand(), d = r * 0.45 * rand();
      const hs = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 1), paper); hs.position.set(Math.cos(a) * d, 1.6, Math.sin(a) * d); g.add(hs);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.7, 4), roofM); rf.rotation.y = 0.785; rf.position.set(hs.position.x, 2.35, hs.position.z); g.add(rf);
    }
    g.position.set(x, 0, z); g.rotation.y = rand() * 6; scene.add(g); islands.push(g);
  });
  // threads of relation: arcs with travelling light
  const thread = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 } },
    vertexShader: 'attribute float off; varying vec2 vU; varying float vO; void main(){ vU=uv; vO=off; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float time; varying vec2 vU; varying float vO; void main(){ float p = fract(time*.12+vO);
      float pulse = smoothstep(.08,0.,abs(vU.x-p)); float a = .16 + pulse*.9; gl_FragColor=vec4(vec3(1.,.88,.62)*a,a); }`
  });
  const links = [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5], [5, 0], [0, 6], [4, 1], [3, 4]];
  links.forEach(([a, b], i) => {
    const A = islands[a].position, B = islands[b].position;
    const mid = A.clone().add(B).multiplyScalar(0.5); mid.y = 6 + A.distanceTo(B) * 0.18;
    const curve = new THREE.QuadraticBezierCurve3(A.clone().setY(2), mid, B.clone().setY(2));
    const tg = new THREE.TubeGeometry(curve, 48, 0.09, 4, false);
    tg.setAttribute('off', new THREE.BufferAttribute(new Float32Array(tg.attributes.position.count).fill(i * 0.37), 1));
    scene.add(new THREE.Mesh(tg, thread));
  });
  return {
    scene, camera,
    update(t, dt, px, py) {
      pm.uniforms.time.value = t; thread.uniforms.time.value = t;
      islands.forEach((g, i) => { g.position.y = Math.sin(t * 0.5 + i) * 0.15; });
      const a = t * 0.025 + px * 0.3;
      camera.position.set(Math.sin(a) * 78, 52 + py * 8, Math.cos(a) * 78);
      camera.lookAt(0, 0, -2);
    }
  };
}

/* ---------- IV. F007: the sky château and the geometry of the wager ---------- */
function roomF007() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf8e6c8, 120, 420);
  scene.add(skyDome(0x3f7fd6, 0xbcd8f2, 0xf8e6c8, new THREE.Vector3(0.6, 0.35, -0.7), new THREE.Color(0xfff0c0), 60));
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
  scene.add(new THREE.HemisphereLight(0xdfefff, 0xc9a77a, 1.5));
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.6); sun.position.set(50, 60, -30); scene.add(sun);
  const M = (c, r = 0.9, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, flatShading: true });
  const stone = M(0xf4e7cf), slate = M(0x46557a, 0.7), gold = M(0xe3b654, 0.35, 0.8), rock = M(0x9c8570), grass = M(0x86b66a), hedge = M(0x4f8a4a), path = M(0xeadbbd);
  const world = new THREE.Group(); scene.add(world);
  const under = new THREE.Mesh(new THREE.ConeGeometry(22, 30, 11, 3), rock); under.rotation.x = Math.PI; under.position.y = -15; world.add(under);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 1.4, 11), grass); top.position.y = 0.7; world.add(top);
  const axis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 26), path); axis.position.set(0, 1.45, 6); world.add(axis);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(24, 0.1, 1.6), path); cross.position.set(0, 1.45, 10); world.add(cross);
  // parterre: mirror-symmetric hedge beds, Le Notre's order in miniature
  const bedGeo = new THREE.BoxGeometry(1, 0.6, 1);
  const beds = new THREE.InstancedMesh(bedGeo, hedge, 64); let bi = 0; const m4 = new THREE.Matrix4();
  for (let sx of [-1, 1]) for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    if ((r + c) % 2) continue;
    m4.makeScale(2.2, 1, 2.2); m4.setPosition(sx * (3.2 + c * 2.6), 1.7, 3 + r * 3); beds.setMatrixAt(bi++, m4);
  }
  beds.count = bi; world.add(beds);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.4, 16), M(0x9ccbe6, 0.2)); basin.position.set(0, 1.6, 10); world.add(basin);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 2.6, 6), M(0xe9f6ff, 0.1)); jet.position.set(0, 2.9, 10); world.add(jet);
  // château: corps de logis, pavilions, mansard roofs, towers
  function pavilion(w, h, d, x, z, roofH) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stone); b.position.set(x, 1.4 + h / 2, z); world.add(b);
    const rg = new THREE.CylinderGeometry(0.62, 1, roofH, 4, 1); rg.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(rg, slate); roof.scale.set(w * 0.72, 1, d * 0.72); roof.position.set(x, 1.4 + h + roofH / 2, z); world.add(roof);
    const f = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), gold); f.position.set(x, 1.4 + h + roofH + 0.25, z); world.add(f);
    // window rhythm
    const n = Math.max(2, Math.floor(w / 1.3));
    for (let i = 0; i < n; i++) for (let fl = 0; fl < Math.floor(h / 2.2); fl++) {
      const wdw = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.05), slate);
      wdw.position.set(x - w / 2 + (i + 0.5) * (w / n), 1.4 + 1.2 + fl * 2.2, z + d / 2 + 0.03); world.add(wdw);
    }
  }
  pavilion(12, 6, 5, 0, -8, 3.2);
  pavilion(4.4, 8, 5.6, 0, -7.6, 3.6);
  pavilion(6, 5, 4.4, -9, -7, 2.6); pavilion(6, 5, 4.4, 9, -7, 2.6);
  pavilion(3.6, 6.4, 3.6, -13.2, -6, 2.8); pavilion(3.6, 6.4, 3.6, 13.2, -6, 2.8);
  [[-15.6, -10], [15.6, -10]].forEach(([x, z]) => {
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 10, 12), stone); tw.position.set(x, 6.4, z); world.add(tw);
    const cn = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4.6, 12), slate); cn.position.set(x, 13.7, z); world.add(cn);
    const f = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), gold); f.position.set(x, 16.3, z); world.add(f);
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 8, 0, 6.29, 0, 1.57), gold); dome.position.set(0, 12.9, -7.6); world.add(dome);
  // satellite rocks, each its own small wager
  const sats = [];
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 + rand() * 2.5, 0), rock);
    const a = rand() * 6.28, r = 34 + rand() * 26; s.userData = { a, r, y: -8 + rand() * 24, sp: 0.02 + rand() * 0.03 };
    world.add(s); sats.push(s);
  }
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    const a = rand() * 6.28, r = 30 + rand() * 120;
    clouds.push(cloud(scene, Math.cos(a) * r, -26 + rand() * 18, Math.sin(a) * r, 40 + rand() * 60, 0xffffff, 0.95));
  }
  return {
    scene, camera,
    update(t, dt, px, py) {
      world.rotation.y = t * 0.03 + px * 0.25;
      world.position.y = Math.sin(t * 0.4) * 0.6;
      jet.scale.y = 1 + Math.sin(t * 3) * 0.08;
      sats.forEach(s => { const u = s.userData; s.position.set(Math.cos(u.a + t * u.sp) * u.r, u.y + Math.sin(t * 0.5 + u.a) * 1.2, Math.sin(u.a + t * u.sp) * u.r); s.rotation.x += dt * 0.1; });
      clouds.forEach((c, i) => { c.position.x += 0.8 * dt; if (c.position.x > 160) c.position.x = -160; });
      camera.position.set(0, 20 + py * 5, 88);
      camera.lookAt(0, 3, 0);
    }
  };
}

const rooms = [roomTST(), roomLittoral(), roomTownplace(), roomF007()];
const rts = rooms.map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
rooms.forEach((r, i) => { if (r.lowres) { rts[i].texture.minFilter = rts[i].texture.magFilter = THREE.NearestFilter; } });

const post = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postMat = new THREE.ShaderMaterial({
  uniforms: { tA: { value: null }, tB: { value: null }, p: { value: 0 }, dir: { value: 1 }, time: { value: 0 }, res: { value: new THREE.Vector2() }, lofiA: { value: 0 }, lofiB: { value: 0 } },
  vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `uniform sampler2D tA,tB; uniform float p,dir,time,lofiA,lofiB; uniform vec2 res; varying vec2 vU;
    float h(vec2 q){ return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453); }
    float n(vec2 q){ vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    vec3 samp(sampler2D t, vec2 uv, float lofi){ if(lofi<.5) return texture2D(t,uv).rgb;
      float ab = .0025; vec3 c = vec3(texture2D(t,uv+vec2(ab,0)).r, texture2D(t,uv).g, texture2D(t,uv-vec2(ab,0)).b);
      c *= .94+.06*sin(uv.y*res.y*1.4); c = mix(c, vec3(dot(c,vec3(.33))), .08); return c; }
    void main(){
      float sweep = dir>0. ? vU.x : 1.-vU.x;
      float m = sweep*.62 + n(vU*vec2(6.,9.))*.38;
      float e = smoothstep(p*1.3-.15, p*1.3, m);
      vec2 shift = vec2(dir*(1.-e)*(1.-p)*.04*step(.001,p)*step(p,.999),0.);
      vec3 a = samp(tA, vU + vec2(-dir*p*.06,0.), lofiA);
      vec3 b = samp(tB, vU + vec2(dir*(1.-p)*.06,0.) , lofiB);
      vec3 c = p>0. ? mix(b, a, e) : a;
      float edge = (1.-abs(e-.5)*2.)*step(.001,p)*step(p,.999); c += vec3(1.,.95,.85)*edge*.35;
      vec2 v = vU-.5; c *= 1.-dot(v,v)*.9;
      c += (h(vU*res+fract(time)*91.)-.5)*.035;
      gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
    }`
});
post.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  rooms.forEach((r, i) => {
    const s = (r.lowres || 1) * DPR;
    rts[i].setSize(Math.max(1, Math.floor(w * s)), Math.max(1, Math.floor(h * s)));
    r.camera.aspect = w / h;
    if (w / h < 0.8) r.camera.fov = (r.baseFov || (r.baseFov = r.camera.fov)) * 1.45;
    else if (r.baseFov) r.camera.fov = r.baseFov;
    r.camera.updateProjectionMatrix();
  });
  postMat.uniforms.res.value.set(w * DPR, h * DPR);
}
addEventListener('resize', resize); resize();

/* ---------- navigation state, shared with the DOM layer ---------- */
const state = { cur: +(document.documentElement.dataset.room || 0), next: -1, p: 0, dir: 1 };
let px = 0, py = 0, tpx = 0, tpy = 0;
addEventListener('pointermove', e => { tpx = e.clientX / innerWidth * 2 - 1; tpy = -(e.clientY / innerHeight * 2 - 1); });

window.__gallery = {
  go(target, dir) {
    if (state.next !== -1) { state.cur = state.next; state.next = -1; state.p = 0; }
    if (target === state.cur) return;
    state.next = target; state.dir = dir; state.p = reduced ? 1 : 0.0001;
    kick();
  },
  get index() { return state.next !== -1 ? state.next : state.cur; }
};

const clock = new THREE.Clock();
let t = 0, raf = 0;
function frame() {
  raf = 0;
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!reduced) t += dt;
  px += (tpx - px) * 0.04; py += (tpy - py) * 0.04;
  if (state.next !== -1) {
    state.p += dt / 1.35;
    if (state.p >= 1) { state.cur = state.next; state.next = -1; state.p = 0; }
  }
  const draw = [state.cur]; if (state.next !== -1) draw.push(state.next);
  draw.forEach(i => { rooms[i].update(t, reduced ? 0 : dt, px, py); renderer.setRenderTarget(rts[i]); renderer.render(rooms[i].scene, rooms[i].camera); });
  renderer.setRenderTarget(null);
  const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  postMat.uniforms.tA.value = rts[state.cur].texture;
  postMat.uniforms.lofiA.value = rooms[state.cur].lowres ? 1 : 0;
  postMat.uniforms.tB.value = state.next !== -1 ? rts[state.next].texture : rts[state.cur].texture;
  postMat.uniforms.lofiB.value = state.next !== -1 && rooms[state.next].lowres ? 1 : 0;
  postMat.uniforms.p.value = state.next !== -1 ? ease(state.p) : 0;
  postMat.uniforms.dir.value = state.dir;
  postMat.uniforms.time.value = t;
  renderer.render(post, postCam);
  if (!document.hidden && (!reduced || state.next !== -1)) kick();
}
function kick() { if (!raf) raf = requestAnimationFrame(frame); }
document.addEventListener('visibilitychange', kick);
kick();
document.documentElement.classList.add('gl-ready');
