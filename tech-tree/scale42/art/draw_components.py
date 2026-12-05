"""Original component tiles. Silhouettes are drawn for this project.

Nothing here is traced from Stars! or craig-stars sprites. Category shape
comes from the part's job (a nozzle, a plate, a bubble, a dish); color,
count, and extra marks come from the item's name and stats.
"""

from __future__ import annotations

import math

from PIL import ImageChops

from iconkit import Icon, arc_points, darken, lighten, mix, polar

STEEL = (172, 182, 196)
STEEL_DK = (96, 106, 122)
COPPER = (198, 124, 70)
BRONZE = (154, 104, 62)
GOLD = (216, 178, 86)
TAN = (176, 146, 96)
OLIVE = (128, 132, 78)
GREEN_M = (86, 150, 108)
TEAL = (78, 148, 156)
BLUE_M = (104, 142, 186)
PURPLE_M = (142, 118, 176)
RED_M = (168, 84, 76)
INK = (10, 12, 18)

C_ORANGE = (255, 146, 48)
C_AMBER = (255, 196, 84)
C_RED = (236, 64, 56)
C_CYAN = (86, 216, 255)
C_BLUE = (96, 150, 255)
C_VIOLET = (176, 112, 255)
C_GREEN = (64, 214, 128)
C_LIME = (176, 230, 72)
C_WHITE = (246, 248, 255)
C_PINK = (255, 120, 168)
C_MAGENTA = (224, 78, 186)


def stroke(ic: Icon, points, color, width, **kw):
    for a, b in zip(points, points[1:]):
        ic.capsule(a, b, width / 2, color, **kw)


def arc_stroke(ic, cx, cy, r, deg0, deg1, color, width, steps=12, **kw):
    stroke(ic, arc_points(cx, cy, r, deg0, deg1, steps), color, width, **kw)


def ellipse_ring(ic, box, ratio, color, **kw):
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rx, ry = (x1 - x0) / 2 * ratio, (y1 - y0) / 2 * ratio
    outer = ic.mask_ellipse(box)
    inner = ic.mask_ellipse((cx - rx, cy - ry, cx + rx, cy + ry))
    ic.paint_mask(ImageChops.subtract(outer, inner), color, **kw)


def star(ic, cx, cy, r, color, points=5, **kw):
    pts = []
    for i in range(points * 2):
        ang = math.radians(-90 + i * 180 / points)
        rr = r if i % 2 == 0 else r * 0.42
        pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
    ic.poly(pts, color, **kw)


def planet(ic, cx, cy, r, color):
    ic.disc(cx, cy, r, color)
    ic.specular(cx - r * 0.32, cy - r * 0.34, r * 0.26, alpha=120)
    ic.capsule((cx - r * 0.72, cy + r * 0.08), (cx + r * 0.72, cy + r * 0.08), r * 0.16, darken(color, 0.28), metal=False, alpha=150)


def frame(ic, box, radius, thickness, color, **kw):
    x0, y0, x1, y1 = box
    outer = ic.mask_roundrect(box, radius)
    inner = ic.mask_roundrect((x0 + thickness, y0 + thickness, x1 - thickness, y1 - thickness), max(1, radius - thickness))
    ic.paint_mask(ImageChops.subtract(outer, inner), color, **kw)


# --- glyphs (small, used on combined parts) ---------------------------------

def glyph_cloak(ic, x, y, s, color):
    ic.poly([(x, y - s), (x + s * 0.75, y), (x, y + s), (x - s * 0.75, y)], color, metal=False)


def glyph_jam(ic, x, y, s, color):
    arc_stroke(ic, x - s * 0.2, y, s * 0.85, -55, 55, color, max(0.8, s * 0.22), steps=6)
    arc_stroke(ic, x - s * 0.2, y, s * 1.35, -50, 50, color, max(0.8, s * 0.22), steps=6)


def glyph_eye(ic, x, y, s, color):
    ic.ellipse((x - s, y - s * 0.58, x + s, y + s * 0.58), color, metal=False)
    ic.disc(x, y, s * 0.32, INK, metal=False)


def glyph_tank(ic, x, y, s, color):
    ic.capsule((x - s, y), (x + s, y), s * 0.42, color)


def glyph_bolt(ic, x, y, s, color):
    ic.poly(
        [(x - s * 0.15, y - s), (x + s * 0.5, y - s * 0.08), (x + s * 0.05, y - s * 0.08),
         (x + s * 0.28, y + s), (x - s * 0.45, y + s * 0.02), (x - s * 0.02, y + s * 0.02)],
        color, metal=False,
    )


def glyph_cross(ic, x, y, s, color):
    ic.ring(x, y, s * 0.95, s * 0.68, color, metal=False)
    ic.line((x - s, y), (x + s, y), color, max(0.7, s * 0.18), metal=False)
    ic.line((x, y - s), (x, y + s), color, max(0.7, s * 0.18), metal=False)


def badge(ic, x, y, glyph, color):
    ic.disc(x, y, 6.2, (18, 20, 28))
    ic.ring(x, y, 6.2, 5.2, color, metal=False)
    glyph(ic, x, y, 2.8, color)


# --- engines ----------------------------------------------------------------

def _plume(ic, cx, y0, y1, color, width):
    ic.glow_capsule((cx, y0), (cx, y1), width * 1.7, color, blur=2.0, alpha=145)
    ic.capsule((cx, y0), (cx, y1 - 0.6), width, lighten(color, 0.45), metal=False)
    ic.capsule((cx, y0), (cx, y0 + (y1 - y0) * 0.55), width * 0.38, C_WHITE, metal=False)


def draw_travel(ic, p):
    cx = 32
    body = p["body"]
    plume = p["plume"]
    narrow = p.get("narrow", 1.0)
    flare = p.get("flare", 6.5)
    rings = p.get("rings", 1)
    y0 = p.get("y0", 8)
    bell = p.get("bell", 44)
    cw = 6.0 * narrow
    fw = cw + flare
    _plume(ic, cx, bell + 1.2, min(60, bell + p.get("plen", 13)), plume, 1.15 + flare * 0.08)
    chamber = [
        (cx - cw - 1.8, y0), (cx + cw + 1.8, y0), (cx + cw + 0.4, y0 + 5),
        (cx + cw * 0.9, bell - 12), (cx + fw, bell), (cx + fw * 0.42, bell + 2.4),
        (cx - fw * 0.42, bell + 2.4), (cx - fw, bell), (cx - cw * 0.9, bell - 12),
        (cx - cw - 0.4, y0 + 5),
    ]
    ic.poly(chamber, body)
    ic.ellipse((cx - fw * 0.38, bell - 0.6, cx + fw * 0.38, bell + 3.6), INK, metal=False)
    ic.disc(cx, bell + 0.8, 1.45, lighten(plume, 0.65), metal=False)
    span_a, span_b = y0 + 7, bell - 13
    ring_c = p.get("ring", COPPER)
    for i in range(rings):
        y = span_a + (span_b - span_a) * (i + 1) / (rings + 1)
        ic.capsule((cx - cw * 0.92, y), (cx + cw * 0.92, y), 0.85, ring_c)
    if p.get("stripes"):
        for k in range(3):
            y = y0 + 8 + k * 5
            if y < bell - 12:
                ic.capsule((cx - cw * 0.75, y), (cx + cw * 0.75, y), 0.65, p["stripes"], metal=False)
    if p.get("humps"):
        ic.ellipse((cx - cw - 5, y0 + 6, cx - cw + 3, y0 + 16), lighten(body, 0.12))
        ic.ellipse((cx + cw - 3, y0 + 8, cx + cw + 5, y0 + 18), lighten(body, 0.12))
    if p.get("legs"):
        for s in (-1, 1):
            ic.line((cx + s * cw, y0 + 10), (cx + s * (fw + 1), bell + 1), darken(body, 0.1), 1.7)
            ic.disc(cx + s * (fw + 1), bell + 1.5, 1.5, darken(body, 0.25))
    if p.get("crack"):
        col = p["crack"]
        ic.glow_capsule((cx, y0 + 3), (cx, bell - 1), 1.8, col, blur=1.3, alpha=130)
        pts = [(cx - 1, y0 + 4), (cx + 2.4, y0 + 12), (cx - 2.2, y0 + 20), (cx + 1.6, y0 + 28), (cx - 0.4, bell - 2)]
        stroke(ic, pts, lighten(col, 0.35), 1.15, metal=False)
    badge_kind = p.get("badge")
    by = (y0 + bell) / 2 - 1
    if badge_kind == "chevron":
        ic.poly([(cx, by - 3), (cx + 4.2, by + 2), (cx, by + 0.4), (cx - 4.2, by + 2)], GOLD, metal=False)
    elif badge_kind == "star":
        star(ic, cx, by, 3.4, GOLD)
    elif badge_kind == "leaf":
        ic.ellipse((cx - 3.2, by - 4, cx + 3.2, by + 4), (96, 176, 104))
        ic.line((cx, by - 3), (cx, by + 3), darken((96, 176, 104), 0.35), 0.7, metal=False)
    if p.get("embers"):
        for dx, dy, r in ((-5, 5, 0.8), (4, 7, 0.55), (-2, 9, 0.45), (6, 4, 0.5), (-7, 8, 0.4)):
            ic.disc(cx + dx, bell + dy, r, C_ORANGE, metal=False)
    if p.get("phase"):
        # A second nozzle, offset, so the phase shift stays visible in front of the hull.
        echo = [(x + 7, y + 1) for x, y in chamber]
        ic.poly(echo, C_CYAN, metal=False, alpha=120, outline=False)
        ic.capsule((cx + 7, bell + 1), (cx + 7, bell + 11), 1.3, C_WHITE, metal=False, alpha=180)


def draw_pulsar(ic):
    ic.glow_disc(32, 30, 11, C_VIOLET, blur=2.6, alpha=120)
    ellipse_ring(ic, (12, 24, 52, 36), 0.72, (190, 160, 240))
    ellipse_ring(ic, (20, 14, 44, 46), 0.78, (140, 110, 210))
    ic.disc(32, 30, 5.5, (210, 190, 245))
    ic.specular(30, 28, 1.6, alpha=160)
    ic.poly([(26, 40), (38, 40), (36, 48), (28, 48)], STEEL)
    _plume(ic, 32, 48, 59, C_VIOLET, 1.6)
    ic.disc(32, 48.5, 1.4, C_WHITE, metal=False)


def draw_scoop(ic, p):
    cx = 32
    w = p.get("width", 15)
    body = p["body"]
    plume = p["plume"]
    ic.glow_disc(cx, 15, w * 0.5, plume, blur=2.3, alpha=100)
    ic.poly([
        (cx - w, 13), (cx - w * 0.7, 21), (cx - w * 0.36, 31), (cx - 4.4, 40),
        (cx - 8.2, 48), (cx + 8.2, 48), (cx + 4.4, 40),
        (cx + w * 0.36, 31), (cx + w * 0.7, 21), (cx + w, 13),
    ], body)
    ic.ellipse((cx - w * 0.86, 8.5, cx + w * 0.86, 18.5), darken(body, 0.12))
    ic.ellipse((cx - w * 0.5, 10.5, cx + w * 0.5, 16.8), INK, metal=False)
    ic.capsule((cx - w * 0.62, 11.2), (cx + w * 0.62, 11.2), 0.7, lighten(body, 0.45), metal=False)
    if p.get("stripes"):
        ic.capsule((cx - w * 0.42, 26), (cx + w * 0.42, 26), 0.75, p["stripes"], metal=False)
        ic.capsule((cx - w * 0.28, 32), (cx + w * 0.28, 32), 0.75, p["stripes"], metal=False)
    if p.get("mark") == "hazard":
        ic.poly([(cx, 24), (cx + 3.4, 29.5), (cx - 3.4, 29.5)], C_ORANGE, metal=False)
    if p.get("mark") == "void":
        for dx, dy in ((-4, 14), (3, 16), (0, 18), (-2, 13)):
            ic.disc(cx + dx, dy, 0.7, C_VIOLET, metal=False)
    _plume(ic, cx, 49, 59, plume, 1.35)
    ic.disc(cx, 49, 1.3, C_WHITE, metal=False)


def draw_maneuver(ic, p):
    cx = 32
    n = p["chevrons"]
    body = p["body"]
    plume = p["plume"]
    chev = p["chev"]
    ic.poly([(cx, 7), (cx + 7, 18), (cx + 3.2, 18), (cx + 3.2, 34), (cx - 3.2, 34), (cx - 3.2, 18), (cx - 7, 18)], body)
    for i in range(n):
        y = 12 + i * 4.6
        w = 8 + i * 1.3
        ic.poly([(cx, y), (cx + w, y + 3.4), (cx + w - 2.2, y + 3.4), (cx, y + 1.3),
                 (cx - (w - 2.2), y + 3.4), (cx - w, y + 3.4)], chev, metal=False)
    for s in (-1, 1):
        _plume(ic, cx + s * 12, 48, 59, plume, 1.5)
        ic.poly([(cx + s * 3, 32), (cx + s * 9, 32), (cx + s * 14, 47), (cx + s * 8, 47)], body)
        ic.disc(cx + s * 11, 47.2, 1.3, lighten(plume, 0.6), metal=False)


TRAVEL = {
    "cinder-drive": dict(body=(132, 78, 52), plume=C_ORANGE, flare=8, narrow=1.2, rings=0, embers=True, y0=14, bell=40, plen=10),
    "settlers-delight": dict(body=(120, 156, 96), plume=C_AMBER, flare=5, narrow=0.95, rings=1, badge="leaf", ring=(170, 140, 70), y0=13, bell=41, plen=9),
    "quick-jump-5": dict(body=STEEL, plume=C_CYAN, flare=5, narrow=0.9, rings=1, ring=C_CYAN, y0=16, bell=40, plen=11),
    "long-hump-6": dict(body=(160, 168, 178), plume=C_ORANGE, flare=6, narrow=1.05, rings=1, humps=True, y0=8, bell=43),
    "daddy-long-legs-7": dict(body=STEEL, plume=C_ORANGE, flare=4, narrow=0.62, rings=2, legs=True, y0=6, bell=45),
    "fuel-mizer": dict(body=(110, 150, 176), plume=C_CYAN, flare=3.5, narrow=0.58, rings=2, ring=C_CYAN, plen=11),
    "pathfinder-drive": dict(body=TEAL, plume=C_GREEN, flare=5, narrow=0.85, rings=1, badge="chevron", ring=GOLD),
    "alpha-drive-8": dict(body=STEEL, plume=C_ORANGE, flare=6.5, narrow=1.0, rings=2),
    "interspace-10": dict(body=BLUE_M, plume=C_BLUE, flare=6, narrow=1.0, rings=3, ring=C_CYAN),
    "trans-galactic-drive": dict(body=(150, 164, 190), plume=C_BLUE, flare=7, narrow=1.05, rings=4, ring=GOLD, plen=14),
    "trans-star-10": dict(body=(186, 176, 140), plume=C_AMBER, flare=7, narrow=1.02, rings=4, ring=GOLD, badge="star", plen=14),
    "starlance-drive": dict(body=(196, 176, 120), plume=C_AMBER, flare=3.2, narrow=0.5, rings=3, ring=GOLD, y0=5, bell=46, plen=12),
    "phase-drive": dict(body=(140, 176, 196), plume=C_WHITE, flare=6, narrow=0.95, rings=2, ring=C_CYAN, phase=True, plen=14),
    "rift-drive": dict(body=(70, 74, 96), plume=C_VIOLET, flare=7, narrow=1.0, rings=3, ring=C_VIOLET, crack=C_VIOLET, plen=15),
}
SCOOPS = {
    "radiating-hydro-ram-scoop": dict(body=(176, 120, 72), plume=C_ORANGE, width=15, stripes=C_AMBER, mark="hazard"),
    "sub-galactic-fuel-scoop": dict(body=TEAL, plume=C_CYAN, width=12),
    "trans-galactic-fuel-scoop": dict(body=(90, 140, 168), plume=C_CYAN, width=15),
    "trans-galactic-super-scoop": dict(body=(110, 160, 190), plume=C_CYAN, width=18),
    "trans-galactic-mizer-scoop": dict(body=BLUE_M, plume=C_GREEN, width=11),
    "galaxy-scoop": dict(body=(70, 108, 168), plume=C_BLUE, width=20),
    "void-scoop": dict(body=(48, 42, 72), plume=C_VIOLET, width=18, mark="void"),
}
MANEUVER = {
    "vector-thruster": dict(chevrons=1, body=STEEL, plume=C_ORANGE, chev=GOLD),
    "ion-vector-drive": dict(chevrons=2, body=BLUE_M, plume=C_CYAN, chev=C_CYAN),
    "plasma-vector-drive": dict(chevrons=3, body=PURPLE_M, plume=C_PINK, chev=C_MAGENTA),
    "gravimetric-vector-drive": dict(chevrons=4, body=(120, 108, 86), plume=C_AMBER, chev=GOLD),
}


def draw_engine(ic, item):
    cid = item["id"]
    if cid in TRAVEL:
        draw_travel(ic, TRAVEL[cid])
    elif cid in SCOOPS:
        draw_scoop(ic, SCOOPS[cid])
    elif cid in MANEUVER:
        draw_maneuver(ic, MANEUVER[cid])
    elif cid == "enigma-pulsar":
        draw_pulsar(ic)
    else:
        raise KeyError(cid)


# --- beams ------------------------------------------------------------------

def _beam(ic, a, b, color, width):
    ic.glow_capsule(a, b, width * 2.1, color, blur=1.7, alpha=135)
    ic.capsule(a, b, width, color, metal=False)
    ic.capsule(a, b, width * 0.38, C_WHITE, metal=False)


def _end(length, spread=0):
    return (24 + length * 0.92, 42 - length * 0.62 + spread)


def draw_laser(ic, color, length, width, crystal=None):
    b = _end(length)
    ic.glow_capsule((24, 42), b, width * 2.2, color, blur=1.6, alpha=130)
    ic.roundrect((7, 36, 22, 50), 2, STEEL)
    ic.poly([(18, 39), (26, 36), (26, 46), (18, 45)], STEEL_DK)
    if crystal:
        ic.disc(14, 43, 2.4, crystal, metal=False)
    ic.capsule((24, 42), b, width, color, metal=False)
    ic.capsule((24, 42), b, width * 0.35, C_WHITE, metal=False)


def draw_blaster(ic, color, length, bolts, size, bands=0):
    h = 7 * size
    ic.roundrect((6, 40 - h, 20, 40 + h), 2, (150, 154, 164))
    ic.roundrect((16, 37, 26, 45), 1.5, STEEL_DK)
    for i in range(bands):
        x = 8 + i * 2.4
        ic.line((x, 40 - h + 1), (x, 40 + h - 1), GOLD, 0.7, metal=False)
    gap = length / (bolts + 0.4)
    for i in range(bolts):
        x0 = 28 + i * gap
        x1 = x0 + gap * 0.62
        y0 = 41 - i * gap * 0.55
        y1 = y0 - gap * 0.38
        _beam(ic, (x0, y0), (x1, y1), color, 1.35 * size)


def draw_phaser(ic, color, length, small=False):
    r = 4.2 if small else 5.4
    b = _end(length)
    ic.glow_capsule((22, 40), b, 2.4, color, blur=1.6, alpha=120)
    ic.disc(16, 42, r + 2, STEEL)
    ic.disc(16, 42, r, color, metal=False, alpha=200)
    ic.specular(14, 40, 1.4)
    ic.capsule((22, 40), b, 1.35, color, metal=False)
    ic.capsule((22, 40), b, 0.45, C_WHITE, metal=False)


def draw_bazooka(ic, color, length):
    ic.poly([(8, 48), (18, 44), (16, 54)], STEEL_DK)
    ic.roundrect((10, 34, 30, 44), 3, (120, 124, 112))
    ic.disc(28, 39, 3.2, darken(color, 0.2), metal=False)
    _beam(ic, (30, 39), _end(length, -2), color, 1.7)


def draw_colloidal(ic, color):
    ic.disc(16, 40, 7, STEEL)
    ic.disc(16, 40, 3.4, color, metal=False)
    for i, (dx, dy, r) in enumerate(((10, -2, 2.2), (16, -6, 1.8), (22, -3, 2.4), (18, -10, 1.4), (26, -8, 1.6), (14, -1, 1.2))):
        ic.glow_disc(20 + dx, 40 + dy, r + 1, color, blur=0.8, alpha=100)
        ic.disc(20 + dx, 40 + dy, r, lighten(color, 0.2 + 0.08 * i), metal=False)


def draw_disruptor(ic, color, length, prongs):
    ic.roundrect((8, 38, 20, 50), 2, PURPLE_M)
    spread = 6 if prongs == 2 else 5
    offs = [0] if prongs == 1 else [spread * (i - (prongs - 1) / 2) * 0.5 for i in range(prongs)]
    # two or three fork tines
    tines = prongs
    for i in range(tines):
        y = 40 + (i - (tines - 1) / 2) * 4.5
        ic.line((18, 44), (28, y), STEEL, 1.6)
    end = _end(length)
    pts = [(26, 44)]
    segs = 5
    for i in range(1, segs + 1):
        t = i / segs
        x = 26 + (end[0] - 26) * t
        y = 44 + (end[1] - 44) * t
        if i < segs:
            y += (4 if i % 2 else -4)
        pts.append((x, y))
    ic.glow_capsule(pts[0], pts[-1], 2.6, color, blur=1.5, alpha=110)
    stroke(ic, pts, color, 1.5, metal=False)
    stroke(ic, pts, lighten(color, 0.6), 0.45, metal=False)


def draw_sapper(ic, color, waves, dashes=False):
    # small shield glyph being sapped, emitter on the left
    ic.glow_disc(48, 30, 8, color, blur=1.6, alpha=80)
    ic.ellipse((40, 16, 56, 46), color, metal=False, alpha=40, outline=False)
    ellipse_ring(ic, (40, 16, 56, 46), 0.72, color)
    ic.roundrect((8, 34, 20, 48), 2, STEEL)
    ic.disc(20, 40, 2.2, color, metal=False)
    for w in range(waves):
        amp = 3.2
        phase = w * 1.6
        pts = []
        for i in range(9):
            t = i / 8
            x = 22 + t * 20
            y = 38 - t * 8 + math.sin(t * math.pi * (3 if dashes else 2) + phase) * amp
            pts.append((x, y))
        if dashes:
            for i in range(0, len(pts) - 1, 2):
                ic.capsule(pts[i], pts[i + 1], 0.8, color, metal=False)
        else:
            stroke(ic, pts, color, 1.3, metal=False)


def draw_gatling(ic, barrels, color, length, huge=False):
    # rotary cluster
    r = 7 if huge else 5.5
    ic.disc(16, 42, r + 2.2, BRONZE if huge else STEEL)
    positions = []
    for i in range(barrels):
        ang = -90 + i * (360 / barrels)
        positions.append(polar(16, 42, r * 0.55, ang))
    for x, y in positions:
        ic.disc(x, y, 1.5 if not huge else 1.9, INK, metal=False)
        ic.ring(x, y, 1.7 if not huge else 2.1, 1.15, darken(color, 0.2), metal=False)
    for i, (x, y) in enumerate(positions):
        spread = (i - (barrels - 1) / 2) * (2.2 if barrels < 6 else 1.6)
        end = (x + length * 0.85, y - length * 0.45 + spread)
        ic.capsule((x, y), end, 0.7, color, metal=False)
        ic.capsule((x, y), end, 0.25, C_WHITE, metal=False)


def draw_cannon(ic, color, bore, muzzle):
    ic.roundrect((8, 34, 24, 52), 2, color)
    if muzzle == "flare":
        ic.poly([(20, 36), (36, 30), (36, 40), (24, 42), (24, 48), (36, 50), (36, 58), (20, 52)], STEEL)
        ic.disc(34, 35, 1.5, C_AMBER, metal=False)
        ic.disc(34, 54, 1.5, C_AMBER, metal=False)
    else:
        ic.roundrect((20, 38, 40, 50), 2, STEEL)
        ic.ellipse((36, 39, 44, 49), INK, metal=False)
    ic.disc(18, 43, bore * 0.45, INK, metal=False)
    ic.glow_disc(40, 44, 3, C_ORANGE, blur=1.2, alpha=100)


def draw_spray(ic, color, length, wide=True):
    ic.poly([(8, 34), (20, 30), (22, 40), (20, 52), (8, 48)], STEEL)
    ic.disc(18, 41, 3, color, metal=False)
    # cone
    end_w = 10 if wide else 6
    ex = 22 + length
    cone_mask_pts = [(22, 38), (ex, 41 - end_w), (ex, 41 + end_w), (22, 44)]
    ic.poly(cone_mask_pts, color, metal=False, alpha=70, outline=False)
    for i in range(5):
        y = 41 - end_w + 2 + i * (end_w * 2 - 4) / 4
        ic.capsule((24, 41), (ex - 1, y), 0.55, lighten(color, 0.4), metal=False)


def draw_cutter(ic, color, length):
    ic.roundrect((8, 36, 22, 52), 2, STEEL)
    ic.disc(20, 42, 2.4, color, metal=False)
    # short plasma blade as a thick tapered polygon
    ic.glow_capsule((22, 42), (22 + length, 42 - length * 0.35), 3.5, color, blur=1.6, alpha=140)
    ic.poly([
        (22, 39), (22 + length, 42 - length * 0.45), (22 + length - 2, 40 - length * 0.2),
        (22, 45),
    ], color, metal=False)
    ic.line((22, 42), (20 + length, 41 - length * 0.3), C_WHITE, 0.8, metal=False)


def draw_lance(ic, color, length, void=False):
    ic.glow_disc(16, 44, 8, color, blur=2.2, alpha=120)
    ic.disc(16, 44, 6, (40, 36, 64) if void else lighten(color, 0.15))
    if void:
        ic.disc(16, 44, 2.4, INK, metal=False)
        ic.ring(16, 44, 5.2, 3.8, color, metal=False)
    else:
        star(ic, 16, 44, 3.2, C_AMBER)
    end = (18 + length, 46 - length * 0.72)
    width = 2.4 if void else 1.5
    ic.glow_capsule((20, 44), end, width * 2, color, blur=1.8, alpha=140)
    ic.capsule((20, 44), end, width, color, metal=False)
    if void:
        ic.capsule((20, 44), end, 0.7, INK, metal=False)
    else:
        ic.capsule((20, 44), end, 0.4, C_WHITE, metal=False)


def draw_munition_combo(ic):
    frame(ic, (6, 6, 58, 58), 5, 3, STEEL)
    # four quadrants: beam, bomb, scanner arc, mine
    ic.capsule((14, 36), (28, 22), 1.1, C_RED, metal=False)
    ic.disc(18, 18, 4, (90, 150, 90))
    ic.disc(44, 18, 3.2, TEAL)
    arc_stroke(ic, 44, 18, 6, -60, 60, C_CYAN, 0.9, steps=6)
    ic.disc(32, 44, 3.4, (70, 74, 82))
    ic.disc(32, 44, 1.2, C_AMBER, metal=False)


BEAMS = {
    "laser": ("laser", C_RED, 30, 1.05, None),
    "x-ray-laser": ("laser", (170, 220, 255), 32, 0.85, C_WHITE),
    "yakimora-light-phaser": ("phaser", (255, 176, 90), 16, True),
    "phaser-bazooka": ("bazooka", (255, 140, 64), 28),
    "colloidal-phaser": ("colloidal", (120, 190, 255)),
    "mini-blaster": ("blaster", C_ORANGE, 16, 2, 0.75, 0),
    "mark-iv-blaster": ("blaster", C_ORANGE, 26, 3, 1.0, 4),
    "heavy-blaster": ("blaster", (255, 90, 42), 32, 4, 1.3, 0),
    "disruptor": ("disruptor", C_VIOLET, 26, 2),
    "myopic-disruptor": ("disruptor", (150, 100, 210), 13, 2),
    "mega-disruptor": ("disruptor", (200, 150, 255), 34, 3),
    "pulsed-sapper": ("sapper", C_GREEN, 1, True),
    "phased-sapper": ("sapper", (70, 230, 180), 2, False),
    "syncro-sapper": ("sapper", C_LIME, 3, False),
    "mini-gun": ("gatling", 3, (255, 186, 90), 18, False),
    "gatling-gun": ("gatling", 4, C_ORANGE, 24, False),
    "gatling-neutrino-cannon": ("gatling", 5, C_GREEN, 28, False),
    "big-mutha-cannon": ("gatling", 6, (255, 110, 40), 30, True),
    "blackjack": ("cannon", (186, 154, 96), 2.6, "straight"),
    "bludgeon": ("cannon", (150, 118, 78), 4.2, "straight"),
    "blunderbuss": ("cannon", BRONZE, 3.4, "flare"),
    "streaming-pulverizer": ("spray", C_WHITE, 16),
    "anti-matter-pulverizer": ("spray", C_VIOLET, 30),
    "nova-cutter": ("cutter", (255, 120, 48), 20),
    "quasar-lance": ("lance", GOLD, 36, False),
    "void-lance": ("lance", C_VIOLET, 42, True),
    "multi-contained-munition": ("combo",),
}


def draw_beam(ic, item):
    spec = BEAMS[item["id"]]
    kind = spec[0]
    if kind == "laser":
        draw_laser(ic, spec[1], spec[2], spec[3], spec[4])
    elif kind == "phaser":
        draw_phaser(ic, spec[1], spec[2], spec[3])
    elif kind == "bazooka":
        draw_bazooka(ic, spec[1], spec[2])
    elif kind == "colloidal":
        draw_colloidal(ic, spec[1])
    elif kind == "blaster":
        draw_blaster(ic, spec[1], spec[2], spec[3], spec[4], spec[5])
    elif kind == "disruptor":
        draw_disruptor(ic, spec[1], spec[2], spec[3])
    elif kind == "sapper":
        draw_sapper(ic, spec[1], spec[2], spec[3])
    elif kind == "gatling":
        draw_gatling(ic, spec[1], spec[2], spec[3], spec[4])
    elif kind == "cannon":
        draw_cannon(ic, spec[1], spec[2], spec[3])
    elif kind == "spray":
        draw_spray(ic, spec[1], spec[2])
    elif kind == "cutter":
        draw_cutter(ic, spec[1], spec[2])
    elif kind == "lance":
        draw_lance(ic, spec[1], spec[2], spec[3])
    elif kind == "combo":
        draw_munition_combo(ic)
    else:
        raise KeyError(kind)


# --- torpedoes --------------------------------------------------------------

def draw_torpedo(ic, item):
    cid = item["id"]
    capital = bool(item["stats"].get("capitalShipMissile"))
    # Hand-tuned per name. Greek series grows and changes band color.
    table = {
        "alpha-torpedo": dict(length=30, radius=4.2, fins=5, body=STEEL, band=C_RED, exhaust=C_ORANGE, warhead=C_RED),
        "beta-torpedo": dict(length=32, radius=4.4, fins=5, body=STEEL, band=C_ORANGE, exhaust=C_ORANGE, warhead=C_ORANGE),
        "delta-torpedo": dict(length=34, radius=4.6, fins=6, body=(186, 190, 198), band=C_AMBER, exhaust=C_AMBER, warhead=C_AMBER),
        "epsilon-torpedo": dict(length=36, radius=4.8, fins=6, body=STEEL, band=C_GREEN, exhaust=C_GREEN, warhead=C_GREEN),
        "rho-torpedo": dict(length=38, radius=5.0, fins=6, body=BLUE_M, band=C_BLUE, exhaust=C_CYAN, warhead=C_BLUE),
        "upsilon-torpedo": dict(length=40, radius=5.2, fins=7, body=PURPLE_M, band=C_VIOLET, exhaust=C_VIOLET, warhead=C_VIOLET),
        "omega-torpedo": dict(length=44, radius=5.6, fins=8, body=(210, 206, 196), band=GOLD, exhaust=C_WHITE, warhead=GOLD),
        "anti-matter-torpedo": dict(length=40, radius=5.0, fins=6, body=(60, 56, 78), band=C_VIOLET, exhaust=C_VIOLET, warhead=C_MAGENTA),
        "jihad-missile": dict(length=40, radius=6.2, fins=8, body=(120, 48, 48), band=C_WHITE, exhaust=C_ORANGE, warhead=C_AMBER, capital=True),
        "juggernaut-missile": dict(length=42, radius=7.4, fins=7, body=(128, 112, 86), band=BRONZE, exhaust=C_ORANGE, warhead=(90, 70, 50), capital=True),
        "doomsday-missile": dict(length=46, radius=6.6, fins=9, body=(90, 92, 104), band=C_ORANGE, exhaust=C_ORANGE, warhead=C_ORANGE, capital=True),
        "armageddon-missile": dict(length=50, radius=7.2, fins=10, body=(70, 72, 82), band=C_WHITE, exhaust=C_WHITE, warhead=C_AMBER, capital=True),
        "singularity-torpedo": dict(length=46, radius=5.4, fins=6, body=(40, 42, 58), band=C_VIOLET, exhaust=C_VIOLET, warhead=C_VIOLET, hole=True),
    }
    p = table[cid]
    if capital or p.get("capital"):
        p = dict(p)
        p["capital"] = True
    cx, cy = 33, 34
    length, radius, fins = p["length"], p["radius"], p["fins"]
    nose_y = cy - length / 2
    tail_y = cy + length / 2
    body = [
        (cx, nose_y),
        (cx + radius * 0.45, nose_y + length * 0.18),
        (cx + radius, cy - 2),
        (cx + radius, tail_y - length * 0.16),
        (cx + radius * 0.4, tail_y),
        (cx - radius * 0.4, tail_y),
        (cx - radius, tail_y - length * 0.16),
        (cx - radius, cy - 2),
        (cx - radius * 0.45, nose_y + length * 0.18),
    ]
    from iconkit import rot
    ang = -36
    origin = (32, 34)
    # scale down if the missile would leave the tile
    reach = length / 2 + fins
    if reach > 30:
        scale = 30 / reach
        def fit(pts, sc=scale):
            return [(32 + (x - 32) * sc, 34 + (y - 34) * sc) for x, y in pts]
        body = fit(body)
        nose_y = 34 + (nose_y - 34) * scale
        tail_y = 34 + (tail_y - 34) * scale
        radius *= scale
        length *= scale
        fins *= scale
        cx, cy = 32, 34
    for s in (-1, 1):
        fin = [
            (cx + s * radius * 0.2, tail_y - length * 0.22),
            (cx + s * (radius + fins), tail_y - 1),
            (cx + s * (radius + fins * 0.45), tail_y + 2),
            (cx + s * radius * 0.15, tail_y - length * 0.04),
        ]
        ic.poly(rot(fin, ang, origin), darken(p["body"], 0.2))
        if p.get("capital"):
            fin2 = [
                (cx + s * radius * 0.15, cy),
                (cx + s * (radius + fins * 0.65), cy + 2),
                (cx + s * radius * 0.2, cy + 5),
            ]
            ic.poly(rot(fin2, ang, origin), darken(p["body"], 0.28))
    ex, ey = rot([(cx, tail_y + 1)], ang, origin)[0]
    ic.glow_disc(ex, ey, 3.4, p["exhaust"], blur=1.5, alpha=140)
    ic.poly(rot(body, ang, origin), p["body"])
    band = [(cx - radius * 0.95, cy + 1), (cx + radius * 0.95, cy + 1),
            (cx + radius * 0.95, cy + 3.3), (cx - radius * 0.95, cy + 3.3)]
    ic.poly(rot(band, ang, origin), p["band"], metal=False)
    wx, wy = rot([(cx, nose_y + length * 0.16)], ang, origin)[0]
    ic.disc(wx, wy, max(1.4, radius * 0.36), p["warhead"], metal=False)
    if p.get("hole"):
        ic.disc(wx, wy, radius * 0.18, INK, metal=False)
        ic.ring(wx, wy, radius * 0.85, radius * 0.58, p["exhaust"], metal=False)
    ic.disc(ex, ey, 1.3, lighten(p["exhaust"], 0.65), metal=False)


# --- bombs ------------------------------------------------------------------

def _fuse(ic, x, y):
    ic.roundrect((x - 1.6, y - 7, x + 1.6, y), 1, STEEL)
    ic.glow_disc(x + 1.2, y - 7.5, 1.8, C_ORANGE, blur=1.0, alpha=150)
    ic.disc(x + 1.2, y - 7.5, 0.85, C_AMBER, metal=False)


def _brackets(ic, cx, cy, r, color=C_CYAN):
    for sx, sy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        ic.line((cx + sx * r, cy + sy * (r - 3.5)), (cx + sx * r, cy + sy * r), color, 1.15, metal=False)
        ic.line((cx + sx * (r - 3.5), cy + sy * r), (cx + sx * r, cy + sy * r), color, 1.15, metal=False)


def round_bomb(ic, r, color, fuse=True, core=None, smart=False, cracks=False, spores=False, rings=0):
    cy = 36
    ic.disc(32, cy, r, color)
    ic.specular(32 - r * 0.32, cy - r * 0.34, r * 0.26, alpha=110)
    if core:
        ic.disc(32, cy, r * 0.42, core, metal=False)
    if fuse:
        _fuse(ic, 32, cy - r)
    if smart:
        _brackets(ic, 32, cy, r + 3)
    if cracks:
        ic.line((32 - r * 0.2, cy - r * 0.6), (32 + r * 0.1, cy), lighten(color, 0.7), 0.8, metal=False)
        ic.line((32 + r * 0.1, cy), (32 - r * 0.3, cy + r * 0.55), lighten(color, 0.7), 0.8, metal=False)
        ic.line((32 + r * 0.1, cy), (32 + r * 0.5, cy + r * 0.2), lighten(color, 0.7), 0.8, metal=False)
    if spores:
        for dx, dy in ((-r * 0.2, -r * 0.85), (r * 0.7, -r * 0.2), (-r * 0.75, r * 0.15), (r * 0.15, r * 0.8)):
            ic.disc(32 + dx, cy + dy, 1.5, lighten(color, 0.25), metal=False)
    for i in range(rings):
        rr = r + 3 + i * 3
        ic.ring(32, cy, rr, rr - 0.8, darken(color, 0.1), metal=False, alpha=180)


def stick_bomb(ic, length, bands, color):
    top = 34 - length / 2
    ic.roundrect((26, top, 38, top + length), 3, color)
    ic.roundrect((29, top + 3, 35, top + length - 8), 1, lighten(color, 0.18))
    for i in range(bands):
        y = top + 8 + i * ((length - 18) / max(1, bands))
        ic.capsule((27, y), (37, y), 0.7, GOLD, metal=False)
    ic.poly([(24, top + length - 2), (40, top + length - 2), (36, top + length + 6), (28, top + length + 6)], STEEL)
    _fuse(ic, 32, top)


BOMBS = {
    "lady-finger-bomb": ("stick", 22, 1, (150, 150, 140)),
    "black-cat-bomb": ("round", 8, (40, 40, 48), True, None, False, False, False, 0),
    "m-70-bomb": ("round", 10, OLIVE, True, None, False, False, False, 0),
    "m-80-bomb": ("round", 13, (110, 124, 70), True, None, False, False, False, 0),
    "cherry-bomb": ("round", 11, (190, 54, 58), True, None, False, False, False, 0),
    "lbu-17-bomb": ("stick", 30, 1, BLUE_M),
    "lbu-32-bomb": ("stick", 36, 2, (90, 120, 160)),
    "lbu-74-bomb": ("stick", 42, 3, (70, 96, 140)),
    "neutron-bomb": ("round", 13, (210, 220, 230), False, C_WHITE, True, False, False, 0),
    "enriched-neutron-bomb": ("round", 15, (230, 236, 245), False, C_CYAN, True, False, False, 1),
    "smart-bomb": ("round", 12, (80, 110, 150), True, None, True, False, False, 0),
    "retro-bomb": ("retro",),
    "hush-a-boom": ("round", 13, (50, 54, 64), True, None, False, False, False, 3),
    "peerless-bomb": ("round", 14, GOLD, True, C_WHITE, True, False, False, 0),
    "annihilator-bomb": ("round", 16, (240, 236, 220), False, C_ORANGE, True, True, False, 0),
    "plague-bomb": ("round", 15, (90, 150, 60), False, (40, 80, 30), True, False, True, 0),
    "void-bomb": ("void",),
}


def draw_bomb(ic, item):
    spec = BOMBS[item["id"]]
    if spec[0] == "round":
        _, r, color, fuse, core, smart, cracks, spores, rings = spec
        round_bomb(ic, r, color, fuse, core, smart, cracks, spores, rings)
    elif spec[0] == "stick":
        stick_bomb(ic, spec[1], spec[2], spec[3])
    elif spec[0] == "retro":
        round_bomb(ic, 13, (70, 120, 80), fuse=False)
        for i, y in enumerate((18, 24)):
            ic.poly([(32, y + 6), (26, y), (29, y), (29, y - 1), (35, y - 1), (35, y), (38, y)], C_LIME, metal=False)
        ic.disc(32, 40, 3, (20, 40, 24), metal=False)
    elif spec[0] == "void":
        ic.glow_disc(32, 34, 16, C_VIOLET, blur=2.4, alpha=120)
        ic.disc(32, 34, 13, (16, 14, 28))
        ic.ring(32, 34, 16, 13.4, C_VIOLET)
        ic.disc(32, 34, 3.2, INK, metal=False)
        _brackets(ic, 32, 34, 18, C_VIOLET)
    else:
        raise KeyError(spec[0])


# --- shields ----------------------------------------------------------------

def heater_points(scale, point=True):
    s = scale
    if point:
        return [(32, 32 - 22 * s), (32 + 16 * s, 32 - 12 * s), (32 + 15 * s, 32 + 6 * s),
                (32, 32 + 20 * s), (32 - 15 * s, 32 + 6 * s), (32 - 16 * s, 32 - 12 * s)]
    return [(32, 32 - 20 * s), (32 + 16 * s, 32 - 14 * s), (32 + 16 * s, 32 + 10 * s),
            (32, 32 + 18 * s), (32 - 16 * s, 32 + 10 * s), (32 - 16 * s, 32 - 14 * s)]


def draw_hide(ic, scale, color, spikes=False, plate=False):
    pts = heater_points(scale)
    if plate:
        ic.poly([(18, 16), (46, 16), (44, 48), (20, 48)], STEEL_DK)
    ic.poly(pts, color)
    inner = heater_points(scale * 0.72)
    ic.poly(inner, darken(color, 0.22))
    ic.line((32, 32 - 16 * scale), (32, 32 + 12 * scale), lighten(color, 0.35), 1.0, metal=False)
    if spikes:
        for deg in range(0, 360, 40):
            x, y = polar(32, 32, 18 * scale, deg)
            x2, y2 = polar(32, 32, 23 * scale, deg)
            ic.line((x, y), (x2, y2), lighten(color, 0.2), 1.4)


def draw_bubble(ic, rx, ry, color, fill=50, double=False, lattice=False, hole=False):
    cx, cy = 32, 30
    if double:
        ellipse_ring(ic, (cx - rx + 4, cy - ry + 3, cx + rx + 4, cy + ry + 3), 0.78, C_CYAN, metal=False, alpha=90, outline=False)
    ic.glow_disc(cx, cy, max(rx, ry) * 0.9, color, blur=2.5, alpha=80)
    ic.ellipse((cx - rx + 1.5, cy - ry + 1.5, cx + rx - 1.5, cy + ry - 1.5), color, metal=False, alpha=fill, outline=False)
    ellipse_ring(ic, (cx - rx, cy - ry, cx + rx, cy + ry), 0.82, color)
    ic.specular(cx - rx * 0.35, cy - ry * 0.4, min(rx, ry) * 0.16, alpha=90)
    ic.roundrect((cx - 6, cy + ry - 3, cx + 6, cy + ry + 4), 1.5, STEEL)
    if lattice:
        for i in range(-2, 3):
            ic.line((cx - rx + 4, cy + i * ry * 0.28), (cx + rx - 4, cy + i * ry * 0.28), lighten(color, 0.4), 0.6, metal=False)
        ic.line((cx, cy - ry + 4), (cx, cy + ry - 4), lighten(color, 0.4), 0.6, metal=False)
    if hole:
        ic.disc(cx, cy, 5, INK, metal=False)
        ic.ring(cx, cy, 8, 6.2, C_VIOLET, metal=False)


def draw_shield(ic, item):
    cid = item["id"]
    if cid == "mole-skin-shield":
        draw_hide(ic, 0.85, (120, 96, 70))
    elif cid == "cow-hide-shield":
        draw_hide(ic, 1.05, (168, 140, 96))
    elif cid == "wolverine-diffuse-shield":
        draw_hide(ic, 1.0, (150, 120, 86), spikes=True)
    elif cid == "croby-sharmor":
        draw_hide(ic, 0.95, (130, 150, 170), plate=True)
    elif cid == "gorilla-delagator":
        draw_hide(ic, 1.25, (150, 140, 86))
    elif cid == "elephant-hide-fortress":
        draw_hide(ic, 1.4, (110, 116, 128))
        ic.roundrect((14, 40, 50, 48), 1, darken(STEEL, 0.2))
    elif cid == "bear-neutrino-barrier":
        draw_bubble(ic, 16, 22, C_BLUE, fill=60)
        for dx, dy in ((-6, -4), (7, 2), (0, 8), (-8, 6)):
            ic.disc(32 + dx, 30 + dy, 1.1, C_WHITE, metal=False)
    elif cid == "shadow-shield":
        draw_bubble(ic, 15, 21, (80, 90, 120), fill=30)
        badge(ic, 48, 48, glyph_cloak, (140, 150, 180))
    elif cid == "langston-shell":
        draw_bubble(ic, 16, 22, (120, 170, 210), fill=45)
        badge(ic, 50, 16, glyph_eye, C_CYAN)
    elif cid == "complete-phase-shield":
        draw_bubble(ic, 16, 22, C_CYAN, fill=40, double=True)
    elif cid == "aegis-lattice":
        draw_bubble(ic, 18, 23, GOLD, fill=35, lattice=True)
    elif cid == "battle-screen":
        draw_bubble(ic, 15, 21, (100, 170, 220))
        badge(ic, 50, 48, glyph_bolt, C_AMBER)
    elif cid == "stealth-screen":
        draw_bubble(ic, 15, 21, (70, 80, 110), fill=25)
        badge(ic, 48, 48, glyph_cloak, C_VIOLET)
    elif cid == "phase-veil":
        draw_bubble(ic, 18, 24, (180, 140, 255), fill=30, double=True)
        badge(ic, 50, 50, glyph_cloak, C_VIOLET)
    elif cid == "singularity-shield":
        draw_bubble(ic, 18, 24, (160, 120, 230), fill=25, hole=True)
    elif cid == "aegis-bastion":
        ic.poly([(16, 18), (48, 18), (46, 50), (18, 50)], (120, 110, 90))
        draw_bubble(ic, 14, 20, GOLD, fill=40)
    else:
        raise KeyError(cid)


# --- armor ------------------------------------------------------------------

def plate_poly(scale=1.0):
    def sc(x, y):
        return (32 + (x - 32) * scale, 32 + (y - 32) * scale)
    outer = [sc(*p) for p in ((32, 5), (56, 18), (54, 47), (32, 59), (10, 47), (8, 18))]
    return outer


def base_plate(ic, color, scale=1.0):
    ic.poly(plate_poly(scale), color)
    inn = [(32 + (x - 32) * scale * 0.72, 32 + (y - 32) * scale * 0.72) for x, y in
           ((32, 14), (48, 23), (46, 43), (32, 51), (18, 43), (16, 23))]
    ic.poly(inn, darken(color, 0.18))
    return inn


def rivets(ic, color):
    for x, y in ((24, 26), (40, 26), (24, 40), (40, 40)):
        ic.disc(x, y, 1.25, darken(color, 0.45), metal=False)
        ic.disc(x - 0.3, y - 0.3, 0.45, lighten(color, 0.5), metal=False)


def draw_armor(ic, item):
    cid = item["id"]
    if cid == "tritanium":
        base_plate(ic, (150, 162, 176))
        rivets(ic, STEEL)
    elif cid == "crobmnium":
        base_plate(ic, (140, 144, 150))
        for y in (24, 32, 40):
            ic.poly([(22, y), (32, y - 3), (42, y), (32, y + 2)], BRONZE, metal=False)
    elif cid == "carbonic-armor":
        base_plate(ic, (54, 58, 64))
        for row, y in enumerate((22, 30, 38)):
            for col in range(3):
                x = 22 + col * 8 + (4 if row % 2 else 0)
                ic.poly([polar(x, y, 3.1, 60 * i) for i in range(6)], (30, 32, 36))
    elif cid == "strobnium":
        base_plate(ic, (180, 186, 194))
        for y in (20, 28, 36, 44):
            ic.capsule((18, y), (46, y), 1.3, C_WHITE, metal=False, alpha=180)
    elif cid == "organic-armor":
        base_plate(ic, (70, 120, 78))
        stroke(ic, [(20, 40), (28, 28), (36, 36), (44, 24)], (150, 210, 130), 1.2, metal=False)
        stroke(ic, [(24, 46), (32, 34), (42, 42)], (40, 80, 48), 1.0, metal=False)
    elif cid == "kelarium":
        base_plate(ic, (70, 140, 150))
        ic.poly([(32, 18), (42, 34), (32, 46), (22, 34)], (180, 240, 245), metal=False, alpha=180)
    elif cid == "fielded-kelarium":
        ic.glow_disc(32, 32, 20, C_CYAN, blur=2, alpha=70)
        base_plate(ic, (70, 150, 160), 0.9)
        ic.poly([(32, 20), (40, 34), (32, 44), (24, 34)], C_CYAN, metal=False, alpha=160)
        ic.ring(32, 32, 24, 22.2, C_CYAN, metal=False)
    elif cid == "depleted-neutronium":
        base_plate(ic, (40, 52, 78))
        arc_stroke(ic, 32, 32, 12, 20, 200, (120, 140, 180), 1.4, steps=10)
        badge(ic, 48, 16, glyph_cloak, (140, 160, 200))
    elif cid == "neutronium":
        base_plate(ic, (176, 196, 220))
        ic.disc(32, 32, 3, C_WHITE, metal=False)
        ellipse_ring(ic, (20, 26, 44, 38), 0.7, C_CYAN, metal=False)
        ellipse_ring(ic, (24, 18, 40, 46), 0.75, C_BLUE, metal=False)
    elif cid == "valanium":
        base_plate(ic, (90, 86, 70))
        ic.poly(plate_poly(0.86), GOLD, metal=False, alpha=40, outline=False)
        frame_pts = plate_poly(0.95)
        stroke(ic, frame_pts + [frame_pts[0]], GOLD, 1.4, metal=False)
    elif cid == "superlatanium":
        for i, sc in enumerate((1.0, 0.82, 0.64, 0.46)):
            col = lighten((170, 180, 194), 0.08 * i)
            ic.poly(plate_poly(sc), col)
    elif cid == "mega-poly-shell":
        base_plate(ic, (120, 140, 160))
        badge(ic, 16, 16, glyph_eye, C_CYAN)
        badge(ic, 48, 16, glyph_bolt, C_AMBER)
        ic.ring(32, 34, 8, 6.2, C_CYAN, metal=False)
    elif cid == "symbiotic-armor":
        base_plate(ic, (90, 130, 86))
        stroke(ic, [(18, 34), (26, 26), (32, 32), (40, 22), (46, 30)], C_PINK, 1.15, metal=False)
        ic.disc(32, 32, 2.2, (220, 120, 150), metal=False)
        ic.ring(32, 32, 5, 3.8, C_GREEN, metal=False)
    elif cid == "adamantine-plate":
        ic.poly(plate_poly(1.0), (48, 50, 58))
        ic.poly(plate_poly(0.78), (70, 74, 84))
        for x, y in ((22, 24), (42, 24), (22, 40), (42, 40), (32, 32)):
            ic.disc(x, y, 1.8, (30, 32, 38), metal=False)
            ic.ring(x, y, 1.8, 1.1, (140, 144, 150), metal=False)
    elif cid == "dark-matter-lattice":
        for i in range(6):
            y = 12 + i * 8
            ic.line((10, y), (54, y + 4), (120, 90, 190), 0.7, metal=False)
            ic.line((10, y + 4), (54, y), (90, 70, 160), 0.7, metal=False)
        for x, y in ((20, 20), (32, 16), (44, 22), (18, 36), (32, 32), (46, 38), (24, 50), (40, 48)):
            ic.disc(x, y, 1.5, C_VIOLET, metal=False)
            ic.glow_disc(x, y, 2.4, C_VIOLET, blur=0.7, alpha=80)
    else:
        raise KeyError(cid)


# --- scanners ---------------------------------------------------------------

def dish(ic, cx, cy, r, color, facing=0):
    """Deep bowl. facing 0 opens upward, 180 opens downward."""
    outer = arc_points(cx, cy, r, facing + 80, facing + 280, 16)
    inner = arc_points(cx, cy, r * 0.62, facing + 280, facing + 80, 16)
    ic.poly(outer + inner, color)
    hx, hy = polar(cx, cy, r * 0.28, facing + 180)
    ic.disc(hx, hy, max(1.2, r * 0.16), C_CYAN, metal=False)


def draw_scanner(ic, item):
    cid = item["id"]
    stats = item["stats"]
    pen = stats.get("scanRangePen", 0) or 0
    combo = cid in ("longshot-array", "scout-suite")
    if combo:
        draw_scanner_combo(ic, cid)
        return
    if cid == "omniscient-array":
        ic.disc(32, 34, 8, STEEL)
        glyph_eye(ic, 32, 34, 4.5, C_CYAN)
        for deg in (0, 60, 120, 180, 240, 300):
            x, y = polar(32, 34, 16, deg)
            dish(ic, x, y, 5.5, TEAL, facing=deg)
        return
    if cid == "oracle-scanner":
        ic.ring(32, 32, 22, 19, GOLD)
        ic.ellipse((16, 24, 48, 42), STEEL)
        glyph_eye(ic, 32, 33, 8, C_AMBER)
        return
    if cid == "peerless-scanner":
        for i, r in enumerate((20, 14, 8)):
            ic.ring(32, 34, r, r - 2.2, lighten(TEAL, 0.08 * i))
        ic.disc(32, 34, 2.2, C_WHITE, metal=False)
        return
    if cid in ("dna-scanner", "rna-scanner"):
        ic.roundrect((22, 10, 42, 54), 8, STEEL)
        turns = 4 if cid == "dna-scanner" else 3
        for t in range(turns * 8):
            a = t / (turns * 8) * turns * math.tau
            y = 16 + t * (32 / (turns * 8))
            x = 32 + math.sin(a) * 6
            ic.disc(x, y, 1.3, C_GREEN if cid == "dna-scanner" else C_LIME, metal=False)
        if cid == "dna-scanner":
            for t in range(turns * 8):
                a = t / (turns * 8) * turns * math.tau + math.pi
                y = 16 + t * (32 / (turns * 8))
                x = 32 + math.sin(a) * 6
                ic.disc(x, y, 1.1, C_CYAN, metal=False)
        return

    # standard mast + dish, then a name-specific mark
    dish_r = {
        "bat-scanner": 8, "rhino-scanner": 9, "mole-scanner": 8, "possum-scanner": 9,
        "ferret-scanner": 7, "gazelle-scanner": 6, "chameleon-scanner": 10,
        "cheetah-scanner": 9, "dolphin-scanner": 10, "eagle-eye-scanner": 8,
        "elephant-scanner": 14, "pick-pocket-scanner": 9, "robber-baron-scanner": 11,
    }[cid]
    color = {
        "bat-scanner": (150, 140, 170), "rhino-scanner": (160, 160, 150),
        "mole-scanner": (130, 110, 80), "possum-scanner": (170, 160, 150),
        "ferret-scanner": (190, 150, 90), "gazelle-scanner": (200, 190, 150),
        "chameleon-scanner": (80, 160, 110), "cheetah-scanner": (190, 140, 60),
        "dolphin-scanner": (90, 150, 180), "eagle-eye-scanner": (180, 150, 70),
        "elephant-scanner": (140, 148, 160), "pick-pocket-scanner": (160, 120, 90),
        "robber-baron-scanner": (120, 100, 70),
    }[cid]
    facing = 180 if cid == "mole-scanner" else 0
    stalk_h = 28 if cid == "gazelle-scanner" else 16
    if cid == "elephant-scanner":
        stalk_h = 22
        dish_r = 15
    ic.ellipse((22, 50, 42, 58), STEEL_DK)
    ic.line((32, 50), (32, 50 - stalk_h), STEEL, 2.6 if cid == "elephant-scanner" else 2.4)
    dy = 50 - stalk_h
    dish(ic, 32, dy, dish_r, color, facing=facing)
    if pen:
        ic.glow_capsule((32, dy + 4), (32, 54), 1.2, C_CYAN, blur=1.0, alpha=90)
        planet(ic, 32, 57, 3.0, (80, 120, 150))
    # name marks
    if cid == "bat-scanner":
        ic.poly([(32, dy - 2), (18, dy - 10), (24, dy - 2)], color)
        ic.poly([(32, dy - 2), (46, dy - 10), (40, dy - 2)], color)
        arc_stroke(ic, 32, dy - 8, 8, -50, 50, C_VIOLET, 0.8, steps=6)
    elif cid == "rhino-scanner":
        ic.poly([(32, dy - dish_r), (36, dy - 2), (28, dy - 2)], STEEL)
    elif cid == "ferret-scanner":
        ic.line((32, dy - dish_r), (32, dy - dish_r - 10), color, 1.6)
        ic.disc(32, dy - dish_r - 10, 1.4, C_AMBER, metal=False)
    elif cid == "cheetah-scanner":
        for i in range(3):
            ic.line((8, 30 + i * 4), (20, 28 + i * 4), C_AMBER, 1.0, metal=False)
    elif cid == "chameleon-scanner":
        for i, col in enumerate((C_RED, C_AMBER, C_GREEN, C_CYAN, C_VIOLET)):
            arc_stroke(ic, 32, dy, dish_r + 2 + i, 200, 250, col, 0.9, steps=4)
    elif cid == "dolphin-scanner":
        stroke(ic, [(32, 50), (26, 40), (32, dy + 2)], STEEL, 2.2)
    elif cid == "eagle-eye-scanner":
        glyph_eye(ic, 32, dy + 1, dish_r * 0.55, C_AMBER)
    elif cid == "pick-pocket-scanner":
        ic.poly([(44, 36), (52, 28), (54, 32), (46, 40)], GOLD)
    elif cid == "robber-baron-scanner":
        ic.roundrect((44, 40, 56, 52), 1.5, BRONZE)
        ic.line((47, 40), (53, 40), GOLD, 1.2, metal=False)
    elif cid == "possum-scanner":
        ic.disc(32, dy + dish_r + 4, 3.2, color)
    elif cid == "gazelle-scanner":
        ic.line((32, 18), (32, 8), GOLD, 1.2)


def draw_scanner_combo(ic, cid):
    big = cid == "longshot-array"
    frame(ic, (6, 6, 58, 58), 6, 3, GOLD if big else STEEL)
    dish(ic, 32, 24 if big else 26, 12 if big else 9, TEAL)
    glyph_tank(ic, 18, 46, 6, C_CYAN)
    glyph_cloak(ic, 44, 46, 6, C_VIOLET if big else STEEL)
    if big:
        ic.ring(32, 24, 16, 14.5, C_CYAN, metal=False)


# --- electrical -------------------------------------------------------------

def draw_chip(ic, color, traces, oracle=False, hex_chip=False):
    if hex_chip:
        ic.poly([polar(32, 32, 16, 30 + 60 * i) for i in range(6)], color)
    else:
        ic.roundrect((16, 16, 48, 48), 3, color)
    for y in (22, 32, 42):
        ic.capsule((8, y), (16, y), 1.15, GOLD)
        ic.capsule((48, y), (56, y), 1.15, GOLD)
    if oracle:
        glyph_eye(ic, 32, 32, 7, C_AMBER)
    else:
        glyph_cross(ic, 32, 32, 6, C_CYAN)
    for i in range(traces):
        y = 20 + i * 3.2
        ic.line((18, y), (26, y), lighten(color, 0.35), 0.55, metal=False)


def draw_cloak_device(ic, layers, metal, shroud, void=False):
    ic.poly([(32, 12), (50, 32), (32, 54), (14, 32)], metal)
    ic.disc(32, 32, 4.5, shroud, metal=False)
    for i in range(layers):
        r = 9 + i * 5
        col = shroud if not void else C_VIOLET
        ic.ring(32, 32, r, r - 1.15, col, metal=False, alpha=200 - i * 25)
    if void:
        ic.disc(32, 32, 3.2, INK, metal=False)
        ic.ring(34, 30, 14, 12.2, C_VIOLET, metal=False, alpha=160)


def draw_jammer(ic, arcs, color, quantum=False):
    ic.roundrect((8, 26, 26, 46), 3, STEEL)
    ic.disc(26, 36, 4.2, color, metal=False)
    for i in range(arcs):
        r = 7 + i * 4.2
        arc_stroke(ic, 26, 36, r, -55, 55, color, 1.15, steps=8)
        if quantum:
            x, y = polar(26, 36, r, 0)
            ic.poly([polar(x, y, 2.1, 30 + 60 * k) for k in range(6)], color, metal=False)


def draw_capacitor(ic, tall, color, waves=0):
    top = 30 - tall
    ic.roundrect((22, top, 42, 52), 6, STEEL)
    ic.roundrect((26, top + 4, 38, 48), 4, color)
    for i in range(4):
        y = top + 8 + i * (36 / 4)
        ic.line((24, y), (40, y - 4), lighten(color, 0.4), 0.9, metal=False)
    ic.disc(32, (top + 52) / 2, 2.2, C_WHITE, metal=False)
    for i in range(waves):
        arc_stroke(ic, 32, 32, 16 + i * 4, -40, 40, color, 1.0, steps=7)
        arc_stroke(ic, 32, 32, 16 + i * 4, 140, 220, color, 1.0, steps=7)


def draw_electrical(ic, item):
    cid = item["id"]
    if cid == "stealth-cloak":
        draw_cloak_device(ic, 1, STEEL, (120, 140, 170))
    elif cid == "super-stealth-cloak":
        draw_cloak_device(ic, 2, (80, 90, 120), (90, 110, 160))
    elif cid == "ultra-stealth-cloak":
        draw_cloak_device(ic, 3, (60, 50, 90), C_VIOLET)
    elif cid == "void-cloak":
        draw_cloak_device(ic, 3, (30, 28, 48), C_VIOLET, void=True)
    elif cid == "transport-cloaking":
        crate(ic, 30, 36, 12, 10, 6, TAN)
        ic.ring(32, 34, 20, 17.5, (140, 160, 190), metal=False, alpha=180)
    elif cid == "jammer-10":
        draw_jammer(ic, 1, (140, 180, 140))
    elif cid == "jammer-20":
        draw_jammer(ic, 2, (90, 190, 140))
    elif cid == "jammer-30":
        draw_jammer(ic, 3, C_CYAN)
    elif cid == "jammer-50":
        draw_jammer(ic, 5, C_BLUE)
    elif cid == "quantum-jammer-70":
        draw_jammer(ic, 6, C_MAGENTA, quantum=True)
    elif cid == "battle-computer":
        draw_chip(ic, STEEL, 1)
    elif cid == "battle-super-computer":
        draw_chip(ic, BLUE_M, 3)
    elif cid == "battle-nexus":
        draw_chip(ic, (150, 130, 70), 4, hex_chip=True)
    elif cid == "battle-oracle":
        draw_chip(ic, (120, 100, 160), 5, oracle=True)
    elif cid == "energy-capacitor":
        draw_capacitor(ic, 10, C_BLUE)
    elif cid == "flux-capacitor":
        draw_capacitor(ic, 16, C_CYAN)
    elif cid == "resonance-capacitor":
        draw_capacitor(ic, 14, C_VIOLET, waves=2)
    elif cid == "energy-dampener":
        ic.poly([(18, 16), (46, 16), (38, 36), (26, 36)], STEEL)
        for i in range(4):
            y = 20 + i * 8
            w = 10 - i
            ic.poly([(32, y + 5), (32 - w, y), (32 - w + 2, y), (32, y + 3), (32 + w - 2, y), (32 + w, y)], C_ORANGE, metal=False)
    elif cid == "tachyon-detector":
        ic.ellipse((22, 48, 42, 56), STEEL_DK)
        ic.line((32, 48), (32, 34), STEEL, 2.2)
        dish(ic, 32, 30, 12, (160, 140, 200))
        ic.glow_disc(32, 14, 3, C_PINK, blur=1.2, alpha=150)
        ic.disc(32, 14, 1.4, C_WHITE, metal=False)
        arc_stroke(ic, 32, 30, 16, -30, 30, C_PINK, 0.8, steps=6)
    elif cid == "anti-matter-generator":
        ic.ring(32, 32, 16, 8, (120, 80, 160))
        ic.disc(32, 32, 4, C_MAGENTA, metal=False)
        for y in (50, 56):
            ic.disc(30 + (y % 3), y, 1.6, C_CYAN, metal=False)
        ic.glow_disc(32, 32, 6, C_MAGENTA, blur=1.5, alpha=100)
    elif cid == "zero-point-generator":
        ic.ring(32, 32, 18, 15, GOLD)
        ic.ring(32, 32, 12, 10.5, C_CYAN, metal=False)
        for deg in (20, 90, 160, 230, 300):
            x, y = polar(32, 32, 6, deg)
            ic.disc(x, y, 1.2, C_WHITE, metal=False)
        ic.glow_disc(32, 32, 5, C_AMBER, blur=1.4, alpha=90)
    elif cid == "multi-function-pod":
        ic.roundrect((14, 16, 50, 50), 8, STEEL)
        ic.line((26, 20), (26, 46), STEEL_DK, 1.2, metal=False)
        ic.line((38, 20), (38, 46), STEEL_DK, 1.2, metal=False)
        glyph_cloak(ic, 20, 33, 4, C_VIOLET)
        glyph_jam(ic, 32, 33, 3.5, C_CYAN)
        glyph_bolt(ic, 44, 33, 4, C_ORANGE)
    elif cid == "phantom-suite":
        frame(ic, (7, 7, 57, 57), 6, 3.2, (90, 80, 130))
        glyph_cloak(ic, 22, 24, 6, C_VIOLET)
        glyph_jam(ic, 42, 24, 5, C_CYAN)
        dish(ic, 32, 44, 7, TEAL)
    elif cid == "command-nexus":
        frame(ic, (7, 7, 57, 57), 5, 3.2, GOLD)
        glyph_cross(ic, 22, 24, 6, C_CYAN)
        glyph_bolt(ic, 42, 24, 6, C_AMBER)
        glyph_jam(ic, 32, 44, 6, C_BLUE)
    elif cid == "apex-suite":
        frame(ic, (5, 5, 59, 59), 7, 3.4, GOLD)
        ic.ring(32, 32, 8, 6.4, C_WHITE, metal=False)
        glyph_cloak(ic, 18, 20, 5, C_VIOLET)
        glyph_jam(ic, 46, 20, 4.5, C_CYAN)
        glyph_cross(ic, 18, 44, 5, C_AMBER)
        glyph_bolt(ic, 46, 44, 5, C_ORANGE)
    else:
        raise KeyError(cid)


# --- mechanical -------------------------------------------------------------

def crate(ic, cx, cy, w, h, d, color):
    ic.poly([(cx - w, cy - h + d), (cx + w, cy - h + d), (cx + w, cy + h), (cx - w, cy + h)], color)
    ic.poly([(cx - w, cy - h + d), (cx - w + d, cy - h), (cx + w + d, cy - h), (cx + w, cy - h + d)], lighten(color, 0.2))
    ic.poly([(cx + w, cy - h + d), (cx + w + d, cy - h), (cx + w + d, cy + h - d), (cx + w, cy + h)], darken(color, 0.22))
    ic.line((cx - w + 2, cy - h + d + 2), (cx + w - 2, cy - h + d + 2), darken(color, 0.3), 0.7, metal=False)


def draw_mechanical(ic, item):
    cid = item["id"]
    if cid == "cargo-pod":
        crate(ic, 30, 34, 12, 10, 6, TAN)
    elif cid == "super-cargo-pod":
        crate(ic, 30, 34, 16, 13, 7, (150, 120, 78))
        ic.capsule((18, 30), (42, 30), 0.8, GOLD, metal=False)
    elif cid == "titan-cargo-pod":
        crate(ic, 29, 36, 18, 16, 8, (120, 100, 70))
        ic.roundrect((16, 28, 44, 46), 1, darken(TAN, 0.25))
        for y in (32, 40):
            ic.capsule((18, y), (42, y), 0.7, GOLD, metal=False)
    elif cid == "multi-cargo-pod":
        crate(ic, 30, 36, 14, 12, 6, (140, 130, 110))
        badge(ic, 50, 16, glyph_cloak, C_VIOLET)
    elif cid == "fuel-tank":
        ic.capsule((14, 32), (50, 32), 10, STEEL)
        ic.capsule((20, 32), (44, 32), 6, C_CYAN, metal=False, alpha=180)
        ic.disc(18, 28, 1.2, C_WHITE, metal=False)
    elif cid == "super-fuel-tank":
        ic.capsule((10, 32), (54, 32), 12, BLUE_M)
        ic.capsule((16, 32), (48, 32), 7, C_CYAN, metal=False, alpha=170)
        for x in (20, 32, 44):
            ic.line((x, 22), (x, 42), darken(BLUE_M, 0.3), 1.0, metal=False)
    elif cid == "colonization-module":
        ic.ellipse((14, 40, 50, 54), STEEL_DK)
        ic.disc(32, 30, 14, (220, 228, 230))
        ic.specular(26, 24, 4, alpha=130)
        ic.roundrect((29, 36, 35, 46), 1, (80, 140, 90))
        ic.disc(32, 18, 2, C_GREEN, metal=False)
    elif cid == "orbital-construction-module":
        ic.roundrect((10, 44, 54, 54), 2, STEEL_DK)
        ic.line((16, 48), (16, 16), STEEL, 2.4)
        ic.line((16, 18), (48, 18), GOLD, 2.2)
        ic.line((40, 18), (40, 28), STEEL, 1.4)
        ic.poly([(36, 28), (44, 28), (40, 34)], C_ORANGE, metal=False)
        ic.roundrect((24, 40, 46, 48), 1, (120, 130, 140))
    elif cid == "jump-gate":
        ic.ring(30, 32, 16, 11, C_CYAN)
        ic.glow_disc(30, 32, 8, C_CYAN, blur=2, alpha=80)
        ic.poly([(28, 26), (40, 32), (28, 38), (31, 32)], C_WHITE, metal=False)
    elif cid == "maneuvering-jet":
        ic.poly([(16, 26), (34, 26), (40, 32), (34, 38), (16, 38)], STEEL)
        _plume(ic, 46, 32, 32, C_ORANGE, 2.0)
        ic.capsule((40, 32), (54, 32), 2.2, C_ORANGE, metal=False)
        ic.capsule((42, 32), (50, 32), 0.8, C_WHITE, metal=False)
    elif cid == "overthruster":
        ic.poly([(12, 24), (32, 24), (40, 32), (32, 40), (12, 40)], RED_M)
        ic.capsule((18, 28), (30, 28), 0.9, C_AMBER, metal=False)
        ic.capsule((18, 36), (30, 36), 0.9, C_AMBER, metal=False)
        ic.glow_capsule((40, 32), (58, 32), 4, C_ORANGE, blur=1.8, alpha=140)
        ic.capsule((40, 32), (56, 32), 2.4, C_AMBER, metal=False)
    elif cid == "slipstream-thruster":
        ic.poly([(14, 26), (32, 26), (38, 32), (32, 38), (14, 38)], TEAL)
        for r in (8, 12, 16):
            arc_stroke(ic, 36, 32, r, -40, 40, C_CYAN, 0.9, steps=6)
        ic.capsule((38, 32), (56, 32), 1.3, C_WHITE, metal=False)
    elif cid == "beam-deflector":
        _beam(ic, (8, 46), (30, 28), C_RED, 1.2)
        ic.poly([(28, 14), (48, 22), (42, 36), (22, 28)], (180, 196, 210))
        ic.line((30, 18), (44, 26), C_WHITE, 0.8, metal=False)
        _beam(ic, (40, 24), (56, 14), C_RED, 1.0)
    elif cid == "regenerative-pod":
        ic.roundrect((16, 18, 48, 50), 10, (90, 140, 110))
        ic.roundrect((24, 26, 40, 42), 4, (220, 235, 220))
        ic.line((32, 29), (32, 39), C_GREEN, 2.2, metal=False)
        ic.line((27, 34), (37, 34), C_GREEN, 2.2, metal=False)
        arc_stroke(ic, 32, 34, 16, 200, 340, C_LIME, 1.2, steps=8)
    else:
        raise KeyError(cid)


# --- mine robots / layers ---------------------------------------------------

def draw_robot(ic, scale, drills, color, organic=False):
    s = scale
    cx, cy = 32, 36
    if not organic:
        ic.roundrect((cx - 10 * s, cy + 4 * s, cx - 2 * s, cy + 10 * s), 1.5, STEEL_DK)
        ic.roundrect((cx + 2 * s, cy + 4 * s, cx + 10 * s, cy + 10 * s), 1.5, STEEL_DK)
    body_col = color
    if organic:
        ic.ellipse((cx - 12 * s, cy - 10 * s, cx + 12 * s, cy + 12 * s), color)
    else:
        ic.roundrect((cx - 11 * s, cy - 8 * s, cx + 11 * s, cy + 8 * s), 3, color)
    ic.disc(cx, cy - 1 * s, 2.2 * s, C_CYAN, metal=False)
    for i in range(drills):
        x = cx + (i - (drills - 1) / 2) * 7 * s
        ic.poly([(x - 2 * s, cy - 8 * s), (x + 2 * s, cy - 8 * s), (x, cy - 18 * s)], BRONZE)
    if organic:
        arc_stroke(ic, cx, cy, 14 * s, 30, 150, C_VIOLET, 1.2, steps=8)


def draw_mine_robot(ic, item):
    cid = item["id"]
    if cid == "hive-miner":
        spots = [(20, 24), (40, 22), (16, 40), (32, 36), (46, 42)]
        for i, (x, y) in enumerate(spots):
            ic.roundrect((x - 5, y - 4, x + 5, y + 4), 2, GREEN_M if i % 2 == 0 else (70, 130, 90))
            ic.poly([(x - 1.4, y - 4), (x + 1.4, y - 4), (x, y - 9)], BRONZE)
            ic.disc(x, y, 1.1, C_LIME, metal=False)
        return
    if cid == "orbital-adjuster":
        draw_robot(ic, 0.85, 0, TEAL)
        planet(ic, 32, 16, 6, (100, 150, 120))
        arc_stroke(ic, 32, 16, 9, -20, 80, C_AMBER, 1.0, steps=6)
        arc_stroke(ic, 32, 16, 9, 160, 250, C_CYAN, 1.0, steps=6)
        return
    table = {
        "robo-midget-miner": (0.55, 1, (160, 150, 120)),
        "robo-mini-miner": (0.7, 1, (170, 150, 90)),
        "robo-miner": (0.9, 1, (180, 150, 70)),
        "robo-maxi-miner": (1.15, 1, (190, 140, 50)),
        "robo-super-miner": (1.05, 2, (200, 130, 50)),
        "robo-ultra-miner": (1.2, 3, (160, 120, 60)),
        "alien-miner": (1.0, 1, (110, 70, 140)),
    }
    scale, drills, color = table[cid]
    draw_robot(ic, scale, drills, color, organic=(cid == "alien-miner"))


def draw_mine(ic, x, y, kind, scale=1.0):
    r = 3.2 * scale
    if kind == "Standard":
        ic.disc(x, y, r, (70, 74, 82))
        ic.disc(x, y, r * 0.35, C_AMBER, metal=False)
    elif kind == "Heavy":
        ic.disc(x, y, r * 1.15, (50, 52, 60))
        for deg in range(0, 360, 45):
            x2, y2 = polar(x, y, r * 1.5, deg)
            ic.line((x, y), (x2, y2), (140, 144, 150), 0.9)
        ic.disc(x, y, r * 0.3, C_RED, metal=False)
    else:
        # speed bump: three-legged caltrop
        for deg in (90, 210, 330):
            x2, y2 = polar(x, y, r * 1.6, deg)
            ic.line((x, y), (x2, y2), GOLD, 1.3)
        ic.disc(x, y, 1.3, C_AMBER, metal=False)


def draw_mine_layer(ic, item):
    kind = item["stats"]["minefieldType"]
    rate = item["stats"]["mineLayingRate"]
    count = 2 if rate < 45 else 3 if rate < 100 else 4 if rate < 180 else 5
    housing = {"Standard": STEEL, "Heavy": (80, 84, 96), "SpeedBump": (150, 130, 70)}[kind]
    ic.roundrect((14, 8, 50, 30), 3, housing)
    ic.poly([(24, 30), (40, 30), (36, 38), (28, 38)], darken(housing, 0.15))
    ic.roundrect((20, 12, 44, 22), 1, darken(housing, 0.25))
    xs = [32 + (i - (count - 1) / 2) * 8 for i in range(count)]
    for i, x in enumerate(xs):
        draw_mine(ic, x, 46 + (i % 2) * 4, kind, 0.85 + rate / 400)


# --- orbital ----------------------------------------------------------------

def draw_mass_driver(ic, speed):
    if speed <= 7:
        housing = STEEL
        packet = C_ORANGE
    elif speed <= 9:
        housing = GOLD
        packet = C_AMBER
    else:
        housing = (190, 200, 220)
        packet = C_WHITE if speed >= 13 else C_CYAN
    coils = speed - 3
    # rail lower-left to upper-right
    ic.capsule((12, 50), (52, 14), 2.3, housing)
    ic.capsule((14, 48), (50, 16), 0.7, darken(housing, 0.35), metal=False)
    for i in range(min(coils, 8)):
        t = (i + 1) / (min(coils, 8) + 1)
        x = 14 + t * 30
        y = 48 - t * 28
        ic.ring(x, y, 3.4, 2.3, COPPER if speed < 10 else C_CYAN, metal=False)
    ic.glow_disc(50, 14, 3.5, packet, blur=1.3, alpha=150)
    ic.disc(50, 14, 2.0, C_WHITE, metal=False)
    # One extra muzzle mark per warp above 10, so 11 and 12 are not the same tile.
    if speed >= 11:
        for i in range(speed - 10):
            ic.disc(18 + i * 5, 56, 1.15, packet, metal=False)
    if speed >= 14:
        ic.glow_disc(44, 20, 2.2, packet, blur=1.0, alpha=100)
    elif speed == 13:
        ic.ring(50, 14, 5.4, 4.2, packet, metal=False)


def draw_stargate(ic, mass, rng):
    # mass/range of -1 means unlimited
    unlimited_mass = mass < 0
    unlimited_range = rng < 0
    glow = C_CYAN if not (unlimited_mass and unlimited_range) else C_WHITE
    ic.glow_disc(32, 32, 16 if unlimited_range else 12, glow, blur=2.4, alpha=90)
    ic.ring(32, 32, 20, 15.5, STEEL if not unlimited_mass else GOLD)
    ic.ring(32, 32, 15.2, 13.6, glow, metal=False)
    if not unlimited_mass:
        # posts that narrow the aperture. 100 is tight, 300 is wide.
        gap = {100: 6.5, 150: 9, 300: 13}.get(mass, 10)
        ic.roundrect((32 - 15, 32 - 18, 32 - gap, 32 + 18), 1, STEEL_DK)
        ic.roundrect((32 + gap, 32 - 18, 32 + 15, 32 + 18), 1, STEEL_DK)
    if unlimited_range:
        ic.ring(32, 32, 24, 22.4, glow, metal=False)
        star(ic, 32, 32, 4, C_AMBER)
    else:
        ticks = {250: 3, 300: 4, 500: 5, 600: 6, 800: 8}.get(rng, 4)
        for i in range(ticks):
            deg = -70 + i * (140 / max(1, ticks - 1))
            x, y = polar(32, 32, 23, deg)
            ic.disc(x, y, 1.15, C_AMBER, metal=False)


def draw_orbital(ic, item):
    cid = item["id"]
    if cid == "interdictor-array":
        ic.ring(32, 32, 18, 13, (150, 80, 80))
        ic.line((16, 46), (48, 18), C_RED, 2.4, metal=False)
        arc_stroke(ic, 32, 32, 22, -40, 40, C_RED, 1.2, steps=6)
        arc_stroke(ic, 32, 32, 22, 140, 220, C_RED, 1.2, steps=6)
        return
    stats = item["stats"]
    if "packetSpeed" in stats:
        draw_mass_driver(ic, stats["packetSpeed"])
        return
    draw_stargate(ic, stats.get("safeHullMass", -1), stats.get("safeRange", -1))


# --- planetary --------------------------------------------------------------

def draw_planet_scanner(ic, item):
    cid = item["id"]
    rng = item["stats"].get("scanRange", 50)
    pen = item["stats"].get("scanRangePen", 0) or 0
    planet(ic, 32, 46, 12, (70, 110, 150))
    if cid == "oracle-eye-1000x":
        ic.ring(32, 24, 16, 13, GOLD)
        glyph_eye(ic, 32, 24, 7, C_AMBER)
        ic.glow_capsule((32, 32), (32, 40), 1.6, C_AMBER, blur=1.2, alpha=100)
        return
    if cid.startswith("viewer"):
        # binocular; the longer-range viewer is the larger pair
        scale = 0.72 if rng < 70 else 1.15
        ic.disc(24, 26, 6 * scale, STEEL)
        ic.disc(40, 26, 6 * scale, STEEL)
        ic.disc(24, 26, 3 * scale, C_CYAN, metal=False)
        ic.disc(40, 26, 3 * scale, C_CYAN, metal=False)
        ic.capsule((28, 26), (36, 26), 1.3 * scale, STEEL_DK)
        if rng >= 70:
            arc_stroke(ic, 32, 26, 16, -55, 55, C_CYAN, 1.0, steps=7)
        return
    dish_r = 6 + min(10, rng / 80)
    color = TEAL if pen else STEEL
    ic.line((32, 40), (32, 28), STEEL, 2)
    dish(ic, 32, 24, dish_r, color)
    if pen:
        ic.glow_capsule((32, 28), (32, 40), 1.3, C_CYAN, blur=1.0, alpha=110)
        ic.disc(32, 40, 1.4, C_WHITE, metal=False)
    if cid.startswith("snooper"):
        arc_stroke(ic, 32, 22, dish_r + 3, -40, 40, C_GREEN, 0.8, steps=6)


def draw_planet_defense(ic, item):
    cid = item["id"]
    if cid == "sdi":
        ic.roundrect((22, 28, 42, 40), 3, STEEL)
        ic.poly([(22, 30), (10, 22), (12, 34)], BLUE_M)
        ic.poly([(42, 30), (54, 22), (52, 34)], BLUE_M)
        _beam(ic, (32, 28), (32, 10), C_RED, 1.1)
        ic.disc(32, 36, 1.4, C_CYAN, metal=False)
    elif cid == "missile-battery":
        planet(ic, 32, 48, 10, (90, 100, 80))
        ic.roundrect((16, 30, 48, 44), 2, STEEL_DK)
        for i in range(4):
            x = 20 + i * 7
            ic.poly([(x - 2, 32), (x + 2, 32), (x, 20)], STEEL)
            ic.disc(x, 22, 1.1, C_ORANGE, metal=False)
    elif cid == "laser-battery":
        planet(ic, 32, 50, 10, (80, 90, 110))
        ic.roundrect((24, 34, 40, 46), 2, STEEL)
        ic.roundrect((20, 24, 28, 36), 1, STEEL_DK)
        ic.roundrect((36, 24, 44, 36), 1, STEEL_DK)
        _beam(ic, (24, 24), (16, 8), C_RED, 1.0)
        _beam(ic, (40, 24), (48, 8), C_RED, 1.0)
    elif cid == "planetary-shield":
        planet(ic, 32, 40, 12, (80, 110, 140))
        ic.glow_disc(32, 36, 18, C_BLUE, blur=2, alpha=70)
        arc_stroke(ic, 32, 40, 18, 200, 340, C_CYAN, 2.0, steps=12)
    elif cid == "neutron-shield":
        planet(ic, 32, 40, 12, (140, 160, 180))
        ic.glow_disc(32, 34, 20, C_WHITE, blur=2.2, alpha=90)
        arc_stroke(ic, 32, 40, 20, 190, 350, C_WHITE, 2.4, steps=14)
        arc_stroke(ic, 32, 40, 16, 200, 340, C_CYAN, 1.2, steps=10)
    elif cid == "aegis-dome":
        planet(ic, 32, 42, 11, (100, 120, 90))
        ic.glow_disc(32, 34, 20, GOLD, blur=2.2, alpha=80)
        arc_stroke(ic, 32, 42, 20, 200, 340, GOLD, 2.2, steps=12)
        for deg in (230, 270, 310):
            x1, y1 = polar(32, 42, 8, deg)
            x2, y2 = polar(32, 42, 20, deg)
            ic.line((x1, y1), (x2, y2), C_AMBER, 0.8, metal=False)
    elif cid == "planetary-lance":
        planet(ic, 32, 48, 12, (90, 100, 120))
        ic.roundrect((26, 36, 38, 46), 2, STEEL)
        _beam(ic, (32, 36), (32, 6), C_AMBER, 2.2)
        ic.disc(32, 36, 2.4, C_WHITE, metal=False)
    else:
        raise KeyError(cid)


def draw_genesis(ic, item):
    # left barren, right living, shared ring
    left = ic.mask_ellipse((14, 16, 50, 52))
    clip = ic.mask_poly([(8, 8), (32, 8), (32, 58), (8, 58)])
    ic.paint_mask(ImageChops.multiply(left, clip), (120, 90, 60))
    clip_r = ic.mask_poly([(32, 8), (58, 8), (58, 58), (32, 58)])
    ic.paint_mask(ImageChops.multiply(left, clip_r), (60, 140, 80))
    ic.ring(32, 34, 19, 16.6, C_AMBER)
    ic.disc(42, 30, 2, C_LIME, metal=False)
    ic.line((40, 34), (42, 28), (30, 90, 40), 1.0, metal=False)
    ic.line((24, 28), (28, 40), (80, 60, 40), 0.8, metal=False)


def draw_terraform(ic, item):
    cid = item["id"]
    ability = item["stats"]["ability"]
    if cid.startswith("gravity"):
        hab = "Grav"
    elif cid.startswith("radiation"):
        hab = "Rad"
    elif cid.startswith("temp"):
        hab = "Temp"
    else:
        hab = "All"
    colors = {"Grav": (130, 130, 170), "Temp": (190, 110, 70), "Rad": (150, 180, 80), "All": (80, 140, 180)}
    planet(ic, 32, 34, 11, colors[hab])
    if hab == "Grav":
        ic.poly([(32, 14), (28, 20), (31, 20), (31, 26), (33, 26), (33, 20), (36, 20)], C_WHITE, metal=False)
        ic.poly([(32, 54), (28, 48), (31, 48), (31, 42), (33, 42), (33, 48), (36, 48)], C_WHITE, metal=False)
    elif hab == "Temp":
        ic.poly([(27, 30), (32, 16), (34, 26), (38, 22), (33, 34)], C_ORANGE, metal=False)
        ic.poly([(32, 40), (36, 48), (28, 48)], C_CYAN, metal=False)
    elif hab == "Rad":
        for deg in (0, 120, 240):
            x, y = polar(32, 34, 16, deg)
            ic.disc(x, y, 1.6, C_LIME, metal=False)
            ic.line((32, 34), (x, y), C_LIME, 0.7, metal=False)
    else:
        ic.disc(24, 30, 1.8, (160, 160, 210), metal=False)
        ic.disc(40, 30, 1.8, C_ORANGE, metal=False)
        ic.disc(32, 42, 1.8, C_LIME, metal=False)
    # arc length encodes ability so nearby tiers (5 vs 7, 30 vs 40) differ
    sweep = 30 + ability * 7.2
    arc_stroke(ic, 32, 34, 18, 180 - sweep / 2, 180 + sweep / 2, C_WHITE, 1.3, steps=max(6, ability // 2))
    if ability >= 30:
        arc_stroke(ic, 32, 34, 21, 200, 200 + ability * 4, GOLD, 1.2, steps=10)
    # countable pips: one per 5 points, plus a stub when not divisible
    pips = ability // 5
    stub = ability % 5
    for i in range(pips):
        ic.disc(14 + i * 4.2, 58, 1.15, C_AMBER, metal=False)
    if stub:
        ic.roundrect((14 + pips * 4.2, 57, 14 + pips * 4.2 + stub * 0.7, 59.2), 0.4, C_AMBER, metal=False)


def draw_component(ic: Icon, item: dict):
    cat = item["category"]
    dispatch = {
        "Engine": draw_engine,
        "BeamWeapon": draw_beam,
        "Torpedo": draw_torpedo,
        "Bomb": draw_bomb,
        "Shield": draw_shield,
        "Armor": draw_armor,
        "Scanner": draw_scanner,
        "Electrical": draw_electrical,
        "Mechanical": draw_mechanical,
        "MineRobot": draw_mine_robot,
        "MineLayer": draw_mine_layer,
        "Orbital": draw_orbital,
        "PlanetaryScanner": draw_planet_scanner,
        "PlanetaryDefense": draw_planet_defense,
        "Planetary": draw_genesis,
        "Terraforming": draw_terraform,
    }
    dispatch[cat](ic, item)
