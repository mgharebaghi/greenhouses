"use server";
import { personDisplayName } from "@/features/people/domain/name";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import {
  orderSelection,
  getOrderById as queryById,
  serializeOrder,
} from "./queries";

import { personNameSelect } from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";
import type { ProductionOrderOption } from "../types/options";
import { queryOrderProductionHistory } from "./production-history";
import { activeOrderTag } from "./rfid-policy";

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

    const orders = await prisma.tbl_Orders.findMany({
      select: {
        ID: true,
        OrderCode: true,
        OrderCount: true,
        OrderDate: true,
        Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies: {
          select: personNameSelect,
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
        Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies,
        Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: rootstock,
        Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: scion,
        ...fields
      }) => {
        const customer = personDisplayName(
          Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies,
        );
        return {
          ...fields,
          OrderDate: OrderDate?.toISOString() ?? null,
          customerName: customer || null,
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
      select: {
        ...orderSelection,
        _count: { select: { Tbl_OrderTrayRFID: { where: activeOrderTag } } },
      },
      orderBy: {
        ID: "desc",
      },
    });
    return orders.map(({ _count, ...order }) => ({
      ...serializeOrder(order),
      rfidCount: _count.Tbl_OrderTrayRFID,
    }));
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
