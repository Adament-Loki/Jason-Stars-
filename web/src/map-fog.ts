export type SensorDisc = {
  x: number;
  y: number;
  range: number;
  penRange: number;
};

export function sensorReach(sensor: SensorDisc): number {
  return Math.max(sensor.range, sensor.penRange);
}

export function wrapDistance(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  height: number,
): number {
  return Math.hypot(wrapDelta(ax - bx, width), wrapDelta(ay - by, height));
}

export function coveredBySensors(
  x: number,
  y: number,
  sensors: readonly SensorDisc[],
  width: number,
  height: number,
  extra = 0,
): boolean {
  return sensors.some((sensor) => wrapDistance(sensor.x, sensor.y, x, y, width, height) <= sensorReach(sensor) + extra);
}

export function wrapCopies(x: number, y: number, width: number, height: number): { x: number; y: number }[] {
  const copies: { x: number; y: number }[] = [];
  for (const dx of [-width, 0, width]) {
    for (const dy of [-height, 0, height]) {
      copies.push({ x: x + dx, y: y + dy });
    }
  }
  return copies;
}

export function wrapPathSegments(
  a: { x: number; y: number },
  b: { x: number; y: number },
  width: number,
  height: number,
  wrapX: boolean,
  wrapY: boolean,
): [{ x: number; y: number }, { x: number; y: number }][] {
  const dx = wrapX ? wrapDelta(b.x - a.x, width) : b.x - a.x;
  const dy = wrapY ? wrapDelta(b.y - a.y, height) : b.y - a.y;
  const fromA = { x: a.x + dx, y: a.y + dy };
  const onBoard = fromA.x >= 0 && fromA.x <= width && fromA.y >= 0 && fromA.y <= height;
  if (onBoard) return [[a, b]];
  return [
    [a, fromA],
    [{ x: b.x - dx, y: b.y - dy }, b],
  ];
}

export function nextPlanetClick(
  planetId: string,
  selectedId: string | null,
  fleetIds: readonly string[],
): string {
  if (selectedId === planetId) return fleetIds[0] ?? planetId;
  const index = selectedId ? fleetIds.indexOf(selectedId) : -1;
  if (index >= 0) return fleetIds[index + 1] ?? planetId;
  return planetId;
}

function wrapDelta(delta: number, span: number): number {
  if (span <= 0) return delta;
  const wrapped = ((delta % span) + span) % span;
  return wrapped > span / 2 ? wrapped - span : wrapped;
}
