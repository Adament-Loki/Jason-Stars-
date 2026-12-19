export function HelpSheet(props: { onClose: () => void }) {
  return (
    <aside className="help-sheet" aria-label="Designer help">
      <header className="dialog-header">
        <h2>Designer help</h2>
        <button type="button" onClick={props.onClose}>Close</button>
      </header>
      <h3>Mouse</h3>
      <p>Click a slot to select it. Click a part to arm it, then click a slot to place it. Double-click a part to place it in the first open compatible slot. Wheel over a filled slot changes the quantity by 1. Shift and the wheel change it by 4. Right-click a slot for Fill, quantity, and Move to.</p>
      <h3>Drag</h3>
      <p>Drag a part onto a slot. Drop or click: +1 (engine slots: fill). Shift: +4. Ctrl: fill. Engine slots always fill. Drag a filled slot to another compatible slot to move or swap it. Drag a filled slot onto the palette or off the hull to remove it. Esc cancels a drag.</p>
      <h3>Keyboard</h3>
      <p>Arrows move across the hull. Enter or Space places the armed part by the placement rule. G grabs the focused part, arrows move the grab, Enter drops, and Esc cancels. Delete clears a slot. Type a number to set the quantity. Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes, and Ctrl+S saves. Slash focuses the part search. Question mark opens this sheet. Esc closes it.</p>
    </aside>
  );
}
