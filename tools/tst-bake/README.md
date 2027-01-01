# tst-bake：十磚地面、碰撞、著色資料

十磚（R2 上的 3D-BIT00）沒有官方 INFRASTRUCTURE 圖層，車道在網格裡是真的洞。
這組腳本把磚塊幾何加上官方 3D Pedestrian Network，烤成一個檔案
`tst/tiles-ground.bin.gz`，遊戲的腳、輪子、鏡頭與畫出來的路面都讀它。

```bash
# 工作目錄放在 repo 外；GLB 不進 repo
python3 tools/tst-bake/fetch_ped_network.py $WORK          # -> ped10.json（官方行人網路）
node tools/tst-bake/decode_tiles.mjs tiles $WORK/tiles $WORK/tri.bin
node tools/tst-bake/decode_tiles.mjs infra $WORK/terrain-only.glb $WORK/infra.bin
g++ -O2 -o $WORK/raster tools/tst-bake/raster.cpp
python3 tools/tst-bake/bake.py --work $WORK --raster $WORK/raster --out tst/tiles-ground.bin.gz
node tools/test_tile_ground.mjs                            # 行走、碰撞、鏡頭守門
```

- 需要 Python 的 numpy、scipy，以及 `decode_tiles.mjs` 檔頭列的 npm 套件。
- 資料來源只有地政總署：3D-BIT00 與 3D Pedestrian Network，條款見
  <https://portal.csdi.gov.hk/csdi-webpage/doc/TNC>。烘焙不讀 OSM，輸出不帶 ODbL 義務。
- 座標：raw x = E − 835625，z = 817700 − N。地面 2 m 格、牆 1 m 格。
