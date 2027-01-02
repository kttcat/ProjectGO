#!/usr/bin/env python3
"""Cut the brush Kai down to the characters the TST page furniture uses.

  python3 tools/make_kai_subset.py LXGWWenKaiTC-Medium.ttf

Source: https://github.com/lxgw/LxgwWenkaiTC (SIL OFL 1.1, tst/fonts/OFL.txt).
Needs fonttools and brotli. Reads the copy from tst/js/manhua.js.
"""
import pathlib, re, sys
from fontTools import subset

root = pathlib.Path(__file__).resolve().parent.parent
copy = re.search(r"export const COPY = \{.*?\n\};", (root / "tst/js/manhua.js").read_text("utf-8"), re.S).group(0)
text = "".join(sorted(set("".join(re.findall(r"'([^']*)'", copy)) + "尖沙咀個人房間，。、？！：「」—…")))
out = root / "tst/fonts/tst-kai.woff2"
opt = subset.Options(flavor="woff2", layout_features=["vert", "vrt2", "kern"], name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14], hinting=False)
font = subset.load_font(sys.argv[1], opt)
sub = subset.Subsetter(opt); sub.populate(text=text); sub.subset(font)
# "LXGW WenKai" is not a reserved name, but a cut-down face should not pass for the whole one
for r in font["name"].names:
    if r.nameID in (1, 3, 4, 6): r.string = "TSTKaiSubset" if r.nameID == 6 else "TST Kai Subset"
subset.save_font(font, str(out), opt)
print(len(text), "characters,", out.stat().st_size, "bytes")
