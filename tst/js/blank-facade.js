// 白模修復（2026-12-25）：近景純白無貼圖建築改上程序立面。
//
// 根源（無頭 Chromium/SwiftShader 實測，沙箱數字）：
//  1. terrain-only.glb 的 PatchGrey：148 個地面層補洞方塊，無貼圖、
//     淺灰白，mergePatchGrey 合成一個 mesh 後在街面整片露白。
//  2. atlas 建築中無 UV 的 mesh：mergeAtlasBuildings 給零 UV、
//     材質本身無 map，合併後同樣是純色白盒。
// 修法：不新增 .glb、不改存檔。對上述 mesh 依世界座標重算 box UV
// （每公尺固定比例，樓層對齊世界高度），加每棟色差頂點色，換成
// 共用的程序立面材質（canvas 生成：店面玻璃、招牌帶、窗格、污漬）。
// 一種材質 + 一張 512² 貼圖，不增加 draw call（替換既有材質）。
// 回滾：?blankfacade=0 關閉，或 revert 本檔與 engine.js 兩處呼叫。
import * as THREE from 'three';

const params = new URLSearchParams(location.search);
export const BLANK_FACADE_ON = params.get('blankfacade') !== '0';

const TILE_W = 6, TILE_H = 4; // 公尺：一格貼圖 = 6m 寬 x 4m 高（一層）
let sharedMat = null;
export const blankFacadeStats = { meshes: 0, mats: 0, tris: 0, on: BLANK_FACADE_ON };

function facadeTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  // 兩層：下半店面層、上半住宅窗層（v 0-0.5 / 0.5-1 對應 2 層）
  x.fillStyle = '#b9b2a6'; x.fillRect(0, 0, 512, 512);
  // 磚面細噪點與色差
  for (let i = 0; i < 2600; i++) {
    const g = 150 + Math.random() * 60;
    x.fillStyle = `rgba(${g},${g - 6},${g - 14},0.35)`;
    x.fillRect(Math.random() * 512, Math.random() * 512, 3 + Math.random() * 6, 2);
  }
  // 上層（canvas 上半）：每層 2 個窗，窗框 + 冷氣機
  for (let k = 0; k < 2; k++) {
    const wx = 40 + k * 240;
    x.fillStyle = '#5c6670'; x.fillRect(wx, 40, 170, 140);
    x.fillStyle = '#3b444d'; x.fillRect(wx + 8, 48, 154, 124);
    x.fillStyle = 'rgba(170,190,205,0.35)'; x.fillRect(wx + 12, 52, 70, 116);
    x.fillStyle = '#d9d6cf'; x.fillRect(wx + 82, 48, 6, 124); x.fillRect(wx + 8, 106, 154, 5);
    x.fillStyle = '#cfcac0'; x.fillRect(wx + 110, 186, 56, 34); // 冷氣機
    x.fillStyle = '#8a857c'; x.fillRect(wx + 116, 192, 44, 22);
  }
  // 樓板線
  x.fillStyle = '#8f887d'; x.fillRect(0, 244, 512, 12);
  // 下層（canvas 下半）：招牌帶 + 店面玻璃 + 鐵閘
  const signs = ['#7a2e2a', '#2f4f6b', '#6b5a2a', '#3e5e3a'];
  x.fillStyle = signs[Math.floor(Math.random() * 4)]; x.fillRect(0, 262, 300, 52);
  x.fillStyle = signs[Math.floor(Math.random() * 4)]; x.fillRect(312, 262, 200, 52);
  x.fillStyle = 'rgba(240,230,200,0.55)';
  for (let i = 0; i < 6; i++) x.fillRect(24 + i * 44, 278, 26, 20);
  x.fillStyle = '#2b3036'; x.fillRect(16, 326, 280, 186);
  x.fillStyle = 'rgba(200,170,110,0.45)'; x.fillRect(24, 334, 264, 120); // 店內燈光
  x.fillStyle = '#9aa0a6'; for (let i = 0; i < 4; i++) x.fillRect(20 + i * 70, 326, 6, 186);
  x.fillStyle = '#7d8186'; x.fillRect(320, 326, 176, 186); // 鐵閘
  x.fillStyle = '#6a6e73'; for (let y = 330; y < 512; y += 9) x.fillRect(320, y, 176, 3);
  // 污漬：由上往下的水痕
  for (let i = 0; i < 18; i++) {
    const sx = Math.random() * 512, sy = Math.random() * 240, h = 60 + Math.random() * 180;
    const gr = x.createLinearGradient(0, sy, 0, sy + h);
    gr.addColorStop(0, 'rgba(60,55,48,0.28)'); gr.addColorStop(1, 'rgba(60,55,48,0)');
    x.fillStyle = gr; x.fillRect(sx, sy, 4 + Math.random() * 10, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function facadeMaterial() {
  if (sharedMat) return sharedMat;
  sharedMat = new THREE.MeshStandardMaterial({
    map: facadeTexture(), vertexColors: true, roughness: 0.92, metalness: 0,
    envMapIntensity: 0.5, side: THREE.DoubleSide,
  });
  sharedMat.name = 'BlankFacadeProc';
  blankFacadeStats.mats = 1;
  return sharedMat;
}

// 「白模」判定：無 map、非頂點色、Standard/Physical、偏亮且低彩度。
export function isBlankWhite(m) {
  if (!m || !m.isMeshStandardMaterial || m.map || m.vertexColors || !m.color) return false;
  const { r, g, b } = m.color;
  return Math.min(r, g, b) > 0.45 && Math.max(r, g, b) - Math.min(r, g, b) < 0.15;
}

const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// 依面法線選投影軸重算世界座標 UV；色差以三角形所在 8m 格雜湊。
function rebuildGeometry(mesh) {
  let g = mesh.geometry;
  if (g.index) { const ng = g.toNonIndexed(); g.dispose(); g = ng; mesh.geometry = g; }
  if (!g.attributes.normal) g.computeVertexNormals();
  mesh.updateMatrixWorld(true);
  const pos = g.attributes.position, n = pos.count, mw = mesh.matrixWorld;
  const uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i).applyMatrix4(mw);
    b.fromBufferAttribute(pos, i + 1).applyMatrix4(mw);
    c.fromBufferAttribute(pos, i + 2).applyMatrix4(mw);
    fn.subVectors(c, b).cross(v.subVectors(a, b)).normalize();
    const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
    const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
    const h = hash(Math.floor(cx / 8), Math.floor(cz / 8));
    const tint = [0.86 + h * 0.18, 0.84 + h * 0.14, 0.80 + (1 - h) * 0.14];
    const roof = ay > 0.7;
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c, o = (i + k) * 2;
      if (roof) { uv[o] = p.x / TILE_W; uv[o + 1] = 0.02; } // 屋頂取窗層牆色帶，不鋪窗
      else if (ax > az) { uv[o] = p.z / TILE_W; uv[o + 1] = p.y / (TILE_H * 2); }
      else { uv[o] = p.x / TILE_W; uv[o + 1] = p.y / (TILE_H * 2); }
      col[(i + k) * 3] = tint[0] * (roof ? 0.8 : 1);
      col[(i + k) * 3 + 1] = tint[1] * (roof ? 0.8 : 1);
      col[(i + k) * 3 + 2] = tint[2] * (roof ? 0.8 : 1);
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return n / 3;
}

// root 底下所有白模 mesh 換程序立面。filter(mesh) 可再收窄範圍。
export function applyBlankFacades(root, filter) {
  if (!BLANK_FACADE_ON || !root) return 0;
  const hits = [];
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    if (o.userData.blankFacade || !isBlankWhite(o.material)) return;
    if (filter && !filter(o)) return;
    hits.push(o);
  });
  const mat = facadeMaterial();
  for (const o of hits) {
    blankFacadeStats.tris += rebuildGeometry(o);
    o.material = mat; o.userData.blankFacade = true;
    blankFacadeStats.meshes++;
  }
  return hits.length;
}
