"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import { prisma } from "@/server/db/prisma";
import { serializeData } from "@/server/db/serialize";
import type { Prisma } from "@/app/generated/prisma";
import { transactionFields } from "./selection";
import type { WarehouseTransactionDetails } from "../types/details";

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

const warehouseFields = {
  ID: true,
  WarehouseCode: true,
  WarehouseName: true,
  WarehouseLocation: true,
  TemperatureRange: true,
  HumidityRange: true,
  Capacity: true,
  WarehouseManagerName: true,
  WarehouseCreatedAt: true,
} as const;

const transactionSelection = {
  ...transactionFields,
  Tbl_SeedPackage: { select: packageFields },
  Tbl_Warehouses: { select: warehouseFields },
} satisfies Prisma.Tbl_WarehousesTransactionSelect;

type TransactionRow = Prisma.Tbl_WarehousesTransactionGetPayload<{
  select: typeof transactionSelection;
}>;

function serializeTransaction({
  Tbl_SeedPackage: seedPackage,
  Tbl_Warehouses: warehouse,
  ...fields
}: TransactionRow): WarehouseTransactionDetails {
  return serializeData({ ...fields, seedPackage, warehouse });
}

export async function getAllSeedWarehousing(): Promise<
  WarehouseTransactionDetails[]
> {
  try {
    await requireSession();
    const transactions = await prisma.tbl_WarehousesTransaction.findMany({
      select: transactionSelection,
      orderBy: {
        ID: "desc",
      },
    });
    return transactions.map(serializeTransaction);
  } catch (error) {
    throw readError(error);
  }
}

export async function getSeedWarehousingById(
  id: number,
): Promise<WarehouseTransactionDetails | null> {
  try {
    await requireSession();
    const trx = await prisma.tbl_WarehousesTransaction.findUnique({
      where: { ID: id },
      select: transactionSelection,
    });
    return trx ? serializeTransaction(trx) : null;
  } catch (error) {
    throw readError(error);
  }
}
