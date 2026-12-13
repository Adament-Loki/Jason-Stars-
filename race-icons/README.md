# Race portraits and sigils

Twenty-five original portraits, each with a matching sigil. Players name their own races, so these files have no names. Ids run from `race-01` to `race-25`. `race.icon` is the zero-based index into that list: `0` is `race-01`.

## Where the pictures come from

The portraits and sigils were AI-rendered from per-id prompts and are original to this project. They are not Stars! or craig-stars art. No classic sprite was copied, traced, or used as an image input.

- Portrait prompts: `art/prompts.json`
- Sigil briefs: `art/sigil-prompts.json`
- Sigil palettes: `art/sigil-palette.json`
- Portrait masters: `art/masters/<id>.jpg`, 1024×1024
- Sigil masters: `art/sigils/<id>.png`, 1024×1024, transparent
- Portrait tiles: `images/portraits/<id>.png` (64×64) and `images/portraits/128/<id>.png`
- Sigil tiles: `images/sigils/<id>.png` (64×64), plus `128/`, `32/`, and `16/`
- Index: `images/manifest.json` (ordered; `items[race.icon]` is the pair)
- Generators: `art/tools/` (compose, tile build, sigil cleanup, review sheet)

The game serves the tiles at `/images/races/portraits/<id>.png` and `/images/races/sigils/<id>.png` (and the same paths with `128/`, and for sigils `32/` and `16/`).

## Generic sigils

Twenty original symbols, `generic-01` through `generic-20`. They are sigils only. They are never portraits, and the portrait picker does not offer them.

Sigil indices 25 through 44. `generic-01` is index 25 and `generic-20` is index 44.

The drawings are hand-written SVG in `art/generic-sigils/`. `art/tools/build_generic_sigils.py` rasterizes them with CairoSVG to 1024×1024 RGBA masters, then Pillow resizes those masters with Lanczos to the 128, 64, 32, and 16 tiles. Each symbol uses one or two solid inks from `art/sigil-palette.json`. They are flat: no gradients, no text, no frame, and no border, on a transparent ground. They are not AI-rendered, and they are not copies of the twenty-five paired sigils.

- Masters: `art/sigils/generic-NN.png`, 1024×1024
- Tiles: `images/sigils/generic-NN.png` (64×64), plus `images/sigils/128/`, `32/`, and `16/`
- Index: `images/manifest.json` under `genericSigils`. The `items` array is still the twenty-five pairs.

The game serves a generic id only under `/images/races/sigils/` (including `128/`, `32/`, and `16/`). A portrait path with a generic id is not a race image.
