# ProjectGO

<img width="960" height="540" alt="image" src="https://github.com/user-attachments/assets/575d4fd1-5784-4ff6-a69e-3f29140f35e8" /> 
<img width="960" height="540" alt="image" src="https://github.com/user-attachments/assets/b46223bf-e45b-4383-a279-1d47d1fe0fd9" /> 
<img width="960" height="540" alt="image" src="https://github.com/user-attachments/assets/e425b33b-4aea-4bd7-9ea6-15c5c8cbc2e0" />

<img width="960" height="540" alt="image" src="https://github.com/user-attachments/assets/0e14a3fa-5cc2-4f1d-9c00-092ed31d921c" />







Interactive 3D city prototypes built with Web + Three.js, exploring how public spatial data, real-time simulation, and urban design can verify each other. Two separate prototypes live here: a walkable Tsim Sha Tsui street demo, and Townplace, a demonstration world and place for connection.

MAIN UPDATE: https://github.com/kttcat/ProjectGO/pull/392

[繁體中文](#繁體中文)

Play in your browser, no install:

- 🏡 **Townplace** — papercraft village. 📣 One verb: give orders (🌾 food, 🪵 wood, 🔨 build). 📱 One-handed on mobile. → https://kttcat.github.io/ProjectGO/townplace/
- 🏙️ **Tsim Sha Tsui 3D** — 460 real buildings. 🚶 Walk, 🚗 drive, ✈️ fly. → https://kttcat.github.io/ProjectGO/tst/

**Want your own city?** Fork the base, swap in your data: [three steps](#fork-it-your-city-in-three-steps). Tsim Sha Tsui is the street-level demo; Townplace is the demonstration world of the-seed — a place to show the system and connect people, not a product for sale.

## ProjectGO:TST (Tsim Sha Tsui)

The default city is ten Lands Department 3D tiles inside a 3.0 x 1.8 km frame, streamed around the player, with a baked walking surface, moving traffic and generic shopfronts (windows, rooms, shops, signs and vehicles are procedural, not survey data). `?tiles=0` opens the earlier two-tile map: 750 x 1200 m, 460 real buildings reconciled against the source data, with 148 ground-level / podium repairs so the city massing lands as a walkable street interface at eye height. Start at the Star Ferry Pier plaza. Current stack: Web + Three.js in the browser, no install.

- 🚶🚗✈️ Walk, drive, fly (cars, motorcycles)
- 🍜🛏 Eat, sleep, wander; a room, outfits, NPCs, a dog
- ☀️🌙 Day/night, real sun position
- 🎚 Quality: Full / Lite (uLite = load-failure fallback)

⌨️ WASD move · Shift run · Space fly · F vehicle · E interact · J punch

Map data: building geometry from the Hong Kong Lands Department Open3Dhk 3D map data (CSDI / Hong Kong Map Service 2.0), free to use with attribution to the Government of the Hong Kong Special Administrative Region. Train data: MTR Corporation Limited, via DATA.GOV.HK (the Hong Kong Special Administrative Region Government open data portal); intellectual property belongs to MTR Corporation Limited, provided under the [DATA.GOV.HK Terms of Use](https://data.gov.hk/en/terms-and-conditions).

## Townplace

Papercraft village, slow pace, no harsh failure. Townplace is the demonstration world of the-seed: an urban-fantasy, healing papercraft setting (Yuen Long farmland — fish ponds, fields, village houses, ancestral hall — with the Shenzhen Bay skyline across the water) that shows the world-pack system in a real place. Cities and systems are split into claimable, verifiable modules declared in a manifest and checked by validation before they enter the world.

The village island is lit as stylized PBR in HDR, under the same morning as Littoral's tidal page: the sky is the light source, water is painted in dabs, and there is one real sun shadow. Everything is computed in the page, with no texture files. Comic ink lines stay in the interface; the 3D has no outlines. `?pbr=0` brings back the earlier toon look.

**Ocean line** ([`townplace/?region=ship`](https://kttcat.github.io/ProjectGO/townplace/?region=ship)) — a separate scene in the same surface. The ship never lands: fish, cook and talk by day, count heads against the register at night. Two made-up villages, 彩澳 and 展灣, are seen from the water only: their shores are real OpenStreetMap coastlines cut up, turned, shrunk and joined into places that do not exist (`tools/ship-coast/`). WASD or a thumb steers, walks and fishes; one button is enough to land a fish, and the line never breaks. The crew hand each other things and words through you: three errands make a ring, and each new pair you connect hangs a flag on the ship. Own save, own renderer; the village is untouched.

Its pages are comic panels with big buttons, made for a thumb: crew portraits (photographed in code from the same 3D people who stand on deck), a recipe book of 45 cards, and a radio. BIG CHUM, a Townplace crew member on the shore shift, minds channel six and tells the story in five short calls ([`?region=ship&radio=1`](https://kttcat.github.io/ProjectGO/townplace/?region=ship&radio=1)). A card or a call is only ever words: no stats, no draws, nothing for sale. Pages are React 19 without a build step; the picture, the rules and everything per-frame stay plain JavaScript.

**Six stories at roll call** — everybody on board gives the same short answer when counted, every night. Each answer turns out to be literally true, and that is the story: 灶姐, 老舵, 燈婆, 阿默, 網仔 on deck, and BIG CHUM on channel six. What you did by day decides who has something to say; one a night, about two minutes each, with one small thing to do that cannot be failed. Afterwards their answer changes and something small stays on deck. Costs no lamp oil, gives no stats. Read one at once with [`?region=ship&story=stove`](https://kttcat.github.io/ProjectGO/townplace/?region=ship&story=stove). Spec in [`docs/crew-stories.md`](docs/crew-stories.md) (Chinese).

**One of the crew** ([`townplace/?region=crew`](https://kttcat.github.io/ProjectGO/townplace/?region=crew)) — the net mender, worked out in full as a prototype: portrait, talk, a three-minute story, one outfit, a 3D figure you can download as `.glb`, and a voice sheet (nothing recorded). He comes up in a net: one outcome, certain and free. No stats, nothing for sale. Spec in [`docs/crew-net.md`](docs/crew-net.md) (Chinese).

**Message bottles** — a letter drifts past the ship each day. Players write one on GitHub with the [bottle form](https://github.com/kttcat/ProjectGO/issues/new?template=bottle.yml) (public, GitHub sign-in required). The owner reads it and adds the label `bottle-ok`; the [`bottles` workflow](.github/workflows/bottles.yml) then copies approved letters into [`townplace/bottles.json`](townplace/bottles.json) and opens a Draft PR. A letter is in the game only after that PR is merged. `node tools/pull_bottles.mjs` does the same copy by hand. The game reads that file only and never calls GitHub.

What is in the demonstration world so far:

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
3. **Declare the city in `tst/manifest.yaml`.** Set the city id/name, `source` licence and attribution, `origin`/`spawn` coordinates, `assets.baseUrl`, POIs, and signs (schema: [`docs/manifest-schema.md`](docs/manifest-schema.md)), then check it with `python3 tools/validate_pack.py tst/manifest.yaml tst/quest.yaml`. The engine reads the manifest at load and falls back to built-in defaults if it fails.

## Tech

Three.js per surface — TST r187 (`three@0.187.0`), Townplace r160 (`three@0.160.0`) — Blender (map cleanup), GitHub Pages. 3D models are served to the demo from Cloudflare R2 and are not stored in this repo.

## Allied work

ProjectGO and [the-seed](https://github.com/waterdolphinkiller/the-seed) are allied works. the-seed is an open-source virtual world kernel: a core engine plus independent World-Packs, Seed Nexus cross-world connections, Web3D PBR rendering, and templates with validation. In ProjectGO, Townplace is the demonstration world of the-seed, and PJGO:TST is the Tsim Sha Tsui (TST) street demo.

## License

MIT covers the code in this repo only, not the assets: the TST player's body is built from CC0 MakeHuman assets, while its skeleton, motion clips and the passers-by are Mixamo assets (royalty-free use, no redistribution), map geometry is Open3Dhk data (see Map data above), and the homepage Live2D character (Haru) plus Cubism Core runtime are Live2D Inc. property under Live2D's own terms, not MIT. Full per-asset list: [`docs/ASSETS.md`](docs/ASSETS.md).

## Open source contributions

[@kttcat](https://github.com/kttcat) keeps Floor 007 in [SAO 100 Floors](https://github.com/waterdolphinkiller/sao-100-floors): a Greek Aegean, ever-summer floor built around Lectio, a terraced mountain city (40 slope-fitted buildings over about 48 m of elevation, six terrace levels, a switchback road plus portal and ferry links), with the odds-as-information casino hall as its indoor counterpart. See [merged PRs by @kttcat](https://github.com/waterdolphinkiller/sao-100-floors/pulls?q=is%3Apr+author%3Akttcat+is%3Amerged) for the Floor 007 PRs merged there so far (#32 and #750 in that list are not Floor 007), including [#449](https://github.com/waterdolphinkiller/sao-100-floors/pull/449), [#565](https://github.com/waterdolphinkiller/sao-100-floors/pull/565), [#570](https://github.com/waterdolphinkiller/sao-100-floors/pull/570), [#604](https://github.com/waterdolphinkiller/sao-100-floors/pull/604) and [#615](https://github.com/waterdolphinkiller/sao-100-floors/pull/615), plus [the-seed #11](https://github.com/waterdolphinkiller/the-seed/pull/11). [#652](https://github.com/waterdolphinkiller/sao-100-floors/pull/652) (Lectio opening, hall batching, specs, economy patch) has been merged.

[![SAO 100 Floors Floor 007 keeper card](https://waterdolphinkiller.github.io/sao-100-floors/cards/kttcat.svg)](https://github.com/waterdolphinkiller/sao-100-floors)

## Contact / collaboration

Bug or idea: [Issues](https://github.com/kttcat/ProjectGO/issues) / [Discussions](https://github.com/kttcat/ProjectGO/discussions). Want to fork a city: say which city, what data, what you want to build.

---

# 繁體中文

以 Web + Three.js 建置的互動 3D 城市原型，探索公開空間資料、即時互動模擬與城市設計如何互相驗證。這裡有兩個分流原型：可步行的尖沙咀街道 demo，以及 Townplace——the-seed 的示範世界與連結場。

打開瀏覽器不用安裝：

- 🏡 **Townplace**——紙雕村落。📣 只做一件事：下令（🌾採糧、🪵採木、🔨建造）。📱 手機單手玩。→ https://kttcat.github.io/ProjectGO/townplace/
- 🏙️ **尖沙咀 3D**——460 棟真實建築，🚶步行、🚗開車、✈️飛行。→ https://kttcat.github.io/ProjectGO/tst/

**想做自己的城市？** Fork 底圖、換上你的數據：[三步驟](#fork-換你的城市三步驟)。尖沙咀是街道尺度的示範；Townplace 是 the-seed 的示範世界——展示系統、連結人的場，不是拿來賣的產品。

## ProjectGO:TST（尖沙咀）

預設城市是地政總署十塊 3D 圖磚，範圍 3.0 × 1.8 公里，隨玩家串流載入，配上烘焙的行走地面、行進車流與通用店面（窗、室內、店、招牌、車輛是程序生成，非測繪資料）。加 `?tiles=0` 可開舊的兩磚地圖：750 × 1200 米、460 棟真實建築已與來源資料對帳，並修補 148 處地面層／裙樓落差，讓城市量體落地為人眼高度可步行的街道介面。由天星碼頭廣場出發。現行技術棧：Web + Three.js，瀏覽器即開、免安裝。

- 🚶🚗✈️ 步行、開車、飛行（汽車、摩托車）
- 🍜🛏 吃飯、睡覺、閒逛；有房間、換裝、NPC、一隻狗
- ☀️🌙 日夜循環，太陽位置依真實位置
- 🎚 畫質兩檔：Full／Lite（uLite為載入失敗降級）

⌨️ WASD 移動 · Shift 奔跑 · Space 飛行 · F 上下車 · E 互動 · J 出拳

地圖資料：建築幾何取自香港地政總署 Open3Dhk 3D 地圖資料（空間數據共享平台 CSDI／香港地圖服務 2.0），註明來源為香港特別行政區政府即可免費使用（商業與非商業皆可）。列車資料：香港鐵路有限公司（MTR Corporation Limited），經 DATA.GOV.HK（香港特別行政區政府開放數據平台）提供；知識產權屬香港鐵路有限公司所有，資料依 [DATA.GOV.HK 使用條款](https://data.gov.hk/tc/terms-and-conditions)提供。

## Townplace

紙雕村落，節奏慢，失敗不會受到重罰。Townplace 是 the-seed 的示範世界：都市奇幻、紙雕、治療系的場景（元朗農村——魚塘、田、村屋、祠堂——隔水望深圳灣），用一個真實地方展示 world-pack 系統。城市與系統拆成可認領、可驗證的模組，以 manifest 宣告、經 validate 檢查後才進入世界。

**海洋線**（[`townplace/?region=ship`](https://kttcat.github.io/ProjectGO/townplace/?region=ship)）——同一個 surface 裡的獨立場景。船不靠岸：白天釣魚、做飯、跟人說話，晚上提燈照名冊數人頭。彩澳與展灣是虛構的村，只從海上看：海岸取自 OpenStreetMap 的真實岸線，剪開、轉向、縮小後重接，拼成不存在的地方（`tools/ship-coast/`）。WASD 或拇指就能開船、走路、釣魚；只按一顆鈕也釣得上來，線不會斷。船員會託你送東西、帶話，三趟接成一圈；每接起一對新的人，船上多掛一面旗。存檔與繪製各自獨立，不動紙雕村。

頁面是漫畫格框加大按鈕，先照拇指的尺寸做：船員立繪（由甲板上同一批 3D 人物在程式裡拍成）、45 張食譜卡、一台無線電。BIG CHUM 是這一班留在岸上的 Townplace 船員，守第六頻道，用五段短短的通話講故事（[`?region=ship&radio=1`](https://kttcat.github.io/ProjectGO/townplace/?region=ship&radio=1)）。卡片和通話都只是文字：沒有數值、沒有抽取，也沒有東西要賣。頁面用 React 19，不需打包；畫面、規則和每格更新的部分維持原生 JavaScript。

**點名時的六段故事**——船上每個人點名都回同一句話，每晚一樣。那句話其實是字面上的意思，這就是故事：甲板上的灶姐、老舵、燈婆、阿默、網仔，加上第六頻道的 BIG CHUM。白天做過什麼，決定晚上誰有話說；一晚一段，約兩分鐘，中間有一件小事要做，不會失敗。聽完以後，他們的回答會變，甲板上多一樣小東西。不花燈油，不給數值。直接看：[`?region=ship&story=stove`](https://kttcat.github.io/ProjectGO/townplace/?region=ship&story=stove)。規格見 [`docs/crew-stories.md`](docs/crew-stories.md)。

**船員之一**（[`townplace/?region=crew`](https://kttcat.github.io/ProjectGO/townplace/?region=crew)）——補網的網仔，一個人做完整套的原型：立繪、對話、三分鐘的故事、一套衣服、可下載 `.glb` 的 3D 模型、台詞表（還沒錄音）。他從網裡拉上來，只有這一個結果，不用錢。沒有數值，也沒有東西要賣。規格見 [`docs/crew-net.md`](docs/crew-net.md)。

**漂流瓶**——每天有一封信漂過船邊。玩家用 GitHub 的[漂流瓶表單](https://github.com/kttcat/ProjectGO/issues/new?template=bottle.yml)寫（公開，須登入 GitHub）。層主讀過、貼上 `bottle-ok` 標籤後，[`bottles` workflow](.github/workflows/bottles.yml) 把通過的信抄進 [`townplace/bottles.json`](townplace/bottles.json)，自動開一支 Draft PR；合併後才會進遊戲。要手動抄，用 `node tools/pull_bottles.mjs`。遊戲只讀這個檔，不連 GitHub。

示範世界目前包含：

- 🌾 **村落循環**：採集、建造、季節。❄️ 冬天食物交付0.6倍，淨化可減半懲罰。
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
3. **在 `tst/manifest.yaml` 宣告城市。** 填城市 id／名稱、`source` 授權與標示、`origin`／`spawn` 座標、`assets.baseUrl`、POI 與標示牌（schema 見 [`docs/manifest-schema.md`](docs/manifest-schema.md)），再跑 `python3 tools/validate_pack.py tst/manifest.yaml tst/quest.yaml` 驗證。引擎載入時讀 manifest，失敗會降級用內建預設。

## 技術

Three.js 逐 surface——TST r187（`three@0.187.0`）、Townplace r160（`three@0.160.0`）——Blender（地圖修補）、GitHub Pages；3D 模型由 Cloudflare R2 提供給 demo 使用，不存放在這個 repo 裡。

## 聯盟作品

ProjectGO 與 [the-seed](https://github.com/waterdolphinkiller/the-seed) 是聯盟作品。the-seed 是開源虛擬世界核心（kernel）：由核心引擎加上獨立的 World-Packs、Seed Nexus 跨世界連接、Web3D PBR 渲染，以及範本與驗證機制組成。在 ProjectGO 中，Townplace 是 the-seed 的示範世界，PJGO:TST 則是尖沙咀（TST）街道示範。

## 授權

MIT 只覆蓋這個 repo 裡的程式碼，不包括素材：TST 主角外觀由 CC0 的 MakeHuman 素材製成，骨架、動作與路人則是 Mixamo 素材（免版稅使用、不可再分發），地圖幾何是 Open3Dhk 資料（見上方地圖資料），首頁 Live2D 角色（Haru）與 Cubism Core runtime 是 Live2D Inc. 專有、依 Live2D 條款使用，不在 MIT 範圍。逐項清單見 [`docs/ASSETS.md`](docs/ASSETS.md)。

## 開源貢獻

[@kttcat](https://github.com/kttcat) 在 [SAO 100 Floors](https://github.com/waterdolphinkiller/sao-100-floors) 擔任第 7 層層主：希臘愛琴海、常夏主題，主體是 Lectio 山城——40 棟嵌坡台地建築、約 48 公尺高差、六階台面，盤山路與傳送門／渡船雙軌連通，室內對應「賠率即情報」的賭場大廳。迄今第7層已合併的 PR 見 [@kttcat 已合併 PR 清單](https://github.com/waterdolphinkiller/sao-100-floors/pulls?q=is%3Apr+author%3Akttcat+is%3Amerged)（清單中 #32、#750 兩支非第7層），包括 [#449](https://github.com/waterdolphinkiller/sao-100-floors/pull/449)、[#565](https://github.com/waterdolphinkiller/sao-100-floors/pull/565)、[#570](https://github.com/waterdolphinkiller/sao-100-floors/pull/570)、[#604](https://github.com/waterdolphinkiller/sao-100-floors/pull/604)、[#615](https://github.com/waterdolphinkiller/sao-100-floors/pull/615) 與 [the-seed #11](https://github.com/waterdolphinkiller/the-seed/pull/11)。[#652](https://github.com/waterdolphinkiller/sao-100-floors/pull/652)（Lectio 山城開放、大廳合批、規格入層、經濟補丁）已合併。

[![SAO 100 Floors 第 7 層層主卡](https://waterdolphinkiller.github.io/sao-100-floors/cards/kttcat.svg)](https://github.com/waterdolphinkiller/sao-100-floors)

## 聯絡／合作

有 bug 或想法：[Issues](https://github.com/kttcat/ProjectGO/issues)／[Discussions](https://github.com/kttcat/ProjectGO/discussions)。想 fork 城市：請說明哪個城市、什麼數據、想做什麼。

