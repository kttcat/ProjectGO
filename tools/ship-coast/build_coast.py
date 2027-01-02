#!/usr/bin/env python3
"""Bake the two shores and the far islands of the Townplace ocean line.
None of them exists.

Each shore is three stretches of real OSM coastline, from two or three
different places. A stretch is turned so that its two ends lie on one line, some are
mirrored, all are shrunk to about a sixth, and then they are set end to end.
Depth is pressed to DEPTH of that, and the middle, where the village stands,
is pushed out, so that houses can be made out from the ship.
The far islands are real outlines, shrunk; the game turns, mirrors and
stretches them again. No name is read from OSM, and heights, beaches, houses
and everything else on land are invented in the game.

Input : a folder with sheko.json mawan.json ninepin.json poktoi.json, Overpass
        JSON, one file per box in BOX (south, west, north, east):
          [out:json];way[natural=coastline](S,W,N,E);out tags geom;
Output: townplace/src/96-ship-coast.js, whole decimetres, x along the shore,
        z towards the sea, land on the far side; islands have radius 100.

Data (c) OpenStreetMap contributors, ODbL 1.0
https://www.openstreetmap.org/copyright
Usage: build_coast.py <folder> <out.js>
"""
import json, math, sys

BOX = {"sheko": (22.215, 114.240, 22.245, 114.265), "mawan": (22.338, 114.050, 22.362, 114.072),
       "ninepin": (22.245, 114.335, 22.285, 114.365), "poktoi": (22.155, 114.245, 22.180, 114.285)}
# (file, line by length, from metre, to metre, mirrored, width on stage, pushed out), stage in metres
SHORES = {
    "sheko": [("poktoi", 0, 4700, 5750, False, 92, 0), ("sheko", 0, 2250, 3050, True, 116, 20), ("ninepin", 1, 1950, 2900, False, 92, 0)],
    "mawan": [("mawan", 0, 2400, 3300, True, 92, 0), ("mawan", 1, 1860, 2950, False, 116, 24), ("poktoi", 0, 9000, 9900, True, 92, 0)],
}
ISLES = [("ninepin", 0), ("ninepin", 1), ("poktoi", 1), ("sheko", 2), ("sheko", 3), ("mawan", 2)]
DEPTH = 0.55  # depth on stage for one metre of width
FRONT = 2.0      # the most seaward point of a shore, metres; the no-landing rule counts on it
TOL = 0.45       # simplification on stage before pressing, metres


def lines(folder, name):
    """Coastline ways joined end to end, longest (most points) first, in metres."""
    raw = json.load(open(f"{folder}/{name}.json"))
    lat = (BOX[name][0] + BOX[name][2]) / 2
    kx, ky = 111320 * math.cos(math.radians(lat)), 110574
    ways = [[(p["lon"], p["lat"]) for p in e["geometry"]] for e in raw["elements"]]
    out = []
    while ways:
        w, more = ways.pop(), True
        while more:
            more = False
            for o in ways:
                if w[-1] == o[0]:
                    w = w + o[1:]
                elif o[-1] == w[0]:
                    w = o[:-1] + w
                else:
                    continue
                ways.remove(o)
                more = True
                break
        out.append(w)
    out.sort(key=lambda w: (-len(w), w[0]))
    return [[((x - BOX[name][1]) * kx, (y - BOX[name][0]) * ky) for x, y in w] for w in out], raw["osm3s"]["timestamp_osm_base"][:10]


def cut(line, a, b):
    """The stretch between two distances along a line."""
    out, run = [], 0.0
    for p, q in zip(line, line[1:]):
        d = math.dist(p, q)
        for at in (a, b):
            if run <= at < run + d:
                t = (at - run) / d
                out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
        run += d
        if a < run < b:
            out.append(q)
    return out


def lay(line, mirrored, width):
    """Ends on the x axis, `width` apart. OSM keeps land on the left of a
    coastline, so going +x the land is at +y, which is the far side (-z)."""
    (ax, ay), (bx, by) = line[0], line[-1]
    turn, k = math.atan2(by - ay, bx - ax), width / math.dist(line[0], line[-1])
    c, s = math.cos(-turn) * k, math.sin(-turn) * k
    out = [((x - ax) * c - (y - ay) * s, -((x - ax) * s + (y - ay) * c)) for x, y in line]
    return ([(width - x, z) for x, z in reversed(out)] if mirrored else out), k


def seg_dist(q, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(0.0, min(1.0, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return math.dist(q, (a[0] + dx * t, a[1] + dz * t))


def simplify(p, tol):
    """Douglas-Peucker on an open line."""
    if len(p) < 3:
        return p
    k, far = max(((i, seg_dist(p[i], p[0], p[-1])) for i in range(1, len(p) - 1)), key=lambda v: v[1])
    return [p[0], p[-1]] if far < tol else simplify(p[:k + 1], tol)[:-1] + simplify(p[k:], tol)


def crosses(a, b, c, d):
    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def main():
    folder, out = sys.argv[1], sys.argv[2]
    src, stamp = {}, set()
    for name in BOX:
        src[name], day = lines(folder, name)
        stamp.add(day)
    shores, isles = {}, []
    for name, parts in SHORES.items():
        x, pts = -sum(p[5] for p in parts) / 2, []
        for file, i, a, b, flip, width, push in parts:
            laid, k = lay(cut(src[file][i], a, b), flip, width)
            print(f"{name}: {file}[{i}] {a}..{b} m, 1:{1 / k:.1f}, z {min(p[1] for p in laid):.0f}..{max(p[1] for p in laid):.0f}")
            pts += [(x + px, pz * DEPTH + push * math.sin(math.pi * min(1, max(0, px / width)))) for px, pz in simplify(laid, TOL)][1 if pts else 0:]
            x += width
        front = max(p[1] for p in pts)
        pts = [(px, pz - front + FRONT) for px, pz in pts]
        bad = [(i, j) for i in range(len(pts) - 1) for j in range(i + 2, len(pts) - 1) if crosses(*pts[i:i + 2], *pts[j:j + 2])]
        assert not bad, f"{name} crosses itself at {[pts[i] for i, _ in bad]}"
        shores[name] = [round(v * 10) for p in pts for v in p]
        print(f"{name}: {len(pts)} points, x {min(p[0] for p in pts):.0f}..{max(p[0] for p in pts):.0f}, z {min(p[1] for p in pts):.0f}..{max(p[1] for p in pts):.0f}")
    for file, i in ISLES:
        ring = src[file][i]
        assert ring[0] == ring[-1], f"{file}[{i}] is not an island"
        cx, cy = sum(p[0] for p in ring[:-1]) / (len(ring) - 1), sum(p[1] for p in ring[:-1]) / (len(ring) - 1)
        k = 100 / max(math.dist(p, (cx, cy)) for p in ring)
        ring = [((x - cx) * k, -(y - cy) * k) for x, y in ring]
        half = len(ring) // 2
        isles.append([round(v) for p in (simplify(ring[:half + 1], 3.5)[:-1] + simplify(ring[half:], 3.5))[:-1] for v in p])
        print(f"island {file}[{i}]: {len(isles[-1]) // 2} points")
    js = f"""// 96-ship-coast: the shores and far islands of the ocean line (data only).
// Baked by tools/ship-coast/build_coast.py, do not edit by hand. Stretches
// of real coastline, mirrored, turned, shrunk and set end to end; it is not
// a map of any place.
// Data (c) OpenStreetMap contributors, ODbL 1.0, {max(stamp)}
// https://www.openstreetmap.org/copyright
// x, z, x, z, ... in decimetres, x along the shore, z towards the sea.
export const SHORE_LINES = {{
""" + "".join(f"  {k}: {json.dumps(v, separators=(',', ':'))},\n" for k, v in shores.items()) + "};\n// Outlines round 0,0 with radius 100.\nexport const ISLE_RINGS = [\n" + "".join(f"  {json.dumps(r, separators=(',', ':'))},\n" for r in isles) + "];\n"
    open(out, "w").write(js)
    print(f"{out}: {len(js)} bytes")


main()
