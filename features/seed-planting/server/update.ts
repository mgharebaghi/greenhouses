"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput, recordIdSchema } from "@/shared/validation/input";
import { resolveProductionTray } from "@/features/tray-types/server/production-choice";
import { seedPlantingInputSchema } from "../schema";
import { seedPlantingWriteValues } from "./planting-values";

import { requirePersonId } from "@/features/people/server/registry";
import { assertUnchangedOrder } from "@/features/orders/server/production-order";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";

export async function updateSeedPlanting(id: number, input: unknown) {
  try {
    await requireSession();
    const data = parseInput(seedPlantingInputSchema, input);
    parseInput(recordIdSchema, id);
    await serializableTransaction(async (tx) => {
      const saved = await tx.tbl_SeedPlanting.findUniqueOrThrow({
        where: { ID: id },
        select: { OrderID: true },
      });
      assertUnchangedOrder(saved.OrderID, data.OrderID);
      const tray = await resolveProductionTray(tx, data);
      const payload = seedPlantingWriteValues(data, tray);

      const TechnicianID =
        data.TechnicianPersonID == null
          ? data.TechnicianPersonID
          : await requirePersonId(tx, data.TechnicianPersonID, {
              kind: "natural",
              field: "TechnicianPersonID",
            });
      await tx.tbl_SeedPlanting.update({
        where: { ID: id },
        data: { ...payload, TechnicianID },
      });
    });

    revalidatePath("/dashboard/seed-planting");
    revalidatePath("/dashboard/grafting");
    return { status: "ok", message: "ویرایش با موفقیت انجام شد" };
  } catch (error) {
    return actionError(error);
  }
}
