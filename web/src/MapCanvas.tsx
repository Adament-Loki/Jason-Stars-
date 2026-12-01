import { useEffect, useRef } from "react";
import type { Planet, Universe } from "@jason-stars/contracts";

type View = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

const PAD = 36;
const CLICK_SLOP = 4;

export function MapCanvas({
  universe,
  selectedId,
  onSelect,
}: {
  universe: Universe;
  selectedId: string | null;
  onSelect: (planet: Planet) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>({ scale: 1, offsetX: 0, offsetY: 0 });
  const fitScaleRef = useRef(1);
  const drawRef = useRef<() => void>(() => {});
  const fitRef = useRef<() => void>(() => {});
  const dragRef = useRef<Drag | null>(null);

  drawRef.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 2 || height < 2) return;

    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.floor(width * dpr);
    const pixelHeight = Math.floor(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(context, width, height, universe, viewRef.current, selectedId);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const fit = () => {
      const next = fitView(canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
      if (!next) return;
      fitScaleRef.current = next.scale;
      viewRef.current = next;
      drawRef.current();
    };

    fitRef.current = fit;
    fit();
    const observer = new ResizeObserver(() => fit());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [universe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAt(
        viewRef.current,
        fitScaleRef.current,
        event.clientX - rect.left,
        event.clientY - rect.top,
        event.deltaY < 0 ? 1.12 : 1 / 1.12,
      );
      drawRef.current();
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    drawRef.current();
  }, [selectedId]);

  function zoomFromCenter(factor: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    zoomAt(
      viewRef.current,
      fitScaleRef.current,
      canvas.clientWidth / 2,
      canvas.clientHeight / 2,
      factor,
    );
    drawRef.current();
  }

  return (
    <div className="map-stage">
      <canvas
        ref={canvasRef}
        aria-label={`${universe.size.name} universe, ${universe.size.x} by ${universe.size.y} light years, ${universe.planets.length} planets, opposite edges connected`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            originX: event.clientX,
            originY: event.clientY,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          if (!drag.moved) {
            const dx = event.clientX - drag.originX;
            const dy = event.clientY - drag.originY;
            if (dx * dx + dy * dy < CLICK_SLOP * CLICK_SLOP) return;
            drag.moved = true;
          }
          viewRef.current.offsetX += event.clientX - drag.x;
          viewRef.current.offsetY += event.clientY - drag.y;
          drag.x = event.clientX;
          drag.y = event.clientY;
          drawRef.current();
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          dragRef.current = null;
          if (drag.moved) return;
          const canvas = canvasRef.current;
          if (!canvas) return;
          const planet = planetAt(canvas, universe, viewRef.current, event.clientX, event.clientY);
          if (planet) onSelect(planet);
        }}
        onPointerCancel={(event) => {
          if (dragRef.current?.id === event.pointerId) dragRef.current = null;
        }}
      />
      <div className="zoom">
        <button type="button" onClick={() => zoomFromCenter(1.25)}>
          Zoom in
        </button>
        <button type="button" onClick={() => zoomFromCenter(1 / 1.25)}>
          Zoom out
        </button>
        <button type="button" onClick={() => fitRef.current()}>
          Fit
        </button>
      </div>
    </div>
  );
}

type Drag = {
  id: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  moved: boolean;
};

function planetAt(
  canvas: HTMLCanvasElement,
  universe: Universe,
  view: View,
  clientX: number,
  clientY: number,
): Planet | null {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const reach = Math.max(6, planetRadius(view) + 2);
  const reach2 = reach * reach;
  let best: Planet | null = null;
  let bestDistance = reach2;
  const copies = visibleCopies(view, canvas.clientWidth, canvas.clientHeight, universe.size);

  for (const planet of universe.planets) {
    for (let copyX = copies.xMin; copyX <= copies.xMax; copyX += 1) {
      for (let copyY = copies.yMin; copyY <= copies.yMax; copyY += 1) {
      const { sx, sy } = toScreen(
        planet.x + copyX * universe.size.x,
        planet.y + copyY * universe.size.y,
        universe.size.y,
        view,
      );
      const dx = sx - x;
      const dy = sy - y;
      const distance = dx * dx + dy * dy;
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = planet;
      }
      }
    }
  }

  return best;
}

function planetRadius(view: View): number {
  return Math.min(2.5, Math.max(0.8, 5 * view.scale * 0.28));
}

type Copies = { xMin: number; xMax: number; yMin: number; yMax: number };

function visibleCopies(
  view: View,
  width: number,
  height: number,
  size: { x: number; y: number; wrapX: boolean; wrapY: boolean },
): Copies {
  const worldLeft = (0 - view.offsetX) / view.scale;
  const worldRight = (width - view.offsetX) / view.scale;
  const yAt = (screenY: number) => size.y - (screenY - view.offsetY) / view.scale;
  const worldTop = yAt(0);
  const worldBottom = yAt(height);
  const lowY = Math.min(worldTop, worldBottom);
  const highY = Math.max(worldTop, worldBottom);
  return {
    xMin: size.wrapX ? Math.floor(worldLeft / size.x) : 0,
    xMax: size.wrapX ? Math.floor((worldRight - 1e-9) / size.x) : 0,
    yMin: size.wrapY ? Math.floor(lowY / size.y) : 0,
    yMax: size.wrapY ? Math.floor(highY / size.y) : 0,
  };
}

function toScreen(x: number, y: number, extentY: number, view: View): { sx: number; sy: number } {
  return {
    sx: view.offsetX + x * view.scale,
    sy: view.offsetY + (extentY - y) * view.scale,
  };
}

function fitView(width: number, height: number, extentX: number, extentY: number): View | null {
  if (width < 2 || height < 2 || extentX <= 0 || extentY <= 0) return null;
  const scale = Math.min((width - PAD * 2) / extentX, (height - PAD * 2) / extentY);
  return {
    scale,
    offsetX: (width - extentX * scale) / 2,
    offsetY: (height - extentY * scale) / 2,
  };
}

function zoomAt(view: View, fitScale: number, x: number, y: number, factor: number): void {
  const next = clamp(view.scale * factor, fitScale * 0.85, fitScale * 48);
  const ratio = next / view.scale;
  view.offsetX = x - (x - view.offsetX) * ratio;
  view.offsetY = y - (y - view.offsetY) * ratio;
  view.scale = next;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function paint(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  universe: Universe,
  view: View,
  selectedId: string | null,
): void {
  const extentX = universe.size.x;
  const extentY = universe.size.y;
  const wrapX = universe.size.wrapX;
  const wrapY = universe.size.wrapY;
  const project = (x: number, y: number) => toScreen(x, y, extentY, view);
  const worldLeft = wrapX ? (0 - view.offsetX) / view.scale : 0;
  const worldRight = wrapX ? (width - view.offsetX) / view.scale : extentX;
  const yAt = (screenY: number) => extentY - (screenY - view.offsetY) / view.scale;
  const worldTop = wrapY ? yAt(0) : extentY;
  const worldBottom = wrapY ? yAt(height) : 0;
  const copies = visibleCopies(view, width, height, universe.size);

  context.fillStyle = "#070b14";
  context.fillRect(0, 0, width, height);

  context.beginPath();
  context.strokeStyle = "rgba(186, 204, 230, 0.14)";
  context.lineWidth = 1;
  const firstColumn = Math.floor(Math.min(worldLeft, worldRight) / 100) * 100;
  const lastColumn = Math.max(worldLeft, worldRight);
  for (let ly = firstColumn; ly <= lastColumn; ly += 100) {
    const from = project(ly, worldBottom);
    const to = project(ly, worldTop);
    context.moveTo(from.sx, from.sy);
    context.lineTo(to.sx, to.sy);
  }
  const firstRow = Math.floor(Math.min(worldBottom, worldTop) / 100) * 100;
  const lastRow = Math.max(worldBottom, worldTop);
  for (let ly = firstRow; ly <= lastRow; ly += 100) {
    const from = project(worldLeft, ly);
    const to = project(worldRight, ly);
    context.moveTo(from.sx, from.sy);
    context.lineTo(to.sx, to.sy);
  }
  context.stroke();

  const origin = project(0, 0);
  const far = project(extentX, extentY);
  context.strokeStyle = "rgba(232, 238, 248, 0.72)";
  context.lineWidth = 1.5;
  context.beginPath();
  if (!wrapY) {
    const topFrom = project(worldLeft, extentY);
    const topTo = project(worldRight, extentY);
    const bottomFrom = project(worldLeft, 0);
    const bottomTo = project(worldRight, 0);
    context.moveTo(topFrom.sx, topFrom.sy);
    context.lineTo(topTo.sx, topTo.sy);
    context.moveTo(bottomFrom.sx, bottomFrom.sy);
    context.lineTo(bottomTo.sx, bottomTo.sy);
  }
  if (!wrapX) {
    const leftFrom = project(0, worldBottom);
    const leftTo = project(0, worldTop);
    const rightFrom = project(extentX, worldBottom);
    const rightTo = project(extentX, worldTop);
    context.moveTo(leftFrom.sx, leftFrom.sy);
    context.lineTo(leftTo.sx, leftTo.sy);
    context.moveTo(rightFrom.sx, rightFrom.sy);
    context.lineTo(rightTo.sx, rightTo.sy);
  }
  context.stroke();

  // One dot per planet. The closest pair in a cluster is about 5 ly apart.
  // Keep the dot under a third of that gap so neighbors stay separate,
  // and do not shrink it below a visible point. Copies repeat across both
  // seams so the board continues instead of stopping.
  const radius = planetRadius(view);
  const selected: Array<{ sx: number; sy: number }> = [];
  context.fillStyle = "#f5f8ff";
  for (const planet of universe.planets) {
    for (let copyX = copies.xMin; copyX <= copies.xMax; copyX += 1) {
      for (let copyY = copies.yMin; copyY <= copies.yMax; copyY += 1) {
      const point = project(planet.x + copyX * extentX, planet.y + copyY * extentY);
      if (planet.homeworld) {
        context.beginPath();
        context.arc(point.sx, point.sy, Math.max(5, radius + 4), 0, Math.PI * 2);
        context.strokeStyle = "#e6b34a";
        context.lineWidth = 1.5;
        context.stroke();
        context.fillStyle = "#e6b34a";
        context.beginPath();
        context.arc(point.sx, point.sy, Math.max(radius, 2.2), 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#f5f8ff";
      } else {
        context.beginPath();
        context.arc(point.sx, point.sy, radius, 0, Math.PI * 2);
        context.fill();
      }
      if (planet.id === selectedId) selected.push(point);
      }
    }
  }

  context.strokeStyle = "#8eb6ff";
  context.lineWidth = 1.5;
  for (const point of selected) {
    context.beginPath();
    context.arc(point.sx, point.sy, radius + 4, 0, Math.PI * 2);
    context.stroke();
  }

  context.fillStyle = "#b7c4d6";
  context.font = "12px 'Segoe UI', sans-serif";
  context.textBaseline = "top";
  context.textAlign = "left";
  context.fillText("0", origin.sx, origin.sy + 6);
  context.textAlign = "right";
  context.fillText(`${extentX} ly`, far.sx, origin.sy + 6);
  context.textAlign = "left";
  context.textBaseline = "bottom";
  context.fillText(`${extentY} ly`, origin.sx, far.sy - 6);
}
