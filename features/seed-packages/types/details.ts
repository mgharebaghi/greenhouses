import type { PlantVarietyRecord } from "@/features/plant-varieties/types/record";
import type { PlantRecord } from "@/features/plants/types/record";
import type { SupplierRecord } from "@/features/suppliers/types/record";
import type { SeedPackageRecord } from "./record";

export type SeedPackageDetails = SeedPackageRecord & {
  supplier: Pick<
    SupplierRecord,
    "CompanyName" | "FirstName" | "LastName" | "Legal"
  > | null;
  variety:
    | (Pick<PlantVarietyRecord, "VarietyName"> & {
        plant: Pick<PlantRecord, "CommonName"> | null;
      })
    | null;
};

export type SeedPackageOption = Pick<
  SeedPackageDetails,
  | "ID"
  | "SerialNumber"
  | "PackageType"
  | "ProducerCompany"
  | "supplier"
  | "variety"
>;
