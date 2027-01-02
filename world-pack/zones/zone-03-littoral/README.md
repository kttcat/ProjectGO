---
zone_id: "zone-03-littoral"
name: "岸川：元洲仔營地"
en_name: "Littoral: Yuen Chau Tsai Camp"
tier: 1
recommended_level: [1, 10]
climate: "subtropical_coastal"
anti_crystal_boss_room: false
status: "draft"
maintainers:
  - "@kttcat"
---

# Zone 03：岸川（Littoral）

> 凌晨，雨剛停。紅 Van 在元洲仔的水邊熄了火，輪胎下還有積水。路在這裡停一停，天也還沒有要亮的意思，可以先下車。

## 1. 空間結構與關鍵地標

- **營地平台**：水邊的一塊石板地，停得下一輛紅 Van，也放得下一張摺疊桌和兩張椅子。
- **木棧橋**：從營地伸進水裡的木橋，走到底，前面只剩下水。
- **店街**：靠馬路那一側的幾間小店，有電器行、壽司店、甜品店、健身房、KTV 和冰淇淋店，凌晨也亮著燈。
- **電話亭**：營地邊上的舊電話亭，可以打電話回家。

## 2. 尺度與來源

- 營地街道是憑感覺擺放的，不是元洲仔實測，也不宣稱還原。
- 岸川網頁版以 1 unit = 1 meter 製作。本區只有文字，不寫座標、距離與佈局尺寸。
- 網頁版的路線、建物與海岸資料來自 OpenStreetMap（ODbL），不收進世界包。要看路線請開[試玩頁](https://kttcat.github.io/ProjectGO/littoral/)，資料授權見 [OpenStreetMap](https://www.openstreetmap.org/copyright)。
- `environment.yaml` 的數值是占位，沒有量測。

## 3. 旗標

| 旗標 | 擁有區 | 意思 |
| :--- | :--- | :--- |
| `zone-01-townplace/tp_boarded` | zone-01 | 已離開主島，由主島的離島任務成立。本區只能讀 |
| `lt_first_camp` | 本區 | 第一次在元洲仔紮營 |

旗標只記發生過的事，成立後不撤回。SAN、食物、木材與潮位會升降，留在各自的網頁程式，不寫成旗標。

## 4. 本區檔案索引

- [環境設定](./environment.yaml)
- [任務：第一個營地](./quests/quest-first-camp.md)
