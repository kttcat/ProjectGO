# ProjectGO / Townplace

[繁體中文](#繁體中文)

Play in your browser, no install:

- 🏡 **Townplace** — a papercraft, healing, all-ages village builder. Lead villagers to gather, build, and grow a settlement through the seasons. Mobile-first, one-handed. → https://kttcat.github.io/ProjectGO/townplace/
- 🏙️ **Tsim Sha Tsui 3D walk** — walk, drive, or fly across 460 real Hong Kong buildings. → https://kttcat.github.io/ProjectGO/tst/

**Want a city of your own?** Tsim Sha Tsui is the first demo of a forkable city base plus systems — a runnable, modifiable 3D city foundation others can take and build their own city on. Jump to [Fork it: your city in three steps](#fork-it-your-city-in-three-steps). Townplace's role is a **gameplay-rules validator**: prove the rules are fun and playable there first, then decide the shape of the full game.

## ProjectGO (Tsim Sha Tsui)

Explore Tsim Sha Tsui in your browser. You start at the Star Ferry Pier plaza, then walk, drive, ride, or fly across a 750 x 1200 m map with 460 real buildings. This web demo validates the core interactions. Long-term engine route: web prototype first, then Unreal Engine 5.8 toward a stable 6.0 — "UE6" in older notes refers to that future target, not a current engine.

- Walk / drive / fly, with cars and motorcycles
- Eat, sleep, wander — a personal room, outfit changes, NPCs, and a pet dog
- Day and night with real sun positions
- Three quality tiers for desktop and mobile: Full / Lite / uLite

Controls: WASD to move, Shift to run, Space to toggle flight, F to enter/exit vehicles, E to interact, J to punch.

Map data: building geometry from the Hong Kong Lands Department Open3Dhk 3D map data (CSDI / Hong Kong Map Service 2.0), free to use with attribution to the Government of the Hong Kong Special Administrative Region.

## Townplace

A papercraft town folds up from the ground. Lead your villagers to gather, build, and grow a settlement season by season. Slow pace, no punishing failure — the point is the feeling of settling down.

The theme draws on Hong Kong's Northern Metropolis: a countryside becoming a city. The main island is a Yuen Long farming village — fish ponds, fields, village houses, and an ancestral hall. Looking out across the plain and water, the Shenzhen Bay skyline sits on the far shore. Village in the foreground, city in the distance; your settlement grows between the two.

Rules validated so far:

- **Settlement management**: gathering, building, villager roles, and seasonal cycles; winter raises food consumption, and purification facilities can claw back half the seasonal penalty.
- **Shrine and Shinto island**: the shrine is a settlement facility (built after the campfire) with bonding lines and an achievement for worship; the Shinto island records its character on a DNA card, with a working visit flow.
- **Health levelling**: optional Apple Health link (via iOS Shortcuts) turns steps, exercise, and sleep into multi-track bonuses — health data is an optional input, never part of the core win/lose loop, and the game is fully playable without it.
- **Three Distances scenery**: distant layers arranged with the viewing logic of Chinese landscape painting (high, deep, and level distance) — the level-distance silhouette across Shenzhen Bay and the deep-distance low-saturation fog on the main island are done; the shrine's high distance is in progress. It borrows the viewing logic, not the antique look.
- **Mobile UI**: bottom drawer with grouping, 44px buttons, mis-tap protection, one-handed play.

Townplace progress is measured by milestones (core loop, content volume, controls, performance); promotional material waits until the build reaches the threshold.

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

ProjectGO's spec-first, community co-creation approach is also tested in external projects: the maintainer participates as [@kttcat](https://github.com/kttcat) in [SAO 100 Floors](https://github.com/waterdolphinkiller/sao-100-floors), as keeper of Floor 007, with merged contribution PRs.

[![SAO 100 Floors Floor 007 keeper card](https://waterdolphinkiller.github.io/sao-100-floors/cards/kttcat.svg)](https://github.com/waterdolphinkiller/sao-100-floors)

## Contact / collaboration

Questions, bug reports, and city-pack ideas: open a [GitHub Issue](https://github.com/kttcat/ProjectGO/issues) or start a [Discussion](https://github.com/kttcat/ProjectGO/discussions). For collaboration on a forkable city base, 3D web prototypes, or a city pack for your own place, the same channels are the front door — describe your city, your data source, and what you want to build.

---

# 繁體中文

打開瀏覽器就能玩，不用安裝：

- 🏡 **Townplace**——紙雕風、治療系、全年齡的小鎮經營。帶村民採集、蓋房，看村子一季一季長大。手機單手可玩。→ https://kttcat.github.io/ProjectGO/townplace/
- 🏙️ **尖沙咀 3D 漫遊**——在 460 棟真實香港建築之間走路、開車、飛行。→ https://kttcat.github.io/ProjectGO/tst/

**想做你自己的城市？** 尖沙咀是「可 fork 城市底圖＋系統」的第一個示範：一套能跑、能改的 3D 城市基礎，別人可以拿去做自己的城市。請看下方「Fork 換你的城市：三步驟」。Townplace 的定位是**玩法規則驗證器**：先用它把規則驗證到好玩、可玩，再決定完整遊戲的形狀。

## ProjectGO（尖沙咀）

在瀏覽器裡逛尖沙咀。你一開始站在天星碼頭前廣場，接著可以在 750 × 1200 公尺的地圖上走路、開車、騎車、飛行，穿過 460 棟真實建築。這個網頁 demo 是先拿來驗證核心互動的原型。長期引擎路線：先網頁原型，再朝 Unreal Engine 5.8／穩定 6.0 推進——舊文件寫的「UE6」指這個未來目標，不是現行引擎。

- 走路／開車／飛行，有汽車跟機車
- 吃飯、睡覺、閒晃——有個人房間、換裝、NPC 跟一隻寵物狗
- 白天和夜晚，太陽位置是真的
- 桌面跟手機三檔畫質：Full／Lite／uLite

操作：WASD 移動、Shift 跑、Space 切換飛行、F 上下車、E 互動、J 出拳。

地圖資料：建築幾何取自香港地政總署 Open3Dhk 3D 地圖資料（空間數據共享平台 CSDI／香港地圖服務 2.0），註明來源為香港特別行政區政府即可免費使用（商業與非商業皆可）。

## Townplace

紙雕小鎮從地面摺起來。你帶著村民採集、建造、經營一座據點，看它一季一季長大。節奏慢、沒有懲罰性的失敗，重點是「住下來」的感覺。

主題意象取自香港北部都會區：由農村發展成都市的過程。主島是元朗的農村村落——魚塘、田野、村屋與祠堂的尺度；站在島上往遠處望，越過平原與水面，是深圳灣對岸的城市天際線。農村在近處、都市在遠景，玩家經營的據點正處在兩者之間，看著村落一季一季長大，也看著遠方的城市一直在那裡。

目前已驗證的規則包括：

- **據點經營**：採集、建造、村民分工與季節循環；冬季食物消耗上升，淨化設施可拉回一半季節負倍率。
- **神社與神道島**：神社是據點設施（營火之後建造），參拜有羈絆台詞與成就；神道島以 DNA 卡記錄島嶼性格，造訪流程已通。
- **健康練等**：可選連結 Apple 健康資料（經 iOS 捷徑同步），步數、運動、睡眠轉成多軌練等加成——健康數據是可選輸入，不進核心勝負迴圈，不連也完全可玩。
- **三遠風景**：借中國山水畫的觀看邏輯（高遠、深遠、平遠）安排遠景層次——城外平遠剪影（望向深圳灣的遠景層）、主島深遠低飽和與霧鎖腰已完成，神社高遠進行中。取的是觀看邏輯，不是仿古造型。
- **手機介面**：底部抽屜加分組、按鈕 44px、防誤觸，單手可玩。

Townplace 的完成度以里程碑衡量（核心迴圈、內容量、操作、效能），宣傳素材等成品到門檻才做。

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

ProjectGO 的規格先行與社群共創做法，也在外部專案實地驗證：維護者以 [@kttcat](https://github.com/kttcat) 身分參與 [SAO 100 Floors](https://github.com/waterdolphinkiller/sao-100-floors) 規格共創，擔任第 7 層「常夏賭場與怪物鬥技場」層主，貢獻 PR 已合併。

[![SAO 100 Floors 第 7 層層主卡](https://waterdolphinkiller.github.io/sao-100-floors/cards/kttcat.svg)](https://github.com/waterdolphinkiller/sao-100-floors)

## 聯絡／合作

問題、bug 回報、城市包想法：開 [GitHub Issue](https://github.com/kttcat/ProjectGO/issues) 或到 [Discussions](https://github.com/kttcat/ProjectGO/discussions) 開串。想合作可 fork 城市底圖、3D 網頁原型，或為你的地方做一個城市包，也走同樣入口——寫明你的城市、資料來源、想做什麼。

