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

export function generalizedResearch(player: PlayerState): boolean {
  return lrtsOf(player).includes("GeneralizedResearch");
}

export function raceNumber(player: PlayerState, key: string, fallback: number): number {
  const value = player.race[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
