import "server-only";

import { isPermittedTrayCellCount } from "@/shared/domain/planting";
import { InputValidationError } from "@/shared/validation/input";
import type { z } from "zod";
import { seedPlantingTrayCount } from "../domain/tray-count";
import type { seedPlantingInputSchema } from "../schema";

export function seedPlantingWriteValues(
  data: z.output<typeof seedPlantingInputSchema>,
  savedCells?: number | null,
) {
  if (!isPermittedTrayCellCount(data.CellPerTrayNumber, savedCells)) {
    throw new InputValidationError({
      CellPerTrayNumber: ["تعداد حفره را از گزینه‌های سینی انتخاب کنید."],
    });
  }

  const trayCount = seedPlantingTrayCount(
    data.SeedPlantingNumber,
    data.CellPerTrayNumber,
  );
  if (trayCount === null) {
    throw new InputValidationError({
      SeedPlantingNumber: [
        "تعداد بذر کاشته‌شده را به صورت عدد صحیح وارد کنید.",
      ],
    });
  }

  return {
    GreenhouseID: data.GreenhouseID ?? null,
    SeedType: data.SeedType,
    PlantingDate: data.PlantingDate ?? null,
    SeedPlantingNumber: data.SeedPlantingNumber,
    TrayNumber: trayCount,
    CellPerTrayNumber: data.CellPerTrayNumber,
    CellHeight: data.CellHeight,
    TrayMaterial: data.TrayMaterial,
    PlantingBed: data.PlantingBed,
    PlantingBedRatio: data.PlantingBedRatio ?? null,
    GerminationDate: data.GerminationDate ?? null,
  };
}
