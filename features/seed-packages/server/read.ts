"use server";
import { readError } from "@/server/actions/errors";
import { serializeSupplier } from "@/features/suppliers/server/person";
import { requireSession } from "@/server/auth/require-session";
import type { SeedPackageDetails, SeedPackageOption } from "../types/details";
import { optionalDate, parseInput } from "@/shared/validation/input";
import { z } from "zod";
import { seedPackageExpiration } from "../domain/expiration";
import { productionCalendarSchema } from "../schema";
import {
  getSeedPackageById as queryById,
  seedPackageSelection,
  serializeSeedPackage,
} from "./queries";

import { prisma } from "@/server/db/prisma";

function querySeedPackageList() {
  return prisma.tbl_SeedPackage.findMany({
    select: seedPackageSelection,
    orderBy: { ID: "desc" },
  });
}

export async function getAllSeedPackages(): Promise<SeedPackageDetails[]> {
  try {
    await requireSession();
    const seedPackages = await querySeedPackageList().catch(
      (error: unknown) => {
        // SQL Server may close an idle pooled connection. Retry this read once.
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === "P1017"
        )) {
          throw error;
        }
        return querySeedPackageList();
      },
    );

    return seedPackages.map(serializeSeedPackage);
  } catch (error) {
    throw readError(error);
  }
}

export async function getSeedPackageById(id: number) {
  try {
    await requireSession();
    return queryById(id);
  } catch (error) {
    throw readError(error);
  }
}

export async function getSeedPackageExpiration(input: unknown) {
  await requireSession();
  const { ProductionDate, ProductionCalendar } = parseInput(
    z.object({
      ProductionDate: optionalDate,
      ProductionCalendar: productionCalendarSchema,
    }),
    input,
  );
  return (
    seedPackageExpiration(ProductionDate, ProductionCalendar)
      ?.toISOString()
      .slice(0, 10) ?? null
  );
}

export async function getSeedPackageOptions(): Promise<SeedPackageOption[]> {
  try {
    await requireSession();
    const packages = await prisma.tbl_SeedPackage.findMany({
      select: {
        ID: true,
        SerialNumber: true,
        PackageType: true,
        ProducerCompany: true,
        Tbl_suppliers: seedPackageSelection.Tbl_suppliers,
        Tbl_plantVariety: seedPackageSelection.Tbl_plantVariety,
      },
      orderBy: { ID: "desc" },
    });
    return packages.map(({ Tbl_suppliers, Tbl_plantVariety, ...fields }) => ({
      ...fields,
      supplier: Tbl_suppliers ? serializeSupplier(Tbl_suppliers) : null,
      variety: Tbl_plantVariety
        ? {
            VarietyName: Tbl_plantVariety.VarietyName,
            plant: Tbl_plantVariety.Tbl_Plants,
          }
        : null,
    }));
  } catch (error) {
    throw readError(error);
  }
}
