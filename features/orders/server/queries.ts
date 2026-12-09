import { readError } from "@/server/actions/errors";
import type { Prisma } from "@/app/generated/prisma";
import { decimalToNumber } from "@/server/db/serialize";
import {
  hasPersonRegistryLink,
  linkedPersonNameSelect,
  displayLinkedPerson,
  displayLinkedPersonWithCode,
  linkedPersonWithCodeSelect,
} from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";
import {
  serializeSupplier,
  supplierIdentitySelect,
} from "@/features/suppliers/server/person";
import "server-only";
import type { OrderDetails, OrderPackageDetails } from "../types/details";
const packageFields = {
  ID: true,
  SupplierID: true,
  ProducerCompany: true,
  CropVariety: true,
  GerminationRate: true,
  PurityPercent: true,
  PackageNumber: true,
  ProductionDate: true,
  ExpirationDate: true,
  QualityGrade: true,
  SerialNumber: true,
  PackageType: true,
  SeedCount: true,
  WeightGram: true,
  PackagingDate: true,
  IsCertified: true,
} as const;

const varietyFields = {
  ID: true,
  PlantID: true,
  VarietyName: true,
  DaysToGermination: true,
  DaysToSprout: true,
  DaysToSeedling: true,
  DaysToMaturity: true,
  IdealTempMin: true,
  IdealTempMax: true,
  IdealHumidityMin: true,
  IdealHumidityMax: true,
  LightRequirement: true,
  Notes: true,
} as const;

const packageSelection = {
  select: {
    ...packageFields,
    Tbl_plantVariety: {
      select: {
        ...varietyFields,
        Tbl_Plants: {
          select: { CommonName: true },
        },
      },
    },
    Tbl_suppliers: { select: supplierIdentitySelect },
  },
} as const;

export const orderSelection = (linked: boolean) =>
  ({
    ID: true,
    OrderCode: true,
    CustomerID: true,
    SupplierID: true,
    ProjectManager: true,
    OrderDate: true,
    OrderCount: true,
    RootstockID: true,
    ScionID: true,
    Tbl_People_Tbl_Orders_CustomerIDToTbl_People: {
      select: linkedPersonWithCodeSelect(linked),
    },
    Tbl_People_Tbl_Orders_ProjectManagerToTbl_People: {
      select: linkedPersonWithCodeSelect(linked),
    },
    Tbl_suppliers: {
      select: { ...supplierIdentitySelect, LicenseNumber: true },
    },
    Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: packageSelection,
    Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: packageSelection,
  }) satisfies Prisma.Tbl_OrdersSelect;
type QueryRecord = Prisma.Tbl_OrdersGetPayload<{
  select: ReturnType<typeof orderSelection>;
}>;
const serializeSeedPackage = (
  pkg: QueryRecord["Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage"],
): OrderPackageDetails | null => {
  if (!pkg) return null;
  const { Tbl_suppliers, Tbl_plantVariety, ...fields } = pkg;
  return {
    ...fields,
    supplier: Tbl_suppliers ? serializeSupplier(Tbl_suppliers) : null,
    WeightGram: pkg.WeightGram == null ? null : Number(pkg.WeightGram),
    variety: serializeVariety(Tbl_plantVariety),
  };
};
function serializeVariety(
  variety: NonNullable<
    QueryRecord["Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage"]
  >["Tbl_plantVariety"],
): OrderPackageDetails["variety"] {
  if (!variety) return null;
  const { Tbl_Plants: plant, ...fields } = variety;
  return {
    ...fields,
    plant,
    IdealTempMin: decimalToNumber(fields.IdealTempMin),
    IdealTempMax: decimalToNumber(fields.IdealTempMax),
    IdealHumidityMin: decimalToNumber(fields.IdealHumidityMin),
    IdealHumidityMax: decimalToNumber(fields.IdealHumidityMax),
  };
}
const serializeOrder = ({
  Tbl_People_Tbl_Orders_CustomerIDToTbl_People: customer,
  Tbl_People_Tbl_Orders_ProjectManagerToTbl_People: projectManager,
  Tbl_suppliers,
  Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: rootstock,
  Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: scion,
  ...order
}: QueryRecord): OrderDetails => {
  return {
    ...order,
    customer: displayLinkedPersonWithCode(customer),
    projectManager: displayLinkedPersonWithCode(projectManager),
    supplier: Tbl_suppliers ? serializeSupplier(Tbl_suppliers) : null,
    rootstockPackage: serializeSeedPackage(rootstock),
    scionPackage: serializeSeedPackage(scion),
  };
};
export async function getOrderById(id: number) {
  if (!Number.isInteger(id) || id < 1) return null;

  try {
    const order = await prisma.tbl_Orders.findUnique({
      where: { ID: id },
      select: orderSelection(await hasPersonRegistryLink()),
    });
    if (!order) return null;
    return serializeOrder(order);
  } catch (error) {
    throw readError(error);
  }
}

const publicPackage = {
  select: {
    SerialNumber: true,
    GerminationRate: true,
    Tbl_plantVariety: { select: { VarietyName: true } },
  },
} as const;

export async function getPublicOrderById(id: number) {
  if (!Number.isInteger(id) || id < 1) return null;

  try {
    const publicName = {
      select: linkedPersonNameSelect(await hasPersonRegistryLink()),
    };
    const order = await prisma.tbl_Orders.findUnique({
      where: { ID: id },
      select: {
        ID: true,
        OrderCode: true,
        OrderCount: true,
        OrderDate: true,
        Tbl_People_Tbl_Orders_CustomerIDToTbl_People: publicName,
        Tbl_People_Tbl_Orders_ProjectManagerToTbl_People: publicName,
        Tbl_suppliers: {
          select: { ...supplierIdentitySelect, LicenseNumber: true },
        },
        Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: publicPackage,
        Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: publicPackage,
      },
    });
    if (!order) return null;
    const {
      Tbl_People_Tbl_Orders_CustomerIDToTbl_People: customer,
      Tbl_People_Tbl_Orders_ProjectManagerToTbl_People: projectManager,
      Tbl_suppliers: supplier,
      Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: rootstock,
      Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: scion,
      ...fields
    } = order;
    return {
      ...fields,
      customer: displayLinkedPerson(customer),
      projectManager: displayLinkedPerson(projectManager),
      supplier: supplier ? serializeSupplier(supplier) : null,
      rootstockPackage: mapPublicPackage(rootstock),
      scionPackage: mapPublicPackage(scion),
    };
  } catch (error) {
    throw readError(error);
  }
}

type PublicPackageRow = Prisma.Tbl_SeedPackageGetPayload<typeof publicPackage>;
function mapPublicPackage(pkg: PublicPackageRow | null) {
  if (!pkg) return null;
  const { Tbl_plantVariety: variety, ...fields } = pkg;
  return { ...fields, variety };
}

export { serializeOrder };
