#!/usr/bin/env python3
"""Put a generated portrait inside the shared medallion frame.

Usage: compose.py <raw generated image> <out master jpg>
Everything outside the inner disc (the gunmetal ring with cyan inlay and the
hex-grid background) comes from ref/frame-template.png, so the frame is
pixel-identical across the set. Inside the disc the generated art is used,
colour-matched to the template's disc background near the disc edge.
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 1024
C = S / 2
R_IN = 424
TEMPLATE = "/workspace/race-icons/ref/frame-template.png"


def disc_mask(r, blur=1.5):
    m = Image.new("L", (S * 2, S * 2), 0)
    ImageDraw.Draw(m).ellipse([C * 2 - r * 2, C * 2 - r * 2, C * 2 + r * 2, C * 2 + r * 2], fill=255)
    m = m.resize((S, S), Image.LANCZOS)
    return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m


def main(src, dst):
    gen = Image.open(src).convert("RGB")
    if gen.size != (S, S):
        w, h = gen.size
        side = min(w, h)
        gen = gen.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2)).resize((S, S), Image.LANCZOS)
    tpl = Image.open(TEMPLATE).convert("RGB")
    g = np.asarray(gen).astype(float)
    t = np.asarray(tpl).astype(float)
    yy, xx = np.mgrid[0:S, 0:S]
    rr = np.hypot(xx - C, yy - C)
    # background ring just inside the disc edge: estimate colour offset of generated bg
    band = (rr > R_IN - 34) & (rr < R_IN - 8)
    # only use pixels where generated image looks like background (dark) to avoid the subject
    lum_g = g.mean(axis=2)
    dark = band & (lum_g < np.percentile(lum_g[band], 60))
    offset = np.median(t[dark] - g[dark], axis=0)
    # fade the correction toward the centre so the subject isn't tinted too much
    fade = np.clip((rr - 150) / (R_IN - 150), 0, 1) ** 1.0
    corr = g + offset[None, None, :] * fade[..., None]
    corr = np.clip(corr, 0, 255).astype(np.uint8)
    gen_c = Image.fromarray(corr)
    out = Image.composite(gen_c, tpl, disc_mask(R_IN - 1, blur=1.2))
    out.save(dst, "JPEG", quality=92, subsampling=0, optimize=True)
    print(src, "->", dst, "bg offset", np.round(offset, 1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
