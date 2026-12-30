export function zoomFactor(scale: number, fitScale: number): number {
  return scale / Math.max(fitScale, 1e-6);
}

/** Marker size grows with zoom and stays short of a blob, including past the opening homeworld view. */
export function planetRadius(scale: number, fitScale: number): number {
  const grown = 2.3 * Math.pow(Math.max(zoomFactor(scale, fitScale), 0.45), 0.22);
  return Math.min(6.4, Math.max(1.6, grown));
}

export function fleetRadius(scale: number, fitScale: number): number {
  return planetRadius(scale, fitScale) + 1.6;
}
