# Ship Designer and Hull Builder UX

This note describes the compact designer after the UX redesign. Design rules, save rules, and the API stay as in `docs/specs/ship-designer-spec.md`.

Ship Designer is the in-game host. Ship Editor is the standalone host and is the only host that offers the Hull Builder.

## Layout

The designer fills the window. The minimum target is 1280×720, with no page scroll. The same three panes stay side by side at 1024×768.

- Toolbar, 32 px: Ships, Starbases, Name, Save, Cancel, Copy, Delete, New design..., and More.
- More holds Preview as (Ship Editor), Hull Builder or Design (Ship Editor), Help, and Close.
- Left pane, 300 px by default, drag between 240 and 440, or collapse to 40 px. The short Designs list sits above the parts palette.
- Centre: hull schematic, slot bar, and the status bar.
- Stats pane, 240 px by default, drag between 200 and 320, or collapse.

The Hull Builder uses the same window: a builder toolbar, a slot palette on the left, the canvas in the middle, and an inspector on the right with Hull, Slot, Requirements, and JSON tabs.

## Designs list

The Designs list stays above the parts palette. It shows at most 3 rows and can be hidden. Search is a toggle on the list header. New design..., Copy, and Delete sit under the list. There is no Designs dropdown in the toolbar.

## Flat style

Classic Grey and Dark are gone. One flat desktop style remains. A saved `designer.theme` value is cleared.

| Token | Value |
| --- | --- |
| Background | `#F3F5F8` |
| Surface | `#FFFFFF` |
| Surface alt | `#E9EDF2` |
| Border | `#D3D9E1` |
| Strong border | `#B8C1CC` |
| Text | `#1B2430` |
| Muted text | `#5B6776` |
| Accent | `#2563EB` |
| Accent soft | `#E3ECFD` |
| Selection | `#DCE8FC` |
| Ok | `#15803D` |
| Warning | `#B45309` |
| Error | `#B91C1C` |
| Canvas | `#a6a6a6` |
| Radius | 4 px, 6 px for dialogs and menus |

Buttons and inputs are 24 px high with a 1 px border. Hover uses the surface-alt fill. A pressed or selected control uses the accent-soft fill and the accent border. Focus is a 2 px accent ring. Floating layers use one soft shadow: `0 4px 16px rgba(15,23,42,.16)`. Body text is 12 px on the system UI stack. Slot tiles keep their type tints, markers, and labels.

## Placement rule

Engine slots are `Engine` and `ManeuverEngine`. Every other slot is a normal slot. A plain placement fills an engine slot and adds 1 on a normal slot. Adding stops at the slot capacity. A different part replaces the stack with the amount from this table.

| Action | Engine slot | Normal slot |
| --- | --- | --- |
| Plain drop, click, double-click, Enter, or Space | fill | +1 |
| Shift drop, Shift-click, Shift+Enter, or Shift+Space | fill | +4 |
| Ctrl or Cmd drop, click, or Enter | fill | fill |
| Slot bar Fill, context menu Fill, or Shift-click a filled slot with nothing armed | fill | fill |

The drag badge shows `fill N`, `+1`, or `+4` for the slot under the pointer. A plain drag off a filled slot removes the whole stack. Ctrl-drag off removes 1 and Shift-drag off removes 4 on a normal slot. Any drag off an engine slot removes the whole stack. The slot bar, the wheel, and a typed number are manual quantity edits on every slot. E12 and E13 still flag a partial engine.

## Mouse

- Click a slot to select it.
- Click a part to arm it, then click a slot to place it.
- Double-click a part to place it in the first open compatible slot.
- Wheel over a filled slot changes the quantity by 1. Shift and the wheel change it by 4.
- Right-click a slot for Fill, quantity, Add 1, Remove 1, Remove all, Move to, and part details.
- Ctrl-click a filled slot with nothing armed clears it.
- Shift-click a filled slot with nothing armed fills it.
- Drag the palette or stats splitter to resize that pane.

## Drag

- Drag a part onto a slot. The badge follows the placement rule.
- Drag a filled slot onto another compatible slot to move or swap it.
- Drag a filled slot onto the palette or off the hull to remove it.
- Esc cancels a drag.

## Keyboard

- Arrow keys move across the hull.
- Enter or Space places the armed part by the placement rule. Shift adds 4 on a normal slot. Ctrl fills.
- `G` grabs the focused part. Arrows move the grab. Enter drops it. Esc cancels.
- Delete or Backspace clears the selected slot.
- `+` or `=` raises the selected quantity by 1. `-` or `_` lowers it by 1.
- Type a number to set the quantity.
- Ctrl+Z undoes. Ctrl+Shift+Z or Ctrl+Y redoes. Ctrl+S saves.
- `/` focuses the part search.
- `?` opens Designer help. Esc closes it.
- `i` on a focused part pins its details. `i` with a slot selected opens the fitted part.
- Arrow keys on a splitter resize that pane.
- A dialog closes on Esc or a backdrop click. Tab stays inside it. Hull picker arrows move the highlight and Enter picks the hull.

## Sorting and filters

The parts palette has search, category chips, Fits selected slot, Show locked, and a Rows or Grid view. Categories that do not fit move into More categories. Column headers sort by Name, Mass, Cost, Tech, or Key stat. Clicking the active header reverses the order. Name sort shows mass in the value column. Other sorts show that column's value.

## Hull Builder

The builder is available only in Ship Editor.

- Drag a slot type onto the canvas. A snapped preview follows the pointer.
- Click a palette type, then click the canvas, to place it.
- Enter on a focused palette type places it at the canvas centre.
- Drag a placed slot to move it. The position snaps to a quarter cell and shows alignment guides.
- Cargo and Space dock boxes can be selected, moved, and resized with the corner handle.
- Shift-click adds a slot to the selection. A drag on empty canvas draws a marquee.
- Delete or Backspace removes the selection.
- Arrow keys nudge the selection by a quarter cell. Shift and an arrow nudge by one cell.
- Paint, or Alt while dropping, changes a slot type.
- Zoom in and Zoom out change zoom. Ctrl+wheel or Cmd+wheel also zooms. Zoom stays between 50% and 200%.
- A plain wheel pans. The middle button or Space+drag also pans.
- Ctrl+Z undoes. Ctrl+Y or Ctrl+Shift+Z redoes.
- The Hull tab holds class name, kind, size, mass, armor, cargo, fuel, cost, and art upload. Art upload needs the attestation checkbox.
- Pack create, rename, delete, save to file, and load from file are in Pack actions.

## Stored preferences

| Key | What it stores |
| --- | --- |
| `designer.layout` | Left pane width, stats pane width, collapsed panes, and whether the Designs list is hidden |
| `designer.components` | Category, sort, sort direction, Fits override, Show locked, and Rows or Grid |
| `designer.designsCollapsed` | Older hidden-list flag, read only when `designer.layout` is missing |
| `designer.theme` | Cleared on load. The designer no longer reads a theme choice |
