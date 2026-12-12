import { toPersianDigits } from "@/shared/utils/digits";

// Existing greenhouse sizes plus catalogue-confirmed alternatives, not a universal standard.
const trayCellPresets = [24, 32, 45, 50, 52, 72, 98, 105, 128, 200];

export const PURE_PERLITE = "پرلیت خالص";
export const CELL_VOLUME_LABEL = "حجم حفره";
export const CELL_VOLUME_UNIT = "cm³";

export function trayCellOptions(saved?: number | null) {
  const sizes =
    saved && saved > 0
      ? [...new Set([...trayCellPresets, saved])].sort(
          (left, right) => left - right,
        )
      : trayCellPresets;
  return sizes.map((value) => ({ value, label: toPersianDigits(value) }));
}

export function isPermittedTrayCellCount(value: number, saved?: number | null) {
  return value > 0 && (value === saved || trayCellPresets.includes(value));
}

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
