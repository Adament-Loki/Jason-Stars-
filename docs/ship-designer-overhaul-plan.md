# Ship designer overhaul

Branch `cursor/ship-designer-overhaul`, cut from `origin/main` at `f840b70e9be8c3b61657eb9a3ef8ae446652e16a`.

One pull request into `main`. Not merged.

## Steps

| Step | What | Result |
| --- | --- | --- |
| S0 | This plan, and CI push on `feature/**` | Landed |
| S1 | Remove Undo and Redo buttons. Keep Cancel, Save, and the keyboard history. Drop the W3 scanner warning | Landed |
| S2 | Slot markers, fills, cargo and dock areas, contrast | Landed |
| S3 | One Design view for the schematic and the stats | Landed |
| S4 | Denser Classic Grey | Landed |
| S5 | New design... hull picker | Landed |
| S6 | Part and hull descriptions on the catalogue endpoints | Landed |
| S7 | Components pane | Landed |
| S8 | Save blocked when the design is invalid | Landed |
| S9 | Engine advice | Landed |
| S10 | Empire and standalone hosts | Landed |
| S11 | Hull packs | Landed |
| S12 | Pack manager, design files, balance command | Landed |
| S13 | Hull Builder canvas | Landed |
| S14 | Class name and art upload | Landed |
| S15 | Requirements and hull JSON | Landed |
| S16 | Gating tests and these docs | Landed |

## Validity

`designValidity` reads `validateDesignFull`. Errors block Save. Warnings do not.

- E12: on a ship, every Engine slot is 100% full. This is in addition to the existing incomplete-slot error.
- E13: a ManeuverEngine slot is empty or full, never partial.
- Starbases do not use E7, E12, or E13.
- POST and PUT of an invalid design return `400` `{ok:false, reason:"invalidDesign", messages}`.
- A design that is already stored stays readable, shows Invalid, and cannot be saved again until the errors are gone.

## ASSUMPTION

- ASSUMPTION: the schematic and the stats share one pane.
- ASSUMPTION: Ctrl+Z, Ctrl+Shift+Z, and Ctrl+Y stay. Only the buttons go.
- ASSUMPTION: the new-design control is the button "New design...".
- ASSUMPTION: Ship Designer is the demo-research empire host. Ship Editor is the standalone host.
- ASSUMPTION: standalone caps are 100/100. A game starts at 12 ship designs and 4 starbase designs.
- ASSUMPTION: Construction grants +2/+2 at levels 4, 8, 12, 16, 20, 24, and 26 (26/18 at level 26). After the table, every 4 levels through 42 grants +1/+1 (30/22 at level 42). The short prompt named the endpoints and not this per-level table.
- ASSUMPTION: `maxShipDesigns` and `maxStarbaseDesigns` stay in `design.config.json` because the scale42 validator requires those keys. They are not the live caps.
- ASSUMPTION: custom hulls live in hull packs, never in scale42. Import and export are local JSON.
- ASSUMPTION: the Hull Builder is on for the standalone host unless `FEATURE_HULL_BUILDER=false`.
- ASSUMPTION: the JSON editor is a plain textarea.
- ASSUMPTION: pinning a pack into a real game is later. This change stops at the file format and `hullPackHash`.
- ASSUMPTION: the density numbers are starting points.
- ASSUMPTION: standalone all-tech includes Mystery Trader parts, tagged on the card. Preview as turns the gates back on.
- ASSUMPTION: icons use the 128 px file above 40 px, otherwise 64 px. A failed image falls back to a category glyph.
- ASSUMPTION: hull art is cropped in the browser. The server checks PNG headers and sha256.
- ASSUMPTION: engine advice calls the battle `starsMq` kernel. The target is 8 mq and the usable floor is 4 mq. The count does not change warp or fuel.
- ASSUMPTION: the mq clamp uses `design.config` movement min and max (2 and 10), not the battle board's 16.
- ASSUMPTION: advice uses the slowest fitted travel engine and counts every travel engine.
- ASSUMPTION: a design file wraps a battle-setup design with owner 1.
- ASSUMPTION: starbases have no engine rules.
- ASSUMPTION: component rows stay 36 px because the icon is 32 px. Design-list rows follow the 24/28 density rule.
- ASSUMPTION: there is no `game-engine-spec` in this repo. Those notes are in `docs/specs/ship-designer-spec.md` section 17.
- ASSUMPTION: the web may import `@jason-stars/engine/design/client` for design files and hull checks. The client boundary allow-list includes that entry.

## Open questions

The defaults below are the ones this branch uses.

- Q1. Keep unlocking designs past Construction 26, through level 42. Default: yes, +1/+1 every 4 levels.
- Q2. Engine-count formula is the battle kernel, target 8 mq, usable floor 4 mq. Default: that formula.
- Q3. The button label is "New design...". Default: that label.
- Q4. Hull Builder is on for the standalone host. `FEATURE_HULL_BUILDER=false` hides it. Default: on.

## Skipped

None. S0 through S16 are in this branch.
