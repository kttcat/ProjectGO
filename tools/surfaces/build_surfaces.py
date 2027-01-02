#!/usr/bin/env python3
"""Pack scanned CC0 surfaces into one compressed texture array.

One array, one sampler, for every world: surfaces/surfaces-512.ktx2 and a
256 px copy for phones. Each layer is one real surface. Channels:

  R, G  normal x, y (OpenGL, y up), slope scaled to a common strength
  B     roughness; every mip also carries the spread of the normals it
        averages away, so far gloss does not sparkle
  A     albedo brightness x ambient occlusion, mean 0.5 (shader: x 2)

Colour stays with each world: a scan brings grain, never a palette.

Needs numpy, Pillow and the `ktx` tool of KTX-Software 4.3+.
  python3 tools/surfaces/build_surfaces.py <folder of unpacked 1K-JPG sets> [ktx]
Sets: https://ambientcg.com/get?file=<id>_1K-JPG.zip, unpacked to <folder>/<id>/.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

# layer order is the contract with the shaders: append, never reorder
LAYERS = ['Asphalt031', 'Concrete048', 'Granite005A', 'Plaster001', 'PaintedMetal006', 'Metal009', 'Paper001']
SCRATCHES = ('Metal009', 'Scratches003')  # the bare metal wears these
SLOPE = 0.22  # root mean square slope of every layer
OUT = Path(__file__).resolve().parents[2] / 'surfaces'


def load(root, name, kind, size, mode='L'):
    p = root / name / f'{name}_1K-JPG_{kind}.jpg'
    if not p.exists():
        return None
    return np.asarray(Image.open(p).convert(mode).resize((size, size), Image.LANCZOS), np.float64) / 255


def even(a, keep):
    """Flatten what is broader than a quarter tile: it would show as a repeat."""
    f = np.fft.rfft2(a)
    y = np.fft.fftfreq(a.shape[0])[:, None] * a.shape[0]
    x = np.fft.rfftfreq(a.shape[1])[None] * a.shape[1]
    r = np.hypot(x, y)
    f *= np.where(r == 0, 1, np.where(r < 4, keep, 1))
    return np.fft.irfft2(f, a.shape)


def surface(root, name, size):
    n = load(root, name, 'NormalGL', size, 'RGB') * 2 - 1
    slope = n[..., :2] / np.maximum(n[..., 2:], 0.2)
    slope -= slope.mean((0, 1))
    gain = min(8, SLOPE / max(1e-4, np.sqrt((slope ** 2).sum(-1).mean())))
    slope *= gain
    colour = load(root, name, 'Color', size, 'RGB')
    lin = np.where(colour <= 0.04045, colour / 12.92, ((colour + 0.055) / 1.055) ** 2.4) @ [0.2126, 0.7152, 0.0722]
    ao = load(root, name, 'AmbientOcclusion', size)
    lin = even(lin / lin.mean() * (1 if ao is None else ao / ao.mean()), 0.35)
    if name == SCRATCHES[0]:
        s = load(root, SCRATCHES[1], 'Color', size)
        lin += s * 0.9
    rough = load(root, name, 'Roughness', size)
    return slope, rough, lin / lin.mean() * 0.5, gain


def half(a):
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


def levels(slope, rough, tone):
    """Box mips. The slope variance a mip loses comes back as roughness."""
    second = slope ** 2
    while True:
        lost = np.maximum(0, (second - slope ** 2).sum(-1))
        alpha = np.sqrt(np.clip((rough ** 2) ** 2 + 0.5 * lost * 0.25, 0, 1))
        unit = 1 / np.sqrt(1 + (slope ** 2).sum(-1))
        px = np.dstack([slope[..., 0] * unit * 0.5 + 0.5, slope[..., 1] * unit * 0.5 + 0.5, np.sqrt(alpha), tone])
        yield (np.clip(px, 0, 1) * 255 + 0.5).astype(np.uint8)
        if rough.shape[0] == 1:
            return
        slope, second, rough, tone = half(slope), half(second), half(rough), half(tone)


def main():
    root, ktx = Path(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else 'ktx'
    OUT.mkdir(exist_ok=True)
    for size in (512, 256):
        with tempfile.TemporaryDirectory() as tmp:
            files = {}
            for i, name in enumerate(LAYERS):
                slope, rough, tone, gain = surface(root, name, size)
                print(f'{size} {i} {name}: normal gain {gain:.2f}, roughness {rough.mean():.2f}')
                for m, px in enumerate(levels(slope, rough, tone)):
                    p = Path(tmp) / f'{m:02d}-{i}.png'
                    Image.fromarray(px, 'RGBA').save(p)
                    files[m, i] = str(p)
            out = OUT / f'surfaces-{size}.ktx2'
            subprocess.run([ktx, 'create', '--format', 'R8G8B8A8_UNORM', '--assign-oetf', 'linear', '--assign-primaries', 'none', '--layers', str(len(LAYERS)),
                            '--levels', str(1 + max(m for m, _ in files)), '--encode', 'uastc', '--uastc-quality', '2', '--uastc-rdo', '--uastc-rdo-l', '0.6', '--zstd', '19',
                            *[files[k] for k in sorted(files)], str(out)], check=True)
            print(out.name, out.stat().st_size)


if __name__ == '__main__':
    main()
