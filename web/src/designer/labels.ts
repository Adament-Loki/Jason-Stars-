const LABELS: Record<string, string> = {
  Engine: "Engine",
  ManeuverEngine: "Maneuver\nEngine",
  Scanner: "Scanner",
  Shield: "Shield",
  Armor: "Armor",
  Weapon: "Weapon",
  Bomb: "Bomb",
  Mining: "Mining",
  MineLayer: "Mine\nLayer",
  Electrical: "Electrical",
  Mechanical: "Mechanical",
  ElectricalMechanical: "Elec\nor\nMech",
  ShieldArmor: "Shield\nor\nArmor",
  ShieldElectricalMechanical: "Shield\nElec\nMech",
  ScannerElectricalMechanical: "Scanner\nElec\nMech",
  ScannerArmorElectricalMechanical: "Scanner\nArmor\nElec",
  MineLayerElectricalMechanical: "Mine\nElec\nMech",
  WeaponShield: "Weapon\nor\nShield",
  General: "General\nPurpose",
  OrbitalElectrical: "Orbital\nor\nElectrical",
};

export function slotLabel(type: string): string {
  return LABELS[type] ?? type;
}

export function slotCode(type: string): string {
  if (type === "ManeuverEngine") return "Mnv";
  if (type === "Electrical") return "Ele";
  if (type === "Mechanical") return "Mec";
  if (type === "OrbitalElectrical") return "Orb";
  return type.slice(0, 3);
}
