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
