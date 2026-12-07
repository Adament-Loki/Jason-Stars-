import type { DesignSlot } from "@jason-stars/contracts";
import type { HullCard, PartCard } from "./api";
import { slotCode, slotLabel } from "./labels";

export function HullSchematic(props: {
  hull: HullCard;
  slots: DesignSlot[];
  parts: PartCard[];
  selected: number | null;
  armed: string | null;
  onSelect: (index: number) => void;
  onQuantity: (index: number, quantity: number) => void;
}) {
  const layout = props.hull.layout;
  const positions = layout?.slotPositions ?? props.hull.slots.map((_, index) => ({ x: index, y: 0 }));
  const bounds = measure(positions, layout?.cargo ?? null, layout?.spaceDock ?? null);
  const tile = Math.max(48, Math.min(80, Math.floor(520 / Math.max(bounds.width, 1))));
  const selected = props.selected === null ? null : props.slots.find((slot) => slot.slotIndex === props.selected) ?? null;
  const capacity = props.selected === null ? 0 : props.hull.slots[props.selected]?.count ?? 0;

  return (
    <div className="schematic-wrap">
      <div
        className="schematic"
        role="grid"
        aria-label={`${props.hull.name} slots`}
        style={{ width: bounds.width * tile, height: bounds.height * tile }}
      >
        {props.hull.slots.map((slot, index) => {
          const point = positions[index] ?? { x: index, y: 0 };
          const filled = props.slots.find((item) => item.slotIndex === index && item.partId && item.quantity > 0);
          const part = filled?.partId ? props.parts.find((item) => item.id === filled.partId) : undefined;
          return (
            <button
              key={index}
              type="button"
              role="gridcell"
              className={filled ? "tile filled" : "tile"}
              aria-selected={props.selected === index}
              aria-label={tileLabel(slot.type, slot.count, filled?.quantity ?? 0, part?.name)}
              style={{
                width: tile - 4,
                height: tile - 4,
                left: (point.x - 0.5 - bounds.minX) * tile,
                top: (point.y - 0.5 - bounds.minY) * tile,
              }}
              onClick={() => props.onSelect(index)}
            >
              <span className="tile-name">{part ? part.name : slotLabel(slot.type)}</span>
              <span className={slot.required && !filled ? "tile-count need" : "tile-count"}>
                {filled ? `${filled.quantity} of ${slot.count}` : slot.required ? `needs ${slot.count}` : `up to ${slot.count}`}
              </span>
              <span className={`tile-code cat-${categoryKey(part?.category ?? slot.type)}`}>{slotCode(part?.slotType ?? slot.type)}</span>
            </button>
          );
        })}
      </div>
      {selected?.partId && props.selected !== null ? (
        <div className="qty" aria-label="Quantity">
          <button type="button" onClick={() => props.onQuantity(props.selected!, selected.quantity - 1)}>-</button>
          <input
            aria-label="Quantity"
            inputMode="numeric"
            value={selected.quantity}
            onChange={(event) => props.onQuantity(props.selected!, Number(event.target.value))}
          />
          <button type="button" onClick={() => props.onQuantity(props.selected!, selected.quantity + 1)}>+</button>
          <span>of {capacity}</span>
        </div>
      ) : null}
      {props.armed ? <p className="armed">Click a highlighted slot to fill it.</p> : null}
    </div>
  );
}

function tileLabel(type: string, count: number, quantity: number, name?: string): string {
  if (name && quantity > 0) return `${type} slot, ${quantity} of ${count} ${name}`;
  return `${type} slot, empty, up to ${count}`;
}

function categoryKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, "");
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
