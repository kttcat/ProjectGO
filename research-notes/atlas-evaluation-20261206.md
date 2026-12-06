# 建築 Texture Atlas 評估（2026-12-06）

結論：技術可行，但收益要先量。現行出生點視角 Draw Calls 256（剔除後），atlas 的理論上限是把 1,678 primitives 壓到個位數材質；實際收益取決於瓶頸是否為 draw call。建議先做小樣本驗證（單圖磚 4D 或 50 棟），量同視角數字再決定全量。

## 實查數據（ulite GLB）
- meshes 644、primitives 1,678、materials 1,531、textures/images 1,528（JPEG 1,499、PNG 29）。
- 材質重用：除 PatchGrey（148 primitives）外每個 material 只用一次——按材質合併對建築無效，atlas 是唯一降 draw call 的路。
- 1,530 primitives 有 TEXCOORD_0，可重映射 UV 進 atlas。

## 做法
1. 離線打包：1,528 張貼圖排進 atlas（預估 4–8 張 4096²，含 padding 防 bleeding），重寫每棟 UV 到 atlas 子區。
2. 合併：同 atlas 材質的 primitives 按圖磚/cell 合併 geometry（碰撞走獨立 JSON，不受影響；raycast 目標需保留 cell 粒度）。
3. KTX2：atlas 轉 ETC1S；padding 需 ≥16px 避免 mip bleeding；NPOT 規則不變（atlas 為 2 次方，無 NPOT 問題）。
4. 產出新 .glb（新檔名走 R2），舊檔保留可回退。

## 風險
- 貼圖解析度：atlas 內每棟分到的像素若小於原圖，近看立面糊化；4096²×8 估算總像素與現行 1,528 張原圖同級，但排版效率約 70%，需實測。
- UV 重映射錯誤會整棟貼錯面；需逐棟截圖抽查（固定機位）。
- 合併後 frustum culling 粒度變粗（cell 級），遠景三角面可能上升；cell 切分要平衡。

## 驗收
小樣本（4D 65 棟）先行：同視角 Draw Calls／三角面／FPS 對照現行基線（256／340），立面近看不糊於現行，才推全量。
