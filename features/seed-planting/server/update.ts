"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput, recordIdSchema } from "@/shared/validation/input";
import { seedPlantingInputSchema } from "../schema";

import { resolveRegistryReference } from "@/features/people/server/registry";
import { assertUnchangedOrder } from "@/features/orders/server/production-order";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";

export async function updateSeedPlanting(id: number, input: unknown) {
  try {
    await requireSession();
    const data = parseInput(seedPlantingInputSchema, input);
    parseInput(recordIdSchema, id);
    const payload = {
      GreenhouseID: data.GreenhouseID ? Number(data.GreenhouseID) : null,
      SeedType: Boolean(data.SeedType),
      PlantingDate: data.PlantingDate ?? null,
      SeedPlantingNumber: Number(data.SeedPlantingNumber),
      TrayNumber: Number(data.TrayNumber),
      CellPerTrayNumber: Number(data.CellPerTrayNumber),
      CellHeight: Number(data.CellHeight),
      TrayMaterial: data.TrayMaterial,
      PlantingBed: data.PlantingBed,
      PlantingBedRatio: data.PlantingBedRatio ?? null,
      GerminationDate: data.GerminationDate ?? null,
    };

    await serializableTransaction(async (tx) => {
      const saved = await tx.tbl_SeedPlanting.findUniqueOrThrow({
        where: { ID: id },
        select: { OrderID: true },
      });
      assertUnchangedOrder(saved.OrderID, data.OrderID);

      const TechnicianID =
        data.TechnicianPersonID == null
          ? data.TechnicianPersonID
          : await resolveRegistryReference(tx, data.TechnicianPersonID, {
              kind: "natural",
              field: "TechnicianPersonID",
            });
      await tx.tbl_SeedPlanting.update({
        where: { ID: id },
        data: { ...payload, TechnicianID },
      });
    });

    revalidatePath("/dashboard/seed-planting");
    return { status: "ok", message: "ویرایش با موفقیت انجام شد" };
  } catch (error) {
    return actionError(error);
  }
}
