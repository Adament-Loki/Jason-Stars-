# Tech tile art

Every scale42 component (250) and hull (41) has its own 64×64 tile, plus a 128×128 companion. Each item's `image` field already points at the 64×64 file (`images/components/<id>.png` or `images/hulls/<id>.png`), and `manifest.json` maps every id to both sizes and to its master.

## Where the pictures come from

The icons were **AI-rendered from per-item prompts**, one prompt per item, and are original to this project. They are **not** Stars! or craig-stars art: no Stars! sprite was copied, traced, or used as an image input. The prompts only *describe* what the classic icon showed (in words) so each new picture keeps a familiar silhouette, then add the item's own function, stats, and tech tier.

- Prompts: [`../art/prompts.json`](../art/prompts.json) (`items[].prompt`, plus the shared `style_block` and `category_palettes`). Built by [`../art/build_prompts.py`](../art/build_prompts.py) from the item JSON, `art/mapping.py`, and the `art/icon_desc_*.py` word descriptions.
- A few items needed an extra line on their prompt for a redraw (for example "no grip or trigger", "no letters or decals", or "make it a mining barge, not a warship"). Those exact additions are in [`../art/render-overrides.json`](../art/render-overrides.json).
- Masters: `../art/masters/<id>.jpg`, 1024×1024, dark navy background.

## Rebuild the tiles

From the repository root, with Pillow installed:

```bash
pip install pillow
python3 tech-tree/scale42/art/build_tiles.py
```

It reads every master, writes the 64px tiles (Lanczos plus a light sharpen) and the 128px tiles (Lanczos), and rewrites `manifest.json` and `contact-sheet.png`. It stops if an item has no master, if two tiles come out identical, or if a tile or master exists for an id that isn't in the data.

To change one icon: render a new 1024×1024 picture from that item's prompt, save it as `art/masters/<id>.jpg`, and rerun the script.

## The old procedural generator

The earlier Pillow line-art generator (`art/generate_icons.py`, `draw_components.py`, `draw_hulls.py`, `iconkit.py`) has been **removed**. Running it would have overwritten these tiles. `art/build_tiles.py` replaces it and reuses its contact-sheet layout and checks.
