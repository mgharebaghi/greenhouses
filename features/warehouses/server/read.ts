"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import { prisma } from "@/server/db/prisma";
import type { WarehouseRecord } from "../types/record";
import { naturalNameOptions } from "@/features/people/server/registry";

const recordSelect = {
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

export async function getAllWarehouses(): Promise<WarehouseRecord[]> {
  try {
    await requireSession();
    const warehouses = await prisma.tbl_Warehouses.findMany({
      select: recordSelect,
      orderBy: {
        ID: "desc",
      },
    });
    return warehouses;
  } catch (error) {
    throw readError(error);
  }
}

export async function getWarehouseById(
  id: number,
): Promise<WarehouseRecord | null> {
  try {
    await requireSession();
    const warehouse = await prisma.tbl_Warehouses.findUnique({
      select: recordSelect,
      where: { ID: id },
    });
    return warehouse;
  } catch (error) {
    throw readError(error);
  }
}

export async function getWarehouseManagerOptions() {
  try {
    await requireSession();
    return await naturalNameOptions(prisma, 150);
  } catch (error) {
    throw readError(error);
  }
}

export async function getWarehouseOptions(): Promise<
  Pick<WarehouseRecord, "ID" | "WarehouseName">[]
> {
  try {
    await requireSession();
    return await prisma.tbl_Warehouses.findMany({
      select: { ID: true, WarehouseName: true },
      orderBy: { ID: "desc" },
    });
  } catch (error) {
    throw readError(error);
  }
}
