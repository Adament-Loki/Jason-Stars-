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

export function hasLrt(player: PlayerState, id: string): boolean {
  return lrtsOf(player).includes(id);
}

export function heMiniColony(player: PlayerState): boolean {
  return prtOf(player) === "HE";
}

export function heGrowth(player: PlayerState): boolean {
  return prtOf(player) === "HE";
}

/** No native planetary-resistance mechanic exists in this engine. */
export function heResistanceCost(player: PlayerState): boolean {
  return prtOf(player) === "HE";
}

export function remoteMinesOwnWorlds(player: PlayerState): boolean {
  return livesOnStarbases(player);
}

export function joatPopulation(player: PlayerState): boolean {
  return prtOf(player) === "JoAT";
}

export function secondPlanet(player: PlayerState): boolean {
  return prtOf(player) === "JoAT" || prtOf(player) === "WM";
}

export function joatStartingGates(player: PlayerState): boolean {
  return prtOf(player) === "JoAT";
}

export function joatLowerGateDeath(player: PlayerState): boolean {
  return prtOf(player) === "JoAT";
}

export function joatRemoteDetonate(player: PlayerState): boolean {
  return prtOf(player) === "JoAT" || canDetonateMines(player);
}

export function ilHardToAttack(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function ilShipsHealFaster(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function ilRepairFactor(player: PlayerState, economy: GameEconomy): number {
  return ilShipsHealFaster(player) ? economy.ilRepairFactor : 1;
}

export function ilSpeedTrapMines(player: PlayerState): boolean {
  return canLayMineKind(player, "speedTrap");
}

export function ilHybridArmour(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function ilReproduces(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function ilTransportResources(player: PlayerState): boolean {
  return prtOf(player) === "IL";
}

export function wmColonistsAttack(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function wmCombatMovement(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function wmWeaponResources(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function basicDefensesOnly(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function wmStartingAccelerator(player: PlayerState): boolean {
  return prtOf(player) === "WM";
}

export function improvedFuelEfficiency(player: PlayerState): boolean {
  return hasLrt(player, "ImprovedFuelEfficiency");
}

export function noRamScoopEngines(player: PlayerState): boolean {
  return hasLrt(player, "NoRamScoopEngines");
}

export function advancedTerraforming(player: PlayerState): boolean {
  return hasLrt(player, "AdvancedTerraforming");
}

export function cheapEngines(player: PlayerState): boolean {
  return hasLrt(player, "CheapEngines");
}

export function advancedRemoteMining(player: PlayerState): boolean {
  return hasLrt(player, "AdvancedRemoteMining");
}

export function onlyBasicRemoteMining(player: PlayerState): boolean {
  return hasLrt(player, "OnlyBasicRemoteMining");
}

export function advancedStarbases(player: PlayerState): boolean {
  return hasLrt(player, "AdvancedStarbases");
}

export function ultimateRecycling(player: PlayerState): boolean {
  return hasLrt(player, "UltimateRecycling");
}

export function bleedingEdgeTechnology(player: PlayerState): boolean {
  return hasLrt(player, "BleedingEdgeTechnology");
}

export function researchSlowTech(player: PlayerState, gameSlowTech: boolean): boolean {
  return gameSlowTech || bleedingEdgeTechnology(player);
}

export function regeneratingShields(player: PlayerState): boolean {
  return hasLrt(player, "RegeneratingShields");
}

export function noConventionalBombs(player: PlayerState): boolean {
  return hasLrt(player, "NoConventionalBombs");
}

export function noCapitalShipMissiles(player: PlayerState): boolean {
  return hasLrt(player, "NoCapitalShipMissiles");
}

export function advancedCapitalShips(player: PlayerState): boolean {
  return hasLrt(player, "AdvancedCapitalShips");
}

export type RaceRuleCoverage = {
  id: string;
  hook: string;
  effect: "active" | "none";
  note: string;
};

/** One row per PRT package item and per LRT. The checklist test generates the same ids from race data. */
export const RACE_RULE_COVERAGE: readonly RaceRuleCoverage[] = [
  { id: "HE:Mini colony ship with a Warp 6 engine and no fuel", hook: "heMiniColony", effect: "active", note: "Create fits the mini colony ship with Settler's Delight and drops the ordinary colony ship." },
  { id: "HE:Grows at 2× the chosen rate, max population 3/5 of a planet (net of the cap), plus wider habitat tolerance", hook: "heGrowth", effect: "active", note: "Growth uses the HE population modifiers and the wider habitat from race scoring." },
  { id: "HE:Lower planetary resistance cost", hook: "heResistanceCost", effect: "none", note: "This engine has no planetary-resistance cost, so the package item has no turn effect." },
  { id: "AR:Lives on starbases (population capacity follows starbase size); resources come from population; no factories, mines or planetary defenses; remote-mines its own worlds; can build the AR-only station hulls", hook: "livesOnStarbases", effect: "active", note: "AR lives on starbases, skips installations, and remote-mines its own worlds." },
  { id: "JoAT:Scout, Destroyer and Frigate have built-in penetrating scanners that improve with Electronics", hook: "joatBuiltInPen", effect: "active", note: "Those hulls gain penetrating range from Electronics." },
  { id: "JoAT:Planetary population is 20% greater", hook: "joatPopulation", effect: "active", note: "JoAT maximum population is 6/5." },
  { id: "JoAT:Starts with a second planet", hook: "secondPlanet", effect: "active", note: "Create settles a second planet for JoAT and WM." },
  { id: "JoAT:Both planets have stargates", hook: "joatStartingGates", effect: "active", note: "Create fits a stargate on each JoAT starting starbase." },
  { id: "JoAT:Can scan planets whose stargates are in range of yours", hook: "joatGateScan", effect: "active", note: "Scan reports a planet whose stargate is in range." },
  { id: "JoAT:Lower death chance in stargate safety range", hook: "joatLowerGateDeath", effect: "active", note: "JoAT ships take stargate damage and do not vanish." },
  { id: "JoAT:Remote-detonates mines", hook: "joatRemoteDetonate", effect: "active", note: "JoAT starts with Advanced Minefields, which allows detonation." },
  { id: "JoAT:Can stargate resources and cargo", hook: "canGateCargo", effect: "active", note: "JoAT keeps cargo through a stargate jump." },
  { id: "IL:Colonists are hard to attack", hook: "ilHardToAttack", effect: "active", note: "Bomb kills are halved and invasion defense is doubled." },
  { id: "IL:Ships heal faster", hook: "ilShipsHealFaster", effect: "active", note: "Repair rate is multiplied by ilRepairFactor." },
  { id: "IL:Can lay speed-trap mines", hook: "ilSpeedTrapMines", effect: "active", note: "IL may lay speed-trap fields." },
  { id: "IL:Can build hybrid shield armours", hook: "ilHybridArmour", effect: "active", note: "IL designs may fit hybrid shield armour parts gated to that PRT." },
  { id: "IL:Planetary defenses cost 40% less", hook: "defenseCostFactor", effect: "active", note: "Defense builds use ilDefenseCostFactor." },
  { id: "IL:Weapons research costs 25% more", hook: "weaponsResearchFactor", effect: "active", note: "Weapons research uses ilWeaponsCostFactor." },
  { id: "IL:Colonists reproduce on ships and during transport", hook: "ilReproduces", effect: "active", note: "Colonists aboard IL fleets grow after radiating-engine dieoff." },
  { id: "IL:Terraforming costs 50% less (on top of the baked Advanced Terraforming range)", hook: "terraformCostFactor", effect: "active", note: "IL terraform cost is multiplied by the IL factor on top of Advanced Terraforming." },
  { id: "IL:Owned planets have a 5% chance per turn of permanently improving one environment variable by 1%", hook: "ilEnvironmentRoll", effect: "active", note: "The random-events step rolls the IL environment improvement." },
  { id: "IL:Population of 100% planets with a Starbase or higher is 10% greater", hook: "starbaseGrowthBonus", effect: "active", note: "Growth adds ilStarbaseGrowthBonus on a 100% planet with a starbase." },
  { id: "IL:Colonists in transport produce 30% of a planet's output; all transports together capped at 15% of empire resources", hook: "ilTransportResources", effect: "active", note: "Transport colonists add resources, capped against empire production." },
  { id: "IL:Special components can terraform from orbit, on allied and enemy planets", hook: "orbitalTerraformAnyWorld", effect: "active", note: "IL orbital terraform works on allied and enemy worlds." },
  { id: "WM:Starts with a second planet", hook: "secondPlanet", effect: "active", note: "Create settles a second planet for JoAT and WM." },
  { id: "WM:Colonists attack better", hook: "wmColonistsAttack", effect: "active", note: "Invasion attack uses wmInvasionAttackBonus." },
  { id: "WM:Ships move faster in combat", hook: "wmCombatMovement", effect: "active", note: "Battle movement adds the War Monger bonus." },
  { id: "WM:Weapons cost 25% fewer resources", hook: "wmWeaponResources", effect: "active", note: "Battle design cost multiplies weapon resources by 0.75." },
  { id: "WM:Only basic planetary defenses", hook: "basicDefensesOnly", effect: "active", note: "Planet state stores one defense count, and every race builds that same basic count." },
  { id: "WM:All ships have 70% cloaking built in, and cargo does not decrease cloaking", hook: "builtInShipCloak", effect: "active", note: "WM ships keep the built-in cloak, and cargo does not reduce it." },
  { id: "WM:Scanners that see through enemy cargo and mineral packets", hook: "seesThroughCargo", effect: "active", note: "WM scanners reveal foreign cargo and packets." },
  { id: "WM:Safely travels 1 warp faster through minefields", hook: "mineSafeWarpBonus", effect: "active", note: "WM safe mine warp is one higher." },
  { id: "WM:Only basic minefields: cannot take Advanced Minefields", hook: "advancedMinefields", effect: "active", note: "WM cannot lay advanced fields even if the LRT is present." },
  { id: "WM:Warp 5 accelerator on both planets", hook: "wmStartingAccelerator", effect: "active", note: "Create fits the Warp 5 mass driver on WM starting starbases." },
  { id: "WM:Flung packets have penetrating sensors", hook: "packetPenScan", effect: "active", note: "WM packets scan with penetrating sensors." },
  { id: "ImprovedFuelEfficiency", hook: "improvedFuelEfficiency", effect: "active", note: "Fuel cost is multiplied by 0.85, and design range uses the same efficiency." },
  { id: "NoRamScoopEngines", hook: "noRamScoopEngines", effect: "active", note: "Ram-scoop engines stay gated by the trait map, and Interspace-10 unlocks." },
  { id: "AdvancedTerraforming", hook: "advancedTerraforming", effect: "active", note: "Terraform cost and range use the Advanced Terraforming factors." },
  { id: "CheapEngines", hook: "cheapEngines", effect: "active", note: "Engines cost half as many resources, and warp above 6 can fail." },
  { id: "AdvancedRemoteMining", hook: "advancedRemoteMining", effect: "active", note: "Better remote miners stay gated by the trait map." },
  { id: "OnlyBasicRemoteMining", hook: "onlyBasicRemoteMining", effect: "active", note: "Maximum population is 11/10, and only the basic remote miner is available." },
  { id: "AdvancedStarbases", hook: "advancedStarbases", effect: "active", note: "Starbases cost 20% less and have built-in cloak." },
  { id: "NoPenetratingSensors", hook: "noPenetratingSensors", effect: "active", note: "Penetrating range is 0 and normal range doubles." },
  { id: "GeneralizedResearch", hook: "generalizedResearch", effect: "active", note: "Research spends 50% on the primary field and 10% on each other field." },
  { id: "UltimateRecycling", hook: "ultimateRecycling", effect: "active", note: "Scrap returns more minerals and can return resources." },
  { id: "BleedingEdgeTechnology", hook: "bleedingEdgeTechnology", effect: "active", note: "New levels cost twice as much, and miniaturisation is cheaper." },
  { id: "MineralAlchemy", hook: "canAlchemy", effect: "active", note: "Alchemy converts resources into minerals." },
  { id: "RegeneratingShields", hook: "regeneratingShields", effect: "active", note: "Battle shields rise and armour falls; design specs use the same factors." },
  { id: "AdvancedMinefields", hook: "advancedMinefields", effect: "active", note: "Minelayers lay more, advanced fields unlock, and standard fields can detonate." },
  { id: "NoConventionalBombs", hook: "noConventionalBombs", effect: "active", note: "Normal bombs are skipped; smart and retro bombs still drop." },
  { id: "NoCapitalShipMissiles", hook: "noCapitalShipMissiles", effect: "active", note: "Capital missiles stay gated, and beams do more damage." },
  { id: "AdvancedCapitalShips", hook: "advancedCapitalShips", effect: "active", note: "Capital hulls gain armour, and design specs use the same factor." },
];
