#!/usr/bin/env python3
"""Build race-icons-sheet.png and race-icons-review.pdf: number, portrait and
sigil side by side. No race names anywhere (players name their own races)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
IDS = [f"race-{i:02d}" for i in range(1, 26)]
F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BG = (10, 12, 20)
PANEL = (18, 22, 38)
LIGHT = (236, 236, 236)
GOLD = (236, 206, 120)
INK = (222, 228, 238)
MUTED = (150, 160, 178)


def font(path, size):
    return ImageFont.truetype(path, size)


def portrait(rid, size):
    return Image.open(ROOT / "art" / f"{rid}.jpg").convert("RGBA").resize((size, size), Image.LANCZOS)


def sigil(rid, size, src="masters"):
    im = Image.open(ROOT / "sigils" / src / f"{rid}.png").convert("RGBA")
    return im.resize((size, size), Image.LANCZOS)


def sigil_panel(rid, box, draw_size=None, bg=PANEL, radius=14):
    """Sigil centred on a rounded panel."""
    p = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    d = ImageDraw.Draw(p)
    d.rounded_rectangle((0, 0, box - 1, box - 1), radius=radius, fill=bg + (255,))
    s = draw_size or int(box * 0.84)
    p.alpha_composite(sigil(rid, s), ((box - s) // 2, (box - s) // 2))
    return p


def ctext(d, cx, y, text, fnt, fill):
    w = d.textlength(text, font=fnt)
    d.text((cx - w / 2, y), text, font=fnt, fill=fill)


def png_sheet():
    cols = 5
    rows = 5
    pad = 30
    title_h = 120
    cell_w = 440
    port = 210
    sig = 210
    gap = 10
    lab = 44
    cell_h = port + lab
    W = pad * 2 + cols * cell_w
    H = title_h + rows * cell_h + pad
    sheet = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(sheet)
    d.text((pad, 26), "Race icons: portraits and sigils", font=font(FB, 44), fill=GOLD)
    d.text((pad, 82), "25 pairs. Left: portrait (shared medallion frame, 1024 master, 64/128 tiles). Right: sigil (flat, one or two colours, transparent; 1024 master, 128/64/32/16 tiles). Numbered ids only: players name their own races.",
           font=font(F, 18), fill=MUTED)
    for i, rid in enumerate(IDS):
        x = pad + (i % cols) * cell_w
        y = title_h + (i // cols) * cell_h
        inner = port + gap + sig
        x0 = x + (cell_w - inner) // 2
        sheet.paste(portrait(rid, port).convert("RGB"), (x0, y))
        sheet.paste(sigil_panel(rid, sig).convert("RGB"), (x0 + port + gap, y))
        ctext(d, x + cell_w / 2, y + port + 6, f"{i + 1:02d}", font(FB, 28), INK)
    sheet.save(ROOT / "race-icons-sheet.png", "PNG", optimize=True)
    return sheet.size


def cover():
    PW, PH = 1275, 1650
    pg = Image.new("RGB", (PW, PH), (255, 255, 255))
    d = ImageDraw.Draw(pg)
    dark = (20, 24, 34)
    grey = (70, 76, 90)
    d.text((70, 56), "Race icons: portraits and sigils", font=font(FB, 52), fill=dark)
    sub = ("25 original race portraits, each with a matching flat sigil for maps, fleets, planets and banners. "
           "Portraits sit in one shared circular gunmetal medallion with a thin cyan inlay on the dark navy hex-grid background of the scale42 tech icons. "
           "Sigils are flat, one or two colours, on a transparent background, and readable at 32 px and 16 px. "
           "Numbered ids only: players name their own races.")
    y = 130
    words, line = sub.split(), ""
    for w in words:
        t = (line + " " + w).strip()
        if d.textlength(t, font=font(F, 22)) <= PW - 140:
            line = t
        else:
            d.text((70, y), line, font=font(F, 22), fill=grey); y += 30; line = w
    d.text((70, y), line, font=font(F, 22), fill=grey); y += 50

    # 5 x 5 grid: number, portrait, sigil
    cols, rows = 5, 5
    cw = (PW - 140) // cols
    top = y
    thumb = cw // 2 - 10
    ch = thumb + 58
    bottom = top + rows * ch
    for i, rid in enumerate(IDS):
        cx = 70 + (i % cols) * cw
        cy = top + (i // cols) * ch
        x0 = cx + (cw - (thumb * 2 + 8)) // 2
        pg.paste(portrait(rid, thumb).convert("RGB"), (x0, cy))
        pg.paste(sigil_panel(rid, thumb, radius=10).convert("RGB"), (x0 + thumb + 8, cy))
        ctext(d, cx + cw / 2, cy + thumb + 4, f"{i + 1:02d}", font(FB, 24), dark)
    foot = ("race.icon (a number, zero-based) picks the pair: 0 = race-01 ... 24 = race-25. Choosing a portrait brings its sigil with it. "
            "Proposed repo location: race-icons/ (see internal/repo-proposal.md).")
    y = bottom + 20
    words, line = foot.split(), ""
    for w in words:
        t = (line + " " + w).strip()
        if d.textlength(t, font=font(F, 20)) <= PW - 140:
            line = t
        else:
            d.text((70, y), line, font=font(F, 20), fill=grey); y += 28; line = w
    d.text((70, y), line, font=font(F, 20), fill=grey)
    return pg


def detail_pages():
    """One row per id: number | portrait | sigil | size checks (sigil 128/64/32/16 on dark and light, portrait 64)."""
    PW, PH = 1275, 1650
    per = 5
    npages = (len(IDS) + per - 1) // per
    out = []
    for start in range(0, len(IDS), per):
        pg = Image.new("RGB", (PW, PH), BG)
        d = ImageDraw.Draw(pg)
        d.text((50, 30), "Race icons: portraits and sigils", font=font(FB, 34), fill=GOLD)
        d.text((PW - 250, 38), f"Page {start // per + 2} of {npages + 1}", font=font(F, 22), fill=MUTED)
        row_h = (PH - 100 - 30) // per
        big = row_h - 56
        for k, rid in enumerate(IDS[start:start + per]):
            i = start + k
            y0 = 100 + k * row_h
            d.text((50, y0 + 70), f"{i + 1:02d}", font=font(FB, 64), fill=GOLD)
            d.text((50, y0 + 150), rid, font=font(F, 22), fill=MUTED)
            d.text((50, y0 + 182), f"race.icon = {i}", font=font(F, 20), fill=MUTED)
            px = 200
            pg.paste(portrait(rid, big).convert("RGB"), (px, y0))
            sx = px + big + 20
            pg.paste(sigil_panel(rid, big, radius=18).convert("RGB"), (sx, y0))
            ctext(d, px + big / 2, y0 + big + 6, "portrait", font(F, 18), MUTED)
            ctext(d, sx + big / 2, y0 + big + 6, "sigil", font(F, 18), MUTED)
            # size checks
            cx = sx + big + 36
            d.text((cx, y0), "Sigil at size (3x nearest)", font=font(F, 17), fill=MUTED)
            box = 104
            cols = [(32, PANEL), (16, PANEL), (32, LIGHT), (16, LIGHT)]
            labels = ["32 px", "16 px", "32 px light", "16 px light"]
            bx = cx
            for (s, bg), label in zip(cols, labels):
                panel = Image.new("RGBA", (box, box), bg + (255,))
                src = Image.open(ROOT / "sigils" / str(s) / f"{rid}.png").convert("RGBA")
                t = src.resize((s * 3, s * 3), Image.NEAREST)
                panel.alpha_composite(t, ((box - s * 3) // 2, (box - s * 3) // 2))
                pg.paste(panel.convert("RGB"), (bx, y0 + 26))
                ctext(d, bx + box / 2, y0 + 26 + box + 4, label, font(F, 15), MUTED)
                bx += box + 8
            d.text((cx, y0 + 26 + box + 30), "Portrait tiles", font=font(F, 17), fill=MUTED)
            t64 = Image.open(ROOT / "images" / f"{rid}.png").convert("RGB")
            pg.paste(t64, (cx, y0 + 26 + box + 54))
            d.text((cx + 72, y0 + 26 + box + 76), "64 px", font=font(F, 15), fill=MUTED)
        out.append(pg)
    return out


if __name__ == "__main__":
    print("png", png_sheet())
    pages = [cover()] + detail_pages()
    out = ROOT / "race-icons-review.pdf"
    pages[0].save(out, "PDF", save_all=True, append_images=pages[1:], resolution=150, title="race-icons-review")
    for n, p in enumerate(pages):
        p.save(f"/tmp/review-p{n + 1}.png")
    print("pdf pages", len(pages))
