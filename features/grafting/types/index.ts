import type {
  GraftingOperationRecord,
  GraftWorkerRecord,
} from "@/features/grafting/types/record";
import type { OrderRecord } from "@/features/orders/types/record";
import type { PersonRecord } from "@/features/people/types/record";
import { z } from "zod";
import { createGraftingOperationSchema } from "../schema";
import type { PersonOption } from "@/features/people/types/options";
import type { ProductionOrderOption } from "@/features/orders/types/options";
import type { FieldErrors } from "@/shared/contracts/action-result";

export type GraftingCreateDTO = z.infer<typeof createGraftingOperationSchema>;

export type GraftingOperationWithDetails = GraftingOperationRecord & {
  order: OrderRecord | null;
  orderCustomerName: string | null;
  technician: Pick<PersonRecord, "FirstName" | "LastName"> | null;
  workers: (GraftWorkerRecord & {
    person: Pick<
      PersonRecord,
      "ID" | "FirstName" | "LastName" | "PersonCode" | "NationalCode"
    > | null;
  })[];
};

export interface GraftingFormData {
  orders: (ProductionOrderOption & { plantedSeedCount: number | null })[];
  technicians: PersonOption[];
  workers: (PersonOption & { personCode?: string | null })[];
}

export type GraftingListResponse = {
  status: "ok" | "error";
  message?: string;
  data?: GraftingOperationWithDetails[];
};

export type GraftingActionResponse = {
  status: "ok" | "error";
  message: string;
  id?: number;
  fieldErrors?: FieldErrors;
};

export type * from "./record";
