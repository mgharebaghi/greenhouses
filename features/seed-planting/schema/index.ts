import {
  optionalDate,
  optionalId,
  optionalNumber,
  optionalText,
  recordIdSchema,
  sqlInteger,
} from "@/shared/validation/input";
import { productionTrayFields } from "@/features/tray-types/schema/production-choice";
import { z } from "zod";
export const seedPlantingInputSchema = z.object({
  OrderID: recordIdSchema,
  GreenhouseID: optionalId,
  SeedType: z.boolean(),
  PlantingDate: optionalDate,
  SeedPlantingNumber: sqlInteger.nonnegative(),
  ...productionTrayFields,
  PlantingBed: optionalText(50),
  PlantingBedRatio: optionalNumber,
  GerminationDate: optionalDate,
  TechnicianPersonID: optionalId,
});
