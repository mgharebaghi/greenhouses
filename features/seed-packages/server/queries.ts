import { readError } from "@/server/actions/errors";
import type { Prisma } from "@/app/generated/prisma";
import {
  serializeSupplier,
  supplierIdentitySelect,
} from "@/features/suppliers/server/person";
import "server-only";
import type { SeedPackageDetails } from "../types/details";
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

export const seedPackageSelection = {
  ...packageFields,
  Tbl_suppliers: { select: supplierIdentitySelect },
  Tbl_plantVariety: {
    select: {
      VarietyName: true,
      Tbl_Plants: {
        select: {
          CommonName: true,
        },
      },
    },
  },
} satisfies Prisma.Tbl_SeedPackageSelect;
type QueryRecord = Prisma.Tbl_SeedPackageGetPayload<{
  select: typeof seedPackageSelection;
}>;

import { prisma } from "@/server/db/prisma";
function serializeSeedPackage({
  Tbl_suppliers,
  Tbl_plantVariety,
  ...pkg
}: QueryRecord): SeedPackageDetails {
  return {
    ...pkg,
    supplier: Tbl_suppliers ? serializeSupplier(Tbl_suppliers) : null,
    variety: Tbl_plantVariety
      ? {
          VarietyName: Tbl_plantVariety.VarietyName,
          plant: Tbl_plantVariety.Tbl_Plants,
        }
      : null,
    WeightGram: pkg.WeightGram == null ? null : Number(pkg.WeightGram),
    // The dates are automatically handled by Next.js SC/CC boundary if they are simple iso strings on JSON.stringify,
    // but prisma returns Date objects. Next.js serialization should handle it fine, or use .toISOString() if needed.
  };
}
export async function getSeedPackageById(
  id: number,
): Promise<SeedPackageDetails | null> {
  if (!Number.isInteger(id) || id < 1) return null;

  try {
    const pkg = await prisma.tbl_SeedPackage.findUnique({
      where: { ID: id },
      select: seedPackageSelection,
    });

    if (!pkg) return null;

    return serializeSeedPackage(pkg);
  } catch (error) {
    throw readError(error);
  }
}

export async function getPublicSeedPackageById(id: number) {
  if (!Number.isInteger(id) || id < 1) return null;

  try {
    const pkg = await prisma.tbl_SeedPackage.findUnique({
      where: { ID: id },
      select: {
        ID: true,
        SerialNumber: true,
        SeedCount: true,
        WeightGram: true,
        PackageType: true,
        ProductionDate: true,
        PackagingDate: true,
        ExpirationDate: true,
        QualityGrade: true,
        GerminationRate: true,
        PurityPercent: true,
        IsCertified: true,
        Tbl_suppliers: { select: supplierIdentitySelect },
        Tbl_plantVariety: { select: { VarietyName: true } },
      },
    });
    if (!pkg) return null;
    const {
      Tbl_suppliers,
      Tbl_plantVariety: variety,
      WeightGram,
      ...fields
    } = pkg;
    return {
      ...fields,
      WeightGram: WeightGram == null ? null : Number(WeightGram),
      supplier: Tbl_suppliers ? serializeSupplier(Tbl_suppliers) : null,
      variety,
    };
  } catch (error) {
    throw readError(error);
  }
}

export { serializeSeedPackage };
