import type { SeedVariety } from "@/shared/contracts/seed-variety";
import type { OrderRecord } from "./record";

export type ProductionOrderOption = Pick<
  OrderRecord,
  "ID" | "OrderCode" | "OrderCount"
> & {
  OrderDate: string | null;
  customerName: string | null;
  rootstockVariety: SeedVariety | null;
  scionVariety: SeedVariety | null;
};
