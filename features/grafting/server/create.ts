"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { parseInput } from "@/shared/validation/input";

import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";
import { createGraftingOperationSchema } from "../schema";
import { GraftingActionResponse } from "../types";
import { resolveProductionTray } from "@/features/tray-types/server/production-choice";
import { deriveGraftingTrayCount } from "./tray-count";
import { resolveTechnicianId } from "./technicians";
import { resolveWorkerIds } from "./workers";

export async function createGraftingOperation(
  input: unknown,
): Promise<GraftingActionResponse> {
  try {
    await requireSession();
    const { Workers, ...mainData } = parseInput(
      createGraftingOperationSchema,
      input,
    );
    const result = await serializableTransaction(async (tx) => {
      const technicianId = await resolveTechnicianId(
        tx,
        mainData.TechnicianPersonID,
      );
      const workerIds = await resolveWorkerIds(tx, Workers);
      const tray = await resolveProductionTray(tx, mainData);
      const trayCount = await deriveGraftingTrayCount(
        tx,
        mainData.OrderID,
        tray.capacity,
      );
      // 1. Create the main operation record
      const operation = await tx.tbl_GraftingOperation.create({
        data: {
          OrderID: mainData.OrderID,
          ColdRoomExitDate: mainData.ColdRoomExitDate,
          GraftingDate: mainData.GraftingDate,
          TrayNumber: trayCount,
          TrayID: tray.id,
          PlantingBed: mainData.PlantingBed,
          PlantingBedRatio: mainData.PlantingBedRatio || 0,
          GraftingClamp: mainData.GraftingClamp,
          GraftingStick: mainData.GraftingStick,
          GraftingTechnicianID: technicianId,
        },
      });

      // 2. Create worker records
      if (workerIds.length > 0) {
        await tx.tbl_GraftWorkers.createMany({
          data: workerIds.map((workerId) => ({
            GraftingOperationID: operation.ID,
            GraftWorkerID: workerId,
          })),
        });
      }

      return operation;
    });

    revalidatePath("/dashboard/grafting");
    return {
      status: "ok",
      message: "عملیات پیوند با موفقیت ثبت شد",
      id: result.ID,
    };
  } catch (error) {
    return actionError(error);
  }
}
