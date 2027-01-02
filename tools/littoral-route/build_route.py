#!/usr/bin/env python3
"""Bake the Littoral V0.1 drive: Sha Tin Station -> Yuen Chau Tsai Park.

Input : Overpass JSON with `out tags geom` (roads.json), plus optional files
        holding building / water ways (any number).
Output: littoral/data/route.json
          pts   centreline every STEP metres, local metres, x = east, z = south
          lanes lanes tag of the source way at each point
          coast distance to the shore on the sea side (right), capped
          blds  oriented boxes near the road, in route coordinates

The path is a shortest path over the directed OSM graph, so it stays on the
northbound carriageway of Route 9. Length is never rescaled: it is cut at
TARGET metres measured on the ground. OSM has no usable height data here, so
none is written; the gentle relief in the demo is synthetic.

Overpass queries used (south,west,north,east):
  roads  way["highway"~"^(motorway|trunk|motorway_link|trunk_link)$"]
             (22.375,114.165,22.460,114.222); out tags geom;
  extras (way[building](B); way[natural=coastline](B); way[natural=water](B);
          relation[natural=water](B); way[waterway=riverbank](B);); out tags geom;
         with B split into boxes along 22.378,114.174 .. 22.452,114.216

Data (c) OpenStreetMap contributors, ODbL 1.0
https://www.openstreetmap.org/copyright
Usage: build_route.py roads.json out.json [extra.json ...]
"""
import heapq, json, math, sys

START = (22.3829253, 114.1880619)   # Tai Po Road - Sha Tin, beside the station
END = (22.4501426, 114.1769549)     # Yuen Shin Road, beside the park
TARGET, STEP, SMOOTH = 10400.0, 5.0, 3
COAST_CAP, BLD_RANGE = 400.0, 230.0
R = 6371008.8
K = math.cos(math.radians(START[0]))


def xy(lat, lon):
    return (math.radians(lon - START[1]) * R * K, -math.radians(lat - START[0]) * R)


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def shortest(elements, start=START, end=END):
    graph, where = {}, {}
    for w in elements:
        if "highway" not in w.get("tags", {}):
            continue
        ks = [(round(p["lat"], 7), round(p["lon"], 7)) for p in w["geometry"]]
        for a, b in zip(ks, ks[1:]):
            where[a], where[b] = xy(*a), xy(*b)
            graph.setdefault(a, []).append((b, dist(where[a], where[b]), w))
            graph.setdefault(b, [])
    best, prev, heap = {start: 0.0}, {}, [(0.0, start)]
    while heap:
        d, u = heapq.heappop(heap)
        if u == end:
            break
        if d > best[u]:
            continue
        for v, length, w in graph[u]:
            if d + length < best.get(v, 1e18):
                best[v] = d + length
                prev[v] = (u, w)
                heapq.heappush(heap, (d + length, v))
    path, tags, n = [end], [], end
    while n != start:
        n, w = prev[n]
        path.append(n)
        tags.append(w)
    return [where[p] for p in reversed(path)], list(reversed(tags)), best[end]


def resample(line, step, total):
    out, seg, acc, i, s = [], [], 0.0, 0, 0.0
    while s <= total + 1e-6:
        while i < len(line) - 2 and acc + dist(line[i], line[i + 1]) < s:
            acc += dist(line[i], line[i + 1])
            i += 1
        t = (s - acc) / max(1e-9, dist(line[i], line[i + 1]))
        out.append((line[i][0] + (line[i + 1][0] - line[i][0]) * t,
                    line[i][1] + (line[i + 1][1] - line[i][1]) * t))
        seg.append(i)
        s += step
    return out, seg


def smooth(p, k):
    """Moving average; the window narrows at both ends so they stay put."""
    n, out = len(p), []
    for i in range(n):
        w = min(k, i, n - 1 - i)
        out.append(tuple(sum(p[i + j][c] for j in range(-w, w + 1)) / (2 * w + 1) for c in (0, 1)))
    return out


def levels(tags):
    for key, scale in (("height", 1.0), ("building:levels", 3.0)):
        try:
            return min(160.0, max(3.0, float(str(tags[key]).split()[0]) * scale)), 1
        except (KeyError, ValueError, IndexError):
            pass
    return {"apartments": 60.0, "residential": 45.0, "commercial": 30.0,
            "industrial": 30.0, "university": 18.0, "dormitory": 24.0}.get(tags.get("building"), 9.0), 0


def lanes(tags, seg, i):
    try:
        return int(tags[seg[i]]["tags"].get("lanes", 0))
    except ValueError:
        return 0


def survey(pts, sources):
    """What stands beside the road: distance to the shore, and oriented boxes.
    `sources` is a list of Overpass-style element lists."""
    n = len(pts)
    fwd = []
    for i in range(n):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        d = dist(a, b)
        fwd.append(((b[0] - a[0]) / d, (b[1] - a[1]) / d))

    shore, builds, seen = [], [], set()
    for elements in sources:
        for e in elements:
            if (e["type"], e["id"]) in seen:
                continue
            seen.add((e["type"], e["id"]))
            t = e.get("tags", {})
            if "building" in t:
                builds.append(([xy(p["lat"], p["lon"]) for p in e["geometry"][:-1]], t))
            else:
                for g in [e.get("geometry")] + [m.get("geometry") for m in e.get("members", [])]:
                    if g:
                        shore.append([xy(p["lat"], p["lon"]) for p in g])

    # Right-hand ray against every shoreline segment.
    coast = []
    for (px, pz), (fx, fz) in zip(pts, fwd):
        rx, rz, best = -fz, fx, COAST_CAP
        for poly in shore:
            for (ax, az), (bx, bz) in zip(poly, poly[1:]):
                ex, ez = bx - ax, bz - az
                den = rx * ez - rz * ex
                if abs(den) < 1e-9:
                    continue
                t = ((ax - px) * ez - (az - pz) * ex) / den
                u = ((ax - px) * rz - (az - pz) * rx) / den
                if 0 <= u <= 1 and 8 < t < best:
                    best = t
        coast.append(round(best))

    boxes, tagged = [], 0
    for poly, t in builds:
        cx, cz = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
        i = min(range(n), key=lambda k: (pts[k][0] - cx) ** 2 + (pts[k][1] - cz) ** 2)
        if dist(pts[i], (cx, cz)) > BLD_RANGE:
            continue
        a, b = max(zip(poly, poly[1:] + poly[:1]), key=lambda s: dist(*s))
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        c, s = math.cos(ang), math.sin(ang)
        us = [p[0] * c + p[1] * s for p in poly]
        vs = [-p[0] * s + p[1] * c for p in poly]
        w, d = max(us) - min(us), max(vs) - min(vs)
        if w * d < 60:
            continue
        um, vm = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
        bx, bz = um * c - vm * s, um * s + vm * c
        # Drop boxes whose footprint would reach into the carriageway.
        hit = False
        for k in range(max(0, i - 30), min(n, i + 31)):
            qx, qz = pts[k][0] - bx, pts[k][1] - bz
            if abs(qx * c + qz * s) < w / 2 + 10 and abs(-qx * s + qz * c) < d / 2 + 10:
                hit = True
                break
        if hit:
            continue
        h, known = levels(t)
        tagged += known
        boxes.append([i, round(bx, 1), round(bz, 1), round(w, 1), round(d, 1), round(h, 1), round(ang, 3)])
    boxes.sort()
    return coast, boxes, tagged, len(shore)


def main():
    roads, out, extras = sys.argv[1], sys.argv[2], sys.argv[3:]
    line, tags, full = shortest(json.load(open(roads))["elements"])
    pts, seg = resample(line, STEP, TARGET)
    pts = smooth(smooth(pts, SMOOTH), SMOOTH)
    n = len(pts)
    coast, boxes, tagged, shores = survey(pts, [json.load(open(f))["elements"] for f in extras])
    data = {
        "attribution": "(c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright",
        "frame": "local metres from Sha Tin Station; x east, z south; no height data",
        "step": STEP, "length": TARGET, "osm_path_m": round(full, 1),
        "pts": [[round(a, 2), round(b, 2)] for a, b in pts],
        "lanes": [lanes(tags, seg, i) for i in range(n)], "coast": coast, "blds": boxes,
    }
    json.dump(data, open(out, "w"), separators=(",", ":"))
    real = sum(dist(a, b) for a, b in zip(pts, pts[1:]))
    print(f"path {full:.1f} m, cut {TARGET:.0f} m, smoothed {real:.1f} m, {n} pts, "
          f"{len(boxes)} boxes ({tagged} with tagged height), shore lines {shores}")


if __name__ == "__main__":
    main()
