# Ship Designer and Hull Editor UX plan

Feature branch `feature/ship-designer-ux`, cut from `main` at `bbc0a4036d4c5113d9029fb8910c4b8c20895bd8` ("Start the tech editor without a feature flag (#61)").

Each step is its own pull request into `feature/ship-designer-ux`. The final cumulative pull request from that branch into `main` is left unmerged.

## Steps

| Step | Branch | PR | Status |
| --- | --- | --- | --- |
| UX0 setup | `cursor/sdux-00-setup-55bf` | [#62](https://github.com/Adament-Loki/Jason-Stars-/pull/62) | merged |
| UX1 compact frame | `cursor/sdux-01-compact-frame-55bf` | [#63](https://github.com/Adament-Loki/Jason-Stars-/pull/63) | merged |
| UX2 compact palette | `cursor/sdux-02-compact-palette-55bf` | [#64](https://github.com/Adament-Loki/Jason-Stars-/pull/64) | merged |
| UX3 sorting and filters | `cursor/sdux-03-sorting-55bf` | [#65](https://github.com/Adament-Loki/Jason-Stars-/pull/65) | merged |
| UX4 slot actions | `cursor/sdux-04-slot-actions-55bf` | [#66](https://github.com/Adament-Loki/Jason-Stars-/pull/66) | merged |
| UX5 drag and drop | `cursor/sdux-05-drag-drop-55bf` | [#67](https://github.com/Adament-Loki/Jason-Stars-/pull/67) | merged |
| UX6 dialogs | `cursor/sdux-06-dialogs-55bf` | [#68](https://github.com/Adament-Loki/Jason-Stars-/pull/68), [#69](https://github.com/Adament-Loki/Jason-Stars-/pull/69) | merged |
| UX7 Hull Builder shell | `cursor/sdux-07-builder-shell-55bf` | [#70](https://github.com/Adament-Loki/Jason-Stars-/pull/70) | merged |
| UX8 Hull Builder canvas | `cursor/sdux-08-builder-canvas-55bf` | [#71](https://github.com/Adament-Loki/Jason-Stars-/pull/71) | merged |
| UX9 docs and acceptance | `cursor/sdux-09-docs-acceptance-55bf` | [#72](https://github.com/Adament-Loki/Jason-Stars-/pull/72) | open |

## Rebase log

None. The feature branch has not been rebased.

## Decisions

Decided by Jason on 2026-12-18.

1. Plain placement fills engine slots only (`Engine` and `ManeuverEngine`) and adds +1 on any other slot. Shift adds 4 and Ctrl fills on normal slots. Engine slots always fill. Click, double-click, keyboard placement, and keyboard drag use the same rule.
2. The Designs list stays a short list above the parts palette: at most 3 rows, collapsible. There is no Designs dropdown in the toolbar.
3. One modern flat desktop style replaces Classic Grey and Dark.
4. Hull Builder art upload stays in the Hull tab, with its attestation.

## Assumptions

ASSUMPTION: Step branches use the suffix `-55bf` required for this run, so UX0 is `cursor/sdux-00-setup-55bf`. The feature branch name stays `feature/ship-designer-ux` so a push to it runs CI.

ASSUMPTION: `web/e2e/sdux-baseline.spec.ts` records page scroll size and the count of part rows that intersect the components list. It does not fail on those measurements. Later steps compare against the screenshots `sdux-baseline-designer-1280.png`, `sdux-baseline-editor-1280.png`, and `sdux-baseline-builder-1280.png`.

ASSUMPTION: UX0 does not change designer or Hull Builder behavior. The baseline is the designer on `main` at `bbc0a40`.

ASSUMPTION: The baseline spec creates `/opt/cursor/artifacts` when it is missing, so the same spec can run in CI.

ASSUMPTION: UX1 moves Help, Close, Preview as, and Hull Builder into the toolbar overflow menu named More. Existing specs that clicked those controls now open More first.

ASSUMPTION: The designer frame uses the full window width. The earlier 1440 px cap is gone so the three panes can fit at 1280×720.

ASSUMPTION: A saved Classic or Dark choice was never written by this designer. UX1 still clears `designer.theme` if that key is present.

ASSUMPTION: Clicking a validation message does not focus a slot today, so the status bar only expands the message list.

ASSUMPTION: UX2 keeps the Sort control on the Components header so "Fits selected slot" and "Show locked" stay on one 24 px row. The select keeps the accessible name "Sort parts".

ASSUMPTION: Grid tiles show the part name, and rows keep the existing headline so `designer.spec.ts` can still find `Laser ·`.

ASSUMPTION: A category that does not fit on the chip row moves into the More categories menu. The menu opens below the chip row.

ASSUMPTION: Tech sort uses the highest required tech level, then `sortNumber`. The previous designer sorted tech by `sortNumber` only.

ASSUMPTION: With no category selected, key-stat sort groups parts by category and then orders each group by that category's key stat. A missing key stat falls back to `sortNumber`.

ASSUMPTION: Scanner range, cargo bonus, bomb kill rate, mine rates, and packet speed are not on the current part card. The parts response adds an optional `keyStat` number for those values. Design rules are unchanged.

ASSUMPTION: Turning the Fits selected slot chip off is remembered. Selecting another slot does not turn the chip back on until the user turns it on again.

ASSUMPTION: Name sort still shows mass in the value column. Other sorts show that column's value.

ASSUMPTION: The Fits selected slot chip and Show locked sit on the Components header so the sort headers do not drop the palette below 16 visible rows at 1280×720. The header shows "Fits" and "Locked". The accessible names stay "Fits selected slot" and "Show locked".

ASSUMPTION: UX4 changes click placement only. Drag amounts stay as they are until UX5. A plain click with a part armed adds 1 on a normal slot and fills an Engine or ManeuverEngine slot.

ASSUMPTION: The slot-action test uses a new Battleship design, because the default Scout has no Weapon slot and every Scout slot holds at most 1.

ASSUMPTION: Arrow-key focus selects a slot and does not place the armed part. Placement happens on click.

ASSUMPTION: Esc clears the armed part and the selected slot, so the next part click arms the part instead of placing it on the previously selected slot.

ASSUMPTION: The context menu labels a move target with the slot type and its 1-based hull index. On a Battleship the second Weapon slot is "Weapon slot 6".

ASSUMPTION: Closing a context-menu action returns focus to the slot, so Ctrl+Z still reaches the designer.

ASSUMPTION: A plain drag off a filled slot removes the whole stack. Ctrl removes 1 and Shift removes 4 on a normal slot. An engine slot always clears.

ASSUMPTION: The empire designer test uses Space Station for a Weapon slot larger than 4, and Scout for the engine fill, because Battleship is not available in that host. The standalone test uses Battleship.

ASSUMPTION: Keyboard grab announces the slot type and its 1-based hull index. Enter and Space both place by the shared placement rule.

ASSUMPTION: The demo census reports 0 ships on every starter design. The delete-confirm test rewrites the designs response so Scout shows 3 existing ships, then cancels the dialog. The delete request itself is unchanged.

ASSUMPTION: Help is a non-blocking side sheet named Designer help. It does not use a modal dialog, so the designer stays usable while it is open.

ASSUMPTION: Save results and load errors appear in the status bar. The earlier banner above the designer is gone.

ASSUMPTION: The Help test opens the toolbar button named More with an exact match, because the palette also has a More categories button.

ASSUMPTION: UX7 keeps the Hull Builder palette drag, zoom, pan, and arrow-key nudge as they are. Canvas move, resize, paint, and zoom-aware drop maths stay in UX8.

ASSUMPTION: Hull JSON still restores only the name, slots, tech, and requirements. The Hull tab writes size class, size rank, cargo, fuel, and cost into the saved document. Loading a pack hull restores those fields.

ASSUMPTION: Changing size class also sets size rank from the library map: small 1, medium 2, cruiser 3, large 4, capital 5. Size rank stays editable.

ASSUMPTION: Pack create, rename, delete, save to file, and load from file sit in the builder Pack actions menu. The pack and hull selectors stay on the toolbar.

ASSUMPTION: Requirements stay available without Preview as. The requirements test still ticks Preview as, and it opens the Requirements and Advanced tabs.

ASSUMPTION: Builder Ctrl+Z, Ctrl+Y, and Ctrl+Shift+Z run on the window while the Hull Builder is open, and they stop the designer undo handler.

ASSUMPTION: UX8 keeps the builder tile size at 96 by 48 px and the existing cell origin, and draws each slot with its tint, marker, and count. Pointer positions convert through the current zoom and pan before the quarter-cell snap.

ASSUMPTION: Plain wheel pans the builder canvas. Ctrl+wheel and the zoom buttons change zoom. The earlier hull builder test now holds Control while wheeling.

ASSUMPTION: A plain drag on empty canvas starts a marquee. Pan uses the middle button or Space+drag. Clicking an armed palette type, then the canvas, places that type. Enter on a focused palette type places it at the canvas centre.

ASSUMPTION: New design refreshes the hull list, so a hull saved in the Hull Builder appears in the picker without reloading the editor. The hull list request bypasses the browser cache, because `GET /hulls` is marked cacheable for 30 seconds and a just-saved hull would otherwise be missing.

ASSUMPTION: UX9 documents the designer in `docs/ship-designer-ux.md` and adds a UX note to `docs/specs/ship-designer-spec.md` section 17. Design rules stay as they are.

ASSUMPTION: The acceptance edit uses Battleship in Ship Editor and Destroyer in Ship Designer. Destroyer is the demo-race ship that has both an Engine slot and a Weapon slot. Destroyer's Weapon slot holds 1, so the quantity step adds armor and raises that Armor slot from 1 to 2.

ASSUMPTION: `sdux-baseline.spec.ts` rewrites the baseline screenshot files whenever it runs. The UX0 measurements stay in the baseline table: 2 visible part rows at 1280×720. The acceptance screenshots are the redesigned screens.

## Baseline at 1280×720

Recorded by `web/e2e/sdux-baseline.spec.ts` on the UX0 branch, after the first part row is visible. The page itself did not scroll. Only 2 part rows intersected the components list.

| Screen | Page scroll height | Client height | Visible part rows |
| --- | --- | --- | --- |
| Ship Designer | 720 | 720 | 2 |
| Ship Editor | 720 | 720 | 2 |
| Hull Builder | 720 | 720 | — |
