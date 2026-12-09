"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput, recordIdSchema } from "@/shared/validation/input";
import { startSeedlingCycleSchema } from "../schema";

import { assertUnchangedOrder } from "@/features/orders/server/production-order";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";
import { StartSeedlingCycleCreateRes } from "../types";

export async function updateStartSeedlingCycle(
  id: number,
  input: unknown,
): Promise<StartSeedlingCycleCreateRes> {
  try {
    await requireSession();
    const data = parseInput(startSeedlingCycleSchema, input);
    parseInput(recordIdSchema, id);
    const { OrderID, ...changes } = data;
    await serializableTransaction(async (tx) => {
      const saved = await tx.tbl_StartSeedlingCycle.findUniqueOrThrow({
        where: { ID: id },
        select: { OrderID: true },
      });
      assertUnchangedOrder(saved.OrderID, OrderID);
      await tx.tbl_StartSeedlingCycle.update({
        where: { ID: id },
        data: changes,
      });
    });

    revalidatePath("/dashboard/start-seedling-cycle");
    return { status: "ok", message: "سیکل با موفقیت ویرایش شد" };
  } catch (error) {
    return actionError(error);
  }
}
