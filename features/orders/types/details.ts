import type { PersonRecord } from "@/features/people/types/record";
import type { PlantVarietyRecord } from "@/features/plant-varieties/types/record";
import type { PlantRecord } from "@/features/plants/types/record";
import type { SeedPackageRecord } from "@/features/seed-packages/types/record";
import type { SupplierRecord } from "@/features/suppliers/types/record";
import type { OrderRecord } from "./record";

export type OrderPackageDetails = SeedPackageRecord & {
  variety:
    | (PlantVarietyRecord & {
        plant: Pick<PlantRecord, "CommonName"> | null;
      })
    | null;
  supplier: Pick<
    SupplierRecord,
    "CompanyName" | "FirstName" | "LastName" | "Legal"
  > | null;
};
export type OrderDetails = OrderRecord & {
  customer: Pick<
    PersonRecord,
    "FirstName" | "LastName" | "NationalCode"
  > | null;
  projectManager: Pick<
    PersonRecord,
    "FirstName" | "LastName" | "NationalCode"
  > | null;
  supplier: Pick<
    SupplierRecord,
    "CompanyName" | "FirstName" | "LastName" | "Legal" | "LicenseNumber"
  > | null;
  rootstockPackage: OrderPackageDetails | null;
  scionPackage: OrderPackageDetails | null;
};
