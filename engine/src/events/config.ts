/** Live event config. Kept in step with tech-tree/scale42/events.config.json. */

type RateTable = { off: number; low: number; medium: number; high: number };
type Span = readonly [number, number];

export type EventsConfig = {
  schemaVersion: 1;
  defaultRate: "medium";
  mly2: number;
  hazards: {
    asteroidField: {
      initialPerMly2: RateTable;
      spawnPerYearPerMly2: RateTable;
      maxActivePerMly2: RateTable;
      radiusLy: Span;
      lifetimeYears: null;
      damageFactor: number;
      hitChanceFactor: number;
      minefieldProfile: "standard";
    };
    ionicNebula: {
      initialPerMly2: RateTable;
      spawnPerYearPerMly2: RateTable;
      maxActivePerMly2: RateTable;
      radiusLy: Span;
      lifetimeYears: Span;
      shieldFactor: number;
      negateCloak: boolean;
    };
    methaneCloud: {
      initialPerMly2: RateTable;
      spawnPerYearPerMly2: RateTable;
      maxActivePerMly2: RateTable;
      radiusLy: Span;
      lifetimeYears: Span;
      disabledWeaponKinds: readonly ["torpedo"];
    };
    placement: { clearOfHomeworldsLy: number; maxTries: number; activeDelayYears: number };
  };
  wormhole: {
    initialPairsPerMly2: RateTable;
    spawnPerYearPerMly2: RateTable;
    maxPairsPerMly2: RateTable;
    minMouthSeparationFractionOfEdge: number;
    clearOfPlanetsLy: number;
    clearOfHomeworldsLy: number;
    stabilityWeights: Record<string, number>;
    collapsePerYear: Record<string, number>;
  };
  asteroidCollision: {
    perYear: RateTable;
    firstYearOffset: number;
    ownedSafeYears: number;
    ownedTargetShare: number;
    warnYears: number;
    popLossPct: Span;
    factoryLossPct: Span;
    mineLossPct: Span;
    defenseLossPct: Span;
    surfaceKtEachMineral: Span;
    concentration: { minerals: number; points: Span };
    concentrationCap: number;
  };
  mineralDiscovery: {
    perOwnedPlanetPerYear: RateTable;
    firstYearOffset: number;
    concentrationPoints: Span;
    surfaceKt: Span;
    concentrationCap: number;
  };
  artifactDiscovery: {
    chance: RateTable;
    pointsFractionOfNextLevel: number;
    minPoints: number;
  };
  mysteryTrader: {
    spawnMultiplier: RateTable;
    maxTraders: RateTable;
    firstSpawnYearOffset: number;
    evenYearsOnly: boolean;
    spawnN: readonly number[];
    visibility: "all";
  };
  cometStrike: { perYear: RateTable; firstYearOffset: number; ownedSafeYears: number };
  planetaryChange: { perYear: RateTable; ownedSafeYears: number; safeColonistCap: number };
  visibility: { hazards: "scanned" };
  minefield: { standard: { safeWarp: number; perLyChance: number; perHitDamage: number; placeholder: boolean } };
};

export const defaultEventsConfig: EventsConfig = {
  schemaVersion: 1,
  defaultRate: "medium",
  mly2: 1000000,
  hazards: {
    asteroidField: {
      initialPerMly2: { off: 0, low: 2, medium: 4, high: 8 },
      spawnPerYearPerMly2: { off: 0, low: 0.005, medium: 0.01, high: 0.02 },
      maxActivePerMly2: { off: 0, low: 4, medium: 8, high: 16 },
      radiusLy: [20, 60],
      lifetimeYears: null,
      damageFactor: 0.8,
      hitChanceFactor: 1,
      minefieldProfile: "standard",
    },
    ionicNebula: {
      initialPerMly2: { off: 0, low: 1, medium: 2, high: 4 },
      spawnPerYearPerMly2: { off: 0, low: 0.005, medium: 0.01, high: 0.02 },
      maxActivePerMly2: { off: 0, low: 2, medium: 4, high: 8 },
      radiusLy: [40, 120],
      lifetimeYears: [30, 80],
      shieldFactor: 0.5,
      negateCloak: true,
    },
    methaneCloud: {
      initialPerMly2: { off: 0, low: 1, medium: 2, high: 4 },
      spawnPerYearPerMly2: { off: 0, low: 0.01, medium: 0.02, high: 0.04 },
      maxActivePerMly2: { off: 0, low: 3, medium: 6, high: 12 },
      radiusLy: [30, 80],
      lifetimeYears: [10, 30],
      disabledWeaponKinds: ["torpedo"],
    },
    placement: { clearOfHomeworldsLy: 60, maxTries: 50, activeDelayYears: 1 },
  },
  wormhole: {
    initialPairsPerMly2: { off: 0, low: 2, medium: 4, high: 8 },
    spawnPerYearPerMly2: { off: 0, low: 0.01, medium: 0.02, high: 0.04 },
    maxPairsPerMly2: { off: 0, low: 4, medium: 8, high: 16 },
    minMouthSeparationFractionOfEdge: 0.25,
    clearOfPlanetsLy: 6,
    clearOfHomeworldsLy: 60,
    stabilityWeights: {
      rockSolid: 1,
      stable: 2,
      mostlyStable: 3,
      average: 4,
      slightlyVolatile: 3,
      volatile: 2,
      extremelyVolatile: 1,
    },
    collapsePerYear: {
      rockSolid: 0,
      stable: 0,
      mostlyStable: 0.005,
      average: 0.01,
      slightlyVolatile: 0.02,
      volatile: 0.04,
      extremelyVolatile: 0.08,
    },
  },
  asteroidCollision: {
    perYear: { off: 0, low: 0.03, medium: 0.06, high: 0.12 },
    firstYearOffset: 10,
    ownedSafeYears: 20,
    ownedTargetShare: 0.6,
    warnYears: 1,
    popLossPct: [5, 20],
    factoryLossPct: [5, 10],
    mineLossPct: [5, 10],
    defenseLossPct: [5, 10],
    surfaceKtEachMineral: [1000, 3000],
    concentration: { minerals: 3, points: [15, 30] },
    concentrationCap: 100,
  },
  mineralDiscovery: {
    perOwnedPlanetPerYear: { off: 0, low: 0.0025, medium: 0.005, high: 0.01 },
    firstYearOffset: 10,
    concentrationPoints: [5, 15],
    surfaceKt: [100, 500],
    concentrationCap: 100,
  },
  artifactDiscovery: {
    chance: { off: 0, low: 0.1, medium: 0.15, high: 0.2 },
    pointsFractionOfNextLevel: 0.1,
    minPoints: 500,
  },
  mysteryTrader: {
    spawnMultiplier: { off: 0, low: 0.5, medium: 1, high: 2 },
    maxTraders: { off: 0, low: 3, medium: 5, high: 8 },
    firstSpawnYearOffset: 40,
    evenYearsOnly: true,
    spawnN: [7, 7, 7, 7, 7, 7, 7, 4, 4, 3, 2],
    visibility: "all",
  },
  cometStrike: {
    perYear: { off: 0, low: 0.025, medium: 0.05, high: 0.1 },
    firstYearOffset: 10,
    ownedSafeYears: 20,
  },
  planetaryChange: {
    perYear: { off: 0, low: 0.025, medium: 0.05, high: 0.1 },
    ownedSafeYears: 20,
    safeColonistCap: 5000,
  },
  visibility: { hazards: "scanned" },
  minefield: { standard: { safeWarp: 4, perLyChance: 0.003, perHitDamage: 100, placeholder: true } },
};

/** Deep-merge a partial config over the defaults. Arrays and nulls replace. */
export function resolveEventsConfig(partial?: Partial<EventsConfig> | EventsConfig): EventsConfig {
  if (!partial) return defaultEventsConfig;
  return mergeValue(defaultEventsConfig, partial) as EventsConfig;
}

function mergeValue(base: unknown, override: unknown): unknown {
  if (override === undefined) return base;
  if (Array.isArray(base) || Array.isArray(override)) return override;
  if (typeof base !== "object" || base === null || typeof override !== "object" || override === null) {
    return override;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(override as Record<string, unknown>)) {
    out[key] = key in out ? mergeValue(out[key], value) : value;
  }
  return out;
}
