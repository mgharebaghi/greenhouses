import { requiredTrayCount } from "@/shared/domain/planting";

export function seedPlantingTrayCount(
  planted?: number | null,
  cells?: number | null,
) {
  // Zero is a valid recorded count, but still requires a valid tray capacity.
  if (planted === 0 && requiredTrayCount(1, cells) !== null) return 0;
  return requiredTrayCount(planted, cells);
}
