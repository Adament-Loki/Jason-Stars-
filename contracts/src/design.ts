export type TechLevels = {
  energy: number;
  weapons: number;
  propulsion: number;
  construction: number;
  electronics: number;
  biotechnology: number;
  miniaturization: number;
  planetary: number;
};

export type DesignSlot = {
  slotIndex: number;
  partId: string | null;
  quantity: number;
};

export type ShipDesign = {
  id: string;
  empireId: string;
  kind: "ship" | "starbase";
  name: string;
  notes: string;
  hullId: string;
  imageIndex: number;
  slots: DesignSlot[];
  version: number;
  createdTurn: number;
  libraryVersion: string;
  ownerKind: "own" | "enemy-intel";
  obsolete: boolean;
};

export type DesignCost = {
  resources: number;
  ironium: number;
  boranium: number;
  germanium: number;
};

export type DesignWeapon = {
  partId: string;
  qty: number;
  slotIndex: number;
  power: number;
  range: number;
  initiative: number;
  kind: "beam" | "torpedo";
  accuracy: number;
};

export type DesignRange = {
  warp: number;
  empty: number | null;
  full: number | null;
};

export type DesignSpec = {
  cost: DesignCost;
  mass: number;
  armor: number;
  shield: number;
  fuelCapacity: number;
  fuelGeneration: number;
  cargo: number;
  maxWarp: number | null;
  idealWarp: number | null;
  rangeEmpty: number | null;
  rangeFull: number | null;
  ranges: DesignRange[];
  jammer: number;
  torpedoBonus: number;
  beamBonus: number;
  beamDefense: number;
  cloakPercent: number;
  cloakFullPercent: number;
  initiative: number;
  movement: number;
  movementFull: number;
  rating: number;
  scanRange: number;
  penScanRange: number;
  hasWeapons: boolean;
  isStarbase: boolean;
  numTravelEngines: number;
  travelEngineId: string | null;
  maneuverEngineId: string | null;
  weapons: DesignWeapon[];
  requiredLevels: TechLevels;
  utility: {
    mineLaying: number;
    mining: number;
    terraform: number;
    colonizer: boolean;
    canJump: boolean;
    shipRepair: number;
    dockCapacity: number | null;
    maxPopulation: number;
    repairBonus: number;
    rangeBonus: number;
    stargateSafeMass: number | null;
    stargateSafeRange: number | null;
    massDriverSpeed: number | null;
  };
};

export type DesignCode =
  | "E1"
  | "E2"
  | "E3"
  | "E4"
  | "E5"
  | "E6"
  | "E7"
  | "E8"
  | "E9"
  | "E10"
  | "E11"
  | "E12"
  | "E13"
  | "W1"
  | "W2"
  | "W4"
  | "W5";

export type DesignMessage = {
  level: "error" | "warning";
  code: DesignCode;
  message: string;
};

export type RaceDesignModifiers = {
  armorFactor: number;
  shieldFactor: number;
  builtInCloakUnits: number;
  starbaseCostFactor: number;
  fuelEfficiency: number;
  scanRangeFactor: number;
};

export type DesignContext = {
  techLevels: TechLevels;
  prt: string;
  lrts: string[];
  ownedMtParts: string[];
  ignoreTech?: boolean;
  /** Designer editor: every hull can be opened, regardless of tech. Parts stay gated. */
  unlockHulls?: boolean;
  /** Skip PRT and LRT gates. Tech levels still apply unless ignoreTech is set. */
  ignoreTraits?: boolean;
  raceModifiers: RaceDesignModifiers;
};

export type FieldCode = keyof TechLevels;

export type StatRow = {
  label: string;
  value: string;
};

export type Requirements = {
  techLevel: TechLevels;
  requiresPRT: string[];
  bannedPRT: string[];
  requiresLRT: string[];
  bannedLRT: string[];
};

export type EngineAdvice = {
  idealSpeed: number | null;
  engineMass: number;
  currentCount: number;
  currentMq: number;
  travelOnlyMq: number;
  targetMq: number;
  usableFloorMq: number;
  nMin: number | null;
  nUsable: number | null;
  slotCapacity: number;
  meetsTarget: boolean;
  meetsFloor: boolean;
};

export type DesignerSession = {
  host: "standalone" | "empire";
  shipCap: number;
  starbaseCap: number;
  hullBuilder: boolean;
  unlockHulls: boolean;
  ignoreTech: boolean;
  ignoreTraits: boolean;
  prt: string;
  lrts: string[];
  techLevels: TechLevels;
  construction: number;
};

export type HullPackHull = {
  id: string;
  name: string;
  document: unknown;
};

export type HullPack = {
  id: string;
  name: string;
  hulls: HullPackHull[];
};

export type ShipDesignFile = {
  kind: "ship-design";
  version: 1;
  owner: 1;
  design: {
    id: string;
    owner: 1;
    name: string;
    hullId: string;
    slots: { slotIndex: number; componentId: string; count: number }[];
  };
};

export type DesignSummary = ShipDesign & {
  spec: DesignSpec;
  messages: DesignMessage[];
  locked: boolean;
  existing: number;
  built: number;
};
