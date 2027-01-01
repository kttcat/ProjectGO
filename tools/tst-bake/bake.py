#!/usr/bin/env python3
"""Bake walkable ground, wall mask, decks and shading map for the ten tiles.

Why: the ten R2 tiles ship without the government INFRASTRUCTURE layer, so
every carriageway (and much of Kowloon Park) is a literal hole. This bake
reads the tile geometry itself plus the official 3D Pedestrian Network and
derives one consistent data set for rendering and physics.

Inputs (--work dir): tri.bin (ten tiles), infra.bin (roads mesh from
terrain-only.glb, 4B+4D only), ped10.json (fetch_ped_network.py).
Output: tst/tiles-ground.bin.gz + tst/tiles-ground.json (summary).
Raw frame: x = HK1980 E - 835625, z = 817700 - HK1980 N, y = metres PD-ish
(raw model y; the runtime adds the city frame shift).
"""
import argparse, gzip, json, os, struct, subprocess
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import griddata

X0, Z0, NX, NZ = -375, -900, 3000, 1800      # 1 m cells
ap = argparse.ArgumentParser()
ap.add_argument('--work', required=True)
ap.add_argument('--raster', required=True)
ap.add_argument('--out', required=True)
a = ap.parse_args()
W = lambda n: os.path.join(a.work, n)
N = NX * NZ


def surfaces(tri):
    out = W(tri.replace('.bin', '.surf'))
    if not os.path.exists(out):
        subprocess.check_call([a.raster, 'surf', W(tri), out, str(NX), str(NZ), str(X0), str(Z0), '1'])
    s = np.fromfile(out, dtype=[('i', '<i4'), ('y', '<f4')])
    return s['i'].astype(np.int64), s['y'].astype(np.float64)


def nearest(si, sy, ref, lo, hi):
    """Per cell: surface nearest ref inside [ref+lo, ref+hi], else NaN."""
    d = sy - ref.ravel()[si]
    k = (d > lo) & (d < hi)
    i, y, d = si[k], sy[k], np.abs(d[k])
    o = np.lexsort((-d, i))          # last write wins = smallest |d|
    r = np.full(N, np.nan); r[i[o]] = y[o]
    return r.reshape(NZ, NX)


def harmonic(known, step=1, iters=None):
    """Smooth fill of NaN cells (nearest seed + multigrid-ish relaxation)."""
    m = np.isfinite(known)
    idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    f = known[tuple(idx)]
    for sg in (32, 16, 8, 4, 2, 1):
        for _ in range(6):
            w = ndi.gaussian_filter(f, sg, mode='nearest')
            f = np.where(m, known, w)
    return f


# ---------- official network ----------
P = json.load(open(W('ped10.json')))
segs = []
for f in P:
    A = f['attributes']
    for path in f['geometry']['paths']:
        for p, q in zip(path, path[1:]):
            segs.append((A['FeatureType'], A['Location'], A['WeatherProof'] or 2, 1 if A['StreetNameTC'] else 0,
                         p[0] - 835625, p[2], 817700 - p[1], q[0] - 835625, q[2], 817700 - q[1], A['PedestrianRouteID']))
segs = np.array(segs, float)
inb = lambda x, z: (x >= X0) & (x < X0 + NX) & (z >= Z0) & (z < Z0 + NZ)


def sample(sel, step=1.0):
    X, Y, Zz, S = [], [], [], []
    for k in np.flatnonzero(sel):
        t = segs[k]; L = np.hypot(t[7] - t[4], t[9] - t[6]); n = max(1, int(np.ceil(L / step)))
        u = (np.arange(n) + .5) / n
        X.append(t[4] + (t[7] - t[4]) * u); Y.append(t[5] + (t[8] - t[5]) * u)
        Zz.append(t[6] + (t[9] - t[6]) * u); S.append(np.full(n, k))
    X, Y, Zz, S = map(np.concatenate, (X, Y, Zz, S)); k = inb(X, Zz)
    return X[k], Y[k], Zz[k], S[k]


cell = lambda x, z: (np.floor(z - Z0).astype(int), np.floor(x - X0).astype(int))
ty, loc, named = segs[:, 0], segs[:, 1], segs[:, 3]

si, sy = surfaces('tri.bin'); ii, iy = surfaces('infra.bin')
xs = np.arange(NX)[None, :] + X0; zs = np.arange(NZ)[:, None] + Z0
first = np.full(N, np.nan); u_, f_ = np.unique(si, return_index=True); first[u_] = sy[f_]; first = first.reshape(NZ, NX)

# ---------- sea: one flat, low sheet per tile (2.33 m in the west column,
# 1.33 m elsewhere -- the tiles disagree, the runtime water plane hides it) ----------
sea = np.zeros((NZ, NX), bool)
for zi in range(0, NZ, 600):
    for xi in range(0, NX, 750):
        w = first[zi:zi + 600, xi:xi + 750]; c = np.round(w[np.isfinite(w) & (w < 2.7)] * 50).astype(int)
        if not len(c): continue
        v, n = np.unique(c, return_counts=True)
        if n.max() > 15000: sea[zi:zi + 600, xi:xi + 750] = np.abs(w - v[n.argmax()] / 50) < .12
land = np.zeros((NZ, NX), bool)
for t in segs[(loc == 1)]:
    n = max(1, int(np.hypot(t[7] - t[4], t[9] - t[6]))); u = np.linspace(0, 1, n + 1)
    x, z = t[4] + (t[7] - t[4]) * u, t[6] + (t[9] - t[6]) * u; k = inb(x, z); j, i = cell(x[k], z[k]); land[j, i] = True
sea |= (first < 2.75) & (ndi.distance_transform_edt(~land) > 18)  # sloped sheets
sea = ndi.binary_opening(sea, iterations=5)
# holes in the sheet offshore (moored ferries' shadows, tile seams)
dl = ndi.distance_transform_edt(~land)
sea |= ndi.binary_closing(np.pad(sea, 20, mode='edge'), iterations=14)[20:-20, 20:-20] & (dl > 30) & ~(first > 3.2)
sea |= (xs > 1100) & (zs > 290)                               # no tile there: open harbour
lab, n = ndi.label(sea); sizes = np.bincount(lab.ravel()); sea = (lab > 0) & (sizes[lab] > 4000)
SEA_Y = 2.4

# ---------- street-level reference G0 ----------
# crossings, run-ins, traffic islands, named outdoor footways (named = along a
# street, never a podium deck) and park walkways; plus any outdoor path whose
# height matches the LOWEST tile surface below it (hill paths, piers).
street = (loc == 1) & (np.isin(ty, (5, 6, 7, 30, 32, 33)) | ((ty == 1) & (named == 1)))
sx, syy, sz, _ = sample(street | ((loc == 1) & (ty == 23)), 3)
px, py, pz, _ = sample((loc == 1) & np.isin(ty, (1, 11, 12)), 3); j, i = cell(px, pz)
k = np.abs(first[j, i] - py) < .6
sx, syy, sz = (np.concatenate(v) for v in ((sx, px[k]), (syy, py[k]), (sz, pz[k])))
gx, gz = np.meshgrid(np.arange(X0 + 4, X0 + NX, 8), np.arange(Z0 + 4, Z0 + NZ, 8))
# median per 8 m bin kills the few footbridge landings tagged as footway
bj, bi = ((sz - Z0) // 8).astype(int), ((sx - X0) // 8).astype(int)
bins = {}
for j, i, y in zip(bj, bi, syy): bins.setdefault((j, i), []).append(y)
pts = np.array([(i * 8 + X0 + 4, j * 8 + Z0 + 4) for j, i in bins]); val = np.array([np.median(v) for v in bins.values()])
near = ndi.median_filter(griddata(pts, val, (gx, gz), 'nearest'), 3)
lin = griddata(pts, val, (gx, gz), 'linear'); lin = np.where(np.isfinite(lin), lin, near)
lin = np.where(np.abs(lin - near) > 4, near, lin)
G0 = ndi.zoom(ndi.gaussian_filter(lin, 1), 8, order=1)[:NZ, :NX]

# ---------- ground ----------
T = nearest(si, sy, G0, -3.2, 2.6); T[sea] = np.nan
covered = np.zeros(N, bool); covered[si[sy > G0.ravel()[si] + 2.7]] = True; covered = covered.reshape(NZ, NX)
# reject roofs/planters that stick out of the local ground
base = harmonic(T)
smooth = ndi.gaussian_filter(base, 6)
T[(T - smooth) > 1.3] = np.nan
have = np.isfinite(T)
have = ndi.binary_opening(have, iterations=1); T[~have] = np.nan
inf = nearest(ii, iy, G0, -2.5, 2.0)                                  # real road surface where we own it
netg = np.full((NZ, NX), np.nan); j, i = cell(sx, sz); ok = np.abs(syy - G0[j, i]) < 2; netg[j[ok], i[ok]] = syy[ok] + .1
K = T.copy(); m = ~np.isfinite(K) & np.isfinite(inf); K[m] = inf[m] + .0
m = ~np.isfinite(K) & np.isfinite(netg); K[m] = netg[m]
G = ndi.gaussian_filter(harmonic(K), 1.0)
G = np.where(have, T, G)
G.astype('<f4').tofile(W('ground.f32'))

# ---------- walls at body height ----------
subprocess.check_call([a.raster, 'wall', W('tri.bin'), W('wall.u8'), str(NX), str(NZ), str(X0), str(Z0), '1', W('ground.f32'), '0.55', '1.9'])
wall = np.fromfile(W('wall.u8'), np.uint8).reshape(NZ, NX).astype(bool)
wall_raw = wall.copy()


def paint(sel, r, ymax=1.2):
    x, y, z, _ = sample(sel, .5); j, i = cell(x, z); k = np.abs(y - G[j, i]) < ymax + .6
    m = np.zeros((NZ, NX), bool); m[j[k], i[k]] = True
    return ndi.binary_dilation(m, ndi.generate_binary_structure(2, 2), iterations=r) if r else m


walk = (loc == 1) & np.isin(ty, (1, 5, 6, 7, 11, 12, 23, 30, 32, 33))
carve = paint(walk, 1) | paint(np.isin(ty, (8, 11, 12)), 1) | paint(walk & np.isin(ty, (30, 32, 33)), 2)
# open carriageway: wide uncovered holes are road by construction (the
# tiles lack exactly that layer). No OSM anywhere in this bake, so the
# output stays independent of ODbL data.
openhole = ~have & ~covered & ~sea
rd = ndi.binary_opening(openhole, ndi.generate_binary_structure(2, 2), iterations=2)
wall &= ~(carve | rd)
# reachable = flood from official walkways; everything else is solid
seed = paint(walk, 0) & ~wall & ~sea
lab, n = ndi.label(~wall & ~sea)
keep = np.unique(lab[seed]); cnt = np.bincount(lab[seed], minlength=n + 1); keep = keep[(keep > 0) & (cnt[keep] > 25)]
free = np.isin(lab, keep) & ~sea
# A roof with no floor below is a building interior: only its first 4 m
# (arcades, overhangs) stay walkable, so a leak cannot open the whole block.
inside = covered & ~have
free &= ~inside | (ndi.distance_transform_edt(inside) < 4) | carve | rd
solid = ~free

# ---------- fill classes for what the tiles lack ----------
hole = ~have & ~sea
parkline = paint((ty == 23), 0); streetline = paint(street, 0)
dp = ndi.distance_transform_edt(~parkline); ds = ndi.distance_transform_edt(~streetline)
green = np.zeros((NZ, NX), bool)
railx = (xs > 980) & (xs < 1420) & (zs < 60)                   # Hung Hom rail yard: ballast, not lawn
inpark = ndi.binary_closing(np.pad(parkline, 40), iterations=26)[40:-40, 40:-40] | (dp < 14)   # between park walkways
green = hole & (inpark | (dp < 30)) & (ds > 8)
far = ndi.distance_transform_edt(~streetline)
green |= hole & (far > 24) & ~railx & (ndi.distance_transform_edt(~sea) > 60)   # slopes with no street inside
green = ndi.binary_opening(green, iterations=2)
deep = covered & (ndi.distance_transform_edt(covered & ~have) > 4)
pave = hole & ~green & ((far > 20) | ((ndi.distance_transform_edt(~sea) < 45) & (far > 9)) | deep) & ~railx   # plazas, podium edges
pave = ndi.binary_opening(pave, iterations=2)
road = hole & ~green & ~pave

# ---------- upper decks: INFRA (4B/4D) + official outdoor bridges/stairs ----------
deck = np.full((NZ, NX), np.nan); kind = np.zeros((NZ, NX), np.uint8)
up = iy - G.ravel()[ii]; k = (up > 2.2) & (up < 16)
d = np.full(N, np.nan); o = np.argsort(iy[k]); d[ii[k][o]] = iy[k][o]; d = d.reshape(NZ, NX)
dm = ndi.binary_opening(np.isfinite(d), iterations=1); d[~dm] = np.nan
deck[dm] = d[dm]; kind[dm] = 1
brs = []                                                   # geometry to draw outside INFRA cover
upper = (loc == 1) & np.isin(ty, (1, 2, 8, 9, 11, 12, 23))
x, y, z, s = sample(upper, .5); j, i = cell(x, z); hi = y - G[j, i]
infra_area = (xs < 375 + 1) & (zs > -301)
el = (hi > np.where(np.isin(ty[s], (2, 8, 9, 11, 12)), .45, 1.1)) & (hi < 20)
sidx = np.unique(s[el].astype(int))
for q in sidx:
    t = segs[q]; kk = s == q; jj, iic = cell(x[kk], z[kk]); drawn = np.isfinite(deck[jj, iic]).mean()
    # does a tile surface already carry this walkway?
    c = jj * NX + iic; near_s = np.zeros(len(c), bool)
    lo_, hi_ = np.searchsorted(si, c), np.searchsorted(si, c + 1)
    for n_, (l_, h_) in enumerate(zip(lo_, hi_)): near_s[n_] = h_ > l_ and np.min(np.abs(sy[l_:h_] - y[kk][n_])) < .8
    brs.append((*t[4:10], t[0], t[2], 1 if drawn > .5 else 0, 1 if near_s.mean() > .5 else 0))
brs = np.array(brs)
# rasterise the network decks (half width 1.5 m) where nothing better exists
r = 1
for dj in range(-r, r + 1):
    for di in range(-r, r + 1):
        jj, iic = np.clip(j[el] + dj, 0, NZ - 1), np.clip(i[el] + di, 0, NX - 1)
        k = ~np.isfinite(deck[jj, iic]) | (np.abs(deck[jj, iic] - y[el]) > 1.5) & (kind[jj, iic] == 1) & False
        deck[jj[k], iic[k]] = y[el][k]; kind[jj[k], iic[k]] = 2

# ---------- solid tops for the camera / flying ----------
top = np.full(N, 0.); np.maximum.at(top, si, sy); top = top.reshape(NZ, NX)
top = np.where(solid & ~sea, np.maximum(top, G + 2.2), 0)
top[wall_raw & (ndi.uniform_filter(solid.astype(float), 5) < .3)] = 0   # lone kiosks/poles do not grab the camera
# ---------- sky visibility at street level ----------
H = ndi.maximum_filter(np.where(solid & ~sea, top, 0), 2)[::4, ::4]; g4 = G[::4, ::4]; vis = np.zeros_like(H)
DIRS = 16
for k in range(DIRS):
    an = 2 * np.pi * k / DIRS; hor = np.zeros_like(H)
    for dist in (4, 8, 12, 16, 24, 32, 48, 64, 96, 128):
        sh = np.roll(H, (-int(round(np.sin(an) * dist / 4)), -int(round(np.cos(an) * dist / 4))), (0, 1))
        hor = np.maximum(hor, np.clip(sh - g4, 0, None) / dist)
    vis += 1 / (1 + hor ** 2)                               # cos^2 of horizon angle
vis = ndi.gaussian_filter(vis / DIRS, .8)

# ---------- pack ----------
sd = lambda m, lim: np.clip(ndi.gaussian_filter(ndi.distance_transform_edt(m) - ndi.distance_transform_edt(~m), 1.6), -lim, lim)
q8 = lambda s, lim: np.clip(np.round((s / lim * .5 + .5) * 255), 0, 255).astype(np.uint8)
mean2 = lambda f: f.reshape(NZ // 2, 2, NX // 2, 2).mean((1, 3))
road_c = ndi.binary_closing(road, iterations=1) & ~sea
shade = np.stack([q8(mean2(sd(road_c, 12)), 12), q8(mean2(sd(ndi.binary_dilation(green, iterations=1), 12)), 12),
                  np.round(np.clip(ndi.zoom(vis, 2, order=1)[:NZ // 2, :NX // 2], 0, 1) * 255).astype(np.uint8),
                  q8(mean2(sd(sea, 12)), 12)], -1)
KERB = .13
Gr = np.where(hole, G - KERB, G); Gr = np.where(sea, SEA_Y, Gr)
g2 = mean2(Gr)
# filler surface, 4 m vertices: exact in holes, tucked under real paving
F = np.where(hole, G - KERB, ndi.minimum_filter(G, 5) - KERB - .06)
need = ndi.binary_dilation(hole, iterations=3) & ~ndi.binary_erosion(sea, iterations=4)
fy = np.pad(F, ((0, 1), (0, 1)), mode='edge')[::4, ::4]
fq = need.reshape(NZ // 4, 4, NX // 4, 4).any((1, 3))
cm = lambda f: np.round((f + 20) * 100).astype('<u2')


def delta(u):                                               # row delta + byte planes: gzip-friendly
    u = u.astype(np.int64); e = np.diff(u, axis=1, prepend=0) & 0xffff
    return (e & 255).astype(np.uint8).tobytes() + (e >> 8).astype(np.uint8).tobytes()


t2 = top.reshape(NZ // 2, 2, NX // 2, 2).max((1, 3))
di_ = np.flatnonzero(np.isfinite(deck)); dv = cm(deck.ravel()[di_]).astype(np.int64)
gap = np.diff(di_, prepend=0).astype('<u4')
decks = struct.pack('<I', len(di_)) + gap.tobytes() + dv.astype('<u2').tobytes() + kind.ravel()[di_].tobytes()
xr = np.array([tuple(t[4:10]) + (t[0],) for t in segs if t[0] in (30, 31, 32) and inb(t[4], t[6]) and inb(t[7], t[9])])
# ---------- pedestrian subways: type 4 plus the stairs/ramps/escalators joined to it ----------
def gy(x, z):
    j, i = cell(np.array([x]), np.array([z])); return G[j[0], i[0]] if inb(x, z) else np.nan
cand = [k for k in range(len(segs)) if segs[k, 0] in (1, 4, 8, 11, 12) and inb(segs[k, 4], segs[k, 6]) and inb(segs[k, 7], segs[k, 9])
        and min(segs[k, 5] - gy(segs[k, 4], segs[k, 6]), segs[k, 8] - gy(segs[k, 7], segs[k, 9])) < -.7]
nd = {}
for k in cand:
    for e in (4, 7): nd.setdefault(tuple(np.round(segs[k, e:e + 3] * 5).astype(int)), []).append(k)
keep_s, stack = set(), [k for k in cand if segs[k, 0] == 4]
while stack:
    k = stack.pop()
    if k in keep_s: continue
    keep_s.add(k)
    for e in (4, 7): stack += nd[tuple(np.round(segs[k, e:e + 3] * 5).astype(int))]
subs = np.array([tuple(segs[k, 4:10]) + (segs[k, 0],) for k in sorted(keep_s)])
sec = {
    'ground': delta(cm(g2)), 'top': delta(cm(t2)),
    'solid': np.packbits(solid.ravel(), bitorder='little').tobytes(),
    'shade': np.concatenate([np.diff(shade[..., c].astype(np.int16), axis=1, prepend=0).astype(np.uint8).ravel() for c in range(4)]).tobytes(),
    'fillY': delta(cm(fy)), 'fillQ': np.packbits(fq.ravel(), bitorder='little').tobytes(),
    'decks': decks, 'bridges': brs.astype('<f4').tobytes(), 'crossings': xr.astype('<f4').tobytes(), 'subways': subs.astype('<f4').tobytes(),
}
head = {'version': 1, 'x0': X0, 'z0': Z0, 'nx': NX, 'nz': NZ, 'seaY': SEA_Y, 'kerb': KERB, 'sections': {}}
off = 0
for k, v in sec.items(): head['sections'][k] = [off, len(v)]; off += len(v)
hb = json.dumps(head).encode(); hb += b' ' * (-len(hb) % 4)
blob = b'TSTG' + struct.pack('<I', len(hb)) + hb + b''.join(sec.values())
with open(a.out, 'wb') as f: f.write(gzip.compress(blob, 9, mtime=0))

# ---------- report ----------
fw = (loc == 1) & (ty == 1); x, y, z, s = sample(fw, 1); j, i = cell(x, z); gr = np.abs(y - G[j, i]) < 1.5
al = (loc == 1) & (ty == 5); x2, y2, z2, _ = sample(al, 1); j2, i2 = cell(x2, z2)
rep = {
    'bytes': os.path.getsize(a.out), 'raw': len(blob), 'seaY': SEA_Y,
    'hole_ha': round(float(hole.sum()) / 1e4, 1), 'road_ha': round(float(road.sum()) / 1e4, 1), 'green_ha': round(float(green.sum()) / 1e4, 1),
    'footway_samples_near_ground': int(gr.sum()), 'footway_blocked_pct': round(100 * float(solid[j[gr], i[gr]].mean()), 2),
    'service_lane_blocked_pct': round(100 * float(solid[j2, i2].mean()), 2),
    'ground_vs_network_abs_median_m': round(float(np.median(np.abs(y[gr] - G[j, i][gr]))), 3),
    'deck_cells': int(len(di_)), 'bridge_segments': int(len(brs)), 'bridge_to_draw': int(((brs[:, 8] == 0) & (brs[:, 9] == 0)).sum()),
    'crossings': int(len(xr)), 'subway_segments': int(len(subs)), 'subway_m': round(float(np.hypot(subs[:, 3] - subs[:, 0], subs[:, 5] - subs[:, 2]).sum())),
}
print(json.dumps(rep, indent=1))
json.dump(rep, open(W('bake_report.json'), 'w'))
np.savez_compressed(W('bake_dbg.npz'), road=road, green=green, pave=pave, inside=inside, sea=sea, solid=solid, deck=np.nan_to_num(deck, nan=0).astype('f4'), G=G.astype('f4'), vis=vis.astype('f4'), have=have, kind=kind)
