"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput, recordIdSchema } from "@/shared/validation/input";

import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";

export async function deleteOrder(id: number) {
  try {
    await requireSession();
    parseInput(recordIdSchema, id);
    const deleted = await serializableTransaction(async (tx) => {
      if (
        await tx.tbl_OrderDocuments.findFirst({
          where: { OrderID: id },
          select: { ID: true },
        })
      )
        return false;
      await tx.tbl_Orders.delete({ where: { ID: id }, select: { ID: true } });
      return true;
    });
    if (!deleted)
      return {
        status: "error",
        message:
          "این سفارش سند دارد. ابتدا اسناد آن را در فرم ویرایش حذف و ذخیره کنید.",
      };

    revalidatePath("/dashboard/orders");
    return { status: "ok", message: "سفارش حذف شد" };
  } catch (error) {
    return actionError(error);
  }
}
