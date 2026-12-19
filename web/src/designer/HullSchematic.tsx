import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { DesignSlot, DesignSpec } from "@jason-stars/contracts";
import { PartIcon } from "../research/icon";
import type { HullCard, PartCard } from "./api";
import { slotAcceptsType, spatialNeighbor, type QuantityMode } from "./edits";
import { dockText, formatKt, slotPaint } from "./slotStyle";

export type SlotClick = { shiftKey: boolean; ctrlKey: boolean };

export function HullSchematic(props: {
  hull: HullCard;
  slots: DesignSlot[];
  parts: PartCard[];
  spec: DesignSpec | null;
  selected: number | null;
  armed: string | null;
  drag: { slotType: string | null; over: number | null; ghost: number | null } | null;
  onSelect: (index: number) => void;
  onSlotClick: (index: number, click: SlotClick) => void;
  onPlace: (index: number, shift: boolean, ctrl: boolean) => void;
  onQuantity: (index: number, quantity: number, coalesce?: boolean) => void;
  onRemove: (index: number, mode: QuantityMode) => void;
  onSlotPointerDown: (index: number, event: ReactPointerEvent<HTMLButtonElement>) => void;
  onContext: (index: number, x: number, y: number) => void;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const digits = useRef("");
  const digitTimer = useRef(0);
  const layout = props.hull.layout;
  const positions = layout?.slotPositions ?? props.hull.slots.map((_, index) => ({ x: index, y: 0 }));
  const bounds = measure(positions, layout?.cargo ?? null, layout?.spaceDock ?? null);
  const [tile, setTile] = useState(48);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      const width = Math.max(1, node.clientWidth - 8);
      const height = Math.max(1, node.clientHeight - 8);
      const next = Math.floor(Math.min(width / Math.max(bounds.width, 1), height / Math.max(bounds.height, 1)));
      setTile(Math.max(40, Math.min(80, next)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [bounds.width, bounds.height]);

  useEffect(() => {
    const nodes = buttons.current.filter((node): node is HTMLButtonElement => node !== null);
    const onWheel = (event: WheelEvent) => {
      const node = event.currentTarget;
      if (!(node instanceof HTMLElement)) return;
      const index = Number(node.dataset.slotIndex);
      const current = propsRef.current;
      const fitted = current.slots.find((slot) => slot.slotIndex === index && slot.partId && slot.quantity > 0);
      if (!fitted) return;
      event.preventDefault();
      current.onSelect(index);
      const step = event.shiftKey ? 4 : 1;
      current.onQuantity(index, fitted.quantity + (event.deltaY < 0 ? step : -step));
    };
    for (const node of nodes) node.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      for (const node of nodes) node.removeEventListener("wheel", onWheel);
    };
  }, [props.hull.id, props.hull.slots.length]);
  const selected = props.selected === null ? null : props.slots.find((slot) => slot.slotIndex === props.selected) ?? null;
  const capacity = props.selected === null ? 0 : props.hull.slots[props.selected]?.count ?? 0;

  function focusSlot(index: number) {
    props.onSelect(index);
    buttons.current[index]?.focus();
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const host = event.target instanceof HTMLElement ? event.target.closest("[data-slot-index]") : null;
    const current = host instanceof HTMLElement ? Number(host.dataset.slotIndex) : props.selected;
    if (current === null || !Number.isInteger(current)) return;
    const direction = event.key === "ArrowLeft" ? "left" : event.key === "ArrowRight" ? "right" : event.key === "ArrowUp" ? "up" : event.key === "ArrowDown" ? "down" : null;
    if (direction) {
      event.preventDefault();
      focusSlot(spatialNeighbor(positions, current, direction));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onPlace(current, event.shiftKey, event.ctrlKey || event.metaKey);
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      props.onRemove(current, "fill");
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      const filled = props.slots.find((slot) => slot.slotIndex === current);
      if (filled) props.onQuantity(current, filled.quantity + 1);
      return;
    }
    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      const filled = props.slots.find((slot) => slot.slotIndex === current);
      if (filled) props.onQuantity(current, filled.quantity - 1);
      return;
    }
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      digits.current += event.key;
      window.clearTimeout(digitTimer.current);
      const typed = Number(digits.current);
      props.onQuantity(current, typed, digits.current.length > 1);
      digitTimer.current = window.setTimeout(() => {
        digits.current = "";
      }, 700);
    }
  }

  return (
    <>
    <div className="schematic-wrap" ref={wrap}>
      <div
        className="schematic"
        role="grid"
        tabIndex={0}
        aria-label={`${props.hull.name} slots`}
        style={{ width: bounds.width * tile, height: bounds.height * tile }}
        onKeyDown={onKey}
      >
        {layout?.cargo ? (
          <div className="area" data-area="cargo" style={boxStyle(layout.cargo, bounds, tile, slotPaint("Cargo"))}>
            <span className="marker">{slotPaint("Cargo").marker}</span>
            <span>Cargo</span>
            <span>{formatKt(props.spec?.cargo ?? 0)}</span>
          </div>
        ) : null}
        {layout?.spaceDock ? (
          <div className={`area${layout.spaceDock.round ? " round" : ""}`} data-area="dock" style={boxStyle(layout.spaceDock, bounds, tile, slotPaint("SpaceDock"))}>
            <span className="marker">{slotPaint("SpaceDock").marker}</span>
            <span>Space Dock</span>
            <span>{dockText(props.spec?.utility.dockCapacity ?? null)}</span>
          </div>
        ) : null}
        {props.hull.slots.map((slot, index) => {
          const point = positions[index] ?? { x: index, y: 0 };
          const filled = props.slots.find((item) => item.slotIndex === index && item.partId && item.quantity > 0);
          const part = filled?.partId ? props.parts.find((item) => item.id === filled.partId) : undefined;
          const paint = slotPaint(slot.type);
          const accepts = props.drag ? slotAcceptsType(slot.type, props.drag.slotType) : false;
          const className = [
            "tile",
            filled ? "filled" : "",
            props.drag && accepts ? "compatible" : "",
            props.drag && !accepts ? "incompatible" : "",
            props.drag?.over === index ? "drop-over" : "",
          ].filter(Boolean).join(" ");
          return (
            <button
              key={index}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="gridcell"
              data-slot-index={index}
              data-marker={paint.marker}
              className={className}
              aria-selected={props.selected === index}
              aria-label={tileLabel(slot.type, slot.count, filled?.quantity ?? 0, part?.name)}
              title={part?.name}
              style={{
                width: tile - 4,
                height: tile - 4,
                left: (point.x - 0.5 - bounds.minX) * tile,
                top: (point.y - 0.5 - bounds.minY) * tile,
                ["--tile-fill" as string]: paint.fill,
                color: paint.ink,
              }}
              onClick={(event) => props.onSlotClick(index, { shiftKey: event.shiftKey, ctrlKey: event.ctrlKey || event.metaKey })}
              onPointerDown={(event) => props.onSlotPointerDown(index, event)}
              onContextMenu={(event) => {
                event.preventDefault();
                props.onContext(index, event.clientX, event.clientY);
              }}
            >
              {filled && tile >= 56 ? (
                <>
                  <span
                    className="tile-step minus"
                    role="button"
                    aria-label={`Remove one from ${slot.type} slot`}
                    onClick={(event) => {
                      event.stopPropagation();
                      props.onQuantity(index, filled.quantity - 1);
                    }}
                  >−</span>
                  <span
                    className="tile-step plus"
                    role="button"
                    aria-label={`Add one to ${slot.type} slot`}
                    onClick={(event) => {
                      event.stopPropagation();
                      props.onQuantity(index, filled.quantity + 1);
                    }}
                  >+</span>
                </>
              ) : null}
              <span className="marker">{paint.marker}</span>
              {part ? <PartIcon image={part.image} size="tile" category={part.category} /> : null}
              <span className={slot.required && !filled ? "tile-count need" : "tile-count"}>
                {props.drag?.over === index && props.drag.ghost !== null ? `${props.drag.ghost} of ${slot.count}` : filled ? `${filled.quantity} of ${slot.count}` : slot.required ? `needs ${slot.count}` : `up to ${slot.count}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
      <div className="slot-bar" aria-label="Slot bar">
        {selected?.partId && props.selected !== null ? (
          <>
            <span>{props.hull.slots[props.selected]?.type}</span>
            <span>{props.parts.find((item) => item.id === selected.partId)?.name ?? selected.partId}</span>
            <button type="button" aria-label="Decrease quantity" onClick={() => props.onQuantity(props.selected!, selected.quantity - 1)}>−</button>
            <input
              id="slot-quantity"
              aria-label="Quantity"
              inputMode="numeric"
              value={selected.quantity}
              onChange={(event) => props.onQuantity(props.selected!, Number(event.target.value))}
            />
            <button type="button" aria-label="Increase quantity" onClick={() => props.onQuantity(props.selected!, selected.quantity + 1)}>+</button>
            <span>of {capacity}</span>
            <button type="button" onClick={() => props.onQuantity(props.selected!, capacity)}>Fill</button>
            <button type="button" onClick={() => props.onRemove(props.selected!, "fill")}>Remove</button>
          </>
        ) : (
          <span className="slot-bar-hint">{props.selected === null ? "Select a slot" : "Empty slot"}</span>
        )}
      </div>
      {props.armed ? <p className="armed">Click a slot to place the armed part. Engine slots fill. Shift adds four. Ctrl fills.</p> : null}
    </>
  );
}

function tileLabel(type: string, count: number, quantity: number, name?: string): string {
  if (name && quantity > 0) return `${type} slot, ${quantity} of ${count} ${name}`;
  return `${type} slot, empty, up to ${count}`;
}

function boxStyle(
  box: { x: number; y: number; w: number; h: number },
  bounds: { minX: number; minY: number },
  tile: number,
  paint: { fill: string; ink: string },
): Record<string, string | number> {
  return {
    width: box.w * tile - 4,
    height: box.h * tile - 4,
    left: (box.x - box.w / 2 - bounds.minX) * tile,
    top: (box.y - box.h / 2 - bounds.minY) * tile,
    ["--tile-fill" as string]: paint.fill,
    color: paint.ink,
  };
}

function measure(
  positions: { x: number; y: number }[],
  cargo: { x: number; y: number; w: number; h: number } | null,
  dock: { x: number; y: number; w: number; h: number } | null,
) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const boxes = positions.map((point) => ({ x: point.x, y: point.y, w: 1, h: 1 }));
  if (cargo) boxes.push(cargo);
  if (dock) boxes.push(dock);
  for (const box of boxes) {
    minX = Math.min(minX, box.x - box.w / 2);
    minY = Math.min(minY, box.y - box.h / 2);
    maxX = Math.max(maxX, box.x + box.w / 2);
    maxY = Math.max(maxY, box.y + box.h / 2);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: 1, height: 1 };
  return { minX, minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}
