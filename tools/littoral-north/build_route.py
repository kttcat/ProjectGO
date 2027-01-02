#!/usr/bin/env python3
"""Bake the northern leg of Littoral: Yuen Chau Tsai -> Lok Ma Chau Control Point.

Input : an OpenStreetMap extract of Hong Kong (.osm.pbf), for example
        https://download.geofabrik.de/asia/china/hong-kong-latest.osm.pbf
Output: littoral/north/data/route.json, in the same frame and with the same
        fields as littoral/data/route.json, plus
          marks  metres along the road nearest to each place in PLACES
          peaks  summits near the road: [x, z, height, name]

The path stays on the northbound carriageway: Tolo Highway, Fanling Highway,
San Sham Road. Ramps are the one place where the line leaves OSM: the dream
pace needs bends wider than WIDE metres, so tighter ones are eased. How far
that moves the line is printed. OSM has no heights for the road, so none are
written; summits do carry theirs.

Data (c) OpenStreetMap contributors, ODbL 1.0
https://www.openstreetmap.org/copyright
Usage: pip install osmium; build_route.py hong-kong.osm.pbf out.json
"""
import json, math, os, sys
import osmium
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "littoral-route"))
from build_route import SMOOTH, STEP, dist, lanes, resample, shortest, smooth, survey, xy  # noqa: E402

START = (22.44488, 114.1750938)     # Tolo Highway, beside Yuen Chau Tsai
END = (22.5095037, 114.0727564)     # San Sham Road, beside the control point
BOX = (22.430, 114.050, 22.535, 114.195)
WIDE = 175.0
PLACES = {                          # OSM node positions, looked up by name
    "lung_yeuk_tau": (22.50343, 114.15083), "ta_kwu_ling": (22.53092, 114.15401), "sheung_shui": (22.5013, 114.1279),
    "ki_lun_shan": (22.49728, 114.08916), "san_tin": (22.5027, 114.08154), "lok_ma_chau": (22.50885, 114.0738),
}


def usable(t, g):
    """Motorways all the way; the last kilometre is an ordinary primary road."""
    kind = t.get("highway", "")
    last = g[0]["lat"] > 22.495 and g[0]["lon"] < 114.095
    return kind in ("motorway", "motorway_link") or (last and kind in ("trunk", "trunk_link", "primary", "primary_link"))


class Pick(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.roads, self.extras, self.peaks = [], [], []

    def node(self, n):
        if n.tags.get("natural") == "peak" and 22.40 < n.location.lat < 22.58 and 114.02 < n.location.lon < 114.26:
            try:
                h = float(n.tags.get("ele", "").split(";")[0])
            except ValueError:
                return
            x, z = xy(n.location.lat, n.location.lon)
            if h >= 130:
                self.peaks.append([round(x), round(z), round(h), n.tags.get("name:zh") or n.tags.get("name", "")])

    def way(self, w):
        t = dict(w.tags)
        if "highway" not in t and "building" not in t and t.get("natural") not in ("coastline", "water"):
            return
        g = [{"lat": n.location.lat, "lon": n.location.lon} for n in w.nodes if n.location.valid()]
        if len(g) < 2 or not any(BOX[0] <= p["lat"] <= BOX[2] and BOX[1] <= p["lon"] <= BOX[3] for p in g):
            return
        e = {"type": "way", "id": w.id, "tags": t, "geometry": g}
        if "highway" not in t:
            self.extras.append(e)
        elif usable(t, g):
            self.roads.append(e)
            if t.get("oneway") != "yes" and not t["highway"].startswith("motorway"):
                self.roads.append({**e, "geometry": g[::-1]})


def radius(p, i, k=4):
    a, b, c = p[max(0, i - k)], p[i], p[min(len(p) - 1, i + k)]
    area = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    return 1e9 if area < 1e-6 else dist(a, b) * dist(b, c) * dist(a, c) / (2 * area)


def ease(pts):
    """Pull in the corners until no bend is tighter than WIDE, then re-space."""
    p = list(pts)
    for _ in range(4000):
        tight = {j for i in range(len(p)) if radius(p, i) < WIDE for j in range(max(1, i - 14), min(len(p) - 1, i + 15))}
        if not tight:
            break
        p = [tuple(p[i][c] * 0.5 + (p[i - 1][c] + p[i + 1][c]) * 0.25 for c in (0, 1)) if i in tight else p[i] for i in range(len(p))]
    total = sum(dist(a, b) for a, b in zip(p, p[1:]))
    return resample(p, STEP, math.floor(total / STEP) * STEP)[0]


def main():
    src, out = sys.argv[1], sys.argv[2]
    pick = Pick()
    pick.apply_file(src, locations=True)
    line, tags, full = shortest(pick.roads, START, END)
    raw, seg = resample(line, STEP, full)
    pts = ease(smooth(smooth(raw, SMOOTH), SMOOTH))
    near = lambda q, ps: min(range(len(ps)), key=lambda i: dist(ps[i], q))
    from_osm = [near(p, raw) for p in pts]
    moved = [dist(p, raw[i]) for p, i in zip(pts, from_osm)]
    coast, boxes, tagged, shores = survey(pts, [pick.extras])
    data = {
        "attribution": "(c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright",
        "frame": "local metres from Sha Tin Station; x east, z south; no height data for the road",
        "step": STEP, "length": (len(pts) - 1) * STEP, "osm_path_m": round(full, 1),
        "pts": [[round(a, 2), round(b, 2)] for a, b in pts],
        "lanes": [lanes(tags, seg, i) for i in from_osm], "coast": coast, "blds": boxes,
        "marks": {k: round(near(xy(*v), pts) * STEP) for k, v in PLACES.items()}, "peaks": sorted(pick.peaks),
    }
    json.dump(data, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
    far = max(range(len(pts)), key=lambda i: moved[i])
    print(f"path {full:.1f} m, baked {data['length']:.0f} m, {len(pts)} pts, {len(boxes)} boxes ({tagged} with tagged height), shore lines {shores}")
    print(f"tightest bend in OSM {min(radius(raw, i) for i in range(4, len(raw) - 4)):.0f} m; line moved {moved[far]:.1f} m at most, at s {far * STEP:.0f}; "
          f"more than 6 m over {sum(m > 6 for m in moved) * STEP:.0f} m of road")
    print("roads", [k for k, _ in __import__("itertools").groupby(tags[i]["tags"].get("name:en", "?") for i in seg)])
    print("marks", data["marks"], "peaks", len(data["peaks"]))


if __name__ == "__main__":
    main()
