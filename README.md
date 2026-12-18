# PJGO:TST / Townplace

[繁體中文](#繁體中文)

Play in your browser, no install:

- 🏡 **Townplace** — papercraft village. 📣 One verb: give orders (🌾 food, 🪵 wood, 🔨 build). 📱 One-handed on mobile. → https://kttcat.github.io/ProjectGO/townplace/
- 🏙️ **Tsim Sha Tsui 3D** — 460 real buildings. 🚶 Walk, 🚗 drive, ✈️ fly. → https://kttcat.github.io/ProjectGO/tst/

**Want your own city?** Fork the base, swap in your data: [three steps](#fork-it-your-city-in-three-steps). Tsim Sha Tsui is just the demo. Townplace is where the rules get tested first.

## PJGO:TST (Tsim Sha Tsui)

750 x 1200 m, 460 real buildings, start at the Star Ferry Pier plaza. Web prototype first; Unreal Engine 5.8 / stable 6.0 later ("UE6" in old notes = that target, not a current engine).

- 🚶🚗✈️ Walk, drive, fly (cars, motorcycles)
- 🍜🛏 Eat, sleep, wander; a room, outfits, NPCs, a dog
- ☀️🌙 Day/night, real sun position
- 🎚 Quality: Full / Lite / uLite

⌨️ WASD move · Shift run · Space fly · F vehicle · E interact · J punch

Map data: building geometry from the Hong Kong Lands Department Open3Dhk 3D map data (CSDI / Hong Kong Map Service 2.0), free to use with attribution to the Government of the Hong Kong Special Administrative Region.

## Townplace

Papercraft village, slow pace, no harsh failure. Setting: Yuen Long farmland (fish ponds, fields, village houses, ancestral hall), Shenzhen Bay skyline across the water.

Rules validated so far:

- 🌾 **Village loop**: gather, build, seasons. ❄️ Winter eats more food; purification halves that penalty.
- ⛩️ **Shrine + island**: shrine after the campfire; island visit flow and DNA card work.
- ❤️ **Health (optional)**: Apple Health via iOS Shortcuts → bonuses. Not part of win/lose; skip it and the game still works.
- 🏔 **Distant scenery**: three layered depths (Shenzhen Bay silhouette, fog on the main island; shrine layer in progress).
- 📱 **Mobile UI**: bottom drawer, 44px buttons, one hand.

Progress = milestones (loop, content, controls, performance). No promotion until it hits the bar.

## Development

- One ticket, one branch; the PR is the code review. Main is branch-protected: merges go through PRs, force pushes are blocked.
- Performance has a budget: the distant silhouette is one draw call, and changes ship with three-view measurements.
- Offline tools check glTF/atlas assets before they enter the repo.

## Fork it: your city in three steps

The city-specific parts live in data, not engine code. To point the demo at another city:

1. **Fork and publish.** Fork this repo and enable GitHub Pages on your fork; the demo runs as static files, no build step.
2. **Rebake the city data.** Prepare your city's building/terrain GLBs plus `roads.json`, `buildings-collision.json`, and `buildings-aabb.json` in the same shapes as the Tsim Sha Tsui pack, and host the GLBs on your own static host (they are not stored in the repo). There is no one-click importer yet — this step is manual data work, and the licence/redistribution terms of your source data are yours to verify.
3. **Declare the city in `tst/manifest.yaml`.** Set the city id/name, `source` licence and attribution, `origin`/`spawn` coordinates, `assets.baseUrl`, POIs, and signs (schema: [`docs/manifest-schema.md`](docs/manifest-schema.md)), then check it with `python3 tools/validate_pack.py tst/manifest.yaml`. The engine reads the manifest at load and falls back to built-in defaults if it fails.

## Tech

Three.js r160, Blender (map cleanup), GitHub Pages. 3D models are served to the demo from Cloudflare R2 and are not stored in this repo.

## License

MIT covers the code in this repo only, not the assets: character models are Mixamo assets (royalty-free use, no redistribution), map geometry is Open3Dhk data (see Map data above), and the homepage Live2D character (Haru) plus Cubism Core runtime are Live2D Inc. property under Live2D's own terms, not MIT. Full per-asset list: [`docs/ASSETS.md`](docs/ASSETS.md).

## Open source contributions

[@kttcat](https://github.com/kttcat) also keeps Floor 007 in [SAO 100 Floors](https://github.com/waterdolphinkiller/sao-100-floors); contribution PRs merged there.

[![SAO 100 Floors Floor 007 keeper card](https://waterdolphinkiller.github.io/sao-100-floors/cards/kttcat.svg)](https://github.com/waterdolphinkiller/sao-100-floors)

## Contact / collaboration

Bug or idea: [Issues](https://github.com/kttcat/ProjectGO/issues) / [Discussions](https://github.com/kttcat/ProjectGO/discussions). Want to fork a city: say which city, what data, what you want to build.

---

# 繁體中文

打開瀏覽器不用安裝：

- 🏡 **Townplace**——紙雕村落。📣 只做一件事：下令（🌾採糧、🪵採木、🔨建造）。📱 手機單手玩。→ https://kttcat.github.io/ProjectGO/townplace/
- 🏙️ **尖沙咀 3D**——460 棟真實建築，🚶步行、🚗開車、✈️飛行。→ https://kttcat.github.io/ProjectGO/tst/

**想做自己的城市？** Fork 底圖、換上你的數據：[三步驟](#fork-換你的城市三步驟)。尖沙咀只是示範。Townplace 是測試玩法的地方。

## PJGO:TST（尖沙咀）

750 × 1200 米、460 棟真建築，由天星碼頭廣場出發。先做網頁版，之後 Unreal Engine 5.8／穩定 6.0（舊文件「UE6」指這個目標，不是現行引擎）。

- 🚶🚗✈️ 步行、開車、飛行（汽車、摩托車）
- 🍜🛏 吃飯、睡覺、閒逛；有房間、換裝、NPC、一隻狗
- ☀️🌙 日夜循環，太陽位置依真實位置
- 🎚 畫質三檔：Full／Lite／uLite

⌨️ WASD 移動 · Shift 奔跑 · Space 飛行 · F 上下車 · E 互動 · J 出拳

地圖資料：建築幾何取自香港地政總署 Open3Dhk 3D 地圖資料（空間數據共享平台 CSDI／香港地圖服務 2.0），註明來源為香港特別行政區政府即可免費使用（商業與非商業皆可）。

## Townplace

紙雕村落，節奏慢，失敗不會受到重罰。背景：元朗農村（魚塘、田、村屋、祠堂），隔水望深圳灣。

目前已驗證的規則包括：

- 🌾 **村落循環**：採集、建造、季節。❄️ 冬天食物消耗較多，淨化可減半懲罰。
- ⛩️ **神社＋神道島**：營火後建造神社；造訪流程與 DNA 卡已完成。
- ❤️ **健康（可選）**：Apple 健康經 iOS 捷徑同步換加成。不計入勝負，不連結也能玩。
- 🏔 **遠景**：三層景深（深圳灣剪影、主島霧層；神社那一層製作中）。
- 📱 **手機介面**：底部抽屜、44px 按鈕、單手玩。

進度以里程碑衡量（循環、內容、操作、效能）。未達門檻，不宣傳。

## 開發方式

- 一個 ticket 一條 branch，PR 就是 code review；main 有分支保護，要 PR 才能合併、擋 force push。
- 效能有預算：遠景剪影一張圖一個 draw call，改動附三視角量測。
- 離線工具檢查 glTF／atlas，資產進版前先驗。

## Fork 換你的城市：三步驟

城市專屬的部分在資料、不在引擎程式碼。把 demo 換成另一座城市：

1. **Fork 並發佈。** Fork 這個 repo，在你的 fork 開 GitHub Pages；demo 是純靜態檔案，沒有 build 步驟。
2. **重烤城市資料。** 準備你城市的建築／地形 GLB，以及同格式的 `roads.json`、`buildings-collision.json`、`buildings-aabb.json`，GLB 放你自己的靜態主機（不進 repo）。目前沒有一鍵匯入工具——這一步是手動資料工作，來源資料的授權與再分發條款要自己核實。
3. **在 `tst/manifest.yaml` 宣告城市。** 填城市 id／名稱、`source` 授權與標示、`origin`／`spawn` 座標、`assets.baseUrl`、POI 與標示牌（schema 見 [`docs/manifest-schema.md`](docs/manifest-schema.md)），再跑 `python3 tools/validate_pack.py tst/manifest.yaml` 驗證。引擎載入時讀 manifest，失敗會降級用內建預設。

## 技術

Three.js r160、Blender（地圖修補）、GitHub Pages；3D 模型由 Cloudflare R2 提供給 demo 使用，不存放在這個 repo 裡。

## 授權

MIT 只覆蓋這個 repo 裡的程式碼，不包括素材：角色模型是 Mixamo 素材（免版稅使用、不可再分發），地圖幾何是 Open3Dhk 資料（見上方地圖資料），首頁 Live2D 角色（Haru）與 Cubism Core runtime 是 Live2D Inc. 專有、依 Live2D 條款使用，不在 MIT 範圍。逐項清單見 [`docs/ASSETS.md`](docs/ASSETS.md)。

## 開源貢獻

[@kttcat](https://github.com/kttcat) 在 [SAO 100 Floors](https://github.com/waterdolphinkiller/sao-100-floors) 擔任第 7 層層主，那邊的 PR 已合併。

[![SAO 100 Floors 第 7 層層主卡](https://waterdolphinkiller.github.io/sao-100-floors/cards/kttcat.svg)](https://github.com/waterdolphinkiller/sao-100-floors)

## 聯絡／合作

有 bug 或想法：[Issues](https://github.com/kttcat/ProjectGO/issues)／[Discussions](https://github.com/kttcat/ProjectGO/discussions)。想 fork 城市：請說明哪個城市、什麼數據、想做什麼。

