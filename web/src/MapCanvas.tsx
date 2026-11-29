import { useEffect, useRef } from "react";
import type { Universe } from "@jason-stars/contracts";

type View = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

const PAD = 36;

export function MapCanvas({ universe }: { universe: Universe }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>({ scale: 1, offsetX: 0, offsetY: 0 });
  const fitScaleRef = useRef(1);
  const drawRef = useRef<() => void>(() => {});
  const fitRef = useRef<() => void>(() => {});
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);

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
    paint(context, width, height, universe, viewRef.current);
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
        aria-label={`${universe.size.name} universe, ${universe.size.x} by ${universe.size.y} light years, ${universe.planets.length} planets`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          viewRef.current.offsetX += event.clientX - drag.x;
          viewRef.current.offsetY += event.clientY - drag.y;
          drag.x = event.clientX;
          drag.y = event.clientY;
          drawRef.current();
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.id === event.pointerId) dragRef.current = null;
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
): void {
  const extentX = universe.size.x;
  const extentY = universe.size.y;
  const toScreen = (x: number, y: number) => ({
    sx: view.offsetX + x * view.scale,
    sy: view.offsetY + (extentY - y) * view.scale,
  });

  context.fillStyle = "#070b14";
  context.fillRect(0, 0, width, height);

  context.beginPath();
  context.strokeStyle = "rgba(186, 204, 230, 0.14)";
  context.lineWidth = 1;
  for (let ly = 0; ly <= extentX; ly += 100) {
    const from = toScreen(ly, 0);
    const to = toScreen(ly, extentY);
    context.moveTo(from.sx, from.sy);
    context.lineTo(to.sx, to.sy);
  }
  for (let ly = 0; ly <= extentY; ly += 100) {
    const from = toScreen(0, ly);
    const to = toScreen(extentX, ly);
    context.moveTo(from.sx, from.sy);
    context.lineTo(to.sx, to.sy);
  }
  context.stroke();

  const origin = toScreen(0, 0);
  const far = toScreen(extentX, extentY);
  context.strokeStyle = "rgba(232, 238, 248, 0.72)";
  context.lineWidth = 1.5;
  context.strokeRect(
    Math.min(origin.sx, far.sx),
    Math.min(origin.sy, far.sy),
    Math.abs(origin.sx - far.sx),
    Math.abs(origin.sy - far.sy),
  );

  const radius = Math.max(1.2, Math.min(7, view.scale * 2));
  for (const planet of universe.planets) {
    const { sx, sy } = toScreen(planet.x, planet.y);
    context.beginPath();
    context.fillStyle = "rgba(186, 214, 255, 0.28)";
    context.arc(sx, sy, radius * 2.1, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = "#f5f8ff";
  for (const planet of universe.planets) {
    const { sx, sy } = toScreen(planet.x, planet.y);
    context.beginPath();
    context.arc(sx, sy, radius, 0, Math.PI * 2);
    context.fill();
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
