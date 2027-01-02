# tst-hero：主角外觀

把 CC0 的 MakeHuman 零件合成主角，貼到遊戲既有的 Mixamo 骨架上，輸出三個檔案到 `tst/hero/`：

| 檔案 | 內容 |
|---|---|
| `hero.bin.gz` | 網格、蒙皮權重、52 根骨頭的名稱與位置 |
| `hero-body.webp` | 臉、襯衫、西裝、鞋的貼圖（1024） |
| `hero-hair.webp` | 頭髮與睫毛的貼圖（1024，有透明） |

遊戲端由 `tst/js/hero.js` 讀取。動作仍然來自 R2 上的 Mixamo 檔，這裡只換外觀。

## 重建

```bash
# 工作目錄放在 repo 外，下載的素材不進 repo
cd $WORK
curl -LO https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
echo "b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107  makehuman_system_assets_cc0.zip" | sha256sum -c
unzip -q makehuman_system_assets_cc0.zip -d assets
git clone https://github.com/makehumancommunity/mpfb2 && git -C mpfb2 checkout 3527e72fdb70c4f2669ba8456e906bcc01eea982
npm i @gltf-transform/core @gltf-transform/extensions   # joints.mjs 放在看得到 node_modules 的地方跑
node joints.mjs bryce_animated_xbot_batch_a.glb joints.json

python3 tools/tst-hero/build.py --assets $WORK/assets --mpfb $WORK/mpfb2 --joints $WORK/joints.json --out tst/hero
node tools/test_hero.mjs
```

需要 Python 的 numpy、scipy、Pillow、matplotlib。同樣的輸入會得到同樣的 `hero.bin.gz`；webp 的位元組可能隨 Pillow 版本不同。

## 授權

- 網格、變形、權重、貼圖都是 MakeHuman 的素材，[官方授權檔](https://raw.githubusercontent.com/makehumancommunity/makehuman/master/LICENSE.md)列為 CC0。
- MakeHuman 程式是 AGPL、MPFB 程式是 GPL。這裡只讀它們的資料檔，沒有複製或改寫程式碼。
- Mixamo 檔只讀骨頭名稱、上下層與位置，讓新身體對得上動作；沒有帶走網格、貼圖或動作。

## 想改哪裡

- 臉型、身形：`mix.json`，數字是每個變形的強度。
- 西裝顏色：`tst/js/hero.js` 的 `LOOK`，不用重建。
- 領口開多大：`build.py` 的 `COLLAR_OPEN`。
- 換髮型、衣服、鞋：`build.py` 開頭的路徑。換西裝時，`tie` 那段外框要重描。
