export type VictoryConditions = {
  enabled: {
    ownPlanetsPct?: number;
    attainTech?: { level: number; fields: number };
    exceedScore?: number;
    exceedSecondPlacePct?: number;
    productionCapacityK?: number;
    capitalShips?: number;
    highestScoreAfterYears?: number;
  };
  criteriaRequired: number;
  minYears: number;
  lastPlayerStanding: true;
};
