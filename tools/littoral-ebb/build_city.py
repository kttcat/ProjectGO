#!/usr/bin/env python3
"""Bake 潮間 (Ebb), the city in Littoral Ebb. It does not exist.

Four crops of real OSM street plan are turned, mirrored and set in the four
corners of one cross of avenues with a ring road round it. Streets that are
cut at the edge of a crop run on to the nearest avenue. Everything that joins
the crops, all heights of the ground, the sites and the camp are invented.
No street, shop or place name is read from OSM.

Input : a folder with ssp.json eix.json por.json ono.json, Overpass JSON with
        `out tags geom`, one file per crop, radius 300 m around SRC[..][0]:
          (way[building](around:300,LAT,LON);
           way[highway~"^(primary|secondary|tertiary|residential|unclassified|
                         living_street|pedestrian|service|trunk)$"]
             (around:300,LAT,LON);); out tags geom;
Output: littoral/ebb/data/city.json, metres, x = east, z = south
          roads  [width, x, z, x, z, ...]
          blds   [district, height, x, z, x, z, ...]   footprint, no closing point
          sites  [id, x, z, turn, width, depth]        front faces +z before turning

Data (c) OpenStreetMap contributors, ODbL 1.0
https://www.openstreetmap.org/copyright
Usage: build_city.py <folder> <out.json>
"""
import json, math, sys

SIZE = 300.0                     # a crop, metres
GAP_X, GAP_Z = 15.0, 12.0        # half width of the two avenues, kerb included
RING_X, RING_Z = 325.0, 322.0    # centre of the ring road
AVENUE, CROSS, RING = 22.0, 15.0, 12.0
# crop: (lat, lon), turn in degrees, mirrored, corner (x sign, z sign), shift of
# the crop centre in source metres, default storeys (from, to), storey height
SRC = {
    "ssp": ((22.3302, 114.1622), 47.0, True, (-1, -1), (-20, -60), (5, 8), 3.0),
    "por": ((41.1430, -8.6130), 24.0, True, (1, -1), (-70, 95), (3, 4), 3.1),
    "eix": ((41.3930, 2.1630), 52.0, True, (-1, 1), (-40, -50), (4, 6), 3.3),
    "ono": ((34.4085, 133.2010), -62.0, True, (1, 1), (-30, -70), (1, 2), 2.9),
}
WIDTH = {"trunk": 11, "primary": 11, "secondary": 9, "tertiary": 8, "residential": 6.5,
         "unclassified": 6.5, "living_street": 5, "pedestrian": 5}
# What to look for, where about it should be, and how big the lot is.
SITES = [("kitchen", -120, -215, 13, 10), ("playground", 165, -150, 18, 14),
         ("classroom", -150, 62, 14, 10), ("living", 120, 40, 12, 10), ("party", -52, -40, 13, 10),
         ("pool", 205, 205, 19, 14), ("cinema", -215, 215, 15, 17), ("market", 70, 262, 14, 10)]


def hashed(*v):
    h = 2166136261
    for c in repr(v).encode():
        h = (h ^ c) * 16777619 & 0xffffffff
    return (h ^ h >> 15) / 4294967296


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def area(p):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2


def inside(q, p):
    x, z, c = q[0], q[1], False
    for (ax, az), (bx, bz) in zip(p, p[1:] + p[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            c = not c
    return c


def seg_dist(q, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(0.0, min(1.0, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return dist(q, (a[0] + dx * t, a[1] + dz * t))


def crosses(a, b, c, d):
    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def overlap(p, q):
    return inside(p[0], q) or inside(q[0], p) or any(
        crosses(a, b, c, d) for a, b in zip(p, p[1:] + p[:1]) for c, d in zip(q, q[1:] + q[:1]))


def simplify(p, tol):
    """Douglas-Peucker on an open line."""
    if len(p) < 3:
        return p
    k, far = max(((i, seg_dist(p[i], p[0], p[-1])) for i in range(1, len(p) - 1)), key=lambda v: v[1])
    return [p[0], p[-1]] if far < tol else simplify(p[:k + 1], tol)[:-1] + simplify(p[k:], tol)


def clip(a, b, box):
    """Part of a segment inside a box, or None."""
    t0, t1, d = 0.0, 1.0, (b[0] - a[0], b[1] - a[1])
    for k in (0, 1):
        for side, sign in ((box[k], -1), (box[k + 2], 1)):
            den, num = sign * d[k], sign * (side - a[k])
            if abs(den) < 1e-12:
                if num < 0:
                    return None
            elif den > 0:
                t1 = min(t1, num / den)
            else:
                t0 = max(t0, num / den)
    return None if t0 >= t1 else (t0, t1)


def place(name):
    """Source lat/lon -> city metres, and the box the crop has to fit in."""
    (lat, lon), turn, flip, (sx, sz), (ox, oy), *_ = SRC[name]
    k, c, s = math.cos(math.radians(lat)), math.cos(math.radians(turn)), math.sin(math.radians(turn))
    cx, cz = sx * (GAP_X + SIZE / 2), sz * (GAP_Z + SIZE / 2)

    def f(p):
        x, z = (p["lon"] - lon) * 111320 * k - ox, -((p["lat"] - lat) * 110574 - oy)
        x, z = x * c - z * s, x * s + z * c
        return (cx + (-x if flip else x), cz + z)
    return f, (cx - SIZE / 2, cz - SIZE / 2, cx + SIZE / 2, cz + SIZE / 2)


def storeys(tags, lo, hi, tall, seed):
    try:
        return min(34.0, max(3.0, float(str(tags["height"]).split()[0]))), 1
    except (KeyError, ValueError, IndexError):
        pass
    try:
        return min(34.0, max(1.0, float(tags["building:levels"])) * tall), 1
    except (KeyError, ValueError):
        return (lo + math.floor(hashed("h", seed) * (hi - lo + 1))) * tall, 0


def main():
    folder, out = sys.argv[1], sys.argv[2]
    roads, blds, stamps, tagged = [], [], {}, 0
    cut_x, cut_z = {0.0: set(), RING_X: set(), -RING_X: set()}, {0.0: set(), RING_Z: set(), -RING_Z: set()}
    for d, name in enumerate(SRC):
        raw = json.load(open(f"{folder}/{name}.json"))
        stamps[name] = raw["osm3s"]["timestamp_osm_base"][:10]
        f, box = place(name)
        *_, (lo, hi), tall = SRC[name]
        for e in raw["elements"]:
            t, g = e.get("tags", {}), [f(p) for p in e["geometry"]]
            if "building" in t:
                p = simplify(g, 0.45)[:-1]
                if len(p) < 3 or abs(area(p)) < 28:
                    continue
                if not all(box[0] + 1 < x < box[2] - 1 and box[1] + 1 < z < box[3] - 1 for x, z in p):
                    continue
                if area(p) < 0:
                    p.reverse()
                h, known = storeys(t, lo, hi, tall, e["id"])
                tagged += known
                blds.append((d, h, p))
                continue
            w = WIDTH.get(t.get("highway"))
            if not w or t.get("tunnel") == "yes" or t.get("area") == "yes" or (g[0] == g[-1] and t["highway"] == "pedestrian"):
                continue
            run = []
            for a, b in zip(g, g[1:]):
                c = clip(a, b, box)
                if not c:
                    continue
                p, q = [(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u) for u in c]
                if run and dist(run[-1][-1], p) < 1e-6:
                    run[-1].append(q)
                else:
                    run.append([p, q])
            for r in run:
                # A street that was cut runs on, square, to the avenue outside.
                for end in (0, -1):
                    x, z = r[end]
                    to = None
                    if abs(x - box[0]) < 1e-6 or abs(x - box[2]) < 1e-6:
                        line = 0.0 if abs(x) < 50 else math.copysign(RING_X, x)
                        to = (line, z)
                        cut_x[line].add(z)
                    elif abs(z - box[1]) < 1e-6 or abs(z - box[3]) < 1e-6:
                        line = 0.0 if abs(z) < 50 else math.copysign(RING_Z, z)
                        to = (x, line)
                        cut_z[line].add(x)
                    if to:
                        r.insert(0, to) if end == 0 else r.append(to)
                roads.append((w, r))
    for line, w in ((0.0, AVENUE), (RING_X, RING), (-RING_X, RING)):
        zs = sorted(cut_x[line] | {0.0, RING_Z, -RING_Z})
        roads.append((w, [(line, z) for z in zs]))
    for line, w in ((0.0, CROSS), (RING_Z, RING), (-RING_Z, RING)):
        xs = sorted(cut_z[line] | {0.0, RING_X, -RING_X})
        roads.append((w, [(x, line) for x in xs]))

    # One connected network: anything that cannot be reached is taken out.
    key = lambda p: (round(p[0], 1), round(p[1], 1))
    near = {}
    for i, (_, r) in enumerate(roads):
        for p in r:
            near.setdefault(key(p), set()).add(i)
    seen, todo = set(), [len(roads) - 1]
    while todo:
        i = todo.pop()
        if i in seen:
            continue
        seen.add(i)
        for p in roads[i][1]:
            todo.extend(near[key(p)] - seen)
    lost = len(roads) - len(seen)
    roads = [roads[i] for i in sorted(seen)]
    segs = [(a, b, w) for w, r in roads for a, b in zip(r, r[1:]) if dist(a, b) > 0.01]

    # Houses stand clear of the carriageway, or they go.
    def blocked(p, room):
        for a, b, w in segs:
            lim = w / 2 + room
            if min(a[0], b[0]) - lim > max(q[0] for q in p) or max(a[0], b[0]) + lim < min(q[0] for q in p):
                continue
            if min(a[1], b[1]) - lim > max(q[1] for q in p) or max(a[1], b[1]) + lim < min(q[1] for q in p):
                continue
            if inside(a, p) or any(crosses(a, b, c, e) for c, e in zip(p, p[1:] + p[:1])):
                return True
            if any(seg_dist(q, a, b) < lim for q in p) or any(seg_dist(q, c, e) < lim for q in (a, b) for c, e in zip(p, p[1:] + p[:1])):
                return True
        return False
    # Lanes in the old quarter are tighter than their class says.
    before = len(blds)
    blds = [b for b in blds if not blocked(b[2], -1.1)]
    dropped = before - len(blds)

    sites = []
    for sid, tx, tz, w, dp in SITES:
        best = None
        for a, b, rw in segs:
            if rw > 10 or dist(a, b) < 8:
                continue
            n = int(dist(a, b) // 4)
            for i in range(1, n):
                px, pz = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
                off = math.hypot(px - tx, pz - tz)
                if off > 75:
                    continue
                ux, uz = (b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)
                for s in (1, -1):
                    nx, nz = -uz * s, ux * s                     # from the site to the road
                    back = rw / 2 + 2.2 + dp / 2
                    cx, cz = px - nx * back, pz - nz * back
                    lot = [(cx + ux * i * (w / 2) - nx * j * (dp / 2), cz + uz * i * (w / 2) - nz * j * (dp / 2)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                    if blocked(lot, 0.8) or any(math.hypot(cx - q[1], cz - q[2]) < 60 for q in sites):
                        continue
                    if not (abs(cx) > 24 and abs(cz) > 22 and abs(cx) < 305 and abs(cz) < 305):
                        continue
                    grown = [(cx + (x - cx) * 1.06, cz + (z - cz) * 1.06) for x, z in lot]
                    gone = [k for k, q in enumerate(blds) if min(dist(v, (cx, cz)) for v in q[2]) < 60 and overlap(grown, q[2])]
                    cost = off + len(gone) * 7 - (8 if gone else 0)
                    if best is None or cost < best[0]:
                        best = (cost, cx, cz, math.atan2(nx, nz), gone)
        _, cx, cz, turn, gone = best
        blds = [b for k, b in enumerate(blds) if k not in gone]
        sites.append([sid, round(cx, 1), round(cz, 1), round(turn, 3), w, dp])

    flat = lambda p: [round(v, 1) for q in p for v in q]
    data = {
        "attribution": "(c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright",
        "note": "A city that does not exist. Crops of OSM street plan, turned, mirrored and joined by invented avenues; not a map of any place.",
        "crops": {n: {"at": SRC[n][0], "turn": SRC[n][1], "mirrored": SRC[n][2], "osm": stamps[n]} for n in SRC},
        "avenue": AVENUE, "cross": CROSS, "ring": [RING_X, RING_Z, RING],
        "roads": [[w] + flat(r) for w, r in roads],
        "blds": [[d, round(h, 1)] + flat(p) for d, h, p in blds],
        "sites": sites,
    }
    json.dump(data, open(out, "w"), separators=(",", ":"), ensure_ascii=False)
    print(f"{len(data['roads'])} streets ({sum(dist(a, b) for a, b, _ in segs) / 1000:.1f} km, {lost} unreachable left out), "
          f"{len(blds)} houses ({tagged} with a tagged height, {dropped} dropped off the carriageway), {len(sites)} sites")


if __name__ == "__main__":
    main()
