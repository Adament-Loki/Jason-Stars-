#!/usr/bin/env python3
"""Write sigils/prompts.json (sigil briefs, numbered ids, no race names) and
images/manifest.json entries for sigils. Internal depiction notes stay in
internal/depictions-internal.json and are not copied here."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SIG = ROOT / "sigils"

STYLE = ("Flat vector emblem / sigil, centred on a plain pure white (or pure black) background. Bold simple symbolic shapes, "
         "exactly one or two solid ink colours, no gradients, no shading, no texture, no thin lines, thick shapes that stay "
         "readable at 32 px and 16 px. SOLID FILLED shapes: no white or black areas inside the emblem (they would become "
         "transparent holes). The reference image is the race's portrait, used only for its colours and identity. "
         "No text, no letters, no numbers, no frame, no circle, no border, no watermark. Original design, no Stars! or other IP.")

BRIEFS = {
    "race-01": "Symmetrical heraldic face-mask of a blue humanoid head, solid deep cobalt blue, with bold silver-white filigree lines across the brow and two solid silver-white almond eyes.",
    "race-02": "Symmetrical front-facing mantis head: triangular emerald head, two large emerald compound eyes, long swept-back amber antennae.",
    "race-03": "Raptor head in profile, solid cobalt blue, with a tall swept crimson feather crest.",
    "race-04": "Front-facing deep-sea fish head, solid deep teal, tall pointed dorsal fin crest, swept fin-like ears on both sides, two bright cyan almond eyes, one bold cyan wave stroke below.",
    "race-05": "Crystal crown of a few large faceted shards: one tall central shard and shorter shards leaning outward, amethyst violet with large ice-cyan facet planes.",
    "race-06": "Front-facing android helmet, flat silver-grey, with one wide horizontal glowing cyan visor.",
    "race-07": "Front-facing lizard head with a swept-back bony crest, bronze-olive, with amber slit eyes and amber crest spikes.",
    "race-08": "Flame-shaped energy head in gold with a blue core and two blue eyes.",
    "race-09": "Mushroom: broad crimson cap with cream spots on a cream stalk.",
    "race-10": "Stylised young tree: crown of green leaves on a brown trunk with roots.",
    "race-11": "Slime blob with rounded pseudopod bumps, turquoise, with magenta tendril tips and a magenta core.",
    "race-12": "Blocky rock-golem bust, one flat slate grey, with molten-orange eyes and molten-orange cracks.",
    "race-13": "Octopus seen head-on: bulbous magenta-purple mantle, two gold eyes, curling tentacles.",
    "race-14": "Front-facing spider: rounded body, eight thick angular legs, bright violet, two large crimson eyes.",
    "race-15": "Front-facing wolf head as one solid steel blue-grey silhouette with a jagged fur edge and pointed ears, icy-cyan eyes and nose.",
    "race-16": "Hooded shadow figure: one solid deep-violet pointed hood and cloak, two bold cyan slanted eyes.",
    "race-17": "Front-facing frog head, teal-green, with two large bulging gold eyes.",
    "race-18": "Tortoise seen head-on from above: domed shell of bronze-outlined hexagons in dark teal, small head at the bottom.",
    "race-19": "Coiled horned serpent-dragon in a circular pose, emerald with a light-green belly.",
    "race-20": "Humanoid face split down the middle: organic lavender half on the left, steel-grey mechanical half on the right.",
    "race-21": "Two branching coral antlers in coral pink rising from a turquoise gem.",
    "race-22": "Liquid-metal droplet (not a face): a large chrome-silver teardrop with small satellite droplets and a bold electric-blue wave band across it.",
    "race-23": "Psionic third eye: a large stylised eye with concentric psychic-wave arcs radiating left and right, lavender and violet.",
    "race-24": "Swirling gas vortex of curved magenta and teal bands with a small alien face in the centre.",
    "race-25": "Armoured beetle seen from above, copper body, with a forked emerald horn.",
}

REDRAWN = {
    "race-01": "Redrawn: the first render used white for the face, which became transparent holes.",
    "race-04": "Redrawn: the first render read as a leaf/crystal shield; v2 had a white face. Final is a solid teal fish head with cyan eyes and a wave.",
    "race-05": "Redrawn: the first render was too detailed (many small facets) for 16 px.",
    "race-12": "Redrawn: the first render was shaded and faceted, not flat. Final is flat grey with orange eyes and cracks.",
    "race-14": "Redrawn: the first render was very dark violet and vanished on dark backgrounds.",
    "race-15": "Redrawn: the first render had black inner lines (holes) and lost its blue eyes; v2 had a white face. Final is a solid steel-blue wolf.",
    "race-16": "Redrawn: the first render was a hollow hood outline; v2 had a white gap ring. Final is a solid violet hood with cyan eyes.",
    "race-22": "Redrawn: the first render was a grey alien head, too similar to race-23. Final is a liquid-metal droplet.",
    "race-23": "Redrawn: the first render was a lavender alien head, too similar to race-22. Final is a psionic third eye.",
}

pal = json.loads((SIG / "palette.json").read_text())
items = []
for i in range(1, 26):
    rid = f"race-{i:02d}"
    it = {
        "index": i - 1,
        "id": rid,
        "brief": BRIEFS[rid],
        "palette": pal[rid]["palette"],
        "raw": f"sigils/raw/{rid}.jpg",
        "master": f"sigils/masters/{rid}.png",
        "tiles": {str(s): f"sigils/{s}/{rid}.png" for s in (128, 64, 32, 16)},
    }
    if rid in REDRAWN:
        it["redraw_note"] = REDRAWN[rid]
    items.append(it)

doc = {
    "set": "Race sigils (flat emblems paired with the race portraits)",
    "count": 25,
    "style_block": STYLE,
    "naming": "Sigils have no names: players name their own races. Files use numbered ids race-01..race-25, the same id as the portrait.",
    "post_processing": "tools/clean_sigils.py removes the white/black background, flattens each sigil to one or two solid inks, writes sigils/masters (1024 RGBA) and sigils/{128,64,32,16}.",
    "originality": "Original designs for this project. No Stars! art or other IP used as an image input.",
    "items": items,
}
(SIG / "prompts.json").write_text(json.dumps(doc, indent=2) + "\n")
print("wrote sigils/prompts.json")
