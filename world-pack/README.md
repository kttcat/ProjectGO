# ProjectGO / Townplace — The Seed World-Pack（都市奇幻）

> 狀態：已登記為 The Seed 的 World-Pack #002（[登記 PR](https://github.com/waterdolphinkiller/the-seed/pull/3)，2026-12-15 合併）。類型：都市奇幻。
> 內容只取自公開 repo `kttcat/ProjectGO`，未使用任何未公開設計記錄。

**ProjectGO** 是可 fork 的城市底圖＋系統：一套能跑、能改的 3D 城市基礎，別人可以拿去做自己的城市。尖沙咀是第一個示範城市，證明管線跑得通，它不是產品本身，目前也不在這個世界包裡。**Townplace** 是紙雕風、治療系、全年齡向的據點經營原型，定位是玩法規則驗證器。

試玩（公開版）：

- ProjectGO（尖沙咀，不在本世界包內）：https://kttcat.github.io/ProjectGO/tst/
- Townplace：https://kttcat.github.io/ProjectGO/townplace/

## 這個 world-pack 是什麼

依 `waterdolphinkiller/the-seed` 的 `templates/world-pack.yaml` 與 `kernel/world-pack.schema.yaml`（2026-12-14 實查）把公開版 ProjectGO 對映成 Seed 相容格式：

- `world-pack.yaml`：世界清單。拓撲 `archipelago`（Townplace 主島＋神道島）、`combat_model: social_crafting`、`magic_system: none`、無懲罰性失敗。
- `zones/zone-01-townplace/`：元朗農村村落主島，魚塘、田野、村屋、祠堂，遠景望深圳灣。
- `systems/settlement-seasons.md`：採集、建造、村民分工、季節循環、神社。
- `zones/zone-01-townplace/npcs/`：看塘的村民（佈景角色，不寫進正史）、灶姐。引擎只讀區域底下的 `npcs/`，放在外層讀不到。
- `zones/zone-01-townplace/quests/`：離島任務「上船前的一頓」。

## 尖沙咀區已移出

`zone-02-tst` 在 2027-01-02 移出，等實機驗收通過再放回。引擎會把任何含 `environment.yaml` 的資料夾當成一個區，所以沒有搬到 repo 的其他位置，只留在 git 歷史。放回時：

```bash
git checkout 51cdbe8 -- world-pack/zones/zone-02-tst
```

再把 `world-pack.yaml` 與鏡像的 `total_zones` 加 1（2 → 3），並改寫該區 README 的開場引言，因為那一段會原樣送進模型。

## 驗證

```bash
python3 world-pack/scripts/validate_pack.py
```

注意：the-seed 的 `scripts/validate_world.py` 驗的是 the-seed 核心倉本身（必要核心檔、模板鍵、IP 防火牆），不是外部 world-pack；把它複製進本包跑必然因缺核心檔失敗。本包的 `validate_pack.py` 是本地對映檢查：YAML 可解析、必填鍵齊、拓撲／魔法枚舉合法、frontmatter 齊、無第三方商標詞。

## 從主島到岸川

`zones/zone-03-littoral/` 是岸川的元洲仔營地，只有文字與一個紮營任務，不含路線幾何。它和主島用一個共用旗標接起來：主島的離島任務成立 `tp_boarded`，岸川才開放紮營。

用了共用旗標，任何一區壞掉，整個世界包都不能玩。改任何一區之後，請用 the-seed 的 `seed audit --strict` 檢查整包。

## 授權

- 程式碼：公開 repo 為 MIT（只覆蓋程式碼，不含 3D 素材；角色模型為 Mixamo、不可再分發，地圖幾何為 Open3Dhk、須註明香港特別行政區政府來源）。
- World-pack 文件：CC BY-SA 4.0（僅本目錄與根目錄 `world-pack.yaml`，不含第三方素材）。

## 待維護者確認

`social_crafting_v1` 已收進 the-seed，上游仍標 `provisional`；貨幣名稱 `settlement_tokens` 也還沒定案。實際怎麼轉換見 [conversion-profile.md](./conversion-profile.md)。
