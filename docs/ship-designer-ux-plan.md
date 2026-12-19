# Ship Designer and Hull Editor UX plan

Feature branch `feature/ship-designer-ux`, cut from `main` at `bbc0a4036d4c5113d9029fb8910c4b8c20895bd8` ("Start the tech editor without a feature flag (#61)").

Each step is its own pull request into `feature/ship-designer-ux`. The final cumulative pull request from that branch into `main` is left unmerged.

## Steps

| Step | Branch | PR | Status |
| --- | --- | --- | --- |
| UX0 setup | `cursor/sdux-00-setup-55bf` | [#62](https://github.com/Adament-Loki/Jason-Stars-/pull/62) | merged |
| UX1 compact frame | `cursor/sdux-01-compact-frame-55bf` | [#63](https://github.com/Adament-Loki/Jason-Stars-/pull/63) | merged |
| UX2 compact palette | `cursor/sdux-02-compact-palette-55bf` | [#64](https://github.com/Adament-Loki/Jason-Stars-/pull/64) | open |
| UX3 sorting and filters | `cursor/sdux-03-sorting-55bf` | | not started |
| UX4 slot actions | `cursor/sdux-04-slot-actions-55bf` | | not started |
| UX5 drag and drop | `cursor/sdux-05-drag-drop-55bf` | | not started |
| UX6 dialogs | `cursor/sdux-06-dialogs-55bf` | | not started |
| UX7 Hull Builder shell | `cursor/sdux-07-builder-shell-55bf` | | not started |
| UX8 Hull Builder canvas | `cursor/sdux-08-builder-canvas-55bf` | | not started |
| UX9 docs and acceptance | `cursor/sdux-09-docs-acceptance-55bf` | | not started |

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

## Baseline at 1280×720

Recorded by `web/e2e/sdux-baseline.spec.ts` on the UX0 branch, after the first part row is visible. The page itself did not scroll. Only 2 part rows intersected the components list.

| Screen | Page scroll height | Client height | Visible part rows |
| --- | --- | --- | --- |
| Ship Designer | 720 | 720 | 2 |
| Ship Editor | 720 | 720 | 2 |
| Hull Builder | 720 | 720 | — |
