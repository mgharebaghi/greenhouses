"use server";

import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { serializableTransaction } from "@/server/db/transaction";
import { parseInput } from "@/shared/validation/input";
import { revalidatePath } from "next/cache";
import { trayTypeInputSchema } from "../schema";
import { validateTrayProducer } from "./producer";

export async function createTrayType(input: unknown) {
  try {
    await requireSession();
    const data = parseInput(trayTypeInputSchema, input);
    await serializableTransaction(async (tx) => {
      await validateTrayProducer(tx, data.ProducerID);
      await tx.tbl_TrayTypes.create({ data });
    });
    revalidatePath("/dashboard/tray-types");
    return { status: "ok" as const, message: "نوع سینی با موفقیت ثبت شد." };
  } catch (error) {
    return actionError(error);
  }
}
