# PERF-08 Look Target（2026-12-06，r187 後）

目的：固定 ProjectGO 的顏色／光照／霧基準，讓後續模型工作（atlas、灰盒、夜燈、街道物件、樹木）有同一把尺。基準以現行 DAY/NIGHT preset 為準，r187 的光照變化只做補償調整，不重做美術方向。

## 現行基準（demo 實查）
- Tone mapping：ACESFilmic，exposure 日 1.0／夜 1.15。
- DAY：bg/fog 0x87b5d6；hemi sky 0xbfd9ff、ground 0x8a7a5a、強度 0.9；sun 0xfff2dd、強度 2.0；fogWall 白；winGlow 0.15。
- NIGHT：bg/fog 0x0a0e1a；hemi sky 0x334466、ground 0x2a2620、強度 0.45；sun 0x9db8ff、強度 0.5；fogWall 0x5a6b80；winGlow 1.4。
- 環境：RoomEnvironment PMREM（scene.environment），無 environmentIntensity 覆寫（預設 1）。
- 霧：線性 Fog，near = maxDim*1.6、far = maxDim*4.5，顏色跟隨 bg。
- 陰影：PCFShadowMap（r187），normalBias 0.3（PERF-03），1024 map。

## r187 補償原則
- r181 粗糙材質變亮：先量再調。固定機位截圖對照 r160 基準圖；若建築立面整體偏亮，第一手段降 DAY exposure（1.0→0.95）或 scene.environmentIntensity（1→0.9），二選一，不同時動。
- r183 RoomEnvironment 位置改版＋r187 PMREM cube 化：環境光方向感改變，Bryce（metallic 0.5）最敏感；以 Bryce 臉部與紅衫為校準物，不以建築為準。
- 夜間 winGlow 1.4 維持；夜景變亮先查 hemi 0.45，不動 winGlow。
- AgX：不採用。ACES 已開且基準圖以 ACES 調，換 AgX 等於重做基準，另案評估。

## 固定機位（截圖對照用）
1. 出生點碼頭廣場面朝維港（SPAWN_RAW 220,465）。
2. 廣東道密集街景（PERF-01 機位）。
3. 高空全景。
4. 海港邊。
每機位日／夜各一張；對照項目：立面亮度、地面洗白程度、天空色、霧牆可見度、Bryce 膚色與紅衫。

## 驗收
- uyu 實機看四機位日夜截圖，確認與 r160 基準無不可接受偏移；補償值（exposure 或 environmentIntensity）只准動一項，動完重截同機位。
- PERF-03 陰影數字在 r187 新陰影類型下重測後，normalBias 是否維持 0.3 再定。
