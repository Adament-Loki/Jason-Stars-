# Research tree

The playable research system reads the seed library in `tech-tree/scale42/`. The engine applies the rules. The server owns allocation, the research turn, and any write to the library. The web client imports only `@jason-stars/engine/race` and `@jason-stars/engine/research/client`.

## Data

One JSON file per part.

- Components live in `tech-tree/scale42/components/<category>/`.
- Hulls live in `tech-tree/scale42/hulls/`.
- `schema/component.schema.json` and `schema/hull.schema.json` are the JSON Schemas.
- `slot-types.json` says which component slot types each hull slot accepts.
- `research-costs.json` is the only copy of the 42-level base cost table. Code loads it. Do not paste the table into TypeScript.
- `research.config.json` holds the balance knobs: Generalized Research weights, the research budget, the level fee, cost factors, miniaturization, the maxed-field policy, battle-speed clamp, and the fuel scales.
- `trait-map.json` maps the race wizard's lesser-trait ids onto the codes stored in part files.

A part's `techLevel` is eight integers, one per field, from 0 to 42. `techByPRT` may lower or raise a non-zero field for one primary trait. A combined part lists `constituents`. Its requirement in each field is the higher of its own level and each constituent's level for the viewing race.

Each component has `sortNumber`, its slot within its category. Slot 1 is the lowest relative value for that type: shield points, beam power, engine warp, and the matching primary stat for the other types. The Tech tree button on the research screen opens the tree in its own browser tab. Each part shows its tile from `images/components/<id>.png` or `images/hulls/<id>.png`, with the 128px tile used on sharper screens. The same tile appears on the research screen next to the next unlocks, in the part panel, and in the tech editor. Parts are grouped by component category, in slot order. Choosing one type in the Type menu puts that type on a single tech line, in slot order, instead of spacing those parts across research fields. The research budget stays on the research screen and is still split across the eight research fields.

Adding a component, or changing stats so its relative value moves, renumbers that category. Every component whose slot changes is written in the same save. A description-only edit leaves the other slots alone.

Check the library with:

```bash
npm run validate-tech
```

The command exits 0 when the seed is valid.

## Config

Numbers that change the feel of research belong in `research.config.json`.

- `generalizedResearch.grPrimaryPct` and `grOtherPct` are percents of the research pool. Defaults are 50 and 10, so a turn grants the primary field half the pool and each other field a tenth (120% of the pool in research progress). `grNormalizeTo100` false still rejects a config whose percents do not already sum to 100. The race wizard reads the labels from `GET /api/research/config`.
- `researchBudget.defaultPct` is the starting share of empire resources (15). The demo empire has `demo.resourcesPerTurn` resources each research turn.
- `techFeeCoefficient` is the per-level fee added inside the cost formula.
- `miniaturization.discountPerLevel` and `maxDiscount` discount build costs. List prices in the part files stay as written.
- `featureFlags.FEATURE_TECH_EDITOR` stays `false` in this file.

## Feature flag

`FEATURE_TECH_EDITOR` is off unless the environment variable `FEATURE_TECH_EDITOR=true` is set when the server and the web build start. The environment overrides the config file. The server reads the flag once at startup.

- Flag off: `/api/tech-editor` routes return 404 for everyone, including an admin. The production web build does not contain the editor.
- Flag on: the Tech editor button opens the editor in its own browser tab. Highlighting a part on the tech tree selects that part in the editor tab. `GET /api/tech-editor/session` requires the header `x-role: admin`. Writes also require the `x-csrf` token from that session. A production process that starts with the flag on prints a startup warning.

## Add a part

1. Copy a nearby part in the same category folder.
2. Set a name. Saving from the tech editor assigns `id` from that name for a new file, and keeps the id already stored for a file that is already in the library. The file is named `<id>.json`. The `image` path follows that id. There are no image files in the repository; `image` is only the path string.
3. Set `techLevel`, cost, mass, stats, and `sortNumber`. Leave `verified` false until the numbers are reviewed. Saving from the tech editor fills the slot and renumbers the rest of that type.
4. If it is a combined part, list `constituents` and a `combination` block. Its own level in a field must not sit below a constituent.
5. Run `npm run validate-tech`.
6. In development the server reloads the library when a file changes. The new part shows up on the tech tree for a race that meets its trait gates.
