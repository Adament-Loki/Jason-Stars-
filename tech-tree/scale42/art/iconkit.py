"""Small drawing kit for original 64px tech tiles.

Coordinates are in a 64x64 logical grid. Shapes are rasterized at 4x and
downsampled, with a shared upper-left light so the whole set matches.
"""

from __future__ import annotations

import math
from PIL import Image, ImageChops, ImageDraw, ImageFilter

BG = (6, 7, 12, 255)
LOGICAL = 64
SCALE = 4


def mix(a, b, t):
    t = 0.0 if t < 0 else 1.0 if t > 1 else t
    return tuple(int(a[i] * (1 - t) + b[i] * t) for i in range(3))


def clamp_rgb(c):
    return tuple(max(0, min(255, int(v))) for v in c)


def lighten(c, t):
    return mix(c, (255, 255, 255), t)


def darken(c, t):
    return mix(c, (4, 6, 12), t)


def polar(cx, cy, r, deg):
    """deg 0 points up, 90 points right."""
    a = math.radians(deg)
    return (cx + r * math.sin(a), cy - r * math.cos(a))


def arc_points(cx, cy, r, deg0, deg1, steps=18):
    pts = []
    for i in range(steps + 1):
        pts.append(polar(cx, cy, r, deg0 + (deg1 - deg0) * i / steps))
    return pts


def capsule_points(a, b, radius):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy) or 1.0
    px, py = -dy / length * radius, dx / length * radius
    return [(ax + px, ay + py), (bx + px, by + py), (bx - px, by - py), (ax - px, ay - py)]


def rot(pts, deg, origin=(32, 32)):
    a = math.radians(deg)
    ca, sa = math.cos(a), math.sin(a)
    ox, oy = origin
    out = []
    for x, y in pts:
        x, y = x - ox, y - oy
        out.append((ox + x * ca - y * sa, oy + x * sa + y * ca))
    return out


def shift_pts(pts, dx, dy, scale=1.0, origin=(32, 32)):
    ox, oy = origin
    return (ox + (x - ox) * scale + dx, oy + (y - oy) * scale + dy)


class Icon:
    def __init__(self):
        self.S = SCALE
        self.N = LOGICAL * SCALE
        self.L = LOGICAL
        self.im = Image.new("RGBA", (self.N, self.N), (0, 0, 0, 0))
        self._gcache = {}

    def xy(self, x, y):
        return (x * self.S, y * self.S)

    def pts(self, points):
        return [(x * self.S, y * self.S) for x, y in points]

    def box(self, b):
        x0, y0, x1, y1 = b
        return [x0 * self.S, y0 * self.S, x1 * self.S, y1 * self.S]

    def _shift_mask(self, mask, dx, dy):
        out = Image.new("L", mask.size, 0)
        out.paste(mask, (int(dx), int(dy)))
        return out

    def _gradient(self, light, dark):
        key = (light, dark)
        cached = self._gcache.get(key)
        if cached is not None:
            return cached
        col = Image.new("RGB", (1, self.L))
        px = col.load()
        for y in range(self.L):
            t = y / (self.L - 1)
            px[0, y] = mix(light, dark, 0.08 + 0.88 * t)
        vert = col.resize((self.N, self.N), Image.Resampling.BILINEAR)
        row = Image.new("L", (self.L, 1))
        rp = row.load()
        for x in range(self.L):
            rp[x, 0] = 255 - int(48 * x / (self.L - 1))
        shade = Image.merge("RGB", (row, row, row)).resize((self.N, self.N), Image.Resampling.BILINEAR)
        grad = ImageChops.multiply(vert, shade)
        self._gcache[key] = grad
        return grad

    def mask_poly(self, points):
        m = Image.new("L", (self.N, self.N), 0)
        if len(points) >= 3:
            ImageDraw.Draw(m).polygon(self.pts(points), fill=255)
        return m

    def mask_ellipse(self, b):
        m = Image.new("L", (self.N, self.N), 0)
        ImageDraw.Draw(m).ellipse(self.box(b), fill=255)
        return m

    def mask_ring(self, cx, cy, r_out, r_in):
        outer = self.mask_ellipse((cx - r_out, cy - r_out, cx + r_out, cy + r_out))
        inner = self.mask_ellipse((cx - r_in, cy - r_in, cx + r_in, cy + r_in))
        return ImageChops.subtract(outer, inner)

    def mask_roundrect(self, b, radius):
        m = Image.new("L", (self.N, self.N), 0)
        ImageDraw.Draw(m).rounded_rectangle(self.box(b), radius=max(1, radius * self.S), fill=255)
        return m

    def mask_capsule(self, a, b, radius):
        m = self.mask_poly(capsule_points(a, b, radius))
        for p in (a, b):
            m = ImageChops.lighter(
                m, self.mask_ellipse((p[0] - radius, p[1] - radius, p[0] + radius, p[1] + radius))
            )
        return m

    def paint_mask(self, mask, color, metal=True, alpha=255, outline=True):
        color = clamp_rgb(color[:3])
        if alpha != 255:
            mask = mask.point(lambda v, a=alpha: v * a // 255)
        if not metal:
            layer = Image.new("RGBA", (self.N, self.N), (*color, 255))
            layer.putalpha(mask)
            self.im = Image.alpha_composite(self.im, layer)
            return
        light = lighten(color, 0.46)
        dark = darken(color, 0.58)
        ox, oy = 0.55 * self.S, 0.75 * self.S
        shadow = Image.new("RGBA", (self.N, self.N), (*darken(color, 0.75), 255))
        shadow.putalpha(self._shift_mask(mask, ox, oy))
        self.im = Image.alpha_composite(self.im, shadow)
        hi = Image.new("RGBA", (self.N, self.N), (*light, 255))
        hi.putalpha(self._shift_mask(mask, -0.40 * self.S, -0.55 * self.S))
        self.im = Image.alpha_composite(self.im, hi)
        main = self._gradient(light, dark).convert("RGBA")
        main.putalpha(mask)
        self.im = Image.alpha_composite(self.im, main)
        if outline:
            edge = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(5)), mask)
            ol = Image.new("RGBA", (self.N, self.N), (*darken(color, 0.45), 255))
            ol.putalpha(edge)
            self.im = Image.alpha_composite(self.im, ol)

    def glow_mask(self, mask, color, blur=2.0, alpha=120):
        color = clamp_rgb(color[:3])
        blurred = mask.filter(ImageFilter.GaussianBlur(radius=blur * self.S))
        blurred = blurred.point(lambda v, a=alpha: v * a // 255)
        layer = Image.new("RGBA", (self.N, self.N), (*color, 255))
        layer.putalpha(blurred)
        self.im = Image.alpha_composite(self.im, layer)

    def poly(self, points, color, **kw):
        self.paint_mask(self.mask_poly(points), color, **kw)

    def ellipse(self, b, color, **kw):
        self.paint_mask(self.mask_ellipse(b), color, **kw)

    def disc(self, cx, cy, r, color, **kw):
        self.ellipse((cx - r, cy - r, cx + r, cy + r), color, **kw)

    def ring(self, cx, cy, r_out, r_in, color, **kw):
        self.paint_mask(self.mask_ring(cx, cy, r_out, r_in), color, **kw)

    def roundrect(self, b, radius, color, **kw):
        self.paint_mask(self.mask_roundrect(b, radius), color, **kw)

    def capsule(self, a, b, radius, color, **kw):
        self.paint_mask(self.mask_capsule(a, b, radius), color, **kw)

    def glow_disc(self, cx, cy, r, color, blur=2.2, alpha=130):
        self.glow_mask(self.mask_ellipse((cx - r, cy - r, cx + r, cy + r)), color, blur=blur, alpha=alpha)

    def glow_capsule(self, a, b, radius, color, blur=1.8, alpha=120):
        self.glow_mask(self.mask_capsule(a, b, radius), color, blur=blur, alpha=alpha)

    def specular(self, cx, cy, r, alpha=150):
        self.disc(cx, cy, r, (255, 255, 255), metal=False, alpha=alpha, outline=False)

    def line(self, a, b, color, width, **kw):
        self.capsule(a, b, width / 2, color, **kw)

    def finish(self, size):
        bg = Image.new("RGBA", (self.N, self.N), BG)
        full = Image.alpha_composite(bg, self.im)
        if size != self.N:
            full = full.resize((size, size), Image.Resampling.LANCZOS)
        return full.convert("RGB")


def save_pair(icon, path64, path128):
    icon.finish(64).save(path64, "PNG", optimize=True)
    icon.finish(128).save(path128, "PNG", optimize=True)
