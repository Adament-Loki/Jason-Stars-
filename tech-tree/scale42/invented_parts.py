#!/usr/bin/env python3
"""Invented late-game parts and hulls for scale42 (placeholders for Jason to rebalance in the editor).

Every item is origin="invented", verified=false, acquisition="research". Levels are given directly on
the 42-level scale (they are NOT rescaled) and still go through the <=3-per-level de-clustering.
techByPRT demonstrates the per-PRT requirement override (only the overridden fields are listed).
"""
from __future__ import annotations
import copy, math

FIELDS = ["energy", "weapons", "propulsion", "construction", "electronics", "biotechnology",
          "miniaturization", "planetary"]
COST_KEYS = ["resources", "ironium", "boranium", "germanium"]


def _tech(d):
    t = {f: 0 for f in FIELDS}
    t.update(d)
    return t


def _base(id_, name, desc, category, slot, tech, cost, mass, stats, **extra):
    d = {"id": id_, "name": name, "description": desc, "category": category, "slotType": slot,
         "image": f"images/components/{id_}.png", "techLevel": _tech(tech),
         "requiresPRT": [], "bannedPRT": [], "requiresLRT": [], "bannedLRT": [],
         "cost": dict(zip(COST_KEYS, cost)), "mass": mass, "stats": stats,
         "acquisition": "research", "mtOnly": False, "origin": "invented", "verified": False,
         "unverifiedFields": ["invented part: all stats, costs and levels are balance placeholders"],
         "sources": ["scale42-invented"], "notes": []}
    d.update(extra)
    return d


def _clone(src, id_, name, desc, tech, stats=None, cost=None, **extra):
    d = copy.deepcopy(src)
    for k in ("legacy", "needsReview", "techSource", "constituents", "combination"):
        d.pop(k, None)
    d.update({"id": id_, "name": name, "description": desc, "image": f"images/components/{id_}.png",
              "techLevel": _tech(tech), "acquisition": "research", "mtOnly": False, "origin": "invented",
              "verified": False, "requiresPRT": [], "bannedPRT": [],
              "unverifiedFields": ["invented part: all stats, costs and levels are balance placeholders"],
              "sources": ["scale42-invented"], "notes": []})
    if stats:
        d["stats"].update(stats)
    if cost:
        d["cost"] = dict(zip(COST_KEYS, cost))
    d.update(extra)
    return d


def _combo(comps, id_, name, desc, category, slot, cons, tech, **extra):
    stats, mass = {}, 0
    cost = dict.fromkeys(COST_KEYS, 0)
    jam = 1.0
    for x in cons:
        c = comps[x]
        mass += c["mass"]
        for k in COST_KEYS:
            cost[k] += c["cost"][k]
        for k, v in c["stats"].items():
            if k == "torpedoJamming":
                jam *= (1 - v)
            elif k == "cloakPercent":
                stats[k] = max(stats.get(k, 0), v)
            elif isinstance(v, bool):
                stats[k] = stats.get(k, False) or v
            elif isinstance(v, (int, float)):
                stats[k] = round(stats.get(k, 0) + v, 4)
    if jam < 1.0:
        stats["torpedoJamming"] = round(min(0.95, 1 - jam), 4)
    if "cloakPercent" in stats:
        stats["cloakPercent"] = min(90, stats["cloakPercent"])
    cost = {k: int(math.ceil(v * 1.25)) for k, v in cost.items()}
    d = _base(id_, name, desc, category, slot, tech, [0, 0, 0, 0], mass, stats, constituents=list(cons),
              combination={"costPremium": 1.25, "cloakCap": 0.9, "jammerCap": 0.95}, **extra)
    d["cost"] = cost
    d["unverifiedFields"] = ["invented combined part: stats summed from constituents, cost 1.25x"]
    return d


def build(comps: dict):
    """comps: dict of already-built existing components (used for clones and combined parts)."""
    out = []
    A = out.append
    # ---- Shields / Armor -------------------------------------------------------------
    A(_base("aegis-lattice", "Aegis Lattice", "Woven energy lattice shield for ships that expect to be shot at for a long time.",
            "Shield", "Shield", {"energy": 33}, [60, 10, 0, 40], 6, {"shield": 700}))
    A(_base("singularity-shield", "Singularity Shield", "Bends incoming fire around a micro-singularity. The best shield in the game.",
            "Shield", "Shield", {"energy": 39, "electronics": 18}, [90, 12, 2, 60], 8, {"shield": 1000}))
    A(_base("adamantine-plate", "Adamantine Plate", "Dense late-game armor plate: heavy but cheap per point of armor.",
            "Armor", "Armor", {"construction": 37}, [55, 30, 0, 10], 80, {"armor": 2200}))
    A(_base("dark-matter-lattice", "Dark Matter Lattice", "Miniaturized dark-matter armor lattice. Far lighter than plate for its strength.",
            "Armor", "Armor", {"construction": 41, "miniaturization": 30, "energy": 28}, [120, 20, 5, 30], 45, {"armor": 3000}))
    A(_base("symbiotic-armor", "Symbiotic Armor", "Living armor that slowly knits itself back together between battles.",
            "Armor", "Armor", {"biotechnology": 33, "construction": 20}, [70, 0, 0, 40], 12, {"armor": 1100, "regenPerYear": 0.05}))
    # ---- Beams / torpedoes / bombs ------------------------------------------------------
    A(_base("nova-cutter", "Nova Cutter", "Focused-plasma beam: short range, high initiative. War-minded races reach it sooner.",
            "BeamWeapon", "Beam", {"weapons": 36}, [40, 4, 22, 12], 28, {"power": 620, "range": 2, "initiative": 10},
            techByPRT={"WM": {"weapons": 31}}))
    A(_base("quasar-lance", "Quasar Lance", "Long-range lance beam fed by a collapsing quasar core.",
            "BeamWeapon", "Beam", {"weapons": 39, "energy": 30}, [55, 5, 28, 16], 32, {"power": 820, "range": 3, "initiative": 8}))
    A(_base("void-lance", "Void Lance", "Apex beam weapon: the largest damage and range of any beam.",
            "BeamWeapon", "Beam", {"weapons": 42, "energy": 41}, [75, 6, 34, 22], 40, {"power": 1100, "range": 3, "initiative": 9}))
    A(_base("singularity-torpedo", "Singularity Torpedo", "Long-range torpedo with a micro-singularity warhead.",
            "Torpedo", "Torpedo", {"weapons": 40, "propulsion": 24, "electronics": 22}, [32, 50, 22, 16], 30,
            {"power": 700, "range": 6, "initiative": 5, "accuracy": 90}))
    A(_base("void-bomb", "Void Bomb", "Smart bomb that collapses a pocket of vacuum over the target. Ignores planetary defenses.",
            "Bomb", "Bomb", {"weapons": 37}, [40, 1, 40, 0], 60, {"killRate": 6.5, "structureDestroyRate": 0, "smart": True}))
    A(_base("plague-bomb", "Plague Bomb", "Engineered pathogen bomb: deadly to colonists, harmless to buildings.",
            "Bomb", "Bomb", {"biotechnology": 36, "weapons": 33}, [45, 1, 38, 10], 62,
            {"killRate": 9, "structureDestroyRate": 0, "smart": True}))
    # ---- Engines ----------------------------------------------------------------------------
    A(_base("starlance-drive", "Starlance Drive", "Efficient mid-late travel engine. Hyper Expansion races reach it sooner.",
            "Engine", "Engine", {"propulsion": 32}, [55, 18, 12, 10], 22,
            {"idealSpeed": 9, "freeSpeed": 4, "maxSafeSpeed": 10, "fuelUsage": [0, 0, 0, 0, 0, 25, 45, 65, 80, 100, 140], "ramScoop": False},
            engineRole="travel", techByPRT={"HE": {"propulsion": 27}}))
    A(_base("phase-drive", "Phase Drive", "Phase-shifting travel engine: free to warp 5 and safe at warp 10.",
            "Engine", "Engine", {"propulsion": 37, "energy": 20}, [70, 15, 20, 12], 24,
            {"idealSpeed": 10, "freeSpeed": 5, "maxSafeSpeed": 10, "fuelUsage": [0, 0, 0, 0, 0, 0, 20, 40, 55, 70, 85], "ramScoop": False},
            engineRole="travel"))
    A(_base("void-scoop", "Void Scoop", "Late ram scoop that harvests fuel from the void itself above warp 9. Capital ships, cargo ships, and the Super-Fuel Xport only.",
            "Engine", "Engine", {"propulsion": 40, "energy": 28}, [70, 12, 18, 14], 18,
            {"idealSpeed": 10, "freeSpeed": 9, "maxSafeSpeed": 10, "fuelUsage": [0] * 10 + [20], "ramScoop": True},
            engineRole="travel",
            allowedHulls=["battleship", "colossus-freighter", "dreadnought", "large-freighter", "leviathan",
                          "medium-freighter", "nubian", "small-freighter", "super-freighter", "super-fuel-xport"],
            requiresLRT=["IFE"], bannedLRT=["NRSE"]))
    A(_base("rift-drive", "Rift Drive", "Folds space ahead of the ship. Free to warp 7, the best travel engine.",
            "Engine", "Engine", {"propulsion": 42, "energy": 32}, [95, 20, 25, 16], 28,
            {"idealSpeed": 10, "freeSpeed": 7, "maxSafeSpeed": 10, "fuelUsage": [0] * 8 + [25, 40, 55], "ramScoop": False},
            engineRole="travel"))
    A(_base("gravimetric-vector-drive", "Gravimetric Vector Drive", "Top maneuvering engine for capital hulls: +4 battle speed and +3 initiative.",
            "Engine", "ManeuverEngine", {"propulsion": 35, "energy": 30}, [60, 24, 6, 14], 28,
            {"battleSpeedBonus": 4, "initiativeBonus": 3}, engineRole="maneuver"))
    # ---- Mechanical / Electrical / Scanners -----------------------------------------------------
    A(_base("titan-cargo-pod", "Titan Cargo Pod", "Huge cargo pod for freighters and hulls with spare General slots.",
            "Mechanical", "Mechanical", {"construction": 34}, [30, 18, 0, 6], 12, {"cargoBonus": 400}))
    A(_base("slipstream-thruster", "Slipstream Thruster", "Mechanical thruster pod: adds +1 warp to the ship it is mounted on (like Overthruster, but safe on large hulls).",
            "Mechanical", "Mechanical", {"propulsion": 30, "construction": 20}, [40, 12, 8, 10], 6, {"movementBonus": 1}))
    A(_base("regenerative-pod", "Regenerative Pod", "Repairs a fleet's armor each year while it sits in orbit of a friendly planet.",
            "Mechanical", "Mechanical", {"biotechnology": 42, "construction": 25}, [45, 0, 0, 25], 10, {"shipRepair": 0.1}))
    A(_base("oracle-scanner", "Oracle Scanner", "Deep-space scanner with excellent penetration.",
            "Scanner", "Scanner", {"electronics": 34}, [60, 0, 8, 20], 14, {"scanRange": 650, "scanRangePen": 325}, bannedLRT=["NAS"]))
    A(_base("omniscient-array", "Omniscient Array", "Sees nearly everything within reach. The best ship scanner.",
            "Scanner", "Scanner", {"electronics": 41, "energy": 30}, [90, 0, 10, 30], 18, {"scanRange": 800, "scanRangePen": 400}, bannedLRT=["NAS"]))
    A(_base("void-cloak", "Void Cloak", "Cloaks a ship against all but the best detectors: 90% (800 cloak units).",
            "Electrical", "Electrical", {"electronics": 38, "energy": 24}, [100, 0, 0, 40], 4, {"cloakUnits": 800, "cloakPercent": 90}))
    A(_base("quantum-jammer-70", "Quantum Jammer 70", "Deflects 70% of incoming torpedoes.",
            "Electrical", "Electrical", {"electronics": 36}, [40, 0, 0, 18], 1, {"torpedoJamming": 0.7}))
    A(_base("battle-oracle", "Battle Oracle", "Battle computer: +70% torpedo accuracy and +4 initiative.",
            "Electrical", "Electrical", {"electronics": 40, "energy": 26}, [80, 0, 0, 24], 1, {"torpedoBonus": 0.7, "initiativeBonus": 4}))
    A(_base("resonance-capacitor", "Resonance Capacitor", "Raises the damage of all beams on the ship by 30%.",
            "Electrical", "Electrical", {"energy": 36, "weapons": 20}, [28, 0, 0, 8], 1, {"beamBonus": 0.3}))
    A(_base("zero-point-generator", "Zero-Point Generator", "400 mg fuel tank that generates 150 mg of fuel per year from vacuum energy.",
            "Electrical", "Electrical", {"energy": 40, "construction": 20}, [60, 10, 0, 24], 8, {"fuelBonus": 400, "fuelGeneration": 150}))
    # ---- Remote mining / terraforming ---------------------------------------------------------------
    A(_clone(comps["robo-super-miner"], "hive-miner", "Hive Miner", "Self-replicating mining drones: mines 45 kT of each mineral per year.",
             {"biotechnology": 38, "construction": 26}, stats={"miningRate": 45}, cost=[120, 30, 0, 10]))
    A(_clone(comps["total-terraform-30"], "total-terraform-40", "Total Terraform +/-40",
             "Terraforms all three environment variables by up to 40 steps each.",
             {"biotechnology": 40, "planetary": 36}, stats={"ability": 40}, cost=[100, 0, 0, 0]))
    # ---- Planetary / Orbital ----------------------------------------------------------------------------
    A(_clone(comps["ultra-driver-13"], "ultra-driver-14", "Ultra Driver 14", "Mass driver: flings mineral packets at warp 14.",
             {"planetary": 42, "energy": 30}, stats={"packetSpeed": 14}, cost=[800, 28, 24, 24]))
    A(_base("interdictor-array", "Interdictor Array", "Orbital array that jams stargate arrival in a large radius. Enemy gates cannot deliver ships near this star.",
            "Orbital", "Orbital", {"planetary": 33, "energy": 28}, [150, 20, 20, 60], 0, {"interdictRange": 200}))
    A(_clone(comps["neutron-shield"], "aegis-dome", "Aegis Dome", "Planetary defense: each unit adds 4.6 coverage against attackers.",
             {"planetary": 34, "energy": 30}, stats={"defenseCoverage": 4.6}, cost=[22, 6, 6, 8]))
    A(_clone(comps["neutron-shield"], "planetary-lance", "Planetary Lance", "Planetary defense: each unit adds 5.6 coverage against attackers.",
             {"planetary": 40, "weapons": 30, "energy": 34}, stats={"defenseCoverage": 5.6}, cost=[30, 8, 10, 8],
             techByPRT={"JoAT": {"planetary": 36}}))
    A(_clone(comps["snooper-620x"], "snooper-800x", "Snooper 800X", "Planetary scanner: 800 ly range, 400 ly penetrating.",
             {"planetary": 36, "electronics": 30}, stats={"scanRange": 800, "scanRangePen": 400}, cost=[130, 12, 12, 90]))
    A(_clone(comps["snooper-620x"], "oracle-eye-1000x", "Oracle Eye 1000X", "Planetary scanner: 1000 ly range, 500 ly penetrating.",
             {"planetary": 42, "electronics": 38}, stats={"scanRange": 1000, "scanRangePen": 500}, cost=[170, 14, 14, 120]))
    # ---- Combined parts (Miniaturization) -----------------------------------------------------------------------
    A(_combo(comps, "phantom-suite", "Phantom Suite", "Ultra-Stealth Cloak, Jammer 30 and Tachyon Detector in one Electrical slot.",
             "Electrical", "Electrical", ["ultra-stealth-cloak", "jammer-30", "tachyon-detector"], {"miniaturization": 33}))
    A(_combo(comps, "aegis-bastion", "Aegis Bastion", "Gorilla Delegator shield fused with Neutronium armor in one Shield slot.",
             "Shield", "Shield", ["gorilla-delagator", "neutronium"], {"miniaturization": 35}))
    A(_combo(comps, "command-nexus", "Command Nexus", "Battle Nexus, Flux Capacitor and Jammer 50 in one Electrical slot. Inner-minded races miniaturize it sooner.",
             "Electrical", "Electrical", ["battle-nexus", "flux-capacitor", "jammer-50"], {"miniaturization": 38},
             techByPRT={"IL": {"miniaturization": 32}}))
    A(_combo(comps, "longshot-array", "Longshot Array", "Peerless Scanner, Super Fuel Tank and Stealth Cloak in one Scanner slot.",
             "Scanner", "Scanner", ["peerless-scanner", "super-fuel-tank", "stealth-cloak"], {"miniaturization": 39}))
    A(_combo(comps, "apex-suite", "Apex Suite", "The ultimate miniaturization: Battle Nexus, Ultra-Stealth Cloak, Jammer 50 and Flux Capacitor in one Electrical slot.",
             "Electrical", "Electrical", ["battle-nexus", "ultra-stealth-cloak", "jammer-50", "flux-capacitor"], {"miniaturization": 42}))
    return out


def hulls(src_hulls: dict):
    def H(id_, name, desc, cat, htype, tech, cost, mass, stats, slots, size, rank, shipClass=None, **extra):
        d = {"id": id_, "name": name, "description": desc, "category": cat, "hullType": htype,
             "image": f"images/hulls/{id_}.png", "techLevel": _tech(tech),
             "requiresPRT": [], "bannedPRT": [], "requiresLRT": [], "bannedLRT": [],
             "cost": dict(zip(COST_KEYS, cost)), "mass": mass, "stats": stats, "slots": slots,
             "acquisition": "research", "mtOnly": False, "origin": "invented", "verified": False,
             "unverifiedFields": ["invented hull: all stats, costs and levels are balance placeholders"],
             "sources": ["scale42-invented"], "notes": []}
        if shipClass:
            d["shipClass"] = shipClass
        if size:
            d["sizeClass"], d["sizeRank"] = size, rank
        d.update(extra)
        return d
    S = lambda t, n: {"type": t, "count": n}
    out = [
        H("warden", "Warden", "Heavy cruiser-class warship: more armor and slots than a Cruiser, without a capital hull's upkeep.",
          "ShipHull", "Fighter", {"construction": 31}, [95, 55, 10, 20], 130,
          {"armor": 1500, "fuelCapacity": 1900, "cargoCapacity": 0, "initiative": 5, "battleSpeedBase": 2},
          [S("Engine", 2), S("Weapon", 4), S("Weapon", 3), S("ShieldArmor", 4), S("ShieldElectricalMechanical", 2),
           S("ScannerElectricalMechanical", 1), S("General", 2)], "cruiser", 3, "Warship"),
        H("colossus-freighter", "Colossus Freighter", "The largest freighter: 6000 kT of cargo for a fleet of one.",
          "ShipHull", "Freighter", {"construction": 36}, [180, 70, 0, 30], 260,
          {"armor": 900, "fuelCapacity": 12000, "cargoCapacity": 6000, "initiative": 0, "battleSpeedBase": 2},
          [S("Engine", 4), S("ScannerElectricalMechanical", 3), S("ShieldArmor", 6), S("Electrical", 2), S("Mechanical", 4)],
          "large", 4, "Freighter"),
        H("leviathan", "Leviathan", "Colossal capital warship. Four travel engines and one maneuvering engine slot.",
          "ShipHull", "CapitalShip", {"construction": 40, "miniaturization": 24}, [420, 200, 60, 55], 330,
          {"armor": 7500, "fuelCapacity": 6000, "cargoCapacity": 0, "initiative": 12, "battleSpeedBase": 1},
          [S("Engine", 4), S("ManeuverEngine", 1), S("ShieldArmor", 6), S("ShieldArmor", 6), S("Weapon", 8), S("Weapon", 8),
           S("Weapon", 10), S("Electrical", 4), S("Electrical", 4), S("Armor", 8), S("WeaponShield", 6), S("WeaponShield", 6),
           S("General", 3)], "capital", 5, "Warship", maneuverEngineSlot=True),
        H("citadel-station", "Citadel Station", "Fortress starbase. Alternate Reality races reach it sooner.",
          "StarbaseHull", "Starbase", {"construction": 39, "planetary": 38}, [900, 140, 100, 380], 0,
          {"armor": 3200, "fuelCapacity": 0, "initiative": 20, "dockCapacity": -1, "repairBonus": 0.2, "rangeBonus": 1,
           "maxPopulation": 4000000, "innateScanRangePenFactor": 0.5},
          [S("OrbitalElectrical", 1), S("Weapon", 28), S("Electrical", 4), S("Shield", 32), S("Shield", 32),
           S("Electrical", 4), S("Weapon", 28), S("ShieldArmor", 24), S("Electrical", 4), S("ShieldArmor", 24),
           S("OrbitalElectrical", 1), S("Weapon", 28)], None, None, techByPRT={"AR": {"planetary": 30}}),
    ]
    return out
