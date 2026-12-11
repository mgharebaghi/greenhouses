"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import {
  orderSelection,
  getOrderById as queryById,
  serializeOrder,
} from "./queries";

import {
  displayLinkedPerson,
  hasPersonRegistryLink,
  linkedPersonNameSelect,
} from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";
import type { ProductionOrderOption } from "../types/options";
import { queryOrderProductionHistory } from "./production-history";

const orderOptionPackage = {
  select: {
    Tbl_plantVariety: {
      select: {
        VarietyName: true,
        Tbl_Plants: { select: { CommonName: true } },
      },
    },
  },
} as const;

function optionVariety(
  pkg: {
    Tbl_plantVariety: {
      VarietyName: string | null;
      Tbl_Plants: { CommonName: string | null } | null;
    } | null;
  } | null,
) {
  const variety = pkg?.Tbl_plantVariety;
  return variety
    ? { VarietyName: variety.VarietyName, plant: variety.Tbl_Plants }
    : null;
}

export async function getProductionOrderOptions(): Promise<
  ProductionOrderOption[]
> {
  try {
    await requireSession();
    const linked = await hasPersonRegistryLink();
    const orders = await prisma.tbl_Orders.findMany({
      select: {
        ID: true,
        OrderCode: true,
        OrderCount: true,
        OrderDate: true,
        Tbl_People_Tbl_Orders_CustomerIDToTbl_People: {
          select: linkedPersonNameSelect(linked),
        },
        Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage:
          orderOptionPackage,
        Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: orderOptionPackage,
      },
      orderBy: { ID: "desc" },
    });
    return orders.map(
      ({
        OrderDate,
        Tbl_People_Tbl_Orders_CustomerIDToTbl_People,
        Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: rootstock,
        Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: scion,
        ...fields
      }) => {
        const customer = displayLinkedPerson(
          Tbl_People_Tbl_Orders_CustomerIDToTbl_People,
        );
        return {
          ...fields,
          OrderDate: OrderDate?.toISOString() ?? null,
          customerName:
            [customer?.FirstName?.trim(), customer?.LastName?.trim()]
              .filter(Boolean)
              .join(" ") || null,
          rootstockVariety: optionVariety(rootstock),
          scionVariety: optionVariety(scion),
        };
      },
    );
  } catch (error) {
    throw readError(error);
  }
}

export async function getAllOrders() {
  try {
    await requireSession();
    const orders = await prisma.tbl_Orders.findMany({
      select: orderSelection(await hasPersonRegistryLink()),
      orderBy: {
        ID: "desc",
      },
    });
    return orders.map(serializeOrder);
  } catch (error) {
    throw readError(error);
  }
}

export async function getOrderById(id: number) {
  try {
    await requireSession();
    return queryById(id);
  } catch (error) {
    throw readError(error);
  }
}

export async function getOrderProductionHistory(id: number) {
  try {
    await requireSession();
    if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) return null;
    return await queryOrderProductionHistory(id);
  } catch (error) {
    throw readError(error);
  }
}
