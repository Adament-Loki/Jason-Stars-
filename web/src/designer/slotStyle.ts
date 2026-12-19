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

export const SLOT_TYPES = Object.keys(MARKERS);

export function slotPaint(type: string): SlotPaint {
  const paint = CLASSIC[type] ?? { fill: "#C0C0C0", ink: "#000000" };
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
