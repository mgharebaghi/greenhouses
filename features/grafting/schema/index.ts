import { calendarDateSchema, sqlInteger } from "@/shared/validation/input";
import { productionTrayFields } from "@/features/tray-types/schema/production-choice";
import { z } from "zod";

// Worker Schema (Nested in Grafting Operation)
export const graftingWorkerSchema = z.object({
  PersonID: sqlInteger.positive("یک پیوندزن انتخاب کنید."),
  // PersonCode is display-only
});

// Grafting Operation Schema
export const createGraftingOperationSchema = z.object({
  OrderID: sqlInteger.positive(),
  ColdRoomExitDate: calendarDateSchema,
  GraftingDate: calendarDateSchema,

  // Tray Information
  ...productionTrayFields,

  // Planting Information
  PlantingBed: z.string().max(50),
  PlantingBedRatio: z.number().optional().nullable(),

  // Tools
  GraftingClamp: z.string().max(50),
  GraftingStick: z.string().max(50),

  // Personnel
  TechnicianPersonID: sqlInteger.positive(),

  // Workers List
  Workers: z
    .array(graftingWorkerSchema)
    .refine(
      (workers) =>
        new Set(workers.map((worker) => worker.PersonID)).size ===
        workers.length,
      "هر کارگر فقط یک بار انتخاب شود.",
    )
    .optional(),
});

// Omission on edit preserves an existing technician.
export const updateGraftingOperationSchema =
  createGraftingOperationSchema.partial({
    TechnicianPersonID: true,
  });
