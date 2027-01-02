---
quest_id: "q-lt-first-camp"
title: "第一個營地"
type: "side_story"
zone_id: "zone-03-littoral"
recommended_level: 1
repeatable: false
prerequisites:
  - "zone-01-townplace/tp_boarded"
flag_rules:
  lt_first_camp:
    requires_flags: ["zone-01-townplace/tp_boarded"]
    trigger: "玩家已在營地平台點亮紅 Van 的車廂燈、打開摺疊桌椅，並且坐下來看水"
---

# 第一個營地

> 先有一盞燈，再有一張椅子，這裡就算有人住了。

## 1. 觸發時機

玩家離開 Townplace 主島，換開紅 Van 上路，第一次在元洲仔停車。

## 2. 任務階段

1. **點燈**：點亮紅 Van 的車廂燈。
2. **擺桌椅**：打開摺疊桌椅。兩張椅子，一張空著。
3. **坐下**：在椅子上坐下來看水 → `world_flag.lt_first_camp = true`

拉開遮陽篷、晾衣服、煮麵都可以做，不做也能完成。

## 3. 結果

這裡從此算是住過的地方。沒有戰鬥，不限時間，也沒有失敗。
