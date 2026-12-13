/** Empty step-20 handlers. Later steps fill these in. The order is fixed. */
export type RandomEventsContext = {
  year: number;
  seedKey: string;
};

export type Step20Handler = {
  id: string;
  run: (ctx: RandomEventsContext) => void;
};

export const STEP20_HANDLERS: readonly Step20Handler[] = [
  { id: "dropExpiredHazards", run: () => undefined },
  { id: "spawnHazards", run: () => undefined },
  { id: "collapseWormholes", run: () => undefined },
  { id: "spawnWormholes", run: () => undefined },
  { id: "asteroidCollision", run: () => undefined },
  { id: "cometStrike", run: () => undefined },
  { id: "planetaryChange", run: () => undefined },
  { id: "mineralDiscovery", run: () => undefined },
];

export function step20HandlerIds(): string[] {
  return STEP20_HANDLERS.map((handler) => handler.id);
}

export function runRandomEvents(ctx: RandomEventsContext): void {
  for (const handler of STEP20_HANDLERS) handler.run(ctx);
}
