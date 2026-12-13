export type SlotPaint = {
  marker: string;
  fill: string;
  ink: string;
};

const MARKERS: Record<string, string> = {
  Engine: "Eng",
  ManeuverEngine: "Mnv",
  Weapon: "Wpn",
  Shield: "Shd",
  Armor: "Arm",
  Scanner: "Scn",
  Electrical: "Elc",
  Mechanical: "Mch",
  OrbitalElectrical: "Orb",
  General: "Gen",
  Bomb: "Bom",
  Mining: "Min",
  MineLayer: "Lay",
  ShieldArmor: "S/A",
  WeaponShield: "W/S",
  ElectricalMechanical: "E/M",
  ShieldElectricalMechanical: "ShEM",
  ScannerElectricalMechanical: "ScEM",
  ScannerArmorElectricalMechanical: "SAM",
  MineLayerElectricalMechanical: "LEM",
  Cargo: "Crg",
  SpaceDock: "Dok",
};

const CLASSIC: Record<string, { fill: string; ink: string }> = {
  Engine: { fill: "#D9822B", ink: "#000000" },
  ManeuverEngine: { fill: "#E0B341", ink: "#000000" },
  Weapon: { fill: "#C0392B", ink: "#ffffff" },
  Shield: { fill: "#2AA1C0", ink: "#000000" },
  Armor: { fill: "#B0B7BD", ink: "#000000" },
  Scanner: { fill: "#27AE60", ink: "#000000" },
  Electrical: { fill: "#8E44AD", ink: "#ffffff" },
  Mechanical: { fill: "#A1887F", ink: "#000000" },
  OrbitalElectrical: { fill: "#5DADE2", ink: "#000000" },
  General: { fill: "#5D6D7E", ink: "#ffffff" },
  Bomb: { fill: "#7B241C", ink: "#ffffff" },
  Mining: { fill: "#48C9B0", ink: "#000000" },
  MineLayer: { fill: "#C5D86D", ink: "#000000" },
  ShieldArmor: { fill: "#85929E", ink: "#000000" },
  WeaponShield: { fill: "#922B21", ink: "#ffffff" },
  ElectricalMechanical: { fill: "#6C3483", ink: "#ffffff" },
  ShieldElectricalMechanical: { fill: "#1A5276", ink: "#ffffff" },
  ScannerElectricalMechanical: { fill: "#0E6655", ink: "#ffffff" },
  ScannerArmorElectricalMechanical: { fill: "#1B4F72", ink: "#ffffff" },
  MineLayerElectricalMechanical: { fill: "#196F3D", ink: "#ffffff" },
  Cargo: { fill: "#F4F6F7", ink: "#000000" },
  SpaceDock: { fill: "#D5D8DC", ink: "#000000" },
};

const DARK: Record<string, { fill: string; ink: string }> = {
  Engine: { fill: "#6B3E10", ink: "#F8E7D0" },
  ManeuverEngine: { fill: "#6E5410", ink: "#F8E7C0" },
  Weapon: { fill: "#6B1C16", ink: "#F8D6D2" },
  Shield: { fill: "#0E4C5C", ink: "#D6F3FA" },
  Armor: { fill: "#3E474A", ink: "#E8EEF0" },
  Scanner: { fill: "#0E4D2A", ink: "#D5F5E3" },
  Electrical: { fill: "#4A235A", ink: "#F5EEF8" },
  Mechanical: { fill: "#4E342E", ink: "#F6E6E1" },
  OrbitalElectrical: { fill: "#1A365D", ink: "#D6EAF8" },
  General: { fill: "#2C3E50", ink: "#EBF0F4" },
  Bomb: { fill: "#4A120C", ink: "#FADBD8" },
  Mining: { fill: "#0B5345", ink: "#D1F2EB" },
  MineLayer: { fill: "#3D4A12", ink: "#F4F6D6" },
  ShieldArmor: { fill: "#34495E", ink: "#E8EEF4" },
  WeaponShield: { fill: "#5B1A14", ink: "#F5D0CB" },
  ElectricalMechanical: { fill: "#3D1A4A", ink: "#F0E0F6" },
  ShieldElectricalMechanical: { fill: "#0C2D48", ink: "#D4E6F1" },
  ScannerElectricalMechanical: { fill: "#073D32", ink: "#D0F0E8" },
  ScannerArmorElectricalMechanical: { fill: "#102A43", ink: "#D6E4F0" },
  MineLayerElectricalMechanical: { fill: "#0E3B22", ink: "#D5F5E3" },
  Cargo: { fill: "#1C2833", ink: "#F4F6F7" },
  SpaceDock: { fill: "#212F3C", ink: "#F4F6F7" },
};

export const SLOT_TYPES = Object.keys(MARKERS);

export function slotPaint(type: string, theme: "classic" | "dark"): SlotPaint {
  const table = theme === "dark" ? DARK : CLASSIC;
  const paint = table[type] ?? { fill: theme === "dark" ? "#24324B" : "#C0C0C0", ink: theme === "dark" ? "#E8EEF8" : "#000000" };
  return { marker: MARKERS[type] ?? type.slice(0, 3), fill: paint.fill, ink: paint.ink };
}

export function slotMarker(type: string): string {
  return MARKERS[type] ?? type.slice(0, 3);
}

export function formatKt(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} kT`;
}

export function dockText(capacity: number | null): string {
  if (capacity === null || capacity === 0) return "None";
  if (capacity < 0) return "Unlimited";
  return formatKt(capacity);
}
