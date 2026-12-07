# Invented parts and hulls (scale42)

Everything here is `origin: "invented"`, `verified: false`, placeholder stats/costs, written to fill gaps so every field
has unlocks through levels 30-42. Rebalance in the editor. `techByPRT` rows show per-PRT requirement overrides.

## Engine rework (designed earlier, Phase 5a) (5)

| Name | Kind / category | Required tech | techByPRT | Notes |
|---|---|---|---|---|
| Cinder Drive (`cinder-drive`) | component / Engine |  |  | Basic starter engine. Acceptable to warp 4; above that it burns fuel very fast and risks breakdown past warp 6. |
| Pathfinder Drive (`pathfinder-drive`) | component / Engine | Propulsion 4 |  | Cheap long-range engine for small and medium hulls only. Efficient to warp 6, so scouts and colony ships can still explore. |
| Vector Thruster (`vector-thruster`) | component / Engine | Energy 4, Propulsion 7 |  | Maneuvering engine for capital hulls: +1 battle speed and no initiative bonus. Does not move the ship between stars. |
| Ion Vector Drive (`ion-vector-drive`) | component / Engine | Energy 21, Propulsion 16 |  | Maneuvering engine for capital hulls: +2 battle speed and +1 initiative. |
| Plasma Vector Drive (`plasma-vector-drive`) | component / Engine | Energy 27, Propulsion 25 |  | Maneuvering engine for capital hulls: +3 battle speed and +2 initiative. |

## Late-game additions (43)

| Name | Kind / category | Required tech | techByPRT | Notes |
|---|---|---|---|---|
| Symbiotic Armor (`symbiotic-armor`) | component / Armor | Construction 20, Biotechnology 33 |  | Living armor that slowly knits itself back together between battles. |
| Adamantine Plate (`adamantine-plate`) | component / Armor | Construction 37 |  | Dense late-game armor plate: heavy but cheap per point of armor. |
| Dark Matter Lattice (`dark-matter-lattice`) | component / Armor | Energy 30, Construction 41, Miniaturization 30 |  | Miniaturized dark-matter armor lattice. Far lighter than plate for its strength. |
| Nova Cutter (`nova-cutter`) | component / BeamWeapon | Weapons 36 | WM: Weapons 31 | Focused-plasma beam: short range, high initiative. War-minded races reach it sooner. |
| Quasar Lance (`quasar-lance`) | component / BeamWeapon | Energy 33, Weapons 39 |  | Long-range lance beam fed by a collapsing quasar core. |
| Void Lance (`void-lance`) | component / BeamWeapon | Energy 41, Weapons 42 |  | Apex beam weapon: the largest damage and range of any beam. |
| Plague Bomb (`plague-bomb`) | component / Bomb | Weapons 33, Biotechnology 36 |  | Engineered pathogen bomb: deadly to colonists, harmless to buildings. |
| Void Bomb (`void-bomb`) | component / Bomb | Weapons 37 |  | Smart bomb that collapses a pocket of vacuum over the target. Ignores planetary defenses. |
| Phantom Suite (`phantom-suite`) | component / Electrical | Energy 36, Electronics 27, Miniaturization 33 |  | Ultra-Stealth Cloak, Jammer 30 and Tachyon Detector in one Electrical slot. |
| Quantum Jammer 70 (`quantum-jammer-70`) | component / Electrical | Electronics 36 |  | Deflects 70% of incoming torpedoes. |
| Resonance Capacitor (`resonance-capacitor`) | component / Electrical | Energy 36, Weapons 20 |  | Raises the damage of all beams on the ship by 30%. |
| Command Nexus (`command-nexus`) | component / Electrical | Energy 37, Electronics 37, Miniaturization 38 | IL: Miniaturization 32 | Battle Nexus, Flux Capacitor and Jammer 50 in one Electrical slot. Inner-minded races miniaturize it sooner. |
| Void Cloak (`void-cloak`) | component / Electrical | Energy 28, Electronics 38 |  | Cloaks a ship against all but the best detectors: 90% (800 cloak units). |
| Battle Oracle (`battle-oracle`) | component / Electrical | Energy 29, Electronics 40 |  | Battle computer: +70% torpedo accuracy and +4 initiative. |
| Zero-Point Generator (`zero-point-generator`) | component / Electrical | Energy 40, Construction 21 |  | 400 mg fuel tank that generates 150 mg of fuel per year from vacuum energy. |
| Apex Suite (`apex-suite`) | component / Electrical | Energy 37, Electronics 37, Miniaturization 42 |  | The ultimate miniaturization: Battle Nexus, Ultra-Stealth Cloak, Jammer 50 and Flux Capacitor in one Electrical slot. |
| Starlance Drive (`starlance-drive`) | component / Engine | Propulsion 32 | HE: Propulsion 27 | Efficient mid-late travel engine. Hyper Expansion races reach it sooner. |
| Gravimetric Vector Drive (`gravimetric-vector-drive`) | component / Engine | Energy 32, Propulsion 35 |  | Top maneuvering engine for capital hulls: +4 battle speed and +3 initiative. |
| Phase Drive (`phase-drive`) | component / Engine | Energy 26, Propulsion 37 |  | Phase-shifting travel engine: free to warp 5 and safe at warp 10. |
| Void Scoop (`void-scoop`) | component / Engine | Energy 31, Propulsion 40 |  | Late ram scoop that harvests fuel from the void itself above warp 9. Capital ships, cargo ships, and the Super-Fuel Xport only. |
| Rift Drive (`rift-drive`) | component / Engine | Energy 33, Propulsion 42 |  | Folds space ahead of the ship. Free to warp 7, the best travel engine. |
| Slipstream Thruster (`slipstream-thruster`) | component / Mechanical | Propulsion 30, Construction 20 |  | Mechanical thruster pod: adds +1 warp to the ship it is mounted on (like Overthruster, but safe on large hulls). |
| Titan Cargo Pod (`titan-cargo-pod`) | component / Mechanical | Construction 34 |  | Huge cargo pod for freighters and hulls with spare General slots. |
| Regenerative Pod (`regenerative-pod`) | component / Mechanical | Construction 25, Biotechnology 42 |  | Repairs a fleet's armor each year while it sits in orbit of a friendly planet. |
| Hive Miner (`hive-miner`) | component / MineRobot | Construction 26, Biotechnology 38 |  | Self-replicating mining drones: mines 45 kT of each mineral per year. |
| Interdictor Array (`interdictor-array`) | component / Orbital | Energy 30, Planetary/Orbital 33 |  | Orbital array that jams stargate arrival in a large radius. Enemy gates cannot deliver ships near this star. |
| Ultra Driver 14 (`ultra-driver-14`) | component / Orbital | Energy 33, Planetary/Orbital 42 |  | Mass driver: flings mineral packets at warp 14. |
| Aegis Dome (`aegis-dome`) | component / PlanetaryDefense | Energy 31, Planetary/Orbital 34 |  | Planetary defense: each unit adds 4.6 coverage against attackers. |
| Planetary Lance (`planetary-lance`) | component / PlanetaryDefense | Energy 34, Weapons 30, Planetary/Orbital 40 | JoAT: Planetary/Orbital 36 | Planetary defense: each unit adds 5.6 coverage against attackers. |
| Snooper 800X (`snooper-800x`) | component / PlanetaryScanner | Electronics 30, Planetary/Orbital 36 |  | Planetary scanner: 800 ly range, 400 ly penetrating. |
| Oracle Eye 1000X (`oracle-eye-1000x`) | component / PlanetaryScanner | Electronics 38, Planetary/Orbital 42 |  | Planetary scanner: 1000 ly range, 500 ly penetrating. |
| Oracle Scanner (`oracle-scanner`) | component / Scanner | Electronics 34 |  | Deep-space scanner with excellent penetration. |
| Omniscient Array (`omniscient-array`) | component / Scanner | Energy 32, Electronics 41 |  | Sees nearly everything within reach. The best ship scanner. |
| Longshot Array (`longshot-array`) | component / Scanner | Energy 35, Propulsion 17, Construction 19, Electronics 42, Miniaturization 39 |  | Peerless Scanner, Super Fuel Tank and Stealth Cloak in one Scanner slot. |
| Aegis Lattice (`aegis-lattice`) | component / Shield | Energy 34 |  | Woven energy lattice shield for ships that expect to be shot at for a long time. |
| Aegis Bastion (`aegis-bastion`) | component / Shield | Energy 37, Construction 16, Miniaturization 35 |  | Gorilla Delegator shield fused with Neutronium armor in one Shield slot. |
| Singularity Shield (`singularity-shield`) | component / Shield | Energy 39, Electronics 18 |  | Bends incoming fire around a micro-singularity. The best shield in the game. |
| Warden (`warden`) | hull / ShipHull | Construction 31 |  | Heavy cruiser-class warship: more armor and slots than a Cruiser, without a capital hull's upkeep. |
| Colossus Freighter (`colossus-freighter`) | hull / ShipHull | Construction 36 |  | The largest freighter: 6000 kT of cargo for a fleet of one. |
| Leviathan (`leviathan`) | hull / ShipHull | Construction 40, Miniaturization 24 |  | Colossal capital warship. Four travel engines and one maneuvering engine slot. |
| Citadel Station (`citadel-station`) | hull / StarbaseHull | Construction 39, Planetary/Orbital 38 | AR: Planetary/Orbital 30 | Fortress starbase. Alternate Reality races reach it sooner. |
| Total Terraform +/-40 (`total-terraform-40`) | component / Terraforming | Biotechnology 40, Planetary/Orbital 36 |  | Terraforms all three environment variables by up to 40 steps each. |
| Singularity Torpedo (`singularity-torpedo`) | component / Torpedo | Weapons 40, Propulsion 24, Electronics 22 |  | Long-range torpedo with a micro-singularity warhead. |

