"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput } from "@/shared/validation/input";
import { seedPlantingInputSchema } from "../schema";
import { resolveProductionTray } from "@/features/tray-types/server/production-choice";
import { seedPlantingWriteValues } from "./planting-values";

import { requirePersonId } from "@/features/people/server/registry";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";

export async function createSeedPlanting(input: unknown) {
  try {
    await requireSession();
    const data = parseInput(seedPlantingInputSchema, input);

    await serializableTransaction(async (tx) => {
      const TechnicianID =
        data.TechnicianPersonID == null
          ? data.TechnicianPersonID
          : await requirePersonId(tx, data.TechnicianPersonID, {
              kind: "natural",
              field: "TechnicianPersonID",
            });
      const tray = await resolveProductionTray(tx, data);
      const payload = seedPlantingWriteValues(data, tray);
      await tx.tbl_SeedPlanting.create({
        data: { ...payload, OrderID: data.OrderID, TechnicianID },
      });
    });

    revalidatePath("/dashboard/seed-planting");
    revalidatePath("/dashboard/grafting");
    return { status: "ok", message: "کاشت با موفقیت ثبت شد" };
  } catch (error) {
    return actionError(error);
  }
}
