/** Ionic nebula numbers. Scan itself is not in this repo, so the cloak bonus is a pure add. */
export function ionicShieldsPerShip(shields: number, factor: number): number {
  if (factor === 1) return shields;
  return Math.floor(shields * factor);
}

export function cloakDetectionWithIonic(baseChance: number, bonus: number): number {
  return baseChance + bonus;
}

export function ionicBanner(shieldFactor: number): string | undefined {
  if (shieldFactor >= 1) return undefined;
  return "Ionic nebula: shields are halved and cloaked ships are easier to see.";
}
