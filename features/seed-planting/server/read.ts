"use server";
import { personDisplayName } from "@/features/people/domain/name";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { serializeData } from "@/server/db/serialize";

import {
  loadRegistryOptions,
  personNameSelect,
  toPersonNameDTO,
} from "@/features/people/server/registry";
import {
  productionTraySelect,
  toTrayTypeRecord,
} from "@/features/tray-types/server/record";
import { prisma } from "@/server/db/prisma";

import type { SeedPlantingDetails, PlantingTechnician } from "../types/details";

const plantingFields = {
  ID: true,
  OrderID: true,
  GreenhouseID: true,
  SeedType: true,
  PlantingDate: true,
  SeedPlantingNumber: true,
  TrayNumber: true,
  TrayID: true,
  Tbl_TrayTypes: { select: productionTraySelect },
  PlantingBed: true,
  PlantingBedRatio: true,
  GerminationDate: true,
  TechnicianID: true,
} as const;

const packageFields = {
  ProducerCompany: true,
  PackageNumber: true,
  SerialNumber: true,
  ProductionDate: true,
  ExpirationDate: true,
  PurityPercent: true,
  GerminationRate: true,
  PackageType: true,
  SeedCount: true,
  WeightGram: true,
  PackagingDate: true,
  QualityGrade: true,
  IsCertified: true,
  CropVariety: true,
  SupplierID: true,
  ID: true,
} as const;

const seedVarietySelect = {
  ID: true,
  Tbl_plantVariety: {
    select: {
      ID: true,
      VarietyName: true,
      Tbl_Plants: { select: { CommonName: true } },
    },
  },
} as const;

const plantingPackageSelect = {
  ...seedVarietySelect,
  ...packageFields,
  Tbl_suppliers: { select: { CompanyName: true } },
};

type PackageVariety = {
  ID: number;
  Tbl_plantVariety: {
    ID: number;
    VarietyName: string | null;
    Tbl_Plants: { CommonName: string | null } | null;
  } | null;
};

function mapPackage<T extends PackageVariety>(pkg: T) {
  const { Tbl_plantVariety, ...fields } = pkg;
  return {
    ...fields,
    variety: Tbl_plantVariety && {
      ID: Tbl_plantVariety.ID,
      VarietyName: Tbl_plantVariety.VarietyName,
      plant: Tbl_plantVariety.Tbl_Plants,
    },
  };
}

type ListedPackage = PackageVariety & {
  Tbl_suppliers: { CompanyName: string | null } | null;
};
function mapListedPackage<T extends ListedPackage>(pkg: T | null) {
  if (!pkg) return null;
  const { Tbl_suppliers: supplier, ...fields } = pkg;
  return { ...mapPackage(fields), supplier };
}

export async function getSeedPlantings(): Promise<SeedPlantingDetails[]> {
  try {
    await requireSession();

    const rows = await prisma.tbl_SeedPlanting.findMany({
      select: {
        ...plantingFields,
        Tbl_Orders: {
          select: {
            ID: true,
            OrderCode: true,
            OrderCount: true,
            OrderDate: true,
            CustomerID: true,
            ProjectManager: true,
            SupplierID: true,
            RootstockID: true,
            ScionID: true,
            Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies: {
              select: personNameSelect,
            },
            Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: {
              select: plantingPackageSelect,
            },
            Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: {
              select: plantingPackageSelect,
            },
          },
        },
        Tbl_Greenhouses: { select: { GreenhouseName: true } },
        Tbl_People_Companies: { select: personNameSelect },
      },
      orderBy: {
        ID: "desc",
      },
    });

    return serializeData(
      rows.map(
        ({
          Tbl_Orders,
          Tbl_Greenhouses: greenhouse,
          Tbl_People_Companies,
          Tbl_TrayTypes,
          ...row
        }) => {
          const technician = toPersonNameDTO(Tbl_People_Companies);
          const tray = Tbl_TrayTypes ? toTrayTypeRecord(Tbl_TrayTypes) : null;
          if (!Tbl_Orders)
            return { ...row, tray, greenhouse, technician, order: null };
          const {
            Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: rootstock,
            Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: scion,
            Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies:
              customerIdentity,
            ...order
          } = Tbl_Orders;
          const customer = personDisplayName(customerIdentity);
          return {
            ...row,
            tray,
            greenhouse,
            technician,
            order: {
              ...order,
              customerName: customer || null,
              rootstockPackage: mapListedPackage(rootstock),
              scionPackage: mapListedPackage(scion),
            },
          };
        },
      ),
    );
  } catch (error) {
    throw readError(error);
  }
}

export async function getTechnicians(): Promise<PlantingTechnician[]> {
  try {
    await requireSession();
    return await loadRegistryOptions(prisma, "natural");
  } catch (error) {
    throw readError(error);
  }
}
