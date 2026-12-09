import type { SeedPackageRecord } from "@/features/seed-packages/types/record";
import type { WarehouseRecord } from "@/features/warehouses/types/record";
import type { WarehouseTransactionRecord } from "./record";
export type WarehouseTransactionDetails = WarehouseTransactionRecord & {
  seedPackage: SeedPackageRecord | null;
  warehouse: WarehouseRecord | null;
};
