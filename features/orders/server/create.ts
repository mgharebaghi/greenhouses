"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput } from "@/shared/validation/input";
import { orderInputSchema } from "../schema";

import { resolveRegistryReference } from "@/features/people/server/registry";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";
import { OrderCreateRes } from "../types";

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
      return tx.tbl_Orders.create({
        data: {
          OrderCode: data.OrderCode,
          CustomerID,
          SupplierID: data.SupplierID,
          ProjectManager,
          OrderDate: data.OrderDate,
          OrderCount: data.OrderCount,
          RootstockID: data.RootstockID,
          ScionID: data.ScionID,
        },
      });
    });

    revalidatePath("/dashboard/orders");
    return {
      status: "ok",
      message: "سفارش با موفقیت ثبت شد",
      orderId: order.ID,
    };
  } catch (error) {
    return actionError(error);
  }
}
