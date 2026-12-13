import { step20HandlerIds } from "./framework.js";

/** Wiring list. wired stays false until the turn step that should call it exists. */
export type EventHook = {
  step: string;
  id: string;
  wired: boolean;
};

export const EVENT_HOOKS: readonly EventHook[] = [
  ...step20HandlerIds().map((id) => ({ step: "20", id, wired: false })),
  { step: "9", id: "resolveAsteroidHits", wired: false },
  { step: "31", id: "detectHazards", wired: false },
  { step: "31", id: "ionicCloakScan", wired: false },
];
