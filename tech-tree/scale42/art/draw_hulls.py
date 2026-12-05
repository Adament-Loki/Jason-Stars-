"""Original top-down hull tiles. Drawn for this project, not traced from Stars! art.

Nose points up. Smaller roles use less of the tile; capitals and the largest
stations fill it. Role is carried by the silhouette (dart, box, claw, wing,
ring), not by a copied sprite.
"""

from __future__ import annotations

from iconkit import Icon, arc_points, darken, lighten, polar

STEEL = (168, 178, 194)
STEEL_DK = (88, 98, 114)
BLUE_H = (120, 142, 170)
GOLD = (214, 176, 88)
TAN = (168, 138, 90)
CARGO = (146, 118, 74)
IND = (186, 148, 62)
CYAN = (80, 210, 245)
ORANGE = (255, 146, 48)
AMBER = (255, 196, 90)
RED = (196, 78, 68)
WHITE = (236, 242, 248)
INK = (12, 14, 20)
GREEN = (96, 168, 112)


def U(s, x, y, ox=0.0, oy=0.0):
    return (32 + (x + ox) * s, 33 + (y + oy) * s)


def poly(ic, s, pts, color, **kw):
    ic.poly([U(s, x, y) for x, y in pts], color, **kw)


def disc(ic, s, x, y, r, color, **kw):
    cx, cy = U(s, x, y)
    ic.disc(cx, cy, r * s, color, **kw)


def rect(ic, s, x0, y0, x1, y1, radius, color, **kw):
    a, b = U(s, x0, y0)
    c, d = U(s, x1, y1)
    ic.roundrect((min(a, c), min(b, d), max(a, c), max(b, d)), radius, color, **kw)


def flame(ic, s, x, y, r=0.12, color=ORANGE):
    cx, cy = U(s, x, y)
    ic.glow_disc(cx, cy, r * s * 1.7, color, blur=1.15, alpha=145)
    ic.disc(cx, cy, r * s * 0.55, lighten(color, 0.62), metal=False)


def cockpit(ic, s, x, y, r=0.1):
    disc(ic, s, x, y, r, CYAN, metal=False)
    cx, cy = U(s, x - r * 0.25, y - r * 0.3)
    ic.disc(cx, cy, r * s * 0.35, WHITE, metal=False, alpha=180)


def turret(ic, s, x, y, r, color):
    disc(ic, s, x, y, r, darken(color, 0.28))
    a = U(s, x, y - r * 0.1)
    b = U(s, x, y - r * 1.8)
    ic.capsule(a, b, r * s * 0.28, darken(color, 0.4))


def ship_outline(beam, nose, tail, wing, wing_y):
    right = [
        (nose, -0.95),
        (beam * 0.45 + wing * 0.15, wing_y - 0.12),
        (beam + wing, wing_y),
        (beam * 0.72, wing_y + 0.16),
        (beam * 0.58, 0.42),
        (tail, 0.9),
    ]
    left = [(-x, y) for x, y in reversed(right)]
    return [(0, -1.05)] + right + [(0, 0.78)] + left


def warship(ic, s, color, *, beam, nose=0.08, tail=0.2, wing=0.12, wing_y=-0.02,
            engines=1, turrets=0, stripe=None, groove=False, shoulders=0, lights=None):
    xs = {
        1: [0],
        2: [-0.22, 0.22],
        3: [-0.34, 0, 0.34],
        4: [-0.46, -0.16, 0.16, 0.46],
        6: [-0.55, -0.33, -0.12, 0.12, 0.33, 0.55],
    }[engines]
    for x in xs:
        flame(ic, s, x, 1.0, 0.09 if engines >= 4 else 0.12)
    if shoulders:
        poly(ic, s, [(-beam - shoulders, -0.05), (-beam + 0.05, -0.2), (-beam + 0.05, 0.25),
                     (-beam - shoulders, 0.15)], darken(color, 0.15))
        poly(ic, s, [(beam + shoulders, -0.05), (beam - 0.05, -0.2), (beam - 0.05, 0.25),
                     (beam + shoulders, 0.15)], darken(color, 0.15))
    poly(ic, s, ship_outline(beam, nose, tail, wing, wing_y), color)
    cockpit(ic, s, 0, -0.45, 0.09)
    if stripe:
        a = U(s, 0, -0.7)
        b = U(s, 0, 0.55)
        ic.capsule(a, b, max(0.6, 0.035 * s), stripe, metal=False)
    if groove:
        a = U(s, 0, -0.85)
        b = U(s, 0, 0.7)
        ic.capsule(a, b, max(0.8, 0.04 * s), INK, metal=False, alpha=180)
    for i in range(turrets):
        if turrets == 1:
            spots = [(0, 0.05)]
        elif turrets == 2:
            spots = [(-0.16, -0.05), (0.16, 0.15)]
        elif turrets == 3:
            spots = [(0, -0.15), (-0.2, 0.2), (0.2, 0.2)]
        else:
            spots = [(-0.22, -0.1), (0.22, -0.1), (-0.16, 0.28), (0.16, 0.28)]
        x, y = spots[i]
        turret(ic, s, x, y, 0.09, color)
    if lights:
        for x, y in lights:
            disc(ic, s, x, y, 0.045, lights if isinstance(lights, tuple) else RED, metal=False)


def freighter(ic, s, bays, engines, wide, color=CARGO):
    xs = {1: [0], 2: [-0.22, 0.22], 3: [-0.32, 0, 0.32], 4: [-0.4, -0.14, 0.14, 0.4]}[engines]
    for x in xs:
        flame(ic, s, x * wide, 0.98, 0.1, CYAN)
    x0, x1 = -0.42 * wide, 0.42 * wide
    rect(ic, s, x0, -0.9, x1, 0.78, max(2, 0.08 * s), color)
    # bridge
    rect(ic, s, x0 * 0.55, -0.9, x1 * 0.55, -0.62, max(1.5, 0.05 * s), lighten(color, 0.12))
    cockpit(ic, s, 0, -0.76, 0.07)
    y0, y1 = -0.5, 0.62
    bh = (y1 - y0) / bays
    for i in range(bays):
        ya = y0 + i * bh + 0.04
        yb = ya + bh - 0.08
        rect(ic, s, x0 * 0.72, ya, x1 * 0.72, yb, max(1, 0.03 * s), darken(color, 0.22))


def tanker(ic, s, pairs, color=STEEL):
    engines = 1 if pairs == 1 else 2
    for x in ([-0.0] if engines == 1 else [-0.16, 0.16]):
        flame(ic, s, x, 1.02, 0.1, CYAN)
    poly(ic, s, ship_outline(0.16, 0.06, 0.14, 0.02, 0.1), color)
    # side tanks
    for i in range(pairs):
        y = -0.35 + i * 0.55
        for sgn in (-1, 1):
            a = U(s, sgn * 0.34, y - 0.18)
            b = U(s, sgn * 0.34, y + 0.18)
            ic.capsule(a, b, 0.12 * s, (70, 150, 170))
            ic.capsule(a, b, 0.05 * s, CYAN, metal=False, alpha=160)
    cockpit(ic, s, 0, -0.55, 0.07)


def miner(ic, s, drills, hoppers, color=IND):
    engines = 1 if s < 18 else 2 if s < 24 else 3
    xs = {1: [0], 2: [-0.2, 0.2], 3: [-0.3, 0, 0.3]}[engines]
    for x in xs:
        flame(ic, s, x, 0.95, 0.1, ORANGE)
    poly(ic, s, ship_outline(0.34, 0.12, 0.26, 0.02, 0.2), color)
    for i in range(drills):
        x = (i - (drills - 1) / 2) * 0.22
        poly(ic, s, [(x - 0.08, -0.85), (x + 0.08, -0.85), (x, -1.25)], darken(color, 0.25))
    for i in range(hoppers):
        y = -0.15 + i * 0.32
        rect(ic, s, -0.5, y, -0.32, y + 0.22, 1.2, darken(color, 0.2))
        rect(ic, s, 0.32, y, 0.5, y + 0.22, 1.2, darken(color, 0.2))
    cockpit(ic, s, 0, -0.35, 0.07)


def bomber_wing(ic, s, span, y, sweep, color):
    poly(ic, s, [
        (-0.12, y - 0.08), (span, y + sweep), (span * 0.92, y + sweep + 0.14),
        (0.1, y + 0.12),
    ], color)
    poly(ic, s, [
        (0.12, y - 0.08), (-span, y + sweep), (-span * 0.92, y + sweep + 0.14),
        (-0.1, y + 0.12),
    ], color)


def draw_hull(ic: Icon, item: dict):
    cid = item["id"]
    if cid == "scout":
        warship(ic, 16, (196, 204, 214), beam=0.26, nose=0.07, tail=0.16, wing=0.16, engines=1)
    elif cid == "frigate":
        warship(ic, 18, BLUE_H, beam=0.30, nose=0.1, tail=0.18, wing=0.2, engines=1, turrets=1)
    elif cid == "destroyer":
        warship(ic, 20, (132, 148, 172), beam=0.34, wing=0.16, engines=2, turrets=1)
    elif cid == "cruiser":
        warship(ic, 22, (110, 134, 168), beam=0.38, wing=0.2, engines=2, turrets=2, stripe=CYAN)
    elif cid == "warden":
        warship(ic, 23, (96, 104, 118), beam=0.42, nose=0.14, tail=0.32, wing=0.06,
                engines=2, turrets=2, shoulders=0.1, stripe=GOLD)
    elif cid == "battle-cruiser":
        warship(ic, 24, (100, 122, 158), beam=0.34, wing=0.26, engines=3, turrets=3, stripe=(180, 80, 70))
    elif cid == "battleship":
        warship(ic, 26, (78, 96, 124), beam=0.46, nose=0.12, tail=0.34, wing=0.16,
                engines=4, turrets=4, stripe=GOLD)
    elif cid == "dreadnought":
        warship(ic, 27, (70, 78, 96), beam=0.4, nose=0.06, tail=0.3, wing=0.18, wing_y=0.05,
                engines=4, turrets=3, groove=True)
    elif cid == "leviathan":
        warship(ic, 29, (58, 62, 78), beam=0.5, nose=0.16, tail=0.4, wing=0.2,
                engines=6, turrets=4, stripe=(180, 50, 50))
        for x, y in ((-0.32, -0.2), (0.32, -0.2), (-0.36, 0.35), (0.36, 0.35)):
            disc(ic, 29, x, y, 0.04, RED, metal=False)
    elif cid == "nubian":
        draw_nubian(ic)
    elif cid == "small-freighter":
        freighter(ic, 16, 2, 1, 0.9)
    elif cid == "medium-freighter":
        freighter(ic, 20, 3, 2, 1.0)
    elif cid == "large-freighter":
        freighter(ic, 23, 3, 2, 1.25)
    elif cid == "super-freighter":
        freighter(ic, 26, 4, 3, 1.05, (130, 108, 72))
    elif cid == "colossus-freighter":
        freighter(ic, 30, 5, 4, 1.4, (110, 92, 64))
    elif cid == "fuel-transport":
        tanker(ic, 16, 1)
    elif cid == "super-fuel-xport":
        tanker(ic, 24, 2, BLUE_H)
    elif cid == "midget-miner":
        miner(ic, 14, 1, 1)
    elif cid == "mini-miner":
        miner(ic, 17, 1, 1)
    elif cid == "miner":
        miner(ic, 21, 1, 2)
    elif cid == "maxi-miner":
        miner(ic, 24, 1, 2, (200, 140, 48))
    elif cid == "ultra-miner":
        miner(ic, 26, 2, 3, (170, 110, 48))
    elif cid == "mini-bomber":
        draw_mini_bomber(ic)
    elif cid == "b-17-bomber":
        draw_b17(ic)
    elif cid == "stealth-bomber":
        draw_stealth(ic)
    elif cid == "b-52-bomber":
        draw_b52(ic)
    elif cid == "mini-colony-ship":
        draw_colony(ic, 15, 1)
    elif cid == "colony-ship":
        draw_colony(ic, 20, 2)
    elif cid == "mini-mine-layer":
        draw_minelayer(ic, 16, 2)
    elif cid == "super-mine-layer":
        draw_minelayer(ic, 25, 4)
    elif cid == "privateer":
        draw_privateer(ic)
    elif cid == "mini-morph":
        draw_morph(ic, 18, False)
    elif cid == "meta-morph":
        draw_morph(ic, 23, True)
    elif cid == "rogue":
        draw_rogue(ic)
    elif cid == "galleon":
        draw_galleon(ic)
    elif cid == "orbital-fort":
        draw_fort(ic)
    elif cid == "space-dock":
        draw_dock(ic)
    elif cid == "space-station":
        draw_station(ic, 20, rings=1, modules=4)
    elif cid == "ultra-station":
        draw_station(ic, 24, rings=2, modules=8)
    elif cid == "death-star":
        draw_death_sphere(ic)
    elif cid == "citadel-station":
        draw_citadel(ic)
    else:
        raise KeyError(cid)


def draw_nubian(ic):
    s = 24
    for sgn in (-1, 1):
        flame(ic, s, sgn * 0.38, 0.95, 0.1, CYAN)
        poly(ic, s, [
            (sgn * 0.12, -1.0), (sgn * 0.28, -0.7), (sgn * 0.48, 0.2),
            (sgn * 0.42, 0.85), (sgn * 0.22, 0.85), (sgn * 0.18, -0.2),
        ], (214, 206, 180))
    # joining bow and mid spar
    rect(ic, s, -0.2, -0.85, 0.2, -0.55, 1.5, GOLD)
    rect(ic, s, -0.28, 0.05, 0.28, 0.22, 1.2, GOLD)
    cockpit(ic, s, 0, -0.7, 0.08)
    disc(ic, s, 0, -0.15, 0.1, CYAN, metal=False)


def draw_mini_bomber(ic):
    s = 16
    flame(ic, s, 0, 0.9, 0.12, ORANGE)
    poly(ic, s, [
        (0, -1.0), (0.7, 0.35), (0.35, 0.55), (0.2, 0.85),
        (0, 0.7),
        (-0.2, 0.85), (-0.35, 0.55), (-0.7, 0.35),
    ], (120, 70, 64))
    disc(ic, s, 0, 0.15, 0.16, (40, 44, 48))
    cockpit(ic, s, 0, -0.4, 0.08)


def draw_b17(ic):
    s = 22
    # fuselage
    poly(ic, s, ship_outline(0.14, 0.08, 0.12, 0.0, 0.0), (128, 132, 110))
    bomber_wing(ic, s, 0.95, -0.05, 0.05, (110, 116, 96))
    for x in (-0.72, -0.38, 0.38, 0.72):
        rect(ic, s, x - 0.08, -0.02, x + 0.08, 0.22, 1, STEEL_DK)
        flame(ic, s, x, 0.32, 0.07, ORANGE)
    # twin tail
    poly(ic, s, [(-0.28, 0.55), (-0.16, 0.55), (-0.2, 0.9), (-0.34, 0.9)], (100, 104, 88))
    poly(ic, s, [(0.28, 0.55), (0.16, 0.55), (0.2, 0.9), (0.34, 0.9)], (100, 104, 88))
    cockpit(ic, s, 0, -0.55, 0.07)
    disc(ic, s, 0, 0.15, 0.1, INK, metal=False)


def draw_stealth(ic):
    s = 21
    ic.glow_disc(32, 33, 16, (120, 80, 180), blur=2.2, alpha=50)
    poly(ic, s, [
        (0, -1.05), (0.55, -0.2), (0.95, 0.45), (0.35, 0.72),
        (0.15, 0.4), (0, 0.85),
        (-0.15, 0.4), (-0.35, 0.72), (-0.95, 0.45), (-0.55, -0.2),
    ], (32, 34, 44))
    a, b = U(s, -0.5, 0.2), U(s, 0.5, 0.2)
    ic.capsule(a, b, 0.6, (90, 70, 140), metal=False, alpha=160)
    cockpit(ic, s, 0, -0.35, 0.06)
    flame(ic, s, -0.18, 0.78, 0.06, (160, 120, 255))
    flame(ic, s, 0.18, 0.78, 0.06, (160, 120, 255))


def draw_b52(ic):
    s = 26
    poly(ic, s, ship_outline(0.12, 0.07, 0.1, 0.0, 0.1), (70, 74, 82))
    # swept wing: tips sit well aft of the root
    poly(ic, s, [(-0.1, -0.35), (-1.0, 0.35), (-0.85, 0.5), (-0.08, -0.12)], (60, 64, 74))
    poly(ic, s, [(0.1, -0.35), (1.0, 0.35), (0.85, 0.5), (0.08, -0.12)], (60, 64, 74))
    for x, y in ((-0.78, 0.22), (-0.55, 0.08), (-0.32, -0.06), (0.32, -0.06), (0.55, 0.08), (0.78, 0.22)):
        flame(ic, s, x, y + 0.16, 0.055, ORANGE)
        disc(ic, s, x, y, 0.06, STEEL_DK)
    cockpit(ic, s, 0, -0.62, 0.06)
    rect(ic, s, -0.08, 0.15, 0.08, 0.45, 1, INK, metal=False)


def draw_colony(ic, s, domes):
    flame(ic, s, 0, 0.95, 0.11, CYAN)
    poly(ic, s, ship_outline(0.28, 0.1, 0.2, 0.04, 0.3), (200, 206, 210))
    ys = [-0.15] if domes == 1 else [-0.4, 0.15]
    for y in ys:
        disc(ic, s, 0, y, 0.22, WHITE)
        cx, cy = U(s, -0.06, y - 0.08)
        ic.disc(cx, cy, 0.08 * s, (200, 230, 255), metal=False, alpha=160)
        disc(ic, s, 0.1, y + 0.08, 0.05, GREEN, metal=False)
    cockpit(ic, s, 0, -0.7, 0.07)


def draw_minelayer(ic, s, pods):
    for x in ([-0.16, 0.16] if pods > 2 else [0]):
        flame(ic, s, x, 0.95, 0.1, ORANGE)
    poly(ic, s, ship_outline(0.2, 0.08, 0.16, 0.04, 0.1), (150, 140, 90))
    coords = [(-0.4, 0.0), (0.4, 0.0)] if pods == 2 else [(-0.42, -0.25), (0.42, -0.25), (-0.42, 0.28), (0.42, 0.28)]
    for x, y in coords:
        disc(ic, s, x, y, 0.16, (70, 72, 64))
        disc(ic, s, x, y, 0.06, AMBER, metal=False)
        # hazard band
        a = U(s, x - 0.1, y)
        b = U(s, x + 0.1, y)
        ic.capsule(a, b, 0.025 * s, (40, 40, 30), metal=False)
    cockpit(ic, s, 0, -0.5, 0.07)


def draw_privateer(ic):
    s = 19
    flame(ic, s, -0.12, 0.95, 0.1, ORANGE)
    flame(ic, s, 0.22, 0.95, 0.08, ORANGE)
    poly(ic, s, ship_outline(0.3, 0.08, 0.18, 0.18, -0.15), (140, 70, 64))
    rect(ic, s, -0.12, 0.05, 0.22, 0.4, 1, darken(CARGO, 0.15))
    a = U(s, -0.28, -0.2)
    b = U(s, 0.28, -0.2)
    ic.capsule(a, b, 0.7, (220, 80, 70), metal=False)
    cockpit(ic, s, 0, -0.5, 0.08)
    turret(ic, s, 0.18, -0.15, 0.08, (140, 70, 64))


def draw_morph(ic, s, meta):
    flame(ic, s, 0, 0.85, 0.1, CYAN)
    disc(ic, s, 0, 0.0, 0.22, STEEL)
    pods = [(-0.45, -0.35), (0.48, -0.2), (-0.35, 0.4), (0.42, 0.42)]
    colors = [TAN, BLUE_H, (120, 90, 90), GOLD] if meta else [STEEL, STEEL_DK, STEEL, STEEL_DK]
    count = 4 if meta else 3
    for (x, y), col in zip(pods[:count], colors):
        rect(ic, s, x - 0.16, y - 0.14, x + 0.16, y + 0.14, max(1.4, 0.05 * s), col)
    cockpit(ic, s, 0, -0.05, 0.08)
    if meta:
        disc(ic, s, 0.0, -0.55, 0.12, PURPLE if False else (140, 110, 170))


def draw_rogue(ic):
    s = 21
    flame(ic, s, -0.2, 0.95, 0.1, RED)
    flame(ic, s, 0.24, 0.95, 0.09, ORANGE)
    poly(ic, s, [
        (0, -1.05), (0.18, -0.4), (0.62, 0.05), (0.3, 0.15),
        (0.28, 0.85), (0, 0.7),
        (-0.22, 0.9), (-0.4, 0.2), (-0.15, -0.35),
    ], (70, 42, 48))
    rect(ic, s, -0.05, 0.15, 0.22, 0.45, 1, (40, 28, 30))
    cockpit(ic, s, 0.02, -0.45, 0.07)
    turret(ic, s, 0.22, -0.15, 0.08, (90, 50, 54))


def draw_galleon(ic):
    s = 24
    flame(ic, s, -0.2, 0.95, 0.1, AMBER)
    flame(ic, s, 0.2, 0.95, 0.1, AMBER)
    poly(ic, s, ship_outline(0.48, 0.16, 0.4, 0.02, 0.2), (150, 112, 70))
    # sterncastle
    rect(ic, s, -0.32, 0.35, 0.32, 0.75, 1.5, darken((150, 112, 70), 0.15))
    # three masts
    for x in (-0.22, 0.0, 0.22):
        a = U(s, x, -0.15)
        b = U(s, x, -0.85)
        ic.capsule(a, b, 0.7, (90, 64, 40))
        disc(ic, s, x, -0.9, 0.04, GOLD, metal=False)
    cockpit(ic, s, 0, 0.5, 0.07)
    a = U(s, -0.3, 0.05)
    b = U(s, 0.3, 0.05)
    ic.capsule(a, b, 0.8, GOLD, metal=False)


def draw_fort(ic):
    s = 16
    pts = [polar(32, 33, s, 22.5 + 45 * i) for i in range(8)]
    ic.poly(pts, (100, 104, 112))
    inner = [polar(32, 33, s * 0.55, 22.5 + 45 * i) for i in range(8)]
    ic.poly(inner, darken((100, 104, 112), 0.25))
    for deg in (0, 90, 180, 270):
        x, y = polar(32, 33, s * 0.95, deg)
        x2, y2 = polar(32, 33, s * 1.35, deg)
        ic.capsule((x, y), (x2, y2), 1.6, STEEL_DK)
        ic.disc(x2, y2, 1.5, ORANGE, metal=False)


def draw_dock(ic):
    outer = arc_points(32, 32, 22, 35, 325, 22)
    inner = arc_points(32, 32, 14, 325, 35, 22)
    ic.poly(outer + inner, STEEL)
    ic.roundrect((24, 36, 40, 48), 2, BLUE_H)
    for deg in (60, 120, 240, 300):
        x, y = polar(32, 32, 18, deg)
        ic.disc(x, y, 1.5, CYAN, metal=False)
    ic.glow_disc(32, 40, 4, CYAN, blur=1.4, alpha=80)


def draw_station(ic, radius, rings, modules):
    ic.glow_disc(32, 32, 6, CYAN, blur=1.8, alpha=90)
    if rings == 2:
        ic.ring(32, 32, radius + 4, radius + 1.4, STEEL_DK)
    ic.ring(32, 32, radius, radius - 3.4, STEEL)
    ic.disc(32, 32, 6.5, BLUE_H)
    ic.disc(32, 32, 2.2, CYAN, metal=False)
    for i in range(modules):
        deg = i * (360 / modules)
        x, y = polar(32, 32, radius - 1, deg)
        ic.roundrect((x - 4.2, y - 3.2, x + 4.2, y + 3.2), 1.3, (130, 146, 168))
        ic.disc(x, y, 1.2, AMBER if i % 2 == 0 else CYAN, metal=False)


def draw_death_sphere(ic):
    ic.disc(32, 32, 22, (120, 128, 138))
    ic.specular(24, 22, 5, alpha=80)
    for y, rx in ((22, 16), (32, 21), (42, 16)):
        ic.capsule((32 - rx, y), (32 + rx, y), 0.7, darken((120, 128, 138), 0.35), metal=False, alpha=160)
    ic.line((32, 12), (32, 52), darken(STEEL, 0.4), 0.7, metal=False)
    ic.line((16, 20), (48, 44), darken(STEEL, 0.4), 0.6, metal=False)
    ic.line((16, 44), (48, 20), darken(STEEL, 0.4), 0.6, metal=False)
    # equatorial ring, slightly in front
    ellipse_box = (6, 26, 58, 40)
    from draw_components import ellipse_ring
    ellipse_ring(ic, ellipse_box, 0.72, (90, 98, 110))
    # rectangular side emitter, not a circular dish
    ic.roundrect((50, 26, 60, 38), 1.5, (70, 76, 88))
    ic.roundrect((56, 29, 62, 35), 1, (40, 44, 54))
    ic.disc(58, 32, 1.3, ORANGE, metal=False)
    for x, y in ((24, 28), (36, 36), (28, 44)):
        ic.disc(x, y, 0.9, CYAN, metal=False)


def draw_citadel(ic):
    def octagon(r, rot):
        return [polar(32, 32, r, rot + 45 * i) for i in range(8)]
    ic.poly(octagon(28, 22.5), (70, 74, 84))
    ic.poly(octagon(22, 22.5), (28, 30, 40), metal=False)
    ic.poly(octagon(16, 22.5), (130, 118, 86))
    ic.poly(octagon(8, 22.5), (90, 80, 58))
    ic.disc(32, 32, 3.2, AMBER, metal=False)
    for deg in (45, 135, 225, 315):
        x, y = polar(32, 32, 24, deg)
        ic.roundrect((x - 4, y - 4, x + 4, y + 4), 1, (100, 104, 116))
        ic.disc(x, y, 1.2, CYAN, metal=False)
    for deg in (0, 90, 180, 270):
        x, y = polar(32, 32, 12, deg)
        ic.disc(x, y, 1.0, GOLD, metal=False)

