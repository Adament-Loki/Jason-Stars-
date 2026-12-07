import { asRecord } from "../research/config.js";

export type DesignConfig = {
  maxShipDesigns: number;
  maxStarbaseDesigns: number;
  nameMaxLength: number;
  deleteDestroysShips: boolean;
  starbaseComponentCostFactor: number;
  starbaseHullRefundFactor: number;
  movementModel: "repo" | "stars";
  movement: { min: number; max: number; massPerEngine: number };
  beamBonusCap: number;
  jammerCap: { ship: number; starbase: number };
  jammerMulti: { ship: number; starbase: number };
  cloakModel: "units" | "percentSum";
  tachyon: { perDetector: number; maxReduction: number };
  ratingMovementNeutral: number;
  sandbox: {
    mineralWeights: { ironium: number; boranium: number; germanium: number };
    fleetBudgetDefault: number;
    maxDesignsPerSet: number;
  };
  featureFlags: { FEATURE_BALANCE_SANDBOX: boolean };
  raceModifiers: Readonly<Record<string, unknown>>;
  ui: { undoLimit: number; longPressMs: number; tileScaleMin: number; tileScaleMax: number };
};

export function parseDesignConfig(document: unknown): { ok: true; config: DesignConfig } | { ok: false; problems: string[] } {
  const source = asRecord(document);
  if (!source) return { ok: false, problems: ["design.config.json must be an object"] };
  const problems: string[] = [];
  const movement = asRecord(source.movement);
  const jammerCap = asRecord(source.jammerCap);
  const jammerMulti = asRecord(source.jammerMulti);
  const tachyon = asRecord(source.tachyon);
  const sandbox = asRecord(source.sandbox);
  const weights = sandbox ? asRecord(sandbox.mineralWeights) : null;
  const flags = asRecord(source.featureFlags);
  const ui = asRecord(source.ui);
  const numberAt = (record: Record<string, unknown> | null, key: string, label: string) => {
    const value = record?.[key];
    if (typeof value !== "number") {
      problems.push(`design.config.json: ${label} must be a number`);
      return 0;
    }
    return value;
  };
  const movementModel = source.movementModel === "repo" || source.movementModel === "stars" ? source.movementModel : null;
  const cloakModel = source.cloakModel === "units" || source.cloakModel === "percentSum" ? source.cloakModel : null;
  if (!movementModel) problems.push("design.config.json: movementModel must be repo or stars");
  if (!cloakModel) problems.push("design.config.json: cloakModel must be units or percentSum");
  if (typeof source.deleteDestroysShips !== "boolean") problems.push("design.config.json: deleteDestroysShips must be a boolean");
  if (flags?.FEATURE_BALANCE_SANDBOX !== false && flags?.FEATURE_BALANCE_SANDBOX !== true) {
    problems.push("design.config.json: FEATURE_BALANCE_SANDBOX must be a boolean");
  }
  const config: DesignConfig = {
    maxShipDesigns: numberAt(source, "maxShipDesigns", "maxShipDesigns"),
    maxStarbaseDesigns: numberAt(source, "maxStarbaseDesigns", "maxStarbaseDesigns"),
    nameMaxLength: numberAt(source, "nameMaxLength", "nameMaxLength"),
    deleteDestroysShips: source.deleteDestroysShips === true,
    starbaseComponentCostFactor: numberAt(source, "starbaseComponentCostFactor", "starbaseComponentCostFactor"),
    starbaseHullRefundFactor: numberAt(source, "starbaseHullRefundFactor", "starbaseHullRefundFactor"),
    movementModel: movementModel ?? "repo",
    movement: {
      min: numberAt(movement, "min", "movement.min"),
      max: numberAt(movement, "max", "movement.max"),
      massPerEngine: numberAt(movement, "massPerEngine", "movement.massPerEngine"),
    },
    beamBonusCap: numberAt(source, "beamBonusCap", "beamBonusCap"),
    jammerCap: {
      ship: numberAt(jammerCap, "ship", "jammerCap.ship"),
      starbase: numberAt(jammerCap, "starbase", "jammerCap.starbase"),
    },
    jammerMulti: {
      ship: numberAt(jammerMulti, "ship", "jammerMulti.ship"),
      starbase: numberAt(jammerMulti, "starbase", "jammerMulti.starbase"),
    },
    cloakModel: cloakModel ?? "units",
    tachyon: {
      perDetector: numberAt(tachyon, "perDetector", "tachyon.perDetector"),
      maxReduction: numberAt(tachyon, "maxReduction", "tachyon.maxReduction"),
    },
    ratingMovementNeutral: numberAt(source, "ratingMovementNeutral", "ratingMovementNeutral"),
    sandbox: {
      mineralWeights: {
        ironium: numberAt(weights, "ironium", "sandbox.mineralWeights.ironium"),
        boranium: numberAt(weights, "boranium", "sandbox.mineralWeights.boranium"),
        germanium: numberAt(weights, "germanium", "sandbox.mineralWeights.germanium"),
      },
      fleetBudgetDefault: numberAt(sandbox, "fleetBudgetDefault", "sandbox.fleetBudgetDefault"),
      maxDesignsPerSet: numberAt(sandbox, "maxDesignsPerSet", "sandbox.maxDesignsPerSet"),
    },
    featureFlags: { FEATURE_BALANCE_SANDBOX: flags?.FEATURE_BALANCE_SANDBOX === true },
    raceModifiers: asRecord(source.raceModifiers) ?? {},
    ui: {
      undoLimit: numberAt(ui, "undoLimit", "ui.undoLimit"),
      longPressMs: numberAt(ui, "longPressMs", "ui.longPressMs"),
      tileScaleMin: numberAt(ui, "tileScaleMin", "ui.tileScaleMin"),
      tileScaleMax: numberAt(ui, "tileScaleMax", "ui.tileScaleMax"),
    },
  };
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, config };
}
