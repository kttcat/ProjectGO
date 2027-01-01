#!/usr/bin/env python3
"""Build one-tile OSM road data for the TST demo (?osmroad=1 trial).

Input : OSM API 0.6 map extract (XML) covering the tile, e.g.
        https://api.openstreetmap.org/api/0.6/map?bbox=<l>,<b>,<r>,<t>
Output: tst/osm-<tile>.json -- centreline ways + park polygons in the
        demo raw frame (x = HK1980 E - 835625, z = 817700 - HK1980 N),
        the same frame the government tiles / roads.json use.

Data: (c) OpenStreetMap contributors, ODbL 1.0
      https://www.openstreetmap.org/copyright
Requires pyproj (EPSG:4326 -> EPSG:2326 HK1980 grid).
Usage: build_osm_tile.py <extract.osm> <out.json> [tile-name]
"""
import json, sys, xml.etree.ElementTree as ET
from pyproj import Transformer

DRIVE = {"primary", "secondary", "tertiary", "residential",
         "unclassified", "service", "primary_link", "secondary_link",
         "pedestrian", "trunk", "motorway", "living_street"}
PARK_LEISURE = {"park", "garden", "pitch"}
PARK_LANDUSE = {"grass", "meadow", "recreation_ground"}
# 4D tile rect in raw frame (tiles.js TILES['4D'].rect)
RECT = [-375, 300, 375, 900]
ORIGIN_E, ORIGIN_N = 835625.0, 817700.0

def main():
    src, out = sys.argv[1], sys.argv[2]
    tile = sys.argv[3] if len(sys.argv) > 3 else "4d"
    tr = Transformer.from_crs("EPSG:4326", "EPSG:2326", always_xy=True)
    root = ET.parse(src).getroot()
    latlon = {int(n.get("id")): (float(n.get("lat")), float(n.get("lon")))
              for n in root.iter("node")}

    def raw(nid):
        lat, lon = latlon[nid]
        e, n = tr.transform(lon, lat)
        return [round(e - ORIGIN_E, 2), round(ORIGIN_N - n, 2)]

    def inside(p, m=40):
        return (RECT[0] - m <= p[0] <= RECT[2] + m
                and RECT[1] - m <= p[1] <= RECT[3] + m)

    ways, parks, used = [], [], {}
    for w in root.iter("way"):
        tags = {t.get("k"): t.get("v") for t in w.iter("tag")}
        refs = [int(nd.get("ref")) for nd in w.iter("nd")]
        refs = [r for r in refs if r in latlon]
        if len(refs) < 2:
            continue
        pts = [raw(r) for r in refs]
        if not any(inside(p) for p in pts):
            continue
        hw = tags.get("highway")
        if hw in DRIVE:
            try:
                lanes = int(tags.get("lanes", ""))
            except ValueError:
                lanes = 0
            ways.append({
                "id": int(w.get("id")), "refs": refs, "hw": hw,
                "lanes": lanes,
                "nameZh": tags.get("name:zh", ""),
                "nameEn": tags.get("name:en", ""),
                "surface": tags.get("surface", ""),
                "oneway": 1 if tags.get("oneway") in ("yes", "1", "-1") else 0,
                "tunnel": 1 if tags.get("tunnel") == "yes" else 0,
                "layer": int(tags["layer"]) if tags.get("layer", "").lstrip("-").isdigit() else 0,
            })
            for r, p in zip(refs, pts):
                used[r] = p
        elif (tags.get("leisure") in PARK_LEISURE
              or tags.get("landuse") in PARK_LANDUSE) and refs[0] == refs[-1]:
            parks.append({
                "id": int(w.get("id")), "refs": refs,
                "nameZh": tags.get("name:zh", ""),
                "nameEn": tags.get("name:en", ""),
            })
            for r, p in zip(refs, pts):
                used[r] = p

    data = {
        "version": 1, "tile": tile, "rectRaw": RECT,
        "frame": "raw: x=HK1980E-835625, z=817700-HK1980N",
        "source": "OpenStreetMap API 0.6 map extract",
        "attribution": "© OpenStreetMap contributors",
        "licence": "ODbL 1.0 https://www.openstreetmap.org/copyright",
        "nodes": {str(k): v for k, v in sorted(used.items())},
        "ways": ways, "parks": parks,
    }
    with open(out, "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"ways={len(ways)} parks={len(parks)} nodes={len(used)} -> {out}")

if __name__ == "__main__":
    main()
