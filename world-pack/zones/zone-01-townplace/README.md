---
zone_id: "zone-01-townplace"
name: "Townplace 主島：元朗農村村落"
en_name: "Townplace Main Island"
tier: 1
recommended_level: [1, 10]
climate: "subtropical_coastal"
safe_zone_radius_m: 120
anti_crystal_boss_room: false
status: "draft"
maintainers:
  - "@kttcat"
---

# Zone 01：Townplace 主島

> 紙雕的村子從地面一摺一摺立起來。近處是魚塘、田和村屋，隔著水望過去，對岸的城市只剩一排剪影。

定位：農村在近處、都市在遠景，據點一季一季長大。

主題意象取自香港北部都會區由農村發展成都市的過程：主島是元朗農村村落——魚塘、田野、村屋與祠堂的尺度；站在島上往遠處望，越過平原與水面，是深圳灣對岸的城市天際線。

## 1. 空間結構與關鍵地標

- **村落核心**：營火、村屋、祠堂尺度的建築群，村民分工與建造的起點。
- **生產帶**：魚塘、田野，採集與季節循環的資源來源。
- **神社與神道島**：神社是據點設施（營火之後建造），參拜有羈絆台詞與成就；神道島以 DNA 卡記錄島嶼性格。
- **北岸水邊**：新來的人從這裡上島，要走的人也從這裡離開。水淺，大船停在外面不靠岸，只有舢舨划得進來。
- **遠景層**：三遠風景——平遠剪影望深圳灣、深遠低飽和霧鎖腰、高遠神社進行中。取山水畫觀看邏輯，不仿古造型。

## 2. 視覺與建築語言

- 紙雕風、治療系、全年齡向。
- 主島的 3D 場景是縮尺模型，不是 1 unit = 1 meter。房屋的門高 0.38 單位（`townplace/src/41-buildings.js`），The Seed 要求門洞至少 2.4 m，只用這一項推算，約 1 單位對 6.3 m；其他物件沒有逐項量過。
- 世界包裡的文字與數值照公尺寫（`scale_unit: meters`），不套用上面的比例。
- 天氣與晝夜見 `environment.yaml`（數值 provisional，待實機對照）。

## 3. 生態與資源循環

| 資源 | 來源 | 用途 |
| :--- | :--- | :--- |
| 魚塘產出 | 魚塘 | 食物，冬季消耗上升 |
| 田野產出 | 田野 | 食物與建造材料 |
| 淨化設施 | 建造 | 拉回一半冬季季節負倍率 |

## 4. 本區檔案索引

- [環境設定](./environment.yaml)
- [據點與季節系統](../../systems/settlement-seasons.md)
- NPC：[看塘的村民](./npcs/npc-01-villager-persona.md)、[灶姐](./npcs/npc-02-stove-keeper.md)
- 任務：[上船前的一頓](./quests/quest-01-meal-before-boarding.md)
