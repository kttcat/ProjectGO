#!/usr/bin/env python3
"""Build tst/hero/: the player's body, from CC0 MakeHuman parts.

    python3 tools/tst-hero/build.py --assets A --mpfb M --joints joints.json --out tst/hero

A is the unpacked makehuman_system_assets_cc0.zip, M an mpfb2 checkout (only
its data/ files are read: base mesh, morph targets, Mixamo weights). README.md
has the links, the pinned commit and the checksum. Output is deterministic.

Frames: the source is in decimetres, y up, facing +z, arms at 45 degrees. The
result is in metres on the clip rig's bind pose (a T), soles at y = 0.
"""
import argparse
import gzip
import json
import os
import re
import struct

import numpy as np
from matplotlib.path import Path
from PIL import Image, ImageDraw, ImageFilter
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

ap = argparse.ArgumentParser()
for a in ('assets', 'mpfb', 'joints', 'out'):
    ap.add_argument('--' + a, required=True)
args = ap.parse_args()
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(args.mpfb, 'src/mpfb/data/')
ASSETS = os.path.join(args.assets, '')
PRE = 'mixamorig:'

SUIT = 'clothes/male_elegantsuit01/male_elegantsuit01'
SHOES = 'clothes/shoes04/shoes04'
HAIR = 'hair/long01/long01'
EYES = 'eyes/low-poly/low-poly'
EYE_TEX = 'eyes/materials/grey_eye.png'
BROWS, BROW_TEX = 'eyebrows/eyebrow006/eyebrow006', 'eyebrows/eyebrow004/eyebrow004.png'
LASHES = 'eyelashes/eyelashes01/eyelashes01'
SKIN_TEX = 'skins/young_asian_male/young_lightskinned_male_diffuse3.png'

FACE_RES = 2048       # working size of the skin texture
ATLAS = 1024          # both output textures
COLLAR_OPEN = 1.425   # metres: above this height the shirt front parts
PARTS = ['skin', 'eye', 'shirt', 'jacket', 'trousers', 'shoe', 'badge']


# ---------------------------------------------------------------- small maths
def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lum(a):
    return a[..., :3] @ [.299, .587, .114]


def rotation_between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def components(n, f):
    a, b = np.concatenate([f[:, 0], f[:, 1]]), np.concatenate([f[:, 1], f[:, 2]])
    return connected_components(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), False)[1]


def uv_islands(vt, ft):
    """Label every triangle with the UV island it belongs to."""
    u, inv = np.unique(vt.round(6), axis=0, return_inverse=True)
    q = inv.reshape(-1)[ft]
    return components(len(u), q)[q[:, 0]]


def normals(v, f):
    """Smooth normals, welded across UV seams."""
    _, inv = np.unique(v.round(5), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    n, fn = np.zeros((inv.max() + 1, 3)), np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, inv[f[:, k]], fn)
    return unit(n)[inv]


def blur(a, r):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8'))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r))).astype(float) / 255


def image(p):
    return Image.open(ASSETS + p).convert('RGBA')


def pixels(p):
    return np.asarray(image(p)).astype(float)


# ------------------------------------------------------------- source formats
def read_obj(path):
    """v, vt, triangles, uv triangles, group per triangle, joint-cube vertices."""
    v, vt, fv, ft, grp, g, cubes = [], [], [], [], [], '', {}
    for line in open(path, encoding='utf8', errors='ignore'):
        s = line.split()
        if not s:
            continue
        if s[0] == 'v':
            v.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt':
            vt.append([float(x) for x in s[1:3]])
        elif s[0] in ('g', 'o'):
            g = s[1] if len(s) > 1 else ''
        elif s[0] == 'f':
            a = [x.split('/') for x in s[1:]]
            i = [int(x[0]) - 1 for x in a]
            t = [int(x[1]) - 1 if len(x) > 1 and x[1] else 0 for x in a]
            if g.startswith('joint-'):
                cubes.setdefault(g, set()).update(i)
            for k in range(1, len(i) - 1):
                fv.append([i[0], i[k], i[k + 1]])
                ft.append([t[0], t[k], t[k + 1]])
                grp.append(g)
    return np.array(v), np.array(vt) if vt else np.zeros((1, 2)), np.array(fv), np.array(ft), np.array(grp), cubes


def read_clothing(path):
    """.mhclo: each garment vertex is three base vertices, weights and an offset."""
    refs, w, off, scale, hidden, mode = [], [], [], {}, set(), None
    number = re.compile(r'^-?\d')
    for line in open(path, encoding='utf8', errors='ignore'):
        s = line.split()
        if not s or s[0][0] == '#':
            continue
        if s[0] in ('x_scale', 'y_scale', 'z_scale'):
            scale[s[0][0]] = (int(s[1]), int(s[2]), float(s[3]))
        elif s[0] in ('verts', 'delete_verts'):
            mode = s[0]
        elif mode == 'verts' and number.match(s[0]):
            if len(s) == 1:
                refs.append([int(s[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
            elif len(s) >= 9:
                refs.append([int(x) for x in s[:3]])
                w.append([float(x) for x in s[3:6]])
                off.append([float(x) for x in s[6:9]])
        elif mode == 'delete_verts':
            i = 0
            while i < len(s):
                if i + 2 < len(s) and s[i + 1] == '-':
                    hidden.update(range(int(s[i]), int(s[i + 2]) + 1)); i += 3
                else:
                    hidden.add(int(s[i])); i += 1
        elif s[0] != 'material' and not number.match(s[0]):
            mode = None
    return np.array(refs), np.array(w), np.array(off), scale, hidden


# --------------------------------------------------------------- base and rig
V, VT, F, FT, GROUP, CUBES = read_obj(DATA + '3dobjs/base.obj')
for name, amount in json.load(open(os.path.join(HERE, 'mix.json'))).items():
    for line in gzip.open(DATA + 'targets/' + name + '.target.gz', 'rt'):
        if line[0] != '#' and line.strip():
            a = line.split()
            V[int(a[0])] += amount * np.array([float(x) for x in a[1:4]])

RIG = json.load(open(args.joints))
BONES = list(RIG)
BI = {b: i for i, b in enumerate(BONES)}
W = np.zeros((len(V), len(BONES)))
for b, pairs in json.load(open(DATA + 'rigs/standard/weights.mixamo.json'))['weights'].items():
    for i, x in pairs:
        W[i, BI[b]] += x
total = W.sum(1)
W[total > 0] /= total[total > 0][:, None]

SRC = json.load(open(DATA + 'rigs/standard/rig.mixamo.json'))['bones']


def rig_point(d):
    if d['strategy'] == 'CUBE':
        return V[list(CUBES[d['cube_name']])].mean(0)
    if d['strategy'] == 'MEAN':
        return V[d['vertex_indices']].mean(0)
    return V[d.get('vertex_index', d.get('vertex_indices'))].reshape(-1, 3).mean(0)


HEAD = {b: rig_point(SRC[b]['head']) for b in SRC}
TAIL = {b: rig_point(SRC[b]['tail']) for b in SRC}
GOAL = {b: np.array(RIG[b]['p']) for b in BONES}

CHILD = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head'}
for s in ('Left', 'Right'):
    for a, b in (('UpLeg', 'Leg'), ('Leg', 'Foot'), ('Foot', 'ToeBase'), ('ToeBase', 'Toe_End'), ('Shoulder', 'Arm'),
                 ('Arm', 'ForeArm'), ('ForeArm', 'Hand'), ('Hand', 'HandMiddle1')):
        CHILD[s + a] = s + b
    for finger in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
        for i in (1, 2, 3):
            CHILD[f'{s}Hand{finger}{i}'] = f'{s}Hand{finger}{i + 1}'
TORSO = ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck')

SIZE = (GOAL[PRE + 'Head'][1] - GOAL[PRE + 'LeftFoot'][1]) / (HEAD[PRE + 'Head'][1] - HEAD[PRE + 'LeftFoot'][1])
ORDER = [b for b in BONES if b in SRC]
TURN, MOVE = {}, {}  # per joint: rotation so far, and (3x3, translation) from source to bind pose
for b in ORDER:
    n, up, at, goal = b[len(PRE):], TURN.get(SRC[b]['parent'], np.eye(3)), HEAD[b], GOAL[b]
    side = 1 if n[0] == 'L' else -1
    # The sleeve head sits a little inside the joint: a tailored shoulder, not a padded one.
    if n in ('LeftArm', 'RightArm'):
        goal = goal + np.array([.014 * side, -.024, 0])
    if n.endswith('Shoulder'):
        goal = goal + np.array([-.004 * side, -.016, 0])
    if n == 'Head':
        turn, stretch = np.eye(3), np.eye(3) * SIZE
    else:
        c = PRE + CHILD[n]
        d0, d1 = (HEAD[c] if c in HEAD else TAIL[b]) - at, GOAL[c] - goal
        if n.endswith('Hand'):  # two directions, so the palm faces the right way
            def frame(x, y):
                x = x / np.linalg.norm(x)
                z = np.cross(x, y)
                z /= np.linalg.norm(z)
                return np.array([x, np.cross(z, x), z]).T
            turn = (frame(d1, GOAL[b + 'Index1'] - GOAL[b + 'Pinky1'])
                    @ frame(d0, HEAD[b + 'Index1'] - HEAD[b + 'Pinky1']).T)
        else:
            turn = rotation_between(up @ d0, d1) @ up
        u, k = d0 / np.linalg.norm(d0), np.linalg.norm(d1) / np.linalg.norm(d0)
        stretch = SIZE * (np.eye(3) - np.outer(u, u)) + np.clip(k, SIZE * .8, SIZE * 1.25) * np.outer(u, u)
        if n in TORSO:  # keeps its own curve
            turn, stretch = np.eye(3), np.diag([SIZE] * 3)
    TURN[b], MOVE[b] = turn, (turn @ stretch, goal - turn @ stretch @ at)


def to_bind_pose(v, w):
    """Solve for the T-pose point that the engine's linear blend brings back to
    the source shape once the arms come down. Blending forward instead would
    look right only in the T, which no clip ever plays."""
    A, t = np.zeros((len(v), 3, 3)), np.zeros((len(v), 3))
    for b in ORDER:
        x = w[:, BI[b]]
        if x.any():
            inv = np.linalg.inv(MOVE[b][0])
            A += x[:, None, None] * inv
            t -= x[:, None] * (inv @ MOVE[b][1])
    return np.linalg.solve(A, (v - t)[..., None])[..., 0]


def garment(name):
    refs, w, off, sc, hidden = read_clothing(ASSETS + name + '.mhclo')
    v, vt, f, ft, _, _ = read_obj(ASSETS + name + '.obj')
    assert len(refs) == len(v), name
    k = np.array([abs(V[sc[a][0], i] - V[sc[a][1], i]) / sc[a][2] if a in sc else 1 for i, a in enumerate('xyz')])
    bones = (W[refs] * np.abs(w)[:, :, None]).sum(1)
    bones /= np.maximum(bones.sum(1, keepdims=True), 1e-9)
    return (V[refs] * w[:, :, None]).sum(1) + off * k, vt, f, ft, bones, hidden


suit_v, suit_vt, suit_f, suit_ft, suit_w, suit_hides = garment(SUIT)
hair_v, hair_vt, hair_f, hair_ft, _, _ = garment(HAIR)
shoe_v, shoe_vt, shoe_f, shoe_ft, shoe_w, shoe_hides = garment(SHOES)
eye_v, eye_vt, eye_f, eye_ft, _, _ = garment(EYES)
brow_v, brow_vt, brow_f, brow_ft, _, _ = garment(BROWS)
lash_v, lash_vt, lash_f, lash_ft, _, _ = garment(LASHES)


def rigid(bone, n):
    w = np.zeros((n, len(BONES)))
    w[:, BI[PRE + bone]] = 1
    return w


HAIR3 = to_bind_pose(hair_v, rigid('Head', len(hair_v)))
EYE3 = to_bind_pose(eye_v, rigid('Head', len(eye_v)))
BROW3 = to_bind_pose(brow_v, rigid('Head', len(brow_v)))
LASH3 = to_bind_pose(lash_v, rigid('Head', len(lash_v)))

# Feet: only turn and place them. The clip rig's ankle-to-toe line is pitched
# because its own shoes have thick soles; following it would tip ours.
sole = shoe_v[:, 1].min()
for s in ('Left', 'Right'):
    foot, toe = PRE + s + 'Foot', PRE + s + 'ToeBase'
    d0, d1 = HEAD[toe] - HEAD[foot], GOAL[toe] - GOAL[foot]
    y = np.arctan2(d1[0], d1[2]) - np.arctan2(d0[0], d0[2])
    spin = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]]) * SIZE
    shift = GOAL[foot] - spin @ HEAD[foot]
    shift[1] = -SIZE * sole
    MOVE[foot] = MOVE[toe] = (spin, shift)
BODY3, SUIT3, SHOE3 = to_bind_pose(V, W), to_bind_pose(suit_v, suit_w), to_bind_pose(shoe_v, shoe_w)

# -------------------------------------------------------- which skin is shown
is_body = GROUP == 'body'
hidden = np.zeros(len(V), bool)
hidden[list(suit_hides | shoe_hides)] = True
keep = is_body & ~hidden[F].any(1)
kept = np.where(keep)[0]
label = uv_islands(VT, FT[keep])
inside = np.zeros(len(F), bool)  # mouth cavity and eye sockets: never seen
for c in np.unique(label):
    lo = VT[FT[kept[label == c]]].reshape(-1, 2).min(0)
    if (abs(lo - [.758, .012]) < .01).all() or (abs(lo[1] - .547) < .01 and lo[0] < .1):
        inside[kept[label == c]] = True
keep &= ~inside
mid = BODY3[F].mean(1)  # the open collar shows some of what the suit would hide
keep |= is_body & (np.abs(mid[:, 0]) < .062) & (mid[:, 1] > 1.36) & (mid[:, 1] < 1.55) & (mid[:, 2] > -.02)
body_n = normals(BODY3, F[is_body])


# ------------------------------------------------------------------- textures
def position_map(faces, uv_faces):
    """xyz of every covered texel of the skin texture."""
    res = FACE_RES
    out = np.full((res, res, 3), np.nan, np.float32)
    for t, u in zip(faces, uv_faces):
        q = VT[u] * [res, -res] + [0, res]
        (x0, y0), (x1, y1) = np.floor(q.min(0)).astype(int), np.ceil(q.max(0)).astype(int)
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9:
            continue
        gx, gy = np.meshgrid(np.arange(max(x0 - 1, 0), min(x1 + 2, res)), np.arange(max(y0 - 1, 0), min(y1 + 2, res)))
        px, py = gx + .5, gy + .5
        b = ((px - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (py - q[0, 1])) / d
        c = ((q[1, 0] - q[0, 0]) * (py - q[0, 1]) - (px - q[0, 0]) * (q[1, 1] - q[0, 1])) / d
        a = 1 - b - c
        m = (a > -.12) & (b > -.12) & (c > -.12)
        out[gy[m], gx[m]] = a[m, None] * BODY3[t[0]] + b[m, None] * BODY3[t[1]] + c[m, None] * BODY3[t[2]]
    return out


on_head = mid[keep][:, 1] > 1.50
posmap = position_map(F[keep][on_head], FT[keep][on_head])
covered = ~np.isnan(posmap[..., 0])
P = posmap[covered]


def spread(x):
    o = np.zeros((FACE_RES, FACE_RES), np.float32)
    o[covered] = x
    return o


bary = np.random.default_rng(3).dirichlet([1, 1, 1], (len(hair_f), 8))
hair_points = np.r_[HAIR3, (HAIR3[hair_f][:, None] * bary[..., None]).sum(2).reshape(-1, 3)]
to_hair = cKDTree(hair_points).query(P)[0]
balls = [EYE3[EYE3[:, 0] > 0], EYE3[EYE3[:, 0] < 0]]
to_eye = np.minimum(*[np.linalg.norm(P - b.mean(0), axis=1) - np.linalg.norm(b - b.mean(0), axis=1).mean() for b in balls])

# silver scalp under the hair, soft shade beside it, a darker lid line
behind = (P[:, 2] < .035) | (P[:, 1] > 1.705)
scalp = spread((1 - smooth(.012, .030, to_hair)) * behind * (P[:, 1] > 1.545))
scalp = np.maximum(scalp, spread(((P[:, 2] < -.005) & (P[:, 1] > 1.56)).astype(float)))
shade = spread(1 - .42 * (1 - smooth(.001, .016, to_hair)) * (P[:, 2] > .02))
lid = spread(1 - .50 * (1 - smooth(-.0012, .0006, to_eye)) * (P[:, 2] > .05))
shade[~covered] = lid[~covered] = 1
scalp, shade, lid = blur(scalp, 5), blur(shade, 4), blur(lid, 1.0)

# eyebrows: project the cards onto the face and paint them in
brow_a, brows = pixels(BROW_TEX)[..., 3] / 255, np.zeros((FACE_RES, FACE_RES))
for side in (-1, 1):
    tri = [t for t in range(len(brow_f)) if BROW3[brow_f[t]].mean(0)[0] * side > 0]
    vi, ui = brow_f[tri].reshape(-1), brow_ft[tri].reshape(-1)
    xy = BROW3[vi][:, :2].copy()
    xy[:, 1] += -.0042 + .0052 * smooth(.012, .050, np.abs(xy[:, 0]))  # level them
    near = (P[:, 0] * side > 0) & (P[:, 2] > .05) & (P[:, 1] > 1.60)
    uv = LinearNDInterpolator(xy, brow_vt[ui])(P[near][:, :2])
    hit = ~np.isnan(uv[:, 0])
    val = np.zeros(near.sum())
    val[hit] = brow_a[np.clip(((1 - uv[hit, 1]) * 512).astype(int), 0, 511), np.clip((uv[hit, 0] * 512).astype(int), 0, 511)]
    full = np.zeros(len(P))
    full[near] = val
    brows += spread(full)
brows = np.clip(blur(brows, 1.2) * 1.9, 0, .85)

src = pixels(SKIN_TEX)[..., :3]
L = lum(src)[..., None]
skin = (src * .60 + L * .40) * np.array([1.03, 1.0, .985])  # pale
skin = 255 * (skin / 255) ** .98
skin = np.clip(skin * np.array([1.0, .975, .965]), 0, 246)
red = np.clip((src[..., 0] - src[..., 1] - 52) / 40, 0, 1)[..., None]  # lips
skin = skin * (1 - red * .45) + (src * [.90, .80, .84]) * red * .45
cheeks = np.exp(-(((np.abs(P[:, 0]) - .040) / .020) ** 2 + ((P[:, 1] - 1.612) / .016) ** 2)) * (P[:, 2] > .04)
skin *= 1 - blur(spread(cheeks), 6)[..., None] * np.array([0, .055, .045])
silver = np.clip(L * .55 + 28, 0, 255) * np.array([.95, .97, 1.0])
face = skin * (1 - scalp[..., None]) + silver * scalp[..., None]
face = face * np.stack([shade ** .9, shade, shade], -1) * np.stack([lid ** .85, lid, lid], -1)
face = face * (1 - brows[..., None]) + np.array([62, 58, 62]) * brows[..., None]
used = Image.new('L', (FACE_RES, FACE_RES), 0)
pen = ImageDraw.Draw(used)
for t in FT[keep]:
    pen.polygon([(VT[i][0] * FACE_RES, (1 - VT[i][1]) * FACE_RES) for i in t], fill=255)
used = np.asarray(used.filter(ImageFilter.GaussianBlur(0))).astype(float) / 255
face[~(blur((used > 0).astype(float), 3) > .02)] = skin[covered].mean(0)

suit_tex = pixels(SUIT + '_diffuse.png')[..., :3]
cloth = np.clip(lum(suit_tex) / 40 * 205, 20, 250)[..., None].repeat(3, 2)  # grey: the colour comes from hero.js
shirt = np.clip(suit_tex * 1.12 + 14, 0, 246)
shoe_tex = np.clip(pixels(SHOES + '_diffuse.png')[..., :3] * .62, 0, 255)
eye_tex = pixels(EYE_TEX)[..., :3] / 255
L = lum(eye_tex)[..., None]
yy, xx = np.mgrid[0:eye_tex.shape[0], 0:eye_tex.shape[1]] / eye_tex.shape[0]
iris = sum((np.hypot(xx - x, yy - y) < .125) for x, y in ((.294, .700), (.706, .295)))[..., None] > 0
eye_tex = 255 * np.where(iris, np.clip(L * np.array([.90, .95, 1.0]) * .80, 0, 1), np.clip(eye_tex * .3 + L * .55 + .05, 0, 1))

# ---------------------------------------------------------------- opaque mesh
islands = []  # every UV island: part, mesh, source image, pixels kept per source pixel


def add(part, v, w, n, vt, f, ft, im, scale):
    label = uv_islands(vt, ft)
    for c in np.unique(label):
        m = label == c
        uv = vt[ft[m]]
        flat = uv.reshape(-1, 2)
        islands.append(dict(part=part, v=v, w=w, n=n, f=f[m], uv=uv, im=im, lo=flat.min(0), hi=flat.max(0),
                            scale=scale(v[f[m]][..., 1].max()) if callable(scale) else scale))


# skin that only peeks out at the collar goes 9 mm under the shirt
tuck = np.unique(F[keep & hidden[F].any(1)])
tuck = tuck[hidden[tuck] | (BODY3[tuck][:, 1] < 1.50)]
BODY3[tuck] -= normals(BODY3, F[is_body])[tuck] * .009
FACE_SCALE = .58
add('skin', BODY3, W, body_n, VT, F[keep], FT[keep], face, lambda top: FACE_SCALE if top > 1.7 else .34 if top > 1.5 else .27)

# The suit comes with a tie modelled into the shirt island. Cut it out (outline
# read off the texture, in island pixels); a plain front is generated below.
centre = suit_vt[suit_ft].mean(1)
centre = np.c_[(centre[:, 0] - .345) / .145 * 900, (.98 - centre[:, 1]) / .165 * 1024]
tie = Path([(330, 386), (400, 396), (420, 520), (392, 560), (350, 606), (330, 690), (286, 784), (236, 880), (108, 1012), (88, 1000),
            (92, 950), (130, 830), (160, 690), (210, 580), (226, 460), (256, 414)]).contains_points(centre)
tie |= Path([(300, 236), (430, 262), (412, 402), (330, 392)]).contains_points(centre)
panel = uv_islands(suit_vt, suit_ft) == 14
tie &= panel
rim = SUIT3[np.unique(suit_f[panel & ~tie])]
rim = rim[rim[:, 2] > .03]
suit_f, suit_ft = suit_f[~tie], suit_ft[~tie]

suit_n, label, mid = normals(SUIT3, suit_f), uv_islands(suit_vt, suit_ft), SUIT3[suit_f].mean(1)
for c in np.unique(label):
    m = label == c
    u = suit_vt[suit_ft[m]].reshape(-1, 2)
    tone = suit_tex[np.clip(((1 - u[:, 1]) * 2048).astype(int), 0, 2047), np.clip((u[:, 0] * 2048).astype(int), 0, 2047)].mean()
    part = 'shirt' if tone > 100 else 'trousers' if u[:, 1].min() < .1 and mid[m][:, 1].mean() < .9 else 'jacket'
    add(part, SUIT3, suit_w, suit_n, suit_vt, suit_f[m], suit_ft[m], shirt if part == 'shirt' else cloth,
        .5 if part == 'shirt' else .16 if m.sum() < 80 else .30)
add('shoe', SHOE3, shoe_w, normals(SHOE3, shoe_f), shoe_vt, shoe_f, shoe_ft, shoe_tex, .34)
add('eye', EYE3, rigid('Head', len(EYE3)), normals(EYE3, eye_f), eye_vt, eye_f, eye_ft, eye_tex, .2 * 1024 / eye_tex.shape[0])


def pack(items, width, height):
    """MaxRects, best short side fit. Sets x, y; False if it does not fit."""
    free = [(0, 0, width, height)]
    for d in sorted(items, key=lambda d: -max(d['w_'], d['h_'])):
        best = None
        for x, y, w, h in free:
            if d['w_'] <= w and d['h_'] <= h:
                k = (min(w - d['w_'], h - d['h_']), y, x)
                if best is None or k < best:
                    best = k
        if best is None:
            return False
        _, Y, X = best
        d['x'], d['y'] = X, Y
        x2, y2, cut = X + d['w_'], Y + d['h_'], []
        for x, y, w, h in free:
            if X >= x + w or x2 <= x or Y >= y + h or y2 <= y:
                cut.append((x, y, w, h)); continue
            if X > x: cut.append((x, y, X - x, h))
            if x2 < x + w: cut.append((x2, y, x + w - x2, h))
            if Y > y: cut.append((x, y, w, Y - y))
            if y2 < y + h: cut.append((x, y2, w, y + h - y2))
        within = lambda r, q: r[0] >= q[0] and r[1] >= q[1] and r[0] + r[2] <= q[0] + q[2] and r[1] + r[3] <= q[1] + q[3]
        free = [r for i, r in enumerate(cut) if not any(i != j and within(r, q) and (r != q or i > j) for j, q in enumerate(cut))]
    return True


shrink = 1.0  # the face keeps its size, everything else gives way
while True:
    for d in islands:
        h, w = d['im'].shape[:2]
        d['k'] = d['scale'] * (1 if d['scale'] == FACE_SCALE else shrink)
        d['w_'] = int(np.ceil((d['hi'][0] - d['lo'][0]) * w * d['k'])) + 6
        d['h_'] = int(np.ceil((d['hi'][1] - d['lo'][1]) * h * d['k'])) + 6
    if pack(islands, ATLAS, ATLAS - 8):
        break
    shrink *= .96
atlas = Image.new('RGB', (ATLAS, ATLAS), (128, 128, 128))
ImageDraw.Draw(atlas).rectangle([0, ATLAS - 8, ATLAS, ATLAS], fill=(235, 235, 235))  # plain texels for untextured bits
plain = lambda n: np.tile([.5, 2 / ATLAS], (n, 3, 1))

out = dict(pos=[], nor=[], uv=[], w=[], part=[], tri=[])
count = 0


def emit(part, v, n, w, f, uv):
    """Append triangles, one vertex per (source vertex, uv)."""
    global count
    key, local = {}, []
    for t in range(len(f)):
        for c in range(3):
            k = (int(f[t, c]), round(float(uv[t, c, 0]), 5), round(float(uv[t, c, 1]), 5))
            local.append(key.setdefault(k, len(key)))
    vi = np.array([k[0] for k in key])
    for name, x in (('pos', v[vi]), ('nor', n[vi]), ('w', w[vi]), ('uv', np.array([k[1:] for k in key])),
                    ('part', np.full(len(vi), PARTS.index(part) if part else 0)), ('tri', np.array(local).reshape(-1, 3) + count)):
        out[name].append(x)
    count += len(vi)


for d in islands:
    h, w = d['im'].shape[:2]
    k, im = d['k'], Image.fromarray(d['im'].clip(0, 255).astype('uint8'))
    x0, y0 = d['lo'][0] * w - 3 / k, (1 - d['hi'][1]) * h - 3 / k
    x1, y1 = x0 + d['w_'] / k, y0 + d['h_'] / k
    size, ix, iy = (d['w_'], d['h_']), int(x0), int(y0)
    if k > .7:
        tile = im.transform(size, Image.EXTENT, (x0, y0, x1, y1), Image.BICUBIC)
    else:
        box = (x0 - ix + 4, y0 - iy + 4, x1 - ix + 4, y1 - iy + 4)
        tile = im.crop((ix - 4, iy - 4, int(x1) + 5, int(y1) + 5)).resize(size, Image.LANCZOS, box=box)
    atlas.paste(tile, (d['x'], d['y']))
    uv = np.stack([(d['x'] + (d['uv'][..., 0] * w - x0) * k) / ATLAS, 1 - (d['y'] + ((1 - d['uv'][..., 1]) * h - y0) * k) / ATLAS], -1)
    emit(d['part'], d['v'], d['n'], d['w'], d['f'], uv)

# shirt front: two overlapping strips across the gap the tie left, parted above COLLAR_OPEN
depth, edge = LinearNDInterpolator(rim[:, :2], rim[:, 2]), NearestNDInterpolator(rim[:, :2], rim[:, 2])
ROWS, COLS = 27, 8
across = np.linspace(0, 1, COLS)
for side in (-1, 1):
    strip = []
    for y in np.linspace(1.235, 1.492, ROWS):
        e = max(0, y - COLLAR_OPEN) * .62
        x0 = side * e - (.007 * side if (e == 0 and side > 0) else 0)
        x1 = side * min(.056, .006 + (y - 1.236) * .30)
        x, ys = x0 + (x1 - x0) * across, np.full(COLS, y)
        z = depth(x, ys)
        z = np.where(np.isnan(z), edge(x, ys), z) - .0008
        strip.append(np.c_[x, ys, z + (.0016 if side > 0 else 0) * (1 - across) - .004 * across ** 4])
    grid = np.array(strip)
    for _ in range(6):
        grid[1:-1, :, 2] = (grid[:-2, :, 2] + grid[2:, :, 2] + 2 * grid[1:-1, :, 2]) / 4
        grid[:, 1:-1, 2] = (grid[:, :-2, 2] + grid[:, 2:, 2] + 2 * grid[:, 1:-1, 2]) / 4
    flat, faces = grid.reshape(-1, 3), []
    for r in range(ROWS - 1):
        for c in range(COLS - 1):
            a = r * COLS + c
            quad = [[a, a + 1, a + COLS + 1], [a, a + COLS + 1, a + COLS]]
            faces += quad if side > 0 else [t[::-1] for t in quad]
    faces = np.array(faces)
    emit('shirt', flat, normals(flat, faces), rigid('Spine2', len(flat)), faces, plain(len(faces)))
    top_strip = grid
for y in np.arange(COLLAR_OPEN - .004, 1.25, -.062):  # buttons
    row = top_strip[int(np.argmin(abs(top_strip[:, 0, 1] - y)))]
    c, a = row[1] * .5 + row[0] * .5, np.linspace(0, 2 * np.pi, 9)[:-1]
    v = np.r_[np.c_[c[0] + .0042 * np.cos(a), c[1] + .0042 * np.sin(a), np.full(8, c[2] + .0016)], [c + [0, 0, .0022]]]
    f = np.array([[i, (i + 1) % 8, 8] for i in range(8)])
    emit('badge', v, normals(v, f), rigid('Spine2', 9), f, plain(8))

# small round pin on the left lapel: a plain disc, no emblem
jacket = np.concatenate([d['f'] for d in islands if d['part'] == 'jacket'])
mid = SUIT3[jacket].mean(1)
fn = np.cross(SUIT3[jacket[:, 1]] - SUIT3[jacket[:, 0]], SUIT3[jacket[:, 2]] - SUIT3[jacket[:, 0]])
fn /= np.linalg.norm(fn, axis=1, keepdims=True)
near = (np.abs(mid[:, 0] - .066) < .02) & (np.abs(mid[:, 1] - 1.375) < .02) & (fn[:, 2] > .3)
i = np.where(near)[0][np.argmax(mid[near][:, 2])]
c, n = mid[i], fn[i]
e1 = np.cross([0, 1, 0], n)
e1 /= np.linalg.norm(e1)
e2, K, R = np.cross(n, e1), 14, .0085
ring = lambda r, h: [c + n * h + r * (np.cos(a) * e1 + np.sin(a) * e2) for a in np.linspace(0, 2 * np.pi, K, endpoint=False)]
v = np.array(ring(R, -.001) + ring(R, .0022) + ring(R * .72, .0034) + [c + n * .0036])
f = []
for q in (0, 1):
    for a in range(K):
        b = (a + 1) % K
        f += [[q * K + a, q * K + b, (q + 1) * K + a], [q * K + b, (q + 1) * K + b, (q + 1) * K + a]]
f = np.array(f + [[2 * K + a, 2 * K + (a + 1) % K, 3 * K] for a in range(K)])
emit('badge', v, normals(v, f), np.tile(suit_w[jacket[i]].mean(0), (len(v), 1)), f, plain(len(f)))
opaque_tris, opaque_verts = sum(len(x) for x in out['tri']), count

# ------------------------------------------------ hair and lashes (alpha cut)
tex = np.asarray(image(HAIR + '_diffuse.png').resize((ATLAS, ATLAS), Image.LANCZOS)).astype(float)
L = lum(tex)
t = np.clip((L / np.median(L[tex[..., 3] > 200])) ** .62 * .56, 0, 1)[..., None]
silver = np.array([48, 51, 60]) * (1 - t) + np.array([206, 210, 219]) * t
hair_im = Image.fromarray(np.concatenate([silver, tex[..., 3:]], 2).clip(0, 255).astype('uint8'), 'RGBA')
LX, LY, LW, LH = 650, 750, 370, 270  # the lashes go in an empty corner
ImageDraw.Draw(hair_im).rectangle([LX - 2, LY - 6, ATLAS - 1, ATLAS - 1], fill=(20, 20, 24, 0))
lash = image(LASHES + '.png')
u0, v0, u1, v1 = .05, .01, 1.0, .98
w, h = lash.size
lash = np.asarray(lash.crop((int(u0 * w), int((1 - v1) * h), int(u1 * w), int((1 - v0) * h))).resize((LW, LH), Image.LANCZOS)).astype(float)
dark = np.zeros_like(lash)
dark[..., :3] = (40, 38, 42)
dark[..., 3] = np.clip(lash[..., 3] * 2.2, 0, 255)
hair_im.paste(Image.fromarray(dark.astype('uint8'), 'RGBA'), (LX, LY))

# Push the hair out of the jacket, then let it follow the back further down.
top = np.concatenate([d['f'] for d in islands if d['part'] in ('jacket', 'shirt')])
bary = np.random.default_rng(7).dirichlet([1, 1, 1], (len(top), 6))
cloth_p = (SUIT3[top][:, None] * bary[..., None]).sum(2).reshape(-1, 3)
cloth_n = (suit_n[top][:, None] * bary[..., None]).sum(2).reshape(-1, 3)
cloth_n /= np.linalg.norm(cloth_n, axis=1, keepdims=True)
tree, H = cKDTree(cloth_p), HAIR3.copy()
beside_neck = (HAIR3[:, 1] > 1.45) & (HAIR3[:, 2] > -.045) & (np.abs(HAIR3[:, 0]) < .10)
for _ in range(12):
    low = (H[:, 1] < 1.56) & ~beside_neck
    dist, j = tree.query(H[low], k=6)
    gap = ((H[low][:, None] - cloth_p[j]) * cloth_n[j]).sum(2).mean(1)
    H[low] += cloth_n[j].mean(1) * (np.clip(.016 - gap, 0, .05) * (dist[:, 0] < .09))[:, None] * .6
y, w = H[:, 1], np.zeros((len(H), len(BONES)))
a, b = 1 - smooth(1.40, 1.56, y), 1 - smooth(1.02, 1.30, y)
w[:, BI[PRE + 'Head']] = 1 - a
w[:, BI[PRE + 'Spine2']] = a * (1 - b * .85)
w[:, BI[PRE + 'Spine1']] = a * b * .85
n = normals(H, hair_f)  # bent away from the head, so the cards shade as one volume
away = H - (H * [0, 1, 0] + [0, 0, -.01])
away /= np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-6)
n = n * np.sign((n * away).sum(1, keepdims=True) + 1e-9)
n = n * .55 + away * .45
n /= np.linalg.norm(n, axis=1, keepdims=True)
emit(None, H, n, w, hair_f, hair_vt[hair_ft])
sway = [1 - smooth(1.0, 1.48, out['pos'][-1][:, 1])]

upper = np.array([LASH3[t].mean(0)[1] for t in lash_f]) > EYE3[:, 1].mean() - .0005
lash_f, uv = lash_f[upper], lash_vt[lash_ft[upper]]
uv = np.stack([(LX + (uv[..., 0] - u0) / (u1 - u0) * LW) / 1024, 1 - (LY + (1 - (uv[..., 1] - v0) / (v1 - v0)) * LH) / 1024], -1)
n = normals(LASH3, lash_f)
n[:, 2] = np.abs(n[:, 2])
emit(None, LASH3, n, rigid('Head', len(LASH3)), lash_f, uv)
sway.append(np.zeros(len(out['pos'][-1])))

# ---------------------------------------------------------------------- write
pos, nor, uv, w, part = [np.concatenate(out[k]) for k in ('pos', 'nor', 'uv', 'w', 'part')]
tri = np.concatenate(out['tri'])
top = np.argsort(-w, 1)[:, :4]
tw = np.take_along_axis(w, top, 1)
tw /= tw.sum(1, keepdims=True)
q = np.floor(tw * 255).astype(int)
q[:, 0] += 255 - q.sum(1)
need = {PRE + 'Hips'} | {b for b in BONES if (w[:, BI[b]] > 0).any()}
for b in list(need):
    while RIG[b]['parent']:
        b = RIG[b]['parent']
        need.add(b)
bones = [b for b in BONES if b in need]
index = {b: i for i, b in enumerate(bones)}
top = np.array([index.get(b, 0) for b in BONES])[top] * (q > 0)
lo, hi = pos.min(0), pos.max(0)
# aux: part id on the body, sway amount on the hair
aux = np.where(np.arange(count) < opaque_verts, part, (np.concatenate([np.zeros(opaque_verts), *sway]) * 255).round())
chunks = [('position', 'u2', ((pos - lo) / (hi - lo) * 65535).round()), ('uv', 'u2', (uv.clip(0, 1) * 65535).round()),
          ('normal', 'i1', np.c_[(nor * 127).round(), np.zeros(count)]), ('skinIndex', 'u1', top), ('skinWeight', 'u1', q),
          ('aux', 'u1', aux), ('index', 'u2' if count < 65536 else 'u4', tri)]
head = dict(v=1, verts=count, opaqueVerts=int(opaque_verts), opaqueTris=int(opaque_tris), tris=len(tri),
            lo=lo.round(6).tolist(), hi=hi.round(6).tolist(), parts=PARTS, chunks=[],
            bones=[[b[len(PRE):], index[RIG[b]['parent']] if RIG[b]['parent'] else -1] + [round(x, 3) for x in RIG[b]['p']] for b in bones])
blob = b''
for name, kind, a in chunks:
    raw = a.astype('<' + kind).tobytes()
    head['chunks'].append([name, kind, len(blob), a.size])
    blob += raw + b'\0' * (-len(raw) % 4)
head = json.dumps(head, separators=(',', ':')).encode()
head += b' ' * (-len(head) % 4)
os.makedirs(args.out, exist_ok=True)
with open(os.path.join(args.out, 'hero.bin.gz'), 'wb') as f:
    f.write(gzip.compress(b'HERO' + struct.pack('<I', len(head)) + head + blob, 9, mtime=0))
atlas.save(os.path.join(args.out, 'hero-body.webp'), quality=86, method=6)
hair_im.save(os.path.join(args.out, 'hero-hair.webp'), quality=82, alpha_quality=85, method=6, exact=True)
print(f'{count} vertices, {len(tri)} triangles ({opaque_tris} opaque), {len(bones)} bones,',
      {f: os.path.getsize(os.path.join(args.out, f)) for f in sorted(os.listdir(args.out))})
