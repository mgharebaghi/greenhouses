import type { TrayTypeRecord } from "../types/record";

export const MAX_SQL_INT = 2_147_483_647;

export function productionTrayRevision(
  tray: Omit<TrayTypeRecord, "producerName">,
) {
  return JSON.stringify([
    tray.TrayTypeName,
    tray.TrayMaterial,
    tray.TrayHoleNumber,
    tray.TrayHoleVolume,
    tray.ProducerID,
  ]);
}

export function isProductionTrayCapacity(
  value: number | null,
): value is number {
  return (
    value != null &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_SQL_INT
  );
}

export function selectedProductionTray(
  options: readonly TrayTypeRecord[],
  id: number | null | undefined,
) {
  return options.find(
    (tray) => tray.ID === id && isProductionTrayCapacity(tray.TrayHoleNumber),
  );
}
