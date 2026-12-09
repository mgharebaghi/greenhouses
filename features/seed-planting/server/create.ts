"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput } from "@/shared/validation/input";
import { seedPlantingInputSchema } from "../schema";

import { resolveRegistryReference } from "@/features/people/server/registry";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";

export async function createSeedPlanting(input: unknown) {
  try {
    await requireSession();
    const data = parseInput(seedPlantingInputSchema, input);
    const payload = {
      OrderID: Number(data.OrderID),
      GreenhouseID: data.GreenhouseID ? Number(data.GreenhouseID) : null,
      SeedType: Boolean(data.SeedType), // 0 or 1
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
      const TechnicianID =
        data.TechnicianPersonID == null
          ? data.TechnicianPersonID
          : await resolveRegistryReference(tx, data.TechnicianPersonID, {
              kind: "natural",
              field: "TechnicianPersonID",
            });
      await tx.tbl_SeedPlanting.create({ data: { ...payload, TechnicianID } });
    });

    revalidatePath("/dashboard/seed-planting");
    return { status: "ok", message: "کاشت با موفقیت ثبت شد" };
  } catch (error) {
    return actionError(error);
  }
}
