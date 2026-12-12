import type { OrderRecord } from "@/features/orders/types/record";
import type { SeedPackageRecord } from "@/features/seed-packages/types/record";
import type { SeedVariety } from "@/shared/contracts/seed-variety";
import type { SeedPlantingRecord } from "./record";

type PlantingPackageOption = {
  ID: number;
  variety: (SeedVariety & { ID: number }) | null;
};

type PlantingPackageDetails = SeedPackageRecord &
  PlantingPackageOption & {
    supplier: { CompanyName: string | null } | null;
  };

type PersonName = { FirstName: string | null; LastName: string | null };
export type { PersonOption as PlantingTechnician } from "@/features/people/types/options";

export type SeedPlantingDetails = Omit<
  SeedPlantingRecord,
  "PlantingDate" | "GerminationDate"
> & {
  PlantingDate: string | null;
  GerminationDate: string | null;
  order:
    | (OrderRecord & {
        customerName?: string | null;
        rootstockPackage: PlantingPackageDetails | null;
        scionPackage: PlantingPackageDetails | null;
      })
    | null;
  greenhouse: { GreenhouseName: string | null } | null;
  technician: PersonName | null;
};
