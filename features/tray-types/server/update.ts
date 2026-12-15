"use server";

import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { serializableTransaction } from "@/server/db/transaction";
import { parseInput, recordIdSchema } from "@/shared/validation/input";
import { revalidatePath } from "next/cache";
import { trayTypeInputSchema } from "../schema";
import { validateTrayProducer } from "./producer";

export async function updateTrayType(params: { id: number; data: unknown }) {
  try {
    await requireSession();
    const id = parseInput(recordIdSchema, params?.id);
    const data = parseInput(trayTypeInputSchema, params.data);
    await serializableTransaction(async (tx) => {
      await validateTrayProducer(tx, data.ProducerID);
      await tx.tbl_TrayTypes.update({ where: { ID: id }, data });
    });
    revalidatePath("/dashboard/tray-types");
    revalidatePath("/dashboard/seed-planting");
    revalidatePath("/dashboard/grafting");
    return { status: "ok" as const, message: "نوع سینی با موفقیت ویرایش شد." };
  } catch (error) {
    return actionError(error);
  }
}
