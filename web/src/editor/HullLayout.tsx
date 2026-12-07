type SlotPoint = { x: number; y: number };

export function HullLayout(props: { text: string; onChange: (text: string) => void }) {
  const hull = parseHull(props.text);
  if (!hull) return null;
  const bounds = measure(hull.positions);

  function move(index: number, x: number, y: number) {
    const next = hull!.positions.map((point, pointIndex) => (pointIndex === index ? { x: snap(x), y: snap(y) } : point));
    props.onChange(writePositions(props.text, next));
  }

  return (
    <div className="layout-tab">
      <h2>Layout</h2>
      <p>Drag a tile. Positions snap to a quarter cell.</p>
      <div
        className="layout-board"
        style={{ width: bounds.width * 36, height: bounds.height * 36 }}
        onPointerMove={(event) => {
          const dragging = event.currentTarget.dataset.drag;
          if (dragging === undefined || (event.buttons & 1) === 0) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = bounds.minX + (event.clientX - rect.left) / 36;
          const y = bounds.minY + (event.clientY - rect.top) / 36;
          move(Number(dragging), x, y);
        }}
      >
        {hull.positions.map((point, index) => (
          <button
            key={index}
            type="button"
            className="layout-tile"
            style={{ left: (point.x - bounds.minX) * 36 - 16, top: (point.y - bounds.minY) * 36 - 16 }}
            onPointerDown={(event) => {
              event.currentTarget.parentElement?.setAttribute("data-drag", String(index));
            }}
            title={hull.labels[index] ?? `Slot ${index + 1}`}
            onPointerUp={(event) => {
              event.currentTarget.parentElement?.removeAttribute("data-drag");
            }}
          >
            {shortLabel(hull.labels[index], index)}
          </button>
        ))}
      </div>
    </div>
  );
}

function shortLabel(label: string | undefined, index: number): string {
  const word = (label ?? "").split(/[\s/]+/)[0] ?? "";
  return (word.slice(0, 4) || String(index + 1));
}

function snap(value: number): number {
  return Math.round(value * 4) / 4;
}

function parseHull(text: string): { positions: SlotPoint[]; labels: string[] } | null {
  try {
    const document = JSON.parse(text) as { slots?: { type?: string }[]; layout?: { slotPositions?: SlotPoint[] } };
    const positions = document.layout?.slotPositions;
    if (!Array.isArray(document.slots) || !positions || positions.length !== document.slots.length) return null;
    return { positions, labels: document.slots.map((slot) => slot.type ?? "") };
  } catch {
    return null;
  }
}

function writePositions(text: string, positions: SlotPoint[]): string {
  const document = JSON.parse(text) as { layout?: { slotPositions?: SlotPoint[] } };
  if (!document.layout) return text;
  document.layout.slotPositions = positions;
  return `${JSON.stringify(document, null, 2)}\n`;
}

function measure(positions: SlotPoint[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of positions) {
    minX = Math.min(minX, point.x - 1);
    minY = Math.min(minY, point.y - 1);
    maxX = Math.max(maxX, point.x + 1);
    maxY = Math.max(maxY, point.y + 1);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: 4, height: 4 };
  return { minX, minY, width: Math.max(4, maxX - minX), height: Math.max(4, maxY - minY) };
}
