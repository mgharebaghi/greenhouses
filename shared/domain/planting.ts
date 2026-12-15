export const PURE_PERLITE = "پرلیت خالص";
export const CELL_VOLUME_LABEL = "حجم حفره";
export const CELL_VOLUME_UNIT = "cc";

export function requiredTrayCount(
  seedCount?: number | null,
  cellsPerTray?: number | null,
) {
  if (
    seedCount == null ||
    cellsPerTray == null ||
    !Number.isSafeInteger(seedCount) ||
    !Number.isSafeInteger(cellsPerTray) ||
    seedCount < 1 ||
    cellsPerTray < 1
  )
    return null;
  return Math.ceil(seedCount / cellsPerTray);
}
