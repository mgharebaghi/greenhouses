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
        select: { GraftWorkerID: true, ID: true },
      });

      const existingPersonIds = existingWorkers
        .map((w) => w.GraftWorkerID)
        .filter((id): id is number => id !== null);

      const workerIds = await resolveWorkerIds(
        tx,
        validated.Workers,
        existingPersonIds,
      );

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

      // Determine adds and removes
      // Add: In new list but not in existing db list
      // Remove: In existing db list but not in new list
      // Note: We are doing simple replacement logic based on PersonID.
      // If a person is in both, we assume they stay.
      // If a person is in new list but duplicates, we might need unique constraint handling,
      // but for now assume list is unique per person.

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
            // OrderID is optional in Tbl_GraftWorkers, typically inferred from GraftingID -> OrderID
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
