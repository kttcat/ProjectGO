# Townplace Service Worker：Safari 相容守衛

適用：`townplace/index.html` 內嵌 SW 更新客戶端、`townplace/sw.js`、`townplace/src/55-save.js` / `60-ui.js` 的自動存檔還原。

## 缺口與處置

| 缺口 | 症狀 | 處置 | 狀態 |
|---|---|---|---|
| 凍結／隱藏分頁收不到 `controllerchange`（Safari 會暫停背景分頁） | 回前景後仍跑舊模組 | 每次 `visibilitychange`／`pageshow` 重新判斷：controller `scriptURL` 的 `?v=`，或 shell 快取名稱 `townplace-shell-<v>` 已不是本頁版本（`reg.update()` 更新後 scriptURL 仍是舊 `?v=`，快取名才可靠） | 已修 |
| 首次安裝那個 session 之後再更新不重載（既有） | `hadController` 為 const false，整個首 session 忽略所有 controllerchange | 首次 claim 時改設 true、不重載；之後的更新照常重載 | 已修（Chromium 實測） |
| bfcache 還原（`pageshow.persisted`） | 中斷的 reload 讓 `reloading=true` 卡死；還原頁不收任何 SW 事件 | `pageshow.persisted` 時重設 `reloading` 並重判 | 已修 |
| 隱藏舊版分頁混寫版本戳 | 舊版分頁 5 秒自動存檔／hidden flush 蓋掉新版分頁的共用 slot | 過期分頁收到 `townplace-sw-stale` 後轉唯讀：slot 已被別人寫過就不寫（`staleWriteAllowed`） | 已修 |
| 舊版分頁降級 SW | 過期分頁 `register('./sw.js?v=舊')` 會把舊 worker 裝回所有分頁 | 過期分頁只 `getRegistration()`，不 register | 已修 |
| 兩個可見視窗競態（iPad 分割畫面、桌機兩視窗） | 兩邊同時 flush 同一 slot，A 還原到 B 的進度 | 還原旗標帶自己 flush 的 `autosavedAt`（`<ms>:<savedAt>`）；slot 不是自己那筆就不自動還原，存檔仍可手動讀 | 已修 |
| `pendingReload` 持久性 | 只在記憶體 | 不持久化：分頁被丟棄重開時本來就載新版；被還原的分頁會重判過期。以版本比對取代持久旗標 | 設計決定，文件註明 |
| Safari HTTP 快取餵舊 `index.html` 進新 shell | 新 worker 預快取到舊入口（`index.html` 無 `?v=`） | precache 用 `cache: 'reload'` | 已修 |
| 兩分頁同版同時遊玩 | 共用 slot 後寫者贏 | 未變（既有行為）；跨分頁鎖會動存檔語意，不在本票 | 未修，已知 |
| iOS 主畫面 PWA 的 SW 生命週期與 Safari 分頁不同 | 未知 | 無法在沙箱驗 | 未驗 |

## 相容性

- 存檔格式未變：自動存檔 JSON 欄位不增不減。
- 還原旗標（sessionStorage，一次性）新增 `<ms>:<savedAt>` 形式；舊形式 `<ms>` 仍視為有效（無 token → 沿用 seed 比對），`'1'` 仍視為過期。
- 回滾：`?nosw=1` 停用 SW；revert 本 PR 即回到舊客戶端。

## 測試

- `node tools/test_townplace_sw_client.mjs`：在 node:vm 執行真正的內嵌腳本，10 情境＋8 個突變負控制。**這是模擬，不是 Safari。**
- `node tools/test_check_wiring.mjs`：靜態守衛，每個 Safari 守衛 token 各有一個負控制。
- `cd townplace && node tools/test.js`：`consumeSwRestore`／`shouldSwRestore`／`staleWriteAllowed` 單元測試。

## 真機 Safari 驗證清單（未驗）

1. iPhone Safari 開 Townplace 玩 30 秒 → 部署新版 → 切回分頁：應自動重載一次並顯示「已更新並還原進度」。
2. 開兩分頁，A 在背景；部署後只看 B：B 重載；再切到 A：A 才重載，且 B 的進度沒被 A 蓋。
3. 從 Townplace 點外部連結再按返回（bfcache）：部署後返回應重載到新版。
4. iPad 分割畫面兩視窗同時更新：各自還原自己的進度，或不自動還原（不可還原到對方的）。
