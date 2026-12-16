"use server";
import { actionError } from "@/server/actions/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import { requireSession } from "@/server/auth/require-session";
import {
  InputValidationError,
  parseInput,
  recordIdSchema,
} from "@/shared/validation/input";
import { prepareDocumentChanges, saveDocumentChanges } from "./documents";
import { orderUpdateSchema } from "../schema";

import { requirePersonId } from "@/features/people/server/registry";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";

export async function updateOrder(
  id: number,
  input: unknown,
  documents?: FormData,
): Promise<ActionResult> {
  try {
    await requireSession();
    const data = parseInput(orderUpdateSchema, input);
    parseInput(recordIdSchema, id);
    const changes = await prepareDocumentChanges(documents, false);
    await serializableTransaction(async (tx) => {
      if (
        data.CustomerPersonID === undefined ||
        data.ManagerPersonID === undefined
      ) {
        const saved = await tx.tbl_Orders.findUniqueOrThrow({
          where: { ID: id },
          select: { CustomerID: true, ProjectManager: true },
        });
        const missing: Record<string, string[]> = {};
        if (data.CustomerPersonID === undefined && saved.CustomerID == null)
          missing.CustomerPersonID = ["مشتری را انتخاب کنید."];
        if (data.ManagerPersonID === undefined && saved.ProjectManager == null)
          missing.ManagerPersonID = ["مدیر پروژه را انتخاب کنید."];
        if (Object.keys(missing).length)
          throw new InputValidationError(missing);
      }

      const CustomerID =
        data.CustomerPersonID === undefined
          ? undefined
          : await requirePersonId(tx, data.CustomerPersonID, {
              kind: "both",
              field: "CustomerPersonID",
            });
      const ProjectManager =
        data.ManagerPersonID === undefined
          ? undefined
          : await requirePersonId(tx, data.ManagerPersonID, {
              kind: "natural",
              field: "ManagerPersonID",
            });
      await tx.tbl_Orders.update({
        where: { ID: id },
        data: {
          CustomerID,
          SupplierID: data.SupplierID,
          ProjectManager,
          OrderDate: data.OrderDate,
          OrderCount: data.OrderCount,
          RootstockID: data.RootstockID,
          ScionID: data.ScionID,
        },
      });
      await saveDocumentChanges(tx, id, changes);
    });

    revalidatePath("/dashboard/orders");
    return { status: "ok", message: "سفارش با موفقیت ویرایش شد" };
  } catch (error) {
    return actionError(error);
  }
}
