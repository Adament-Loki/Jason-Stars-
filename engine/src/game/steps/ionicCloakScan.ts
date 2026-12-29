import { cloakDetectionWithIonic } from "../../events/nebula.js";

/** Step 31. An ionic nebula negates cloak for detection. */
export function ionicCloakScan(cloakPercent: number, inIonicNebula: boolean): number {
  if (!inIonicNebula) return cloakPercent;
  const detection = cloakDetectionWithIonic(100, 0);
  return detection >= 100 ? 0 : cloakPercent;
}
