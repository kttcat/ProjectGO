# PERF-07 Three.js 升級評估（2026-12-06）

結論：可升級，目標 r187（three@0.187.0，2026-10-30 發布，當前最新穩定版）。Code 改動小，風險集中在視覺重調與驗證，不在 API 斷裂。建議 PERF-07 branch 直接 bump r187，本地分段 smoke（r170/r180/r187 語法＋載入），合併後重跑 PERF-01 同視角基線，PERF-08 再定 look target。

## 現況盤點（demo 實查）
- import map：three@0.160.0（three.module.js＋addons）。
- Addons：OrbitControls、GLTFLoader、DRACOLoader、KTX2Loader、RoomEnvironment、SkeletonUtils、BufferGeometryUtils.mergeGeometries。
- Draco decoder 與 KTX2 transcoder 路徑硬編 0.160.0 CDN。
- renderer：WebGLRenderer、PCFSoftShadowMap、ACESFilmicToneMapping；PMREM fromScene(new RoomEnvironment(renderer))。
- ktx2.detectSupport(renderer) 同步版；texture.colorSpace 已用 SRGBColorSpace（無舊 encoding API）。
- InstancedMesh 用於外圍城市（setColorAt＋instanceMatrix）；未用 BatchedMesh。
- THREE.Clock 一處（主迴圈 dt）。
- 無 envMapIntensity、無 matrixAutoUpdate=false、無 FileLoader.load 回傳值依賴、無 WebGPU/TSL。

## 必須改的（r160→r187）
1. import map 與 Draco/KTX2 路徑版本同步 bump 到 0.187.0（四處字串）。
2. PCFSoftShadowMap → PCFShadowMap：r182 起 WebGLRenderer 已棄用 PCFSoft（PCF 現在本身就是 soft）。陰影外觀會變，PERF-03 量測要在升級後重跑。
3. THREE.Clock → Timer 或 performance.now 自算 dt：r183 Clock 棄用（仍可用但會警告）。
4. new RoomEnvironment(renderer) → new RoomEnvironment()：renderer 參數為舊式寫法；r183 RoomEnvironment 場景位置已改，PMREM 光照結果不同。

## 視覺風險（PERF-08 處理，不擋升級）
- r181：PBR 能量守恆改善，roughness > 0.5 的材質變亮；PMREM 反射改善。建築材質 metallic 0、Bryce metallic 0.5，兩者都會受影響。
- r183：RoomEnvironment 位置改版，環境光方向/強度感受不同。
- r184：背景/環境貼圖旋轉與物件旋轉對齊；demo 未旋轉環境貼圖，影響低。
- r187：PMREM 改 cube render target，品質提高、材質外觀略變；CubeUVReflectionMapping 移除（demo 未直接用）。
- r188（未發布/開發中）有 HemisphereLight/AmbientLight 加 specular、AO 多次反彈等更大光照變化；目標停在 r187 可避開這一波。

## 不受影響的
- WebGL1 於 r163 移除：demo 已是 WebGL2 路徑，iPhone Safari 支援 WebGL2，無需 fallback。
- GLTFLoader r176 移除 WebP/AVIF 偵測：資產為 JPEG/KTX2/Draco，不受影響。節點名 sanitize 行為未變，Bryce 脊椎名修復（mixamorigSpine）繼續有效。
- KTX2Loader.detectSupportAsync 棄用只影響 WebGPU 初始化路徑；demo 同步 detectSupport(renderer) 正確。
- BatchedMesh r166 起需 addInstance：demo 未用；升級後 PERF-02 後續若改用 BatchedMesh 才需注意。

## 驗證計畫
1. branch perf-07-three-upgrade：四處版本字串＋PCFShadowMap＋Clock 替換＋RoomEnvironment 參數移除。
2. 靜態：模組語法檢查（抽 module script node --check）；GLB/KTX2/Draco 載入 smoke（headless 解析 ulite-ktx2-fixed 與 Bryce）。
3. 同視角重跑 PERF-01 基線（出生點視角對照 Draw Calls 256／幾何 340 基線），PERF-03 shadow A/B 在新陰影類型下重測。
4. 實機/瀏覽器檢查由 uyu 做（既定分工）；視覺差異記錄進 PERF-08，不在 PERF-07 調光。

## 工作量
Code 半天內；主要成本是驗證與 PERF-08 視覺重調。無資產重做、無 .glb 變更。

來源：Three.js Migration Guide（mrdoob/three.js wiki，2026-12-06 查閱）；npm three 最新版 0.187.0（2026-10-30）。
