import type { PlayerState } from "@jason-stars/contracts";
import type { GameEconomy } from "@jason-stars/contracts";

/** PRT and LRT hooks. Turn steps read race traits only through this module. */

export function prtOf(player: PlayerState): string {
  return typeof player.race.prt === "string" ? player.race.prt : "";
}

export function lrtsOf(player: PlayerState): string[] {
  return Array.isArray(player.race.lrts) ? player.race.lrts.filter((item): item is string => typeof item === "string") : [];
}

export function livesOnStarbases(player: PlayerState): boolean {
  return prtOf(player) === "AR";
}

export function buildsInstallations(player: PlayerState): boolean {
  return prtOf(player) !== "AR";
}

export function factoryGermanium(player: PlayerState, economy: GameEconomy): number {
  return player.race.ge === true ? economy.factoryGermaniumGe : economy.factoryGermanium;
}

export function defenseCostFactor(player: PlayerState, economy: GameEconomy): number {
  return prtOf(player) === "IL" ? economy.ilDefenseCostFactor : 1;
}

export function weaponsResearchFactor(player: PlayerState, economy: GameEconomy): number {
  return prtOf(player) === "IL" ? economy.ilWeaponsCostFactor : 1;
}

export function starbaseGrowthBonus(player: PlayerState, economy: GameEconomy): number {
  return prtOf(player) === "IL" ? economy.ilStarbaseGrowthBonus : 0;
}

export function resourceHabFloor(player: PlayerState, economy: GameEconomy): number {
  return prtOf(player) === "AR" ? economy.arHabFloor : 0;
}

export function canAlchemy(player: PlayerState): boolean {
  return lrtsOf(player).includes("MineralAlchemy");
}

export function advancedMinefields(player: PlayerState): boolean {
  return lrtsOf(player).includes("AdvancedMinefields") && prtOf(player) !== "WM";
}

export function mineSafeWarpBonus(player: PlayerState): number {
  return prtOf(player) === "WM" ? 1 : 0;
}

export function canLayMineKind(player: PlayerState, kind: "standard" | "heavy" | "speedTrap"): boolean {
  if (kind === "standard") return true;
  if (prtOf(player) === "WM") return false;
  if (kind === "speedTrap" && prtOf(player) === "IL") return true;
  return advancedMinefields(player);
}

export function canDetonateMines(player: PlayerState): boolean {
  return advancedMinefields(player);
}

export function mineLayFactor(player: PlayerState): number {
  return advancedMinefields(player) ? 1.5 : 1;
}

export function sdMineDecay(player: PlayerState): boolean {
  return advancedMinefields(player);
}

export function terraformCostFactor(player: PlayerState, atCostFactor: number, ilCostFactor: number): number {
  let factor = lrtsOf(player).includes("AdvancedTerraforming") || prtOf(player) === "IL" || prtOf(player) === "JoAT" ? atCostFactor : 1;
  if (prtOf(player) === "IL") factor *= ilCostFactor;
  return factor;
}

export function terraformRangeBonus(player: PlayerState, atRangeBonus: number): number {
  return lrtsOf(player).includes("AdvancedTerraforming") || prtOf(player) === "IL" || prtOf(player) === "JoAT" ? atRangeBonus : 0;
}

export function canGateCargo(player: PlayerState): boolean {
  return prtOf(player) === "JoAT";
}

export function shipsVanishInVoid(player: PlayerState): boolean {
  return prtOf(player) !== "JoAT";
}

export function ilEnvironmentRoll(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function orbitalTerraformAnyWorld(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function generalizedResearch(player: PlayerState): boolean {
  return lrtsOf(player).includes("GeneralizedResearch");
}

export function noPenetratingSensors(player: PlayerState): boolean {
  return lrtsOf(player).includes("NoPenetratingSensors");
}

export function builtInShipCloak(player: PlayerState, wmCloakPercent: number): number {
  return prtOf(player) === "WM" ? wmCloakPercent : 0;
}

export function cargoReducesCloak(player: PlayerState): boolean {
  return prtOf(player) !== "WM";
}

export function seesThroughCargo(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function joatBuiltInPen(player: PlayerState): boolean {
  return prtOf(player) === "JoAT";
}

export function joatGateScan(player: PlayerState): boolean {
  return prtOf(player) === "JoAT";
}

export function packetPenScan(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function starbaseBuiltInCloak(player: PlayerState): boolean {
  return lrtsOf(player).includes("AdvancedStarbases");
}

export function raceNumber(player: PlayerState, key: string, fallback: number): number {
  const value = player.race[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
