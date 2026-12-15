import "server-only";

import { assertProductionTrayCount } from "@/features/tray-types/server/production-choice";
import type { z } from "zod";
import { seedPlantingTrayCount } from "../domain/tray-count";
import type { seedPlantingInputSchema } from "../schema";

export function seedPlantingWriteValues(
  data: z.output<typeof seedPlantingInputSchema>,
  tray: { id: number; capacity: number },
) {
  return {
    GreenhouseID: data.GreenhouseID ?? null,
    SeedType: data.SeedType,
    PlantingDate: data.PlantingDate ?? null,
    SeedPlantingNumber: data.SeedPlantingNumber,
    TrayID: tray.id,
    TrayNumber: assertProductionTrayCount(
      seedPlantingTrayCount(data.SeedPlantingNumber, tray.capacity),
    ),
    PlantingBed: data.PlantingBed,
    PlantingBedRatio: data.PlantingBedRatio ?? null,
    GerminationDate: data.GerminationDate ?? null,
  };
}
