#!/usr/bin/env python3
"""Turn generated flat sigils (on white or black) into transparent, flat-colour PNGs.

For each sigil (sigils/raw/race-NN.jpg):
 1. background (white or black) detected from the corners
 2. foreground split into colour CLUSTERS (median-cut), clusters merged when
    perceptually close (CIE Lab), tiny clusters dropped
 3. clusters that are shading of the same hue (light/dark of one colour) are
    flattened into one ink, so gradients become flat
 4. each pixel is un-mixed as a blend of background + one ink -> per-ink alpha
    (soft anti-aliased edges); the ink with the smallest residual wins
 5. optional per-sigil override: snap an ink to a chosen colour
 6. crop, centre on a 1024 square with an 8% margin; write masters/ (1024)
    and 128/64/32/16 tiles
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "sigils"
RAW = ROOT / "raw"
SIZES = [128, 64, 32, 16]
CANVAS = 1024
MARGIN = 0.08

# raw/race-NN.jpg is always the render in use. Replaced renders and rejected
# redraws are kept in raw/superseded/ (race-NN-vK.jpg).
# Per-sigil ink colours (hex), picked from the raw render. Used where automatic
# clustering merges a same-hue accent (e.g. teal body + cyan eyes) or keeps
# shading tones of one material. Everything else uses the automatic inks.
OVERRIDES = {
    "race-04": ["#007287", "#00D6F2"],
    "race-07": ["#6E5A2E", "#C68527"],
    "race-12": ["#7E8389", "#F1741F"],
    "race-19": ["#047F50", "#87D7A4"],
    "race-23": ["#D7B7F8", "#9546F4"],
}


def srgb_to_lab(rgb):
    c = np.asarray(rgb, dtype=float) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = c @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1)


def hx(c):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in c)


def parse_hex(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=float)


def clusters(fg):
    img = Image.fromarray(fg.reshape(-1, 1, 3).astype(np.uint8), "RGB")
    q = img.quantize(colors=32, method=Image.MEDIANCUT)
    pal = np.array(q.getpalette()[: 32 * 3]).reshape(-1, 3)
    out = []
    for cnt, j in sorted(q.getcolors(), reverse=True):
        out.append([cnt, pal[j].astype(float)])
    return out


def merge(cl, thr):
    cl = [[c, col] for c, col in cl]
    changed = True
    while changed and len(cl) > 1:
        changed = False
        labs = srgb_to_lab(np.array([c[1] for c in cl]))
        best = None
        for i in range(len(cl)):
            for j in range(i + 1, len(cl)):
                d = np.linalg.norm(labs[i] - labs[j])
                if d < thr and (best is None or d < best[0]):
                    best = (d, i, j)
        if best:
            _, i, j = best
            ci, cj = cl[i][0], cl[j][0]
            col = (cl[i][1] * ci + cl[j][1] * cj) / (ci + cj)
            cl[i] = [ci + cj, col]
            del cl[j]
            changed = True
    return sorted(cl, key=lambda c: -c[0])


def hue_sat(lab):
    C = np.hypot(lab[..., 1], lab[..., 2])
    h = np.degrees(np.arctan2(lab[..., 2], lab[..., 1])) % 360
    return h, C


def group_shades(cl, total, hue_tol=28, max_inks=2):
    """Group clusters that are shades of one hue; return list of inks (colour, area)."""
    cols = np.array([c[1] for c in cl])
    labs = srgb_to_lab(cols)
    h, C = hue_sat(labs)
    groups = []
    for k, (cnt, col) in enumerate(cl):
        placed = False
        for g in groups:
            gh, gC = g["hue"], g["C"]
            if C[k] < 14 and gC < 14:  # both neutral greys
                placed = True
            elif C[k] >= 14 and gC >= 14:
                dh = abs(h[k] - gh) % 360
                dh = min(dh, 360 - dh)
                placed = dh < hue_tol
            if placed:
                g["members"].append(k)
                break
        if not placed:
            groups.append({"hue": h[k], "C": C[k], "members": [k]})
    inks = []
    for g in groups:
        area = sum(cl[k][0] for k in g["members"])
        # representative colour = largest member
        k = max(g["members"], key=lambda k: cl[k][0])
        inks.append({"colour": cl[k][1], "area": area, "members": [cl[k2][1] for k2 in g["members"]]})
    return sorted(inks, key=lambda x: -x["area"])


def clean(src: Path, override=None):
    im0 = Image.open(src).convert("RGB").filter(ImageFilter.MedianFilter(3))
    im = np.asarray(im0).astype(float)
    h, w, _ = im.shape
    corners = np.concatenate([im[:20, :20].reshape(-1, 3), im[:20, -20:].reshape(-1, 3),
                              im[-20:, :20].reshape(-1, 3), im[-20:, -20:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    dist_bg = np.linalg.norm(im - bg, axis=2)
    fg = im[dist_bg > 70]
    cl = merge(clusters(fg), thr=16)
    total = sum(c[0] for c in cl)
    cl = [c for c in cl if c[0] >= 0.012 * total]
    inks = group_shades(cl, total)
    # keep inks that are a meaningful share
    inks = [k for k in inks if k["area"] >= 0.03 * total][:2]
    cols = np.array([k["colour"] for k in inks])
    if override:
        cols = np.array([parse_hex(x) for x in override])
    alphas, resid = [], []
    for c in cols:
        v = c - bg
        a = ((im - bg) * v).sum(axis=2) / max((v * v).sum(), 1e-6)
        a = np.clip(a, 0, 1)
        recon = bg + a[..., None] * v
        alphas.append(a)
        resid.append(np.linalg.norm(im - recon, axis=2))
    alphas = np.stack(alphas, -1)
    resid = np.stack(resid, -1)
    choice = np.where(alphas > 0.03, resid, 1e9).argmin(axis=2)
    alpha = np.take_along_axis(alphas, choice[..., None], axis=2)[..., 0]
    alpha = np.where(alphas.max(axis=2) > 0.03, alpha, 0)
    colour = cols[choice]
    out = np.dstack([colour, alpha * 255]).round().clip(0, 255).astype(np.uint8)
    img = Image.fromarray(out, "RGBA")
    a = out[..., 3]
    ys, xs = np.where(a > 20)
    crop = img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    inner = int(CANVAS * (1 - 2 * MARGIN))
    scale = inner / max(crop.size)
    crop = crop.resize((max(1, round(crop.size[0] * scale)), max(1, round(crop.size[1] * scale))), Image.LANCZOS)
    # snap colours again after resampling (Lanczos can create in-between blends at
    # colour boundaries only slightly; keep as is)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(crop, ((CANVAS - crop.size[0]) // 2, (CANVAS - crop.size[1]) // 2))
    info = {"clusters": [[hx(c[1]), int(c[0])] for c in cl],
            "inks": [[hx(k["colour"]), int(k["area"])] for k in inks],
            "palette": [hx(c) for c in cols],
            "source_background": "black" if bg.mean() < 100 else "white"}
    return canvas, info


def main():
    info = {}
    for i in range(1, 26):
        rid = f"race-{i:02d}"
        src = RAW / f"{rid}.jpg"
        canvas, inf = clean(src, OVERRIDES.get(rid))
        inf["source"] = f"raw/{src.name}"
        canvas.save(ROOT / "masters" / f"{rid}.png", optimize=True)
        for s in SIZES:
            canvas.resize((s, s), Image.LANCZOS).save(ROOT / str(s) / f"{rid}.png", optimize=True)
        info[rid] = inf
        print(rid, inf["palette"], inf["source_background"], "clusters:", inf["clusters"])
    (ROOT / "palette.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    main()
