# Assets and licences

MIT covers the code in this repo only. Every asset below keeps its own
terms; if a row says "no redistribution", do not take that file for
your own project. Rows marked `not-verified` have no source checked
yet — treat them as not reusable until verified.

| Asset | Where it lives | Source | Licence | Redistribute? |
|---|---|---|---|---|
| TST terrain + building GLBs (`terrain-only.glb`, `atlas-full-perbuilding-fixed-draco-ktx2.glb`) | Cloudflare R2 (`assets.baseUrl` in `tst/manifest.yaml`), not in repo | Hong Kong Lands Department CSDI 3D-BIT00 / Open3Dhk 3D map data | [CSDI Portal terms](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC): commercial use with attribution to HKSAR Government | attribution-only |
| Distant silhouette (`distant-silhouette.glb`) | R2, not in repo | Made by this project (procedural ridges) | CC BY-SA 4.0 (`assetsLicence` in manifest) | yes, share-alike |
| Ten-tile city (`tst/tiles/*-atlas4096-etc1s.glb`, default since 2027-01-01, `?tiles=0` rolls back) | R2, not in repo | Hong Kong Lands Department CSDI 3D-BIT00 | [CSDI Portal terms](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC): attribution to HKSAR Government | attribution-only |
| Ten-tile ground, wall mask, decks, subways (`tst/tiles-ground.bin.gz`) | repo (`tst/`) | Derived by `tools/tst-bake/` from the ten tiles, the INFRA road mesh and the official [3D Pedestrian Network](https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1637222018065_52265/FeatureServer/0) (Lands Department). No OSM data in it | CC BY-SA 4.0 for the derived data; underlying geometry stays under CSDI terms | yes with attribution, share-alike for derived data |
| Ten-tile street dressing: shop bays, signs, vehicles, pedestrians, trees, planters, balustrade, harbour skyline, all their textures | generated in code (`tst/js/tile-*.js`) | Made by this project (procedural, generic; not survey data, no real shop names or liveries) | MIT (code) | yes |
| Roads / collision / AABB JSON | repo (`tst/`) | Derived by this project from the map data above | CC BY-SA 4.0 for the derived data; underlying geometry stays under CSDI terms | yes with attribution, share-alike for derived data |
| Character models (Bryce, NPCs) | R2, not in repo | Mixamo | Mixamo royalty-free use | **no** |
| Motorcycle / vehicle models | R2, not in repo | not-verified | not-verified | not-verified |
| Homepage Live2D character Haru (receptionist) model + textures | R2 `live2d/haru-receptionist/`, not in repo | Live2D Inc. sample data (Original Character) | Live2D Free Material License + Sample Data Terms; free for general users / small-scale enterprises (annual sales under JPY 10M); copyright notice shown on homepage | **no** — not MIT |
| Live2D Cubism Core runtime (`live2dcubismcore.min.js`, 150,388 B) | R2 `live2d/live2dcubismcore.min.js`, **removed from repo 2026-12-16** | Live2D Inc. | Live2D Proprietary Software License, Redistributable Code: may ship unmodified with a derivative work, not under MIT or any excluded licence | only as part of a derivative work, unmodified — not MIT |
| Live2D loader bundle (`live2d-test/loader.js`) | repo | PixiJS + pixi-live2d-display, bundled | MIT (PixiJS / pixi-live2d-display); bundle also contains the project's own glue code | yes under MIT for those parts |
| Townplace models, textures, props | repo / generated in code | Made by this project (procedural) | CC BY-SA 4.0 for assets, MIT for code | yes, share-alike for assets |
| AllWeatherJS weather subset (`tst/vendor/allweatherjs/`, 32 files) | repo | AllWeatherJS by Max Liebscher, pin commit `8e715ff` | MIT (see `tst/vendor/allweatherjs/LICENSE`); peer three >=0.185.1 <0.188 | yes under MIT |
| Sound | generated in code (WebAudio, no audio files) | Made by this project | MIT (code) | yes |
| Fonts (all except Littoral) | system font stack, no font files shipped | — | — | — |
| OSM road centrelines (`tst/osm-full.json` full map + `tst/osm-4d.json` tile 4D; road names, junction graph, lane dashes and minimap; road ribbons only with `?tiles=0`; `?osmroad=0` / `?minimap=0` roll back) | repo (`tst/`) | OpenStreetMap contributors, via OSM API extract; converted to the demo raw frame by `tools/osm-road/build_osm_tile.py` | [ODbL 1.0](https://www.openstreetmap.org/copyright); attribution shown in-demo under the CSDI credit (road ribbons) and inside the minimap box | yes under ODbL with attribution; derivative-database obligations for wider redistribution not yet assessed |
| Littoral drive route, building boxes, shore distance (`littoral/data/route.json`) | repo (`littoral/`) | OpenStreetMap contributors, via Overpass API on 2027-01-01; baked by `tools/littoral-route/build_route.py`. Road heights, trees, lamps, overpasses and sign positions are synthetic, not survey data | [ODbL 1.0](https://www.openstreetmap.org/copyright); attribution shown on the title and pause screens | yes under ODbL with attribution |
| Littoral northern leg: route, building boxes, shore distance, 337 summits (`littoral/north/data/route.json`) | repo (`littoral/north/`) | OpenStreetMap contributors, from the Geofabrik Hong Kong extract of 2027-01-01; baked by `tools/littoral-north/build_route.py`. One ramp at San Tin is eased by up to 62 m so it can be driven at pace. Road heights, lamps, overpasses, signs and the outline of every hill below its summit are synthetic, not survey data | [ODbL 1.0](https://www.openstreetmap.org/copyright); attribution shown on the title and pause screens | yes under ODbL with attribution |
| Littoral northern leg: dragon, drums, riderless horses, shuttle coach, old control point, ponds, stamped form | generated in code (`littoral/north/js/`) | Made by this project (procedural). Generic shapes: no operator's livery, no crest, no real notice or form; the control point keeps its place on the map and nothing of its real design. Place-name stories are local tradition and are linked on the end screen | MIT (code) | yes |
| Littoral van, traffic, signs, textures, sound | generated in code (`littoral/js/`) | Made by this project (procedural; no real brands, liveries or photographs) | MIT (code) | yes |
| Littoral landmark positions (`SITES` and the sizes in `littoral/js/landmarks.js`) | repo (`littoral/js/config.js`) | OpenStreetMap contributors, looked up by name through Nominatim on 2027-01-01. Positions are rounded and partly moved closer to the road; the river, shoreline, track and ridge are drawn by eye, not survey data | [ODbL 1.0](https://www.openstreetmap.org/copyright); attribution shown on the title and pause screens | yes under ODbL with attribution |
| Littoral landmarks, horses, carousel, building site, voices, door beep, telephone, waltz | generated in code (`landmarks.js`, `horse.js`, `vanshell.js`, `dreamsound.js`) | Made by this project (procedural; generic shapes with no logos, original lines and tune, no recordings and no operator's or broadcaster's own sounds) | MIT (code) | yes |
| Littoral parked scene: red van, 8 dreamcore props, 6 shops, with their light metadata (27 `.glb`, near versions only since V0.4) | jsDelivr CDN, pinned to meshmoor commit `65f2c93` (`littoral/js/models.js`), not in repo | [meshmoor](https://github.com/sunososobro-hub/meshmoor) by sunososobro-hub, issue #558 | [CC0 1.0](https://github.com/sunososobro-hub/meshmoor/blob/65f2c9316393a07c83da00a898b109b1055f20b8/LICENSE) | yes under CC0 |
| Littoral camp: slab, pier, roof luggage, curtains, awning, table and chairs, washing, steam, painted water, camp sounds, stand-in boxes | generated in code (`camp.js`, `camper.js`, `water.js`, `dreamsound.js`) | Made by this project (procedural). The camp is placed by eye near Yuen Chau Tsai and is not survey data | MIT (code) | yes |
| Littoral camp, five corners: painted slope, hollow tower, six round holes, pastel houses, fishing village and boundary stone | generated in code (`corners.js`) | Made by this project (procedural). Shapes follow what each place is known for (ArtLane, Ping Shek Estate, Lok Wah South Estate, Shek O, Ma Wan); placed side by side by eye, not survey data. The mural is an original picture, not a copy of any work on site, and there are no logos or shop names | MIT (code) | yes |
| Littoral remembered places (4), the waiting stone, harbour pearls, eight lights, three radio lines | generated in code (`memory.js`, `myth.js`, `water.js`, `events.js`) | Made by this project (procedural). The four places are generic estate, stair-street and village shapes with no real names, signs or murals. The stone is not a scan or a survey of any rock; the lights rest on the OpenStreetMap summit positions already listed above | MIT (code) | yes |
| Rapier physics (`@dimforge/rapier3d-compat` 0.21.0, Littoral only) | jsDelivr CDN, not in repo | Dimforge | Apache-2.0 | yes under Apache-2.0 |
| Noto Sans HK, JetBrains Mono (Littoral only) | Google Fonts CDN, not in repo | Google / JetBrains | SIL OFL 1.1 | yes under OFL |
| Littoral Ebb street plan and building outlines (`littoral/ebb/data/city.json`) | repo (`littoral/ebb/`) | OpenStreetMap contributors, via Overpass API on 2027-01-02: four crops of about 300 m (Sham Shui Po, Porto, Barcelona Eixample, Onomichi), turned, mirrored and joined by invented avenues; baked by `tools/littoral-ebb/build_city.py`. No names are kept. Most heights, all the terrain, the tide and the eight rooms are made up; it is not a map of any place | [ODbL 1.0](https://www.openstreetmap.org/copyright); attribution shown on the title and pause screens | yes under ODbL, with attribution and share-alike |
| Littoral Ebb motorcycle, rider, rooms, camp, walls, plants, sea, sky, balloons, all sound | generated in code (`littoral/ebb/js/`) | Made by this project (procedural; no real brands, signs or photographs, no recordings, tunes written here) | MIT (code) | yes |
| Littoral Ebb borrowed props: slide, carousel horse, floor lamp, TV, vending machine, bench, phone booth (7 of the `.glb` listed above) | jsDelivr CDN, pinned to the same meshmoor commit, not in repo | [meshmoor](https://github.com/sunososobro-hub/meshmoor) by sunososobro-hub, issue #558 | CC0 1.0 | yes under CC0 |
| Train times | live API at runtime | MTR Next Train API via DATA.GOV.HK | [DATA.GOV.HK terms](https://data.gov.hk/tc/terms-and-conditions) | n/a (live data) |
| Homepage OG image | R2 | Made by this project | CC BY-SA 4.0 | yes, share-alike |

Notes:

- `assetsLicence: CC-BY-SA-4.0` in `tst/manifest.yaml` covers only
  assets this project itself made. It never covers government map
  data, Mixamo characters, or Live2D Haru/Cubism Core; those rows
  above govern.
- Forking: bring your own character models and your own Live2D
  runtime/character (or drop the homepage character). The demo's R2
  files are served for this demo, not as a redistribution channel.
- Live2D terms: https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html
  and https://www.live2d.com/eula/live2d-sample-model-terms_en.html

