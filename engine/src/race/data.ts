/**
 * Race designer tables. Values are the specification, not derived in code.
 * Point effects that use these tables live in the scoring modules.
 */

export const AXIS = 200;
export const MIN_WIDTH = 40;
export const DEF_WIDTH = 120;
export const DEF_CENTRE = 100;
export const DEF_LO = 40;
export const DEF_HI = 160;
export const INTEGRATE_STEP = 1;
export const CLUSTER_CENTRE_WEIGHT = 2;
export const CLUSTER_EDGE_WEIGHT = 1;
export const TERRA = [0, 10, 30] as const;
export const PASS_WEIGHT = [7, 5, 6] as const;
export const HAB_DIVISOR = 2_000_000;
export const H_DEFAULT = 49172;
export const REF_COST = 1851;
export const REF_GPRIME = 27;

export const HE_HAB_WIDE = 0.87;
export const HE_HAB_IMMUNE = 0.82;
/** 1 + (120 - 40) / (200 - 40) * (HE_HAB_WIDE - 1). */
export const HE_HAB_REF = 0.935;

export const TECH_BASE = 50;
export const TECH_RANGE = 3;
export const TECH_MIN = 0;
export const TECH_MAX = 6;
export const GLOBAL_TECH_DEFAULT = 3;
export const TECH3_FACTOR = 1;
export const RATE_ESC_BASE = 150;
export const HANDICAP_CAP = 50;
export const RACE_NAME_MAX_LENGTH = 32;

export const TECH_FIELDS = [
  "Energy",
  "Weapons",
  "Propulsion",
  "Construction",
  "Electronics",
  "Biotechnology",
] as const;

/** The six priced fields plus Miniaturization and Planetary/Orbital. */
export const RESEARCH_FIELDS = [
  "Energy",
  "Weapons",
  "Propulsion",
  "Construction",
  "Electronics",
  "Biotechnology",
  "Miniaturization",
  "Planetary/Orbital",
] as const;

export type TechField = (typeof TECH_FIELDS)[number];
export type ResearchFieldName = (typeof RESEARCH_FIELDS)[number];
export type Tech6 = [number, number, number, number, number, number];
export type Tech8 = Record<ResearchFieldName, number>;
export type Axis3 = [number, number, number];
export type Imm3 = [boolean, boolean, boolean];

export const PRTS = ["HE", "AR", "JoAT", "IL", "WM"] as const;
export type PrtId = (typeof PRTS)[number];

export const HANDICAP_USES = [
  "SurfaceMinerals",
  "MineralConcentrations",
  "Mines",
  "Factories",
  "Defenses",
] as const;
export type HandicapUse = (typeof HANDICAP_USES)[number];

export const RATE_CHEAP = 0;
export const RATE_NORMAL = 1;
export const RATE_EXPENSIVE = 2;

/** g' and the low-growth refund, index 0 is growth 1%. */
export const GROWTH = [
  { gp: 1, refund: 21000 },
  { gp: 2, refund: 16800 },
  { gp: 3, refund: 12600 },
  { gp: 4, refund: 8400 },
  { gp: 5, refund: 4200 },
  { gp: 7, refund: 3600 },
  { gp: 9, refund: 2250 },
  { gp: 11, refund: 600 },
  { gp: 13, refund: 225 },
  { gp: 15, refund: 0 },
  { gp: 17, refund: 0 },
  { gp: 19, refund: 0 },
  { gp: 21, refund: 0 },
  { gp: 24, refund: 0 },
  { gp: 27, refund: 0 },
  { gp: 30, refund: 0 },
  { gp: 33, refund: 0 },
  { gp: 36, refund: 0 },
  { gp: 39, refund: 0 },
  { gp: 45, refund: 0 },
] as const;

export type Ability = { name: string; points: number };

export type PrtDef = {
  id: PrtId;
  name: string;
  pool: number;
  baseline: Tech6;
  baked: readonly string[];
  package: number;
  abilityValue: number;
  abilities: readonly Ability[];
};

export const PRTS_BY_ID: Record<PrtId, PrtDef> = {
  HE: {
    id: "HE",
    name: "Hyper Expansion",
    pool: 1200,
    baseline: [1, 1, 1, 1, 1, 1],
    baked: [],
    package: -900,
    abilityValue: 675,
    abilities: [
      { name: "Mini colony ship with a Warp 6 engine and no fuel", points: 100 },
      {
        name: "Grows at 2× the chosen rate, max population 3/5 of a planet (net of the cap), plus wider habitat tolerance",
        points: 500,
      },
      { name: "Lower planetary resistance cost", points: 75 },
    ],
  },
  AR: {
    id: "AR",
    name: "Alternate Reality",
    pool: 1200,
    baseline: [1, 1, 1, 1, 1, 1],
    baked: [],
    package: -900,
    abilityValue: 250,
    abilities: [
      {
        name: "Lives on starbases (population capacity follows starbase size); resources come from population; no factories, mines or planetary defenses; remote-mines its own worlds; can build the AR-only station hulls",
        points: 250,
      },
    ],
  },
  JoAT: {
    id: "JoAT",
    name: "Jack of All Trades",
    pool: 300,
    baseline: [3, 3, 5, 5, 3, 3],
    baked: ["AdvancedMinefields"],
    package: 400,
    abilityValue: 550,
    abilities: [
      {
        name: "Scout, Destroyer and Frigate have built-in penetrating scanners that improve with Electronics",
        points: 50,
      },
      { name: "Planetary population is 20% greater", points: 100 },
      { name: "Starts with a second planet", points: 125 },
      { name: "Both planets have stargates", points: 50 },
      { name: "Can scan planets whose stargates are in range of yours", points: 50 },
      { name: "Lower death chance in stargate safety range", points: 25 },
      { name: "Remote-detonates mines", points: 50 },
      { name: "Can stargate resources and cargo", points: 100 },
    ],
  },
  IL: {
    id: "IL",
    name: "Inner Love",
    pool: 300,
    baseline: [1, 1, 1, 1, 1, 6],
    baked: ["AdvancedStarbases", "AdvancedTerraforming"],
    package: -125,
    abilityValue: 520,
    abilities: [
      { name: "Colonists are hard to attack", points: 50 },
      { name: "Ships heal faster", points: 50 },
      { name: "Can lay speed-trap mines", points: 50 },
      { name: "Can build hybrid shield armours", points: 20 },
      { name: "Planetary defenses cost 40% less", points: 25 },
      { name: "Weapons research costs 25% more", points: -50 },
      { name: "Colonists reproduce on ships and during transport", points: 75 },
      {
        name: "Terraforming costs 50% less (on top of the baked Advanced Terraforming range)",
        points: 75,
      },
      {
        name: "Owned planets have a 5% chance per turn of permanently improving one environment variable by 1%",
        points: 75,
      },
      { name: "Population of 100% planets with a Starbase or higher is 10% greater", points: 50 },
      {
        name: "Colonists in transport produce 30% of a planet's output; all transports together capped at 15% of empire resources",
        points: 50,
      },
      {
        name: "Special components can terraform from orbit, on allied and enemy planets",
        points: 50,
      },
    ],
  },
  WM: {
    id: "WM",
    name: "War Monger",
    pool: 300,
    baseline: [4, 6, 1, 1, 1, 1],
    baked: [],
    package: -200,
    abilityValue: 525,
    abilities: [
      { name: "Starts with a second planet", points: 125 },
      { name: "Colonists attack better", points: 50 },
      { name: "Ships move faster in combat", points: 75 },
      { name: "Weapons cost 25% fewer resources", points: 75 },
      { name: "Only basic planetary defenses", points: -25 },
      {
        name: "All ships have 70% cloaking built in, and cargo does not decrease cloaking",
        points: 100,
      },
      { name: "Scanners that see through enemy cargo and mineral packets", points: 50 },
      { name: "Safely travels 1 warp faster through minefields", points: 25 },
      { name: "Only basic minefields: cannot take Advanced Minefields", points: -50 },
      { name: "Warp 5 accelerator on both planets", points: 50 },
      { name: "Flung packets have penetrating sensors", points: 50 },
    ],
  },
};

export const POOL: Record<PrtId, number> = {
  HE: PRTS_BY_ID.HE.pool,
  AR: PRTS_BY_ID.AR.pool,
  JoAT: PRTS_BY_ID.JoAT.pool,
  IL: PRTS_BY_ID.IL.pool,
  WM: PRTS_BY_ID.WM.pool,
};

export const ABILITY_VALUE: Record<PrtId, number> = {
  HE: PRTS_BY_ID.HE.abilityValue,
  AR: PRTS_BY_ID.AR.abilityValue,
  JoAT: PRTS_BY_ID.JoAT.abilityValue,
  IL: PRTS_BY_ID.IL.abilityValue,
  WM: PRTS_BY_ID.WM.abilityValue,
};

export const PACKAGE: Record<PrtId, number> = {
  HE: PRTS_BY_ID.HE.package,
  AR: PRTS_BY_ID.AR.package,
  JoAT: PRTS_BY_ID.JoAT.package,
  IL: PRTS_BY_ID.IL.package,
  WM: PRTS_BY_ID.WM.package,
};

/** V = abilities + package. Fairness comparison only; not deducted from balance. */
export const TRAIT_VALUE: Record<PrtId, number> = {
  HE: -225,
  AR: -650,
  JoAT: 950,
  IL: 395,
  WM: 325,
};

export type LrtDef = { id: string; name: string; price: number; effect: string };

export const LRTS: readonly LrtDef[] = [
  {
    id: "ImprovedFuelEfficiency",
    name: "Improved Fuel Efficiency",
    price: 100,
    effect: "Ships use 15% less fuel; unlocks the Fuel Mizer and Galaxy Scoop engines.",
  },
  {
    id: "NoRamScoopEngines",
    name: "No Ram Scoop Engines",
    price: -75,
    effect: "Cannot build ram-scoop engines; unlocks the Interspace-10 engine.",
  },
  {
    id: "AdvancedTerraforming",
    name: "Advanced Terraforming",
    price: 150,
    effect: "Terraforming costs 30% less and has extra terraform reach.",
  },
  {
    id: "CheapEngines",
    name: "Cheap Engines",
    price: -75,
    effect: "Engines cost half as many resources, with a 10% chance of failing to move above warp 6.",
  },
  {
    id: "AdvancedRemoteMining",
    name: "Advanced Remote Mining",
    price: 75,
    effect: "Better remote-mining hulls and modules.",
  },
  {
    id: "OnlyBasicRemoteMining",
    name: "Only Basic Remote Mining",
    price: 0,
    effect: "Only the basic remote miner is available; maximum population +10%.",
  },
  {
    id: "AdvancedStarbases",
    name: "Advanced Starbases",
    price: 100,
    effect: "Starbases cost 20% less and have 20% built-in cloaking; larger station hulls arrive earlier.",
  },
  {
    id: "NoPenetratingSensors",
    name: "No Penetrating Sensors",
    price: -100,
    effect: "No penetrating scanners; normal scanner range doubles.",
  },
  {
    id: "GeneralizedResearch",
    name: "Generalized Research",
    price: -50,
    effect: "50% of the research pool goes to the primary field and 10% to each of the other seven fields.",
  },
  {
    id: "UltimateRecycling",
    name: "Ultimate Recycling",
    price: 75,
    effect: "Scrapping ships and structures returns more minerals, plus resources.",
  },
  {
    id: "BleedingEdgeTechnology",
    name: "Bleeding Edge Technology",
    price: -25,
    effect: "New technology costs 2x until you are past it; miniaturisation is faster.",
  },
  {
    id: "MineralAlchemy",
    name: "Mineral Alchemy",
    price: 50,
    effect: "Converts resources into minerals at 25 resources per kT.",
  },
  {
    id: "RegeneratingShields",
    name: "Regenerating Shields",
    price: -25,
    effect: "Shields +50% and regenerate 15% per combat round (base 5%); armour -50%.",
  },
  {
    id: "AdvancedMinefields",
    name: "Advanced Minefields",
    price: 100,
    effect:
      "Minelayers lay 50% more; speed-trap and heavy fields available at lower tech; standard fields can be detonated. War Monger cannot take this LRT.",
  },
  {
    id: "NoConventionalBombs",
    name: "No Conventional Bombs",
    price: -75,
    effect: "Cannot build population or installation bombs; smart and retro bombs are still allowed.",
  },
  {
    id: "NoCapitalShipMissiles",
    name: "No Capital Ship Missiles",
    price: -75,
    effect: "Cannot build capital-ship missiles; torpedoes are still allowed. Beam weapons do +20% damage.",
  },
  {
    id: "AdvancedCapitalShips",
    name: "Advanced Capital Ships",
    price: 100,
    effect: "Cruiser, battleship and dreadnought hulls cost 20% less and have +25% armour.",
  },
];

export const LRT_PRICE: Record<string, number> = Object.fromEntries(LRTS.map((row) => [row.id, row.price]));

export const FORBIDDEN_LRTS: Partial<Record<PrtId, readonly string[]>> = {
  WM: ["AdvancedMinefields"],
};

export type EconKey = "col" | "fout" | "fcost" | "fop" | "mout" | "mcost" | "mop";

export type EconDef = {
  key: EconKey;
  label: string;
  min: number;
  max: number;
  def: number;
  /** Signed base of the first step from the default. Step n is n times this base. */
  per: number;
};

export const ECONOMY: readonly EconDef[] = [
  { key: "col", label: "Colonists per resource", min: 7, max: 25, def: 10, per: 40 },
  { key: "fout", label: "Resources per factory", min: 5, max: 15, def: 10, per: -40 },
  { key: "fcost", label: "Factory resource cost", min: 5, max: 25, def: 10, per: 20 },
  { key: "fop", label: "Colonists per factory", min: 5, max: 25, def: 10, per: 15 },
  { key: "mout", label: "Mine rate", min: 5, max: 25, def: 10, per: -45 },
  { key: "mcost", label: "Mine resource cost", min: 2, max: 15, def: 5, per: 20 },
  { key: "mop", label: "Colonists per mine", min: 5, max: 25, def: 10, per: 10 },
];

export const GE_COST = -60;
export const AR_RES_MIN = 7;
export const AR_RES_MAX = 25;
export const AR_RES_PER = 100;
export const AR_RES_DEFAULT = 10;

export function isPrt(value: unknown): value is PrtId {
  return typeof value === "string" && (PRTS as readonly string[]).includes(value);
}

export function isHandicapUse(value: unknown): value is HandicapUse {
  return typeof value === "string" && (HANDICAP_USES as readonly string[]).includes(value);
}

export function traitValue(prt: PrtId): number {
  return ABILITY_VALUE[prt] + PACKAGE[prt];
}
