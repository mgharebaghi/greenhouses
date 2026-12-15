"use server";

import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { serializableTransaction } from "@/server/db/transaction";
import { parseInput, recordIdSchema } from "@/shared/validation/input";
import { revalidatePath } from "next/cache";

const trayInUse = {
  status: "error" as const,
  message:
    "این نوع سینی در کاشت بذور یا عملیات پیوند استفاده شده و قابل حذف نیست.",
};

export async function deleteTrayType(id: number) {
  try {
    await requireSession();
    const recordId = parseInput(recordIdSchema, id);
    const deleted = await serializableTransaction(async (tx) => {
      const reference = {
        where: { TrayID: recordId },
        select: { ID: true },
      } as const;
      if (await tx.tbl_SeedPlanting.findFirst(reference)) return false;
      if (await tx.tbl_GraftingOperation.findFirst(reference)) return false;
      await tx.tbl_TrayTypes.delete({ where: { ID: recordId } });
      return true;
    });
    if (!deleted) return trayInUse;
    revalidatePath("/dashboard/tray-types");
    return { status: "ok" as const, message: "نوع سینی با موفقیت حذف شد." };
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2003"
    ) {
      return trayInUse;
    }
    return actionError(error);
  }
}
