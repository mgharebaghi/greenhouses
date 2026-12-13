"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import {
  InputValidationError,
  parseInput,
  recordIdSchema,
} from "@/shared/validation/input";

import { serializableTransaction } from "@/server/db/transaction";
import { assertUnchangedOrder } from "@/features/orders/server/production-order";
import { revalidatePath } from "next/cache";
import { updateGraftingOperationSchema } from "../schema";
import { GraftingActionResponse } from "../types";
import { deriveGraftingTrayCount } from "./tray-count";
import { resolveTechnicianId } from "./technicians";
import { resolveWorkerIds } from "./workers";

export async function updateGraftingOperation(
  id: number,
  input: unknown,
): Promise<GraftingActionResponse> {
  try {
    await requireSession();
    parseInput(recordIdSchema, id);
    const validated = parseInput(updateGraftingOperationSchema, input);

    await serializableTransaction(async (tx) => {
      const current = await tx.tbl_GraftingOperation.findUniqueOrThrow({
        where: { ID: id },
        select: {
          OrderID: true,
          GraftingTechnicianID: true,
          CellPerTrayNumber: true,
        },
      });
      assertUnchangedOrder(current.OrderID, validated.OrderID);

      const personId = validated.TechnicianPersonID;
      if (personId === undefined && current.GraftingTechnicianID == null) {
        throw new InputValidationError({
          TechnicianPersonID: [
            "یک شخص حقیقی به‌عنوان تکنسین پیوند انتخاب کنید.",
          ],
        });
      }
      const technicianId =
        personId === undefined
          ? undefined
          : await resolveTechnicianId(tx, personId);
      // Fetch existing workers for this operation
      const existingWorkers = await tx.tbl_GraftWorkers.findMany({
        where: { GraftingOperationID: id },
        select: { GraftWorkerID: true },
      });

      const existingPersonIds = existingWorkers
        .map((w) => w.GraftWorkerID)
        .filter((id): id is number => id !== null);

      const workerIds =
        validated.Workers === undefined
          ? existingPersonIds
          : await resolveWorkerIds(tx, validated.Workers, existingPersonIds);

      const trayCount = await deriveGraftingTrayCount(
        tx,
        validated.OrderID,
        validated.CellPerTrayNumber,
        current.CellPerTrayNumber,
      );
      await tx.tbl_GraftingOperation.update({
        where: { ID: id },
        data: {
          ColdRoomExitDate: validated.ColdRoomExitDate,
          GraftingDate: validated.GraftingDate,
          TrayNumber: trayCount,
          CellPerTrayNumber: validated.CellPerTrayNumber,
          CellHeight: validated.CellHeight,
          TrayMaterial: validated.TrayMaterial,
          PlantingBed: validated.PlantingBed,
          PlantingBedRatio: validated.PlantingBedRatio,
          GraftingClamp: validated.GraftingClamp,
          GraftingStick: validated.GraftingStick,
          GraftingTechnicianID: technicianId,
        },
      });

      const personIdsToAdd = workerIds.filter(
        (pid) => !existingPersonIds.includes(pid),
      );
      const personIdsToRemove = existingPersonIds.filter(
        (pid) => !workerIds.includes(pid),
      );

      // Execute Removes
      if (personIdsToRemove.length > 0) {
        await tx.tbl_GraftWorkers.deleteMany({
          where: {
            GraftingOperationID: id,
            GraftWorkerID: { in: personIdsToRemove },
          },
        });
      }

      // Execute Adds
      if (personIdsToAdd.length > 0) {
        await tx.tbl_GraftWorkers.createMany({
          data: personIdsToAdd.map((pid) => ({
            GraftingOperationID: id,
            GraftWorkerID: pid,
          })),
        });
      }
    });

    revalidatePath("/dashboard/grafting");
    return { status: "ok", message: "عملیات با موفقیت ویرایش شد", id };
  } catch (error) {
    return actionError(error);
  }
}
