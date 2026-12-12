import {
  optionalDate,
  recordIdSchema,
  sqlInteger,
} from "@/shared/validation/input";
import { z } from "zod";

export const orderSchema = z.object({
  ID: z.number().optional(),
  CustomerPersonID: recordIdSchema,
  SupplierID: recordIdSchema,
  ManagerPersonID: recordIdSchema,
  OrderDate: optionalDate,
  OrderCount: sqlInteger.min(1, "تعداد سفارش باید حداقل ۱ باشد"),
  RootstockID: recordIdSchema.nullish(),
  ScionID: recordIdSchema.nullish(),
});

export type OrderInput = z.infer<typeof orderSchema>;
export const orderInputSchema = orderSchema.omit({ ID: true });

export const orderUpdateSchema = orderInputSchema.partial({
  CustomerPersonID: true,
  ManagerPersonID: true,
});
