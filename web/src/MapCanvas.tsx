import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Planet, Universe } from "@jason-stars/contracts";
import { hazardCopies, overlaysFromUniverse, wormholeSegments, type MapHazard } from "@jason-stars/engine/events/client";
import {
  CLOAK_DETECT_PERCENTS,
  cloakAdjustedPenRange,
  cloakAdjustedRange,
  coveredBySensors,
  sensorReach,
  snapCloakDetectPercent,
  wrapCopies,
  wrapPathSegments,
  type SensorDisc,
} from "./map-fog";
import { fleetRadius as fleetMarkerRadius, planetRadius as planetMarkerRadius } from "./map-zoom";
import {
  CONTACT_COLOR,
  MAP_VIEW_ITEMS,
  MINERAL_BAR_GAP,
  MINERAL_BAR_MAX_HEIGHT,
  MINERAL_BAR_OFFSET,
  MINERAL_BAR_WIDTH,
  MINERAL_NAME_GAP,
  NAME_COLOR,
  NAME_FONT_PX,
  NAME_OFFSET_X,
  NOINFO_COLOR,
  OWNED_FALLBACK_COLOR,
  OWNED_RING_PAD,
  SCANNED_COLOR,
  CONCENTRATION_BAR_MAX,
  SURFACE_BAR_MAX_KT,
  VALUE_BAD_COLOR,
  VALUE_GOOD_COLOR,
  knownForNames,
  mapLegend,
  mineralBars,
  namesVisible,
  populationColor,
  populationRadius,
  readMapView,
  scannedKnown,
  valueRadius,
  writeMapView,
  type MapViewMode,
  type PlanetDisplay,
} from "./game/map-view-mode";
import { MapHoverCard } from "./game/MapHoverCard";
import {
  HOVER_CARD_WIDTH,
  HOVER_DELAY_MS,
  placeHoverCard,
  type FleetHover,
  type MapHover,
  type PlanetHover,
} from "./game/map-hover";

type View = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

type SpacePoint = { x: number; y: number };

const PAD = 36;
const CLICK_SLOP = 4;
const LAYER_KEY = "js.map.layers.v1";
const OVERLAY_KEY = "js.map.overlays.v1";
/** Same step as the Zoom in and Zoom out buttons. */
export const MAP_ZOOM_STEP = 1.25;
export const SHIP_COUNT_FONT_PX = 11;
export const SHIP_COUNT_OFFSET = 7;
export const SHIP_COUNT_COLOR = "#f5f8ff";

type NamesMode = "auto" | "on" | "off";

type MapOverlays = {
  minefields: boolean;
  paths: boolean;
  shipCounts: boolean;
  namesMode: NamesMode;
};

const DEFAULT_OVERLAYS: MapOverlays = {
  minefields: true,
  paths: true,
  shipCounts: false,
  namesMode: "auto",
};

export type MapCanvasHandle = {
  zoomIn: () => void;
  zoomOut: () => void;
  centerOn: (point: SpacePoint) => void;
  setView: (mode: MapViewMode) => void;
  toggleScanner: () => void;
  toggleMinefields: () => void;
  togglePaths: () => void;
  toggleNames: () => void;
  toggleShipCounts: () => void;
};

function readMapOverlays(): MapOverlays {
  try {
    const raw = localStorage.getItem(OVERLAY_KEY);
    if (!raw) return { ...DEFAULT_OVERLAYS };
    const parsed = JSON.parse(raw) as Partial<MapOverlays>;
    return {
      minefields: parsed.minefields !== false,
      paths: parsed.paths !== false,
      shipCounts: parsed.shipCounts === true,
      namesMode: parsed.namesMode === "on" || parsed.namesMode === "off" ? parsed.namesMode : "auto",
    };
  } catch {
    return { ...DEFAULT_OVERLAYS };
  }
}

function writeMapOverlays(overlays: MapOverlays): void {
  localStorage.setItem(OVERLAY_KEY, JSON.stringify(overlays));
}

function namesShown(mode: NamesMode, scale: number, fitScale: number): boolean {
  if (mode === "on") return true;
  if (mode === "off") return false;
  return namesVisible(scale, fitScale);
}

type Layers = {
  asteroidField: boolean;
  ionicNebula: boolean;
  methaneCloud: boolean;
  wormhole: boolean;
  scannerRange: boolean;
};

type MapControls = {
  layers: Layers;
  cloakDetectPercent: number;
};

const LAYER_ITEMS: { id: keyof Layers; label: string }[] = [
  { id: "asteroidField", label: "Asteroid fields" },
  { id: "ionicNebula", label: "Ionic nebulae" },
  { id: "methaneCloud", label: "Methane clouds" },
  { id: "wormhole", label: "Wormholes" },
  { id: "scannerRange", label: "Scanner range" },
];

const DEFAULT_LAYERS: Layers = {
  asteroidField: true,
  ionicNebula: true,
  methaneCloud: true,
  wormhole: true,
  scannerRange: false,
};

function readMapControls(): MapControls {
  const fallback: MapControls = { layers: { ...DEFAULT_LAYERS }, cloakDetectPercent: 0 };
  try {
    const raw = localStorage.getItem(LAYER_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Layers> & { cloakDetectPercent?: unknown };
    return {
      layers: {
        asteroidField: parsed.asteroidField !== false,
        ionicNebula: parsed.ionicNebula !== false,
        methaneCloud: parsed.methaneCloud !== false,
        wormhole: parsed.wormhole !== false,
        scannerRange: parsed.scannerRange === true,
      },
      cloakDetectPercent: snapCloakDetectPercent(
        typeof parsed.cloakDetectPercent === "number" ? parsed.cloakDetectPercent : 0,
      ),
    };
  } catch {
    return fallback;
  }
}

function writeMapControls(controls: MapControls): void {
  localStorage.setItem(LAYER_KEY, JSON.stringify({ ...controls.layers, cloakDetectPercent: controls.cloakDetectPercent }));
}

export type MapIntel = {
  fleets: { id: string; x: number; y: number; owned: boolean; color?: string; shipCount?: number | null }[];
  minefields: { id: string; x: number; y: number; radius: number; owned: boolean }[];
  fog?: boolean;
  sensors?: SensorDisc[];
  knownPlanetIds?: string[];
  routes?: { fleetId: string; points: { x: number; y: number }[] }[];
  planetDisplay?: Record<string, PlanetDisplay>;
  planetHover?: Record<string, PlanetHover>;
  fleetHover?: Record<string, FleetHover>;
};

export function MapCanvas({
  universe,
  selectedId,
  selectedPoint,
  onSelect,
  onSelectPoint,
  onSelectFleet,
  onShiftDestination,
  intel,
  focusPoint,
  onMapReady,
}: {
  universe: Universe;
  selectedId: string | null;
  selectedPoint: SpacePoint | null;
  onSelect: (planet: Planet | null) => void;
  onSelectPoint: (point: SpacePoint) => void;
  onSelectFleet?: (fleetId: string) => void;
  onShiftDestination?: (destination: { planet: Planet | null; point: SpacePoint }) => void;
  intel?: MapIntel;
  focusPoint?: SpacePoint | null;
  onMapReady?: (handle: MapCanvasHandle | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hoverCardRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef(0);
  const hoverKeyRef = useRef<string | null>(null);
  const viewRef = useRef<View>({ scale: 1, offsetX: 0, offsetY: 0 });
  const fitScaleRef = useRef(1);
  const drawRef = useRef<() => void>(() => {});
  const fitRef = useRef<() => void>(() => {});
  const dragRef = useRef<Drag | null>(null);
  const centeredRef = useRef(false);
  const pannedRef = useRef(false);
  const [{ layers, cloakDetectPercent }, setMapControls] = useState<MapControls>(readMapControls);
  const [note, setNote] = useState<string | null>(null);
  const [hover, setHover] = useState<MapHover | null>(null);
  const [hoverCursor, setHoverCursor] = useState<{ x: number; y: number } | null>(null);
  const [hoverPlace, setHoverPlace] = useState({ left: 0, top: 0 });
  const hoverOn = Boolean(intel?.planetHover);
  const [mapView, setMapView] = useState<MapViewMode>(readMapView);
  const [overlays, setOverlays] = useState<MapOverlays>(readMapOverlays);
  const viewsOn = Boolean(intel?.planetDisplay);
  const overlaysRef = useRef(overlays);
  const layersRef = useRef(layers);
  const cloakRef = useRef(cloakDetectPercent);
  overlaysRef.current = overlays;
  layersRef.current = layers;
  cloakRef.current = cloakDetectPercent;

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
    const drawnNames = paint(
      context,
      width,
      height,
      universe,
      viewRef.current,
      fitScaleRef.current,
      selectedId,
      selectedPoint,
      layers,
      cloakDetectPercent,
      intel,
      viewsOn ? mapView : null,
      overlays,
    );
    canvas.dataset.viewScale = String(viewRef.current.scale);
    canvas.dataset.viewOffsetX = String(viewRef.current.offsetX);
    canvas.dataset.viewOffsetY = String(viewRef.current.offsetY);
    canvas.dataset.mapCentered = centeredRef.current ? "1" : "0";
    canvas.dataset.fog = intel?.fog ? "1" : "0";
    canvas.dataset.planetRadius = String(planetRadius(viewRef.current, fitScaleRef.current));
    canvas.dataset.routeCount = String(overlays.paths ? intel?.routes?.length ?? 0 : 0);
    canvas.dataset.scannerRange = layers.scannerRange ? "1" : "0";
    canvas.dataset.cloakPercent = String(cloakDetectPercent);
    canvas.dataset.mapView = viewsOn ? mapView : "normal";
    canvas.dataset.planetNames = viewsOn && namesShown(overlays.namesMode, viewRef.current.scale, fitScaleRef.current) ? "1" : "0";
    canvas.dataset.nameCount = String(drawnNames);
    canvas.dataset.minefields = overlays.minefields ? "1" : "0";
    canvas.dataset.fleetPaths = overlays.paths ? "1" : "0";
    canvas.dataset.shipCounts = overlays.shipCounts ? "1" : "0";
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const fit = () => {
      const next = fitView(canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
      if (!next) return;
      fitScaleRef.current = next.scale;
      viewRef.current = next;
      centeredRef.current = true;
      pannedRef.current = false;
      drawRef.current();
    };

    const layout = (placeHome: boolean) => {
      const fitted = fitView(canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
      if (!fitted) return;
      fitScaleRef.current = fitted.scale;
      if (intel?.fog) {
        if (focusPoint && !pannedRef.current) {
          if (placeHome || !centeredRef.current) {
            const next = centerOn(
              canvas.clientWidth,
              canvas.clientHeight,
              universe,
              focusPoint,
              intel.sensors ?? [],
              fitted.scale,
            );
            if (next) {
              viewRef.current = next;
              centeredRef.current = true;
            }
          } else {
            const maxScale = fitted.scale * 48;
            // A larger canvas can need a higher scale before clamp can still center a rim homeworld.
            const scale = clamp(
              Math.max(
                viewRef.current.scale,
                homeCenterScale(canvas.clientWidth, canvas.clientHeight, universe, focusPoint, maxScale),
              ),
              fitted.scale,
              maxScale,
            );
            viewRef.current.scale = scale;
            viewRef.current.offsetX = canvas.clientWidth / 2 - focusPoint.x * scale;
            viewRef.current.offsetY = canvas.clientHeight / 2 - (universe.size.y - focusPoint.y) * scale;
            clampView(viewRef.current, canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
          }
        } else if (centeredRef.current) {
          clampView(viewRef.current, canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
        } else {
          viewRef.current = fitted;
        }
      } else if (!pannedRef.current) {
        viewRef.current = fitted;
      } else {
        clampView(viewRef.current, canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
      }
      drawRef.current();
    };

    fitRef.current = fit;
    centeredRef.current = false;
    layout(true);
    const observer = new ResizeObserver(() => layout(false));
    observer.observe(canvas);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [universe.size.x, universe.size.y, focusPoint?.x, focusPoint?.y, intel?.fog]);

  useEffect(() => {
    drawRef.current();
  }, [selectedId, selectedPoint, layers, cloakDetectPercent, intel, mapView, viewsOn, overlays]);

  useEffect(() => () => window.clearTimeout(hoverTimerRef.current), []);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const card = hoverCardRef.current;
    if (!hover || !hoverCursor || !wrap || !card) return;
    const next = placeHoverCard(
      hoverCursor.x,
      hoverCursor.y,
      card.offsetWidth || HOVER_CARD_WIDTH,
      card.offsetHeight,
      wrap.clientWidth,
      wrap.clientHeight,
    );
    const layers = wrap.querySelector(".map-layers");
    if (layers instanceof HTMLElement) {
      const wrapRect = wrap.getBoundingClientRect();
      const layersRect = layers.getBoundingClientRect();
      const layersTop = layersRect.top - wrapRect.top;
      const overlaps = next.left < layersRect.right - wrapRect.left
        && next.left + card.offsetWidth > layersRect.left - wrapRect.left
        && next.top < layersRect.bottom - wrapRect.top
        && next.top + card.offsetHeight > layersTop;
      if (overlaps) next.top = Math.max(8, layersTop - card.offsetHeight - 8);
    }
    setHoverPlace((current) => (current.left === next.left && current.top === next.top ? current : next));
  }, [hover, hoverCursor]);

  function clearHover() {
    window.clearTimeout(hoverTimerRef.current);
    hoverKeyRef.current = null;
    setHover(null);
    setHoverCursor(null);
  }

  function trackHover(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
    if (!hoverOn || !intel) {
      clearHover();
      return;
    }
    const wrap = wrapRef.current;
    if (!wrap) return;
    const wrapRect = wrap.getBoundingClientRect();
    const cursor = { x: clientX - wrapRect.left, y: clientY - wrapRect.top };
    setHoverCursor(cursor);
    const planet = planetAt(canvas, universe, viewRef.current, fitScaleRef.current, clientX, clientY, intel);
    const planetHover = planet ? intel.planetHover?.[planet.id] : undefined;
    const fleetId = planetHover ? null : fleetAt(canvas, universe, viewRef.current, fitScaleRef.current, clientX, clientY, intel);
    const fleetHover = fleetId ? intel.fleetHover?.[fleetId] : undefined;
    const next = planetHover ?? fleetHover ?? null;
    const key = next ? `${next.kind}:${next.id}` : null;
    if (key === hoverKeyRef.current) return;
    window.clearTimeout(hoverTimerRef.current);
    hoverKeyRef.current = key;
    setHover(null);
    if (!next) return;
    hoverTimerRef.current = window.setTimeout(() => setHover(next), HOVER_DELAY_MS);
  }

  function zoomFromCenter(factor: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    zoomAt(
      viewRef.current,
      fitScaleRef.current,
      canvas.clientWidth / 2,
      canvas.clientHeight / 2,
      factor,
      canvas.clientWidth,
      canvas.clientHeight,
      universe.size.x,
      universe.size.y,
    );
    drawRef.current();
  }

  function centerOnPoint(point: SpacePoint) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    viewRef.current.offsetX = canvas.clientWidth / 2 - point.x * viewRef.current.scale;
    viewRef.current.offsetY = canvas.clientHeight / 2 - (universe.size.y - point.y) * viewRef.current.scale;
    clampView(viewRef.current, canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
    pannedRef.current = true;
    centeredRef.current = true;
    drawRef.current();
  }

  function saveOverlays(next: MapOverlays) {
    setOverlays(next);
    writeMapOverlays(next);
  }

  function saveLayers(nextLayers: Layers, nextCloak = cloakRef.current) {
    const next = { layers: nextLayers, cloakDetectPercent: nextCloak };
    setMapControls(next);
    writeMapControls(next);
  }

  useEffect(() => {
    if (!onMapReady) return;
    const handle: MapCanvasHandle = {
      zoomIn: () => zoomFromCenter(MAP_ZOOM_STEP),
      zoomOut: () => zoomFromCenter(1 / MAP_ZOOM_STEP),
      centerOn: (point) => centerOnPoint(point),
      setView: (mode) => {
        setMapView(mode);
        writeMapView(mode);
      },
      toggleScanner: () => saveLayers({ ...layersRef.current, scannerRange: !layersRef.current.scannerRange }),
      toggleMinefields: () => saveOverlays({ ...overlaysRef.current, minefields: !overlaysRef.current.minefields }),
      togglePaths: () => saveOverlays({ ...overlaysRef.current, paths: !overlaysRef.current.paths }),
      toggleNames: () => {
        const showing = namesShown(overlaysRef.current.namesMode, viewRef.current.scale, fitScaleRef.current);
        saveOverlays({ ...overlaysRef.current, namesMode: showing ? "off" : "on" });
      },
      toggleShipCounts: () => saveOverlays({ ...overlaysRef.current, shipCounts: !overlaysRef.current.shipCounts }),
    };
    onMapReady(handle);
    return () => onMapReady(null);
  }, [onMapReady, universe.size.x, universe.size.y]);

  return (
    <div className="map-stage">
      {viewsOn ? (
        <div className="map-views" role="group" aria-label="Map view">
          {MAP_VIEW_ITEMS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              title={`${item.label} (${index + 1})`}
              aria-pressed={mapView === item.id}
              onClick={() => {
                setMapView(item.id);
                writeMapView(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
          <div className="map-legend" role="group" aria-label="Map legend">
            {mapLegend(mapView).map((line) => <span key={line}>{line}</span>)}
          </div>
        </div>
      ) : null}
      <div className="map-canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        aria-label={`${universe.size.name} universe, ${universe.size.x} by ${universe.size.y} light years, ${universe.planets.length} planets. Click a point to read its coordinates.`}
        onPointerDown={(event) => {
          clearHover();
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
          const canvas = canvasRef.current;
          if (!canvas) return;
          if (!drag || drag.id !== event.pointerId) {
            const hazard = hazardAt(canvas, universe, viewRef.current, layers, event.clientX, event.clientY);
            const next = hazard ? hazardNote(hazard) : null;
            setNote((current) => (current === next ? current : next));
            trackHover(canvas, event.clientX, event.clientY);
            return;
          }
          clearHover();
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
          pannedRef.current = true;
          centeredRef.current = true;
          clampView(viewRef.current, canvas.clientWidth, canvas.clientHeight, universe.size.x, universe.size.y);
          drawRef.current();
          return;
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          dragRef.current = null;
          if (drag.moved) return;
          const canvas = canvasRef.current;
          if (!canvas) return;
          const point = pointAt(canvas, universe, viewRef.current, event.clientX, event.clientY);
          if (!point) return;
          const planet = planetAt(canvas, universe, viewRef.current, fitScaleRef.current, event.clientX, event.clientY, intel);
          if (event.shiftKey && onShiftDestination) {
            setNote(null);
            onShiftDestination(planet ? { planet, point: { x: planet.x, y: planet.y } } : { planet: null, point });
            return;
          }
          if (planet) {
            setNote(null);
            onSelect(planet);
            onSelectPoint({ x: planet.x, y: planet.y });
            return;
          }
          const fleetId = fleetAt(canvas, universe, viewRef.current, fitScaleRef.current, event.clientX, event.clientY, intel);
          if (fleetId && onSelectFleet) {
            setNote(null);
            onSelectFleet(fleetId);
            return;
          }
          const hazard = hazardAt(canvas, universe, viewRef.current, layers, event.clientX, event.clientY, intel);
          if (hazard) {
            setNote(hazardNote(hazard));
            onSelect(null);
            onSelectPoint({ x: hazard.x, y: hazard.y });
            return;
          }
          setNote(null);
          onSelect(null);
          onSelectPoint(point);
        }}
        onPointerCancel={(event) => {
          if (dragRef.current?.id === event.pointerId) dragRef.current = null;
        }}
        onPointerLeave={() => clearHover()}
      />
      <div className="map-layers" role="group" aria-label="Map layers">
        <span className="map-layers-title">Layers</span>
        {LAYER_ITEMS.map((item) => (
          <label key={item.id} title={item.id === "scannerRange" ? "Scanner range (7)" : item.label}>
            <input
              type="checkbox"
              checked={layers[item.id]}
              onChange={(event) => {
                const next = {
                  layers: { ...layers, [item.id]: event.target.checked },
                  cloakDetectPercent,
                };
                setMapControls(next);
                writeMapControls(next);
              }}
            />
            {item.label}
          </label>
        ))}
        <label title="Minefields (8)">
          <input
            type="checkbox"
            checked={overlays.minefields}
            onChange={(event) => saveOverlays({ ...overlays, minefields: event.target.checked })}
          />
          Minefields
        </label>
        <label title="Fleet paths (9)">
          <input
            type="checkbox"
            checked={overlays.paths}
            onChange={(event) => saveOverlays({ ...overlays, paths: event.target.checked })}
          />
          Fleet paths
        </label>
        <label title="Planet names (0)">
          <input
            type="checkbox"
            aria-label="Show labels"
            checked={namesShown(overlays.namesMode, viewRef.current.scale, fitScaleRef.current)}
            onChange={() => {
              const showing = namesShown(overlays.namesMode, viewRef.current.scale, fitScaleRef.current);
              saveOverlays({ ...overlays, namesMode: showing ? "off" : "on" });
            }}
          />
          Planet names
        </label>
        <label title="Ship counts (Shift+0)">
          <input
            type="checkbox"
            checked={overlays.shipCounts}
            onChange={(event) => saveOverlays({ ...overlays, shipCounts: event.target.checked })}
          />
          Ship counts
        </label>
        <label>
          Cloak detection
          <select
            aria-label="Cloak detection percent"
            value={String(cloakDetectPercent)}
            onChange={(event) => {
              const next = {
                layers,
                cloakDetectPercent: snapCloakDetectPercent(Number(event.target.value)),
              };
              setMapControls(next);
              writeMapControls(next);
            }}
          >
            {CLOAK_DETECT_PERCENTS.map((percent) => (
              <option key={percent} value={String(percent)}>{percent}%</option>
            ))}
          </select>
        </label>
      </div>
      {note ? <p className="map-note">{note}</p> : null}
      {hover && hoverCursor ? (
        <MapHoverCard hover={hover} left={hoverPlace.left} top={hoverPlace.top} cardRef={hoverCardRef} />
      ) : null}
      <div className="zoom">
        <button type="button" title="Zoom in (+)" onClick={() => zoomFromCenter(MAP_ZOOM_STEP)}>
          Zoom in
        </button>
        <button type="button" title="Zoom out (−)" onClick={() => zoomFromCenter(1 / MAP_ZOOM_STEP)}>
          Zoom out
        </button>
        <button type="button" onClick={() => fitRef.current()}>
          Fit
        </button>
      </div>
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

function pointAt(
  canvas: HTMLCanvasElement,
  universe: Universe,
  view: View,
  clientX: number,
  clientY: number,
): SpacePoint | null {
  const rect = canvas.getBoundingClientRect();
  const x = (clientX - rect.left - view.offsetX) / view.scale;
  const y = universe.size.y - (clientY - rect.top - view.offsetY) / view.scale;
  if (x < 0 || y < 0 || x > universe.size.x || y > universe.size.y) return null;
  return { x, y };
}

function fleetAt(
  canvas: HTMLCanvasElement,
  universe: Universe,
  view: View,
  fitScale: number,
  clientX: number,
  clientY: number,
  intel?: MapIntel,
): string | null {
  if (!intel) return null;
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  let best: string | null = null;
  const reach = Math.max(10, fleetRadius(view, fitScale) + 6);
  let bestDistance = reach * reach;
  for (const fleet of intel.fleets) {
    if (!fleetVisible(fleet, universe, intel)) continue;
    const point = toScreen(fleet.x, fleet.y, universe.size.y, view);
    const dx = point.sx - x;
    const dy = point.sy - y;
    const distance = dx * dx + dy * dy;
    if (distance <= bestDistance) {
      best = fleet.id;
      bestDistance = distance;
    }
  }
  return best;
}

function planetAt(
  canvas: HTMLCanvasElement,
  universe: Universe,
  view: View,
  fitScale: number,
  clientX: number,
  clientY: number,
  intel?: MapIntel,
): Planet | null {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const reach = Math.max(8, planetRadius(view, fitScale) + 4);
  const reach2 = reach * reach;
  let best: Planet | null = null;
  let bestDistance = reach2;

  for (const planet of universe.planets) {
    if (!planetVisible(planet, universe, intel)) continue;
    const { sx, sy } = toScreen(planet.x, planet.y, universe.size.y, view);
    const dx = sx - x;
    const dy = sy - y;
    const distance = dx * dx + dy * dy;
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = planet;
    }
  }

  return best;
}

function planetRadius(view: View, fitScale: number): number {
  return planetMarkerRadius(view.scale, fitScale);
}

function fleetRadius(view: View, fitScale: number): number {
  return fleetMarkerRadius(view.scale, fitScale);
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

function centerOn(
  width: number,
  height: number,
  universe: Universe,
  focus: SpacePoint,
  sensors: readonly SensorDisc[],
  fitScale: number,
): View | null {
  if (width < 2 || height < 2) return null;
  const reach = Math.max(90, 50, ...sensors.map((sensor) => sensorReach(sensor)));
  const span = reach * 3.2;
  const desired = Math.min(width, height) / span;
  const maxScale = fitScale * 48;
  // Zoom in far enough that clamp can still put the homeworld on the canvas center.
  // A world on the rim needs the zoom cap; half the canvas cannot fit past the board edge.
  const minCenter = homeCenterScale(width, height, universe, focus, maxScale);
  const scale = clamp(Math.max(desired, minCenter), fitScale, maxScale);
  const view = {
    scale,
    offsetX: width / 2 - focus.x * scale,
    offsetY: height / 2 - (universe.size.y - focus.y) * scale,
  };
  clampView(view, width, height, universe.size.x, universe.size.y);
  return view;
}

function planetVisible(planet: Planet, universe: Universe, intel?: MapIntel): boolean {
  if (!intel?.fog) return true;
  if (intel.knownPlanetIds?.includes(planet.id)) return true;
  return coveredBySensors(planet.x, planet.y, intel.sensors ?? [], universe.size.x, universe.size.y);
}

function fleetVisible(
  fleet: { x: number; y: number; owned: boolean },
  universe: Universe,
  intel?: MapIntel,
): boolean {
  if (!intel?.fog || fleet.owned) return true;
  return coveredBySensors(fleet.x, fleet.y, intel.sensors ?? [], universe.size.x, universe.size.y);
}

function hazardVisible(hazard: MapHazard, universe: Universe, intel?: MapIntel): boolean {
  if (!intel?.fog) return true;
  return coveredBySensors(hazard.x, hazard.y, intel.sensors ?? [], universe.size.x, universe.size.y, hazard.radius);
}

function zoomAt(
  view: View,
  fitScale: number,
  x: number,
  y: number,
  factor: number,
  width: number,
  height: number,
  extentX: number,
  extentY: number,
): void {
  const next = clamp(view.scale * factor, fitScale, fitScale * 48);
  const ratio = next / view.scale;
  view.offsetX = x - (x - view.offsetX) * ratio;
  view.offsetY = y - (y - view.offsetY) * ratio;
  view.scale = next;
  clampView(view, width, height, extentX, extentY);
}

function homeCenterScale(
  width: number,
  height: number,
  universe: Universe,
  focus: SpacePoint,
  maxScale: number,
): number {
  return Math.max(
    edgeCenterScale(width / 2, focus.x, maxScale),
    edgeCenterScale(width / 2, universe.size.x - focus.x, maxScale),
    edgeCenterScale(height / 2, focus.y, maxScale),
    edgeCenterScale(height / 2, universe.size.y - focus.y, maxScale),
  );
}

function edgeCenterScale(half: number, distance: number, maxScale: number): number {
  if (distance <= 0) return maxScale;
  return half / distance;
}

function clampView(view: View, width: number, height: number, extentX: number, extentY: number): void {
  const mapWidth = extentX * view.scale;
  const mapHeight = extentY * view.scale;
  if (mapWidth <= width) view.offsetX = (width - mapWidth) / 2;
  else view.offsetX = Math.min(0, Math.max(width - mapWidth, view.offsetX));
  if (mapHeight <= height) view.offsetY = (height - mapHeight) / 2;
  else view.offsetY = Math.min(0, Math.max(height - mapHeight, view.offsetY));
}

function paintOverlays(
  context: CanvasRenderingContext2D,
  universe: Universe,
  view: View,
  layers: Layers,
  project: (x: number, y: number) => { sx: number; sy: number },
  intel?: MapIntel,
): void {
  const overlays = overlaysFromUniverse(universe, false);
  const edge = universe.size.x;
  for (const hazard of overlays.hazards) {
    if (!layers[hazard.kind]) continue;
    if (!hazardVisible(hazard, universe, intel)) continue;
    const style = hazard.kind === "asteroidField"
      ? { fill: "rgba(228, 220, 200, 0.2)", stroke: "#e4dcc8", dash: [5, 4] }
      : hazard.kind === "ionicNebula"
        ? { fill: "rgba(120, 90, 220, 0.28)", stroke: "#b9a6ff", dash: [] }
        : { fill: "rgba(70, 160, 120, 0.24)", stroke: "#8ee0bf", dash: [] };
    context.fillStyle = style.fill;
    context.strokeStyle = style.stroke;
    context.lineWidth = 1.5;
    for (const copy of hazardCopies(hazard, edge)) {
      const point = project(copy.x, copy.y);
      const radius = Math.max(6, hazard.radius * view.scale);
      context.beginPath();
      context.arc(point.sx, point.sy, radius, 0, Math.PI * 2);
      context.fill();
      context.setLineDash([]);
      context.stroke();
      if (style.dash.length > 0) {
        context.setLineDash(style.dash);
        context.stroke();
      }
    }
  }
  context.setLineDash([]);
  if (layers.wormhole) {
    context.strokeStyle = "#f0c14a";
    context.fillStyle = "#f0c14a";
    context.lineWidth = 1.25;
    context.setLineDash([2, 3]);
    for (const pair of overlays.wormholes) {
      if (intel?.fog) {
        const sensors = intel.sensors ?? [];
        const seen = coveredBySensors(pair.a.x, pair.a.y, sensors, universe.size.x, universe.size.y)
          || coveredBySensors(pair.b.x, pair.b.y, sensors, universe.size.x, universe.size.y);
        if (!seen) continue;
      }
      for (const [from, to] of wormholeSegments(pair.a, pair.b, edge)) {
        const start = project(from.x, from.y);
        const end = project(to.x, to.y);
        context.beginPath();
        context.moveTo(start.sx, start.sy);
        context.lineTo(end.sx, end.sy);
        context.stroke();
      }
      for (const mouth of [pair.a, pair.b]) {
        const point = project(mouth.x, mouth.y);
        context.beginPath();
        context.arc(point.sx, point.sy, 3, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.setLineDash([]);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hazardNote(hazard: MapHazard): string {
  const label = hazard.kind === "asteroidField" ? "Asteroid field" : hazard.kind === "ionicNebula" ? "Ionic nebula" : "Methane cloud";
  return `${label} ${hazard.id}, ${hazard.radius} ly across, near (${hazard.x}, ${hazard.y}).`;
}

function hazardAt(
  canvas: HTMLCanvasElement,
  universe: Universe,
  view: View,
  layers: Layers,
  clientX: number,
  clientY: number,
  intel?: MapIntel,
): MapHazard | null {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const overlays = overlaysFromUniverse(universe, false);
  for (const hazard of overlays.hazards) {
    if (!layers[hazard.kind]) continue;
    if (!hazardVisible(hazard, universe, intel)) continue;
    const reach = hazard.radius * view.scale;
    for (const copy of hazardCopies(hazard, universe.size.x)) {
      const point = toScreen(copy.x, copy.y, universe.size.y, view);
      const dx = point.sx - x;
      const dy = point.sy - y;
      if (dx * dx + dy * dy <= reach * reach) return hazard;
    }
  }
  return null;
}

function paint(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  universe: Universe,
  view: View,
  fitScale: number,
  selectedId: string | null,
  selectedPoint: SpacePoint | null,
  layers: Layers,
  cloakDetectPercent: number,
  intel?: MapIntel,
  mapView: MapViewMode | null = null,
  overlays: MapOverlays = DEFAULT_OVERLAYS,
): number {
  const extentX = universe.size.x;
  const extentY = universe.size.y;
  const project = (x: number, y: number) => toScreen(x, y, extentY, view);
  const origin = project(0, 0);
  const far = project(extentX, extentY);
  const left = Math.min(origin.sx, far.sx);
  const top = Math.min(origin.sy, far.sy);
  const mapWidth = Math.abs(far.sx - origin.sx);
  const mapHeight = Math.abs(far.sy - origin.sy);

  context.fillStyle = "#070b14";
  context.fillRect(0, 0, width, height);

  context.save();
  context.beginPath();
  context.rect(left, top, mapWidth, mapHeight);
  context.clip();

  context.beginPath();
  context.strokeStyle = "rgba(186, 204, 230, 0.14)";
  context.lineWidth = 1;
  for (let ly = 0; ly <= extentX; ly += 100) {
    const from = project(ly, 0);
    const to = project(ly, extentY);
    context.moveTo(from.sx, from.sy);
    context.lineTo(to.sx, to.sy);
  }
  for (let ly = 0; ly <= extentY; ly += 100) {
    const from = project(0, ly);
    const to = project(extentX, ly);
    context.moveTo(from.sx, from.sy);
    context.lineTo(to.sx, to.sy);
  }
  context.stroke();

  if (intel?.fog) paintFog(context, universe, view, left, top, mapWidth, mapHeight, intel, width, height);

  paintOverlays(context, universe, view, layers, project, intel);
  paintScannerRange(context, universe, view, layers, cloakDetectPercent, project, intel);
  if (overlays.paths) paintRoutes(context, universe, project, intel);
  paintIntel(context, universe, view, fitScale, project, selectedId, intel, overlays);

  const radius = planetRadius(view, fitScale);
  let selected: { sx: number; sy: number } | null = null;
  context.fillStyle = "#f5f8ff";
  for (const planet of universe.planets) {
    if (!planetVisible(planet, universe, intel)) continue;
    const point = project(planet.x, planet.y);
    if (mapView && intel?.planetDisplay) {
      paintPlanetView(context, point.sx, point.sy, radius, mapView, intel.planetDisplay[planet.id], planet.homeworld);
    } else if (planet.homeworld) {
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
    if (planet.id === selectedId) selected = point;
  }

  if (selected) {
    context.strokeStyle = "#8eb6ff";
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(selected.sx, selected.sy, radius + 4, 0, Math.PI * 2);
    context.stroke();
  }

  if (selectedPoint) {
    const mark = project(selectedPoint.x, selectedPoint.y);
    context.strokeStyle = "#d7e4ff";
    context.lineWidth = 1.25;
    context.beginPath();
    context.moveTo(mark.sx - 9, mark.sy);
    context.lineTo(mark.sx + 9, mark.sy);
    context.moveTo(mark.sx, mark.sy - 9);
    context.lineTo(mark.sx, mark.sy + 9);
    context.stroke();
  }

  context.restore();

  context.strokeStyle = "rgba(232, 238, 248, 0.72)";
  context.lineWidth = 1.5;
  context.strokeRect(left, top, mapWidth, mapHeight);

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

  if (!mapView || !intel?.planetDisplay || !namesShown(overlays.namesMode, view.scale, fitScale)) return 0;
  return paintPlanetNames(context, universe, intel, project, mapView);
}

function paintPlanetView(
  context: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  baseRadius: number,
  mode: MapViewMode,
  display: PlanetDisplay | undefined,
  ownedFallback: boolean,
): void {
  const status = display?.status ?? (ownedFallback ? "owned" : "unexplored");
  if (mode === "noinfo") {
    fillDot(context, sx, sy, baseRadius, NOINFO_COLOR);
    return;
  }
  if (status === "contact" || status === "unexplored" || !display) {
    fillDot(context, sx, sy, baseRadius, CONTACT_COLOR);
    return;
  }
  if (mode === "value" && display.hab !== null && scannedKnown(status)) {
    const color = display.hab >= 0 ? VALUE_GOOD_COLOR : VALUE_BAD_COLOR;
    fillDot(context, sx, sy, valueRadius(display.hab), color);
    return;
  }
  if (mode === "population" && display.population !== null && scannedKnown(status)) {
    const radius = display.population > 0 ? populationRadius(display.population) : Math.max(1.6, baseRadius * 0.7);
    fillDot(context, sx, sy, radius, populationColor(display));
    return;
  }
  if ((mode === "surface" || mode === "concentration") && scannedKnown(status)) {
    const amounts = mode === "surface" ? display.surface : display.conc;
    paintOwnedOrScanned(context, sx, sy, baseRadius, display);
    if (amounts) paintMineralBars(context, sx, sy, mineralBars(amounts, mode === "surface" ? SURFACE_BAR_MAX_KT : CONCENTRATION_BAR_MAX));
    return;
  }
  paintOwnedOrScanned(context, sx, sy, baseRadius, display);
}

function paintOwnedOrScanned(
  context: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  radius: number,
  display: PlanetDisplay,
): void {
  if (display.owned) {
    const color = display.ownerColor ?? OWNED_FALLBACK_COLOR;
    context.beginPath();
    context.arc(sx, sy, radius + OWNED_RING_PAD, 0, Math.PI * 2);
    context.strokeStyle = color;
    context.lineWidth = 1.5;
    context.stroke();
    fillDot(context, sx, sy, Math.max(radius, 2.2), color);
    return;
  }
  fillDot(context, sx, sy, radius, SCANNED_COLOR);
}

function paintMineralBars(
  context: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  bars: { color: string; height: number }[],
): void {
  let x = sx + MINERAL_BAR_OFFSET;
  const base = sy + MINERAL_BAR_MAX_HEIGHT / 2;
  for (const bar of bars) {
    if (bar.height > 0) {
      context.fillStyle = bar.color;
      context.fillRect(x, base - bar.height, MINERAL_BAR_WIDTH, bar.height);
    }
    x += MINERAL_BAR_WIDTH + MINERAL_BAR_GAP;
  }
}

function fillDot(context: CanvasRenderingContext2D, sx: number, sy: number, radius: number, color: string): void {
  context.beginPath();
  context.arc(sx, sy, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function paintPlanetNames(
  context: CanvasRenderingContext2D,
  universe: Universe,
  intel: MapIntel,
  project: (x: number, y: number) => { sx: number; sy: number },
  mode: MapViewMode,
): number {
  const display = intel.planetDisplay;
  if (!display) return 0;
  context.font = `${NAME_FONT_PX}px 'Segoe UI', sans-serif`;
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = NAME_COLOR;
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  let drawn = 0;
  const planets = universe.planets
    .filter((planet) => planetVisible(planet, universe, intel))
    .slice()
    .sort((left, right) => left.y - right.y || left.x - right.x || left.id.localeCompare(right.id));
  for (const planet of planets) {
    const info = display[planet.id];
    if (!info || !knownForNames(info.status)) continue;
    const point = project(planet.x, planet.y);
    const width = context.measureText(info.name).width;
    const nameOffset = mode === "surface" || mode === "concentration"
      ? MINERAL_BAR_OFFSET + 3 * MINERAL_BAR_WIDTH + 2 * MINERAL_BAR_GAP + MINERAL_NAME_GAP
      : NAME_OFFSET_X;
    const box = {
      left: point.sx + nameOffset,
      top: point.sy - NAME_FONT_PX / 2,
      right: point.sx + nameOffset + width,
      bottom: point.sy + NAME_FONT_PX / 2,
    };
    if (placed.some((other) => boxesOverlap(box, other))) continue;
    placed.push(box);
    context.fillText(info.name, box.left, point.sy);
    drawn += 1;
  }
  return drawn;
}

function boxesOverlap(
  left: { left: number; top: number; right: number; bottom: number },
  right: { left: number; top: number; right: number; bottom: number },
): boolean {
  return left.left < right.right && left.right > right.left && left.top < right.bottom && left.bottom > right.top;
}

let fogLayer: HTMLCanvasElement | null = null;

function fogCanvas(width: number, height: number): HTMLCanvasElement {
  if (!fogLayer) fogLayer = document.createElement("canvas");
  if (fogLayer.width !== width || fogLayer.height !== height) {
    fogLayer.width = width;
    fogLayer.height = height;
  }
  return fogLayer;
}

function paintFog(
  context: CanvasRenderingContext2D,
  universe: Universe,
  view: View,
  left: number,
  top: number,
  mapWidth: number,
  mapHeight: number,
  intel: MapIntel,
  width: number,
  height: number,
): void {
  const layer = fogCanvas(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
  const fog = layer.getContext("2d");
  if (!fog) return;
  fog.setTransform(1, 0, 0, 1, 0, 0);
  fog.clearRect(0, 0, layer.width, layer.height);
  fog.save();
  fog.beginPath();
  fog.rect(left, top, mapWidth, mapHeight);
  fog.clip();
  fog.fillStyle = "rgba(3, 6, 12, 0.88)";
  fog.fillRect(left, top, mapWidth, mapHeight);
  fog.globalCompositeOperation = "destination-out";
  fog.fillStyle = "#000";
  for (const sensor of intel.sensors ?? []) {
    const radius = Math.max(2, sensorReach(sensor) * view.scale);
    for (const copy of wrapCopies(sensor.x, sensor.y, universe.size.x, universe.size.y)) {
      const point = toScreen(copy.x, copy.y, universe.size.y, view);
      fog.beginPath();
      fog.arc(point.sx, point.sy, radius, 0, Math.PI * 2);
      fog.fill();
    }
  }
  fog.restore();
  context.drawImage(layer, 0, 0);

  context.save();
  context.beginPath();
  context.rect(left, top, mapWidth, mapHeight);
  context.clip();
  context.strokeStyle = "rgba(142, 182, 255, 0.38)";
  context.lineWidth = 1.25;
  for (const sensor of intel.sensors ?? []) {
    const radius = Math.max(2, sensorReach(sensor) * view.scale);
    for (const copy of wrapCopies(sensor.x, sensor.y, universe.size.x, universe.size.y)) {
      const point = toScreen(copy.x, copy.y, universe.size.y, view);
      context.beginPath();
      context.arc(point.sx, point.sy, radius, 0, Math.PI * 2);
      context.stroke();
    }
  }
  context.restore();
}

function paintScannerRange(
  context: CanvasRenderingContext2D,
  universe: Universe,
  view: View,
  layers: Layers,
  cloakDetectPercent: number,
  project: (x: number, y: number) => { sx: number; sy: number },
  intel?: MapIntel,
): void {
  if (!layers.scannerRange) return;
  const sensors = intel?.sensors ?? [];
  if (sensors.length === 0) return;
  context.save();
  context.setLineDash([]);
  for (const sensor of sensors) {
    const normal = cloakAdjustedRange(sensor.range, cloakDetectPercent);
    const pen = cloakAdjustedPenRange(sensor.penRange, cloakDetectPercent);
    if (normal > 0) {
      context.strokeStyle = "#ff3b3b";
      context.lineWidth = 2;
      context.setLineDash([]);
      strokeSensorRing(context, universe, view, project, sensor.x, sensor.y, normal);
    }
    if (pen > 0 && sensor.penRange !== sensor.range) {
      context.strokeStyle = "#ff9a7a";
      context.lineWidth = 1.35;
      context.setLineDash([5, 4]);
      strokeSensorRing(context, universe, view, project, sensor.x, sensor.y, pen);
    }
  }
  context.setLineDash([]);
  context.restore();
}

function strokeSensorRing(
  context: CanvasRenderingContext2D,
  universe: Universe,
  view: View,
  project: (x: number, y: number) => { sx: number; sy: number },
  x: number,
  y: number,
  range: number,
): void {
  const radius = Math.max(2, range * view.scale);
  for (const copy of wrapCopies(x, y, universe.size.x, universe.size.y)) {
    const point = project(copy.x, copy.y);
    context.beginPath();
    context.arc(point.sx, point.sy, radius, 0, Math.PI * 2);
    context.stroke();
  }
}

function paintRoutes(
  context: CanvasRenderingContext2D,
  universe: Universe,
  project: (x: number, y: number) => { sx: number; sy: number },
  intel?: MapIntel,
): void {
  const routes = intel?.routes ?? [];
  if (routes.length === 0) return;
  context.save();
  context.lineJoin = "round";
  context.lineCap = "round";
  context.setLineDash([]);
  for (const route of routes) {
    const path = route.points;
    if (path.length < 2) continue;
    for (const stroke of [
      { color: "rgba(7, 11, 20, 0.92)", width: 4.5 },
      { color: "#f0c14a", width: 2 },
    ]) {
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width;
      for (let index = 1; index < path.length; index += 1) {
        const from = path[index - 1];
        const to = path[index];
        if (!from || !to) continue;
        for (const [start, end] of wrapPathSegments(
          from,
          to,
          universe.size.x,
          universe.size.y,
          universe.size.wrapX,
          universe.size.wrapY,
        )) {
          const a = project(start.x, start.y);
          const b = project(end.x, end.y);
          context.beginPath();
          context.moveTo(a.sx, a.sy);
          context.lineTo(b.sx, b.sy);
          context.stroke();
        }
      }
    }
  }
  context.restore();
}

function paintIntel(
  context: CanvasRenderingContext2D,
  universe: Universe,
  view: View,
  fitScale: number,
  project: (x: number, y: number) => { sx: number; sy: number },
  selectedId: string | null,
  intel?: MapIntel,
  overlays: MapOverlays = DEFAULT_OVERLAYS,
): void {
  if (!intel) return;
  for (const field of overlays.minefields ? intel.minefields : []) {
    if (intel.fog && !field.owned && !coveredBySensors(field.x, field.y, intel.sensors ?? [], universe.size.x, universe.size.y, field.radius)) {
      continue;
    }
    const point = project(field.x, field.y);
    context.beginPath();
    context.strokeStyle = field.owned ? "#f0c14a" : "#c98484";
    context.lineWidth = 1.25;
    context.setLineDash(field.owned ? [] : [3, 3]);
    context.arc(point.sx, point.sy, Math.max(5, field.radius * view.scale), 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
  }
  for (const fleet of intel.fleets) {
    if (!fleetVisible(fleet, universe, intel)) continue;
    const point = project(fleet.x, fleet.y);
    const size = fleetRadius(view, fitScale);
    context.fillStyle = fleet.color ?? (fleet.owned ? "#8eb6ff" : "#f0a0a0");
    context.beginPath();
    context.moveTo(point.sx, point.sy - size);
    context.lineTo(point.sx + size * 0.8, point.sy + size * 0.8);
    context.lineTo(point.sx - size * 0.8, point.sy + size * 0.8);
    context.closePath();
    context.fill();
    if (fleet.id === selectedId) {
      context.strokeStyle = "#8eb6ff";
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(point.sx, point.sy, size + 3, 0, Math.PI * 2);
      context.stroke();
    }
    if (overlays.shipCounts && typeof fleet.shipCount === "number") {
      context.fillStyle = SHIP_COUNT_COLOR;
      context.font = `${SHIP_COUNT_FONT_PX}px "Segoe UI", sans-serif`;
      context.textAlign = "left";
      context.textBaseline = "middle";
      context.fillText(String(fleet.shipCount), point.sx + size + SHIP_COUNT_OFFSET, point.sy);
    }
  }
}
