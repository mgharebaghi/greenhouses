"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput } from "@/shared/validation/input";
import { orderInputSchema } from "../schema";

import { resolveRegistryReference } from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";
import type { OrderCreateRes } from "../types";
import { nextOrderCode } from "./order-code";

export async function previewOrderCode(): Promise<
  { status: "ok"; code: string } | { status: "error"; message: string }
> {
  try {
    await requireSession();
    return { status: "ok", code: await nextOrderCode(prisma) };
  } catch (error) {
    return actionError(error, "پیش‌نمایش کد سفارش در دسترس نیست.");
  }
}

export async function createOrder(input: unknown): Promise<OrderCreateRes> {
  try {
    await requireSession();
    const data = parseInput(orderInputSchema, input);
    const order = await serializableTransaction(async (tx) => {
      const CustomerID = await resolveRegistryReference(
        tx,
        data.CustomerPersonID,
        {
          kind: "both",
          field: "CustomerPersonID",
        },
      );
      const ProjectManager = await resolveRegistryReference(
        tx,
        data.ManagerPersonID,
        {
          kind: "natural",
          field: "ManagerPersonID",
        },
      );
      const OrderCode = await nextOrderCode(tx);
      return tx.tbl_Orders.create({
        data: {
          OrderCode,
          CustomerID,
          SupplierID: data.SupplierID,
          ProjectManager,
          OrderDate: data.OrderDate,
          OrderCount: data.OrderCount,
          RootstockID: data.RootstockID,
          ScionID: data.ScionID,
        },
        select: { ID: true, OrderCode: true },
      });
    });

    revalidatePath("/dashboard/orders");
    return {
      status: "ok",
      message: `سفارش با کد ${order.OrderCode} ثبت شد.`,
      orderId: order.ID,
    };
  } catch (error) {
    return actionError(error);
  }
}
