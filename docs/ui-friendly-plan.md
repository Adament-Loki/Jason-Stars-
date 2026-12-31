# Friendlier Stars!-familiar UI plan

Feature branch `feature/ui-friendly`, cut from `main` at `4eaf12040dadcbdae457723cc47c8ef552ea0beb` ("Merge" tip surveyed 2026-12-30).

Each step is its own pull request into `feature/ui-friendly`. The final cumulative pull request from that branch into `main` is left unmerged.

## Steps

| Step | Branch | PR | Status |
| --- | --- | --- | --- |
| UF0 setup | `cursor/uf-00-setup` | #111 | merged |
| UF1 planet summary | `cursor/uf-01-planet-summary` | #112 | merged |
| UF2 hab and mineral graphics | `cursor/uf-02-hab-mineral-graphics` | #113 | merged |
| UF3 map views | `cursor/uf-03-map-views` | #115 | merged |
| UF4 hover card | `cursor/uf-04-hover-card` | #116 | merged |
| UF5 hotkeys | `cursor/uf-05-hotkeys` | #117 | merged |
| UF6 layout | `cursor/uf-06-layout` | #118 | merged |
| UF7 production dialog | `cursor/uf-07-production` | #119 | merged |
| UF8 fleet pane | `cursor/uf-08-fleet-pane` | #120 | merged |
| UF9 reports and messages | `cursor/uf-09-reports-messages` | #121 | merged |
| Fog contact click | `cursor/fog-contact-click-b94dc7a-1054` | #122 | merged |
| UF10 plans, diplomacy, research | `cursor/uf-10-plans-diplomacy-research` | #123 | merged |
| UF11 race, launcher, New Game | `cursor/uf-11-race-launcher` | | in progress |
| UF12 designer polish | `cursor/uf-12-designer` | | pending |
| UF13 docs and full flow | `cursor/uf-13-docs` | | pending |

## Rebase log

None. The feature branch has not been rebased.

## Open questions and defaults

- UF-Q1 Selection for planets you don't own. Default: full Stars!-style summary for scanned planets, read-only; contact-only planets say "Not scanned yet".
- UF-Q2 Terraformed habitability in parentheses. Default: show current habitability only, because terraforming reach is not in the player view.
- UF-Q3 Yellow "terraformable" in Planet Value view. Default: green/red by current habitability; add yellow only if it can be computed from data already in the view.
- UF-Q4 Planet names on the map. Default: names overlay on when zoomed in, off when zoomed out, toggled by 0.
- UF-Q5 F9 Submit turn. Default: F9 submits after a confirm dialog.
- UF-Q6 Layout. Default: four-area Stars! layout in UF6 (command left, map centre, summary right, messages under the map).
- UF-Q7 Production dialog vs inline queue. Default: dialog opened by q, short inline summary kept.
- UF-Q8 Mouse wheel zoom. Default: leave the wheel disabled; use +/− and the buttons.
- UF-Q9 Mineral colours. Default: Ironium blue, Boranium green, Germanium yellow.

## Assumptions

ASSUMPTION: Step branches use the names in the prompt (`cursor/uf-NN-<slug>`). The feature branch name stays `feature/ui-friendly` so a push to it runs CI.

ASSUMPTION: UF0 keeps the baseline game-window layout. The only map behaviour change is that a canvas resize raises zoom when needed so a rim homeworld can stay centered. The baseline screenshots are the game window on `main` at `4eaf120`.

ASSUMPTION: `web/e2e/ui-friendly-baseline.spec.ts` creates `/opt/cursor/artifacts` when it is missing, so the same spec can run in CI.

ASSUMPTION: The imported-light fixture is the baseline game. The spec selects the homeworld from the Planets list and one scanned unowned planet by clicking the map.

ASSUMPTION: Lesser-trait notes in UF11 stay in the existing hover pane, per Jason's race-wizard preference. They are not also printed inline on the trait list.

ASSUMPTION: `map-fog-selection` failed on PR #111 because restoring the 1440 px viewport kept the 1280 px zoom, which is too low to center a rim homeworld. Resize now raises that scale when the homeworld is still the focus. If that raise reaches the zoom cap, Zoom in stays at the cap. `map-shift-waypoints` can open a seed whose homeworld has no other planet inside scanner range, so the destination search returns null. The spec creates another game in that case, waits for Zoom out and Fit to redraw, and skips an empty-space click that lands on a planet.

ASSUMPTION: The planet summary shows the word Immune only when the race is immune on gravity, temperature, and radiation. A race immune on one or two axes still shows the habitability percent from `derived.habForMe`.

ASSUMPTION: Intel surface minerals are stored as kilotons in `{i,b,g}` even though the type is named MineralsPct. The summary rounds those values to whole kT.

ASSUMPTION: If the imported-light fixture has no planet named Bumgu, the planet-summary spec uses the first scanned unowned planet and still checks habitability, owner, environment, and minerals.

ASSUMPTION: A contact-only planet can sit outside the homeworld-centered view, and a fitted map can put that planet under the map-layers overlay. The planet-summary spec zooms out until the planet is on the canvas and clear of that overlay, then clicks it.

ASSUMPTION: Fog hides planets with no intel, so a map click on an unexplored planet selects the light-year point. The planet-summary spec checks that click shows no environment, minerals, or habitability.

ASSUMPTION: Habitability and mineral graphics sit above the exact-number rows, so the card still shows the same Gravity, Temperature, Radiation, and mineral figures as text.

ASSUMPTION: The mineral scale starts at SURFACE_MAX_KT (1,500 kT) and a click on the scale label cycles 1,500 → 5,000 → 500 → 1,500.

ASSUMPTION: A scanner contact can sit under the map-layers panel or the zoom buttons, or a new game can open with no contact in sensor range. The fog-routes spec creates another game when no contact is in range, zooms out and pans until the contact is on the canvas and the click lands on the canvas, then checks that Selection shows that planet. Fog sampling still requires the scanned area to be brighter than the fog, and it counts a zoom step only when the map scale actually changes. If a rim homeworld is already at the zoom cap when the marker-size check runs, the spec zooms out once so Zoom in can still grow the markers.

ASSUMPTION: Planet Value uses green and red from current habitability only. The player view does not carry a ready terraforming reach, so yellow terraformable worlds are not drawn.

ASSUMPTION: Planet names turn on when zoom is at least NAME_ZOOM_ON_FACTOR (1.35) times the fit scale, and turn off when zoomed out below that. Overlapping names are skipped.

ASSUMPTION: The map view control and its legend sit above the map, so they stay clear of the zoom buttons and the layers panel. In the mineral views, planet names start to the right of the three bars.

ASSUMPTION: A planet hover wins over a fleet hover when both sit under the pointer, because starting fleets orbit the planet. The fleet card is shown when the pointer is on a fleet that is not on a known planet.

ASSUMPTION: An enemy fleet hover says "Seen fleet" because the player view does not carry that fleet's name. Ship count is the sum of the design counts already in the view.

ASSUMPTION: Key 0 toggles planet names on or off from whatever is currently drawn. Until 0 is pressed, names still follow the zoom threshold.

ASSUMPTION: Minefields and fleet paths start on, matching the map before UF5. Ship counts start off. Shift+0 draws a known ship count beside each visible fleet.

ASSUMPTION: The Reports button still shows every report section. F3 cycles Planets, Fleets, Battles, then closes. F10 opens Scores.

ASSUMPTION: n and p cycle owned planets by planet number, then owned fleets by fleet number. f selects the lowest-numbered owned fleet, or the lowest-numbered owned planet when a fleet is already selected.

ASSUMPTION: Delete or Backspace removes the selected waypoint of the selected owned fleet. The current-position waypoint cannot be removed. When no later waypoint is selected, Delete still removes the last waypoint.

ASSUMPTION: If the selected fleet has no next leg, comma and period change the default warp used for the next destination. With a next leg, they change that leg's warp, clamped to 1 through 10.

ASSUMPTION: The unshifted = key also zooms in, because that is the + key without Shift. Map keys pressed on Research or Reports return to the map and then apply.

ASSUMPTION: Find matches owned planets, scanned or contact planets, and owned fleets by name. Seen enemy fleets have no name in the view, so Find does not match them.

ASSUMPTION: While the shortcut help, race summary, or submit confirm is open, other hotkeys wait until that dialog closes.

ASSUMPTION: UF6 uses the four-area layout above 900 px: command left, map centre, selection summary right, messages under the map. Under 900 px the same areas stack. Resign and Back to launcher sit in a Menu so Submit turn stays prominent. Existing game e2e open that menu before those two buttons. Command-row hints stay visible and are hidden from the button name, so a planet click by name still hits only that planet.

ASSUMPTION: The layout spec treats the summary and the Production queue heading as visible when their boxes sit inside the viewport without scrolling the selection column. The messages strip sits under the map and scrolls inside its own height, so the Messages heading stays on screen.

ASSUMPTION: The production estimate endpoint returns only a total year count, so the dialog shows that total and does not invent a per-item estimate. An empty queue says "Nothing queued".

ASSUMPTION: Ship and starbase rows use the hull image when the game design catalog returns one. Installation rows have no icon in that catalog, so they stay text.

ASSUMPTION: q opens the production dialog for the selected owned planet. Esc closes that dialog. The planet panel keeps a short read-only queue summary.

ASSUMPTION: Cargo and fuel bars use design cargo and fuel capacity from the game design catalog. Colonists share the mineral cargo capacity. If the catalog is unavailable, the pane shows the amounts without a fill.

ASSUMPTION: A route leg estimate is the matching leg from the existing route estimate. The estimate does not include a per-item production breakdown. Wormhole shortcuts are described as "a wormhole is shorter" so the pane does not show an internal wormhole id.

ASSUMPTION: Shift+click still appends a waypoint with no task. The fleet pane task dropdown applies only when Add destination is used.

ASSUMPTION: After fog sampling and the zoom buttons, a rim homeworld can sit off the canvas or under the layers or zoom overlay. The map-fog spec pans that homeworld back onto a clear canvas point before the fleet-cycle clicks. Fog and the first click selecting the planet stay the same.

ASSUMPTION: Planet reports list owned planets and planets with intel. Unexplored planets stay hidden. Contact-only planets appear with "Not scanned yet" and no habitability, population, or minerals.

ASSUMPTION: A message that already carries a friendly sentence keeps that sentence. Other event types are turned into a sentence from names already in the player view. Internal ids stay out of the message list.

ASSUMPTION: The hotkeys spec waits until the new leg shows its route estimate before changing warp. The estimate can arrive after the leg first appears, and that text change is not a warp change.

ASSUMPTION: Battle plan editing covers the primary target, secondary target, attack-who, name, and tactic already stored on the plan. Extra target selectors stay when the secondary target is not None. Built-in plans stay read-only. Copy keeps the new plan in the editor until Save plan, which stores the edited copy with createBattlePlan. A custom plan that already exists on the committed player saves with updateBattlePlan. Order validation still checks each op against the committed player, so a plan created earlier in the same draft cannot be updated or deleted until the turn is submitted.

ASSUMPTION: Other players' sigils are not on the player list, so the live view adds them as the read-only derived field playerSigils. Diplomacy shows that sigil and the player colour. A team relation stays locked.

ASSUMPTION: Research keeps the per-field allocation rows as the only editable controls. The chips above them are a read-only overview of the same percents.

ASSUMPTION: Lesser-trait notes stay in the existing hover pane. The pane stays visible and asks for a hover or focus when no trait is selected. Trait notes are not printed on the trait list.

ASSUMPTION: Economy steppers show the point change from the existing economyPoints and steppedPoints formulas. The displayed cost is the change in that field's current point term. Race points and validation are unchanged.

ASSUMPTION: Open lists each saved game's year and a status label: Setup, In progress, or Finished. The Open dialog is a little wider so that row can stay on one line. New Game keeps the current steps and adds a key hint. Escape returns to the launcher unless a dialog is open. The Review section is compact cards: Universe and Victory side by side, then Players across the row so the seat table stays readable. The same summary text stays.
