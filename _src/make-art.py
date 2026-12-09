"""Regenerate the generated files the site uses. Not published (Jekyll skips _src/).

    python3 -I _src/make-art.py thumbs [--force]   1-bit thumbnails for the archive gallery
    python3 -I _src/make-art.py barcode            the footer barcode (code 128, set B)

Everything else on the site is drawn in the browser by assets/heat.js.
"""
import json, re, sys
from pathlib import Path
from PIL import Image, ImageOps, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ARCH = ROOT / "insomniac" / "archive"

def one_bit(img, width, gamma=1.0, contrast_cut=1, sharpen=True):
    """Grayscale -> resize -> Floyd-Steinberg 1-bit, white ink on transparent."""
    g = ImageOps.exif_transpose(img).convert("L")
    h = max(1, round(g.height * width / g.width))
    g = g.resize((width, h), Image.LANCZOS)
    if sharpen:
        g = g.filter(ImageFilter.UnsharpMask(radius=1.2, percent=80, threshold=2))
    g = ImageOps.autocontrast(g, cutoff=contrast_cut)
    if gamma != 1.0:
        lut = [round(255 * (i / 255) ** gamma) for i in range(256)]
        g = g.point(lut)
    bw = g.convert("1", dither=Image.FLOYDSTEINBERG)
    return to_ink(np.asarray(bw))

def to_ink(mask):
    """bool/0-1 array -> palette image: index 1 = white ink, index 0 = transparent."""
    arr = (np.asarray(mask) > 0).astype("uint8")
    out = Image.frombytes("P", (arr.shape[1], arr.shape[0]), arr.tobytes())
    out.putpalette([0, 0, 0, 255, 255, 255])
    return out

def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True, transparency=0, bits=1)

def thumbs():
    data = (ARCH / "gallery-data.js").read_text()
    items = json.loads(re.search(r"=\s*(\[.*\])\s*;?\s*$", data, re.S).group(1))
    for it in items:
        src = ARCH / it["file"].split("archive/", 1)[1]
        dst = ARCH / "thumb" / (src.stem + ".png")
        if dst.exists() and "--force" not in sys.argv:
            continue
        with Image.open(src) as im:
            save(one_bit(im, 220, gamma=1.1), dst)
    print("thumbs:", len(items))

# ── code 128 (set B), so the barcode on the site really scans ──────
C128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 "
        "221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 "
        "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 "
        "212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 "
        "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 "
        "231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 "
        "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 "
        "112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 "
        "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 "
        "214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 "
        "114131 311141 411131 211412 211214 211232").split()
C128_STOP = "2331112"

def code128b(text):
    """Bar/space widths for text in Code 128 set B, with checksum and stop."""
    assert len(C128) == 106 and len(set(C128)) == 106
    assert all(sum(map(int, p)) == 11 for p in C128) and sum(map(int, C128_STOP)) == 13
    vals = [ord(c) - 32 for c in text]
    assert all(0 <= v < 95 for v in vals), "set B covers printable ascii only"
    check = (104 + sum(i * v for i, v in enumerate(vals, 1))) % 103
    return "".join(C128[v] for v in [104, *vals, check]) + C128_STOP

def barcode_svg(text, module=2, height=90, quiet=10, vertical=True):
    """Barcode as inline svg. Vertical: the code reads top to bottom."""
    widths = [int(w) for w in code128b(text)]
    total = (sum(widths) + 2 * quiet) * module
    pos, rects = quiet * module, []
    for i, w in enumerate(widths):
        if i % 2 == 0:  # even positions are bars, odd are spaces
            if vertical:
                rects.append(f'<rect x="0" y="{pos}" width="{height}" height="{w * module}"/>')
            else:
                rects.append(f'<rect x="{pos}" y="0" width="{w * module}" height="{height}"/>')
        pos += w * module
    vw, vh = (height, total) if vertical else (total, height)
    return (f'<svg class="barcode" viewBox="0 0 {vw} {vh}" width="{vw}" height="{vh}" '
            f'role="img" aria-label="barcode: {text}">' + "".join(rects) + "</svg>")

if __name__ == "__main__":
    if "thumbs" in sys.argv:
        thumbs()
    if "barcode" in sys.argv:
        (ROOT / "_src" / "barcode-github-h.svg").write_text(
            barcode_svg("github.com/Pcniado", module=1.5, height=46, vertical=False))
        print("barcode: _src/barcode-github-h.svg (inlined in each page's footer)")
