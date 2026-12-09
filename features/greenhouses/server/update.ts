"use server";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import {
  InputValidationError,
  parseInput,
  recordIdSchema,
} from "@/shared/validation/input";
import { resolveRegistryReference } from "@/features/people/server/registry";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";
import { greenhouseUpdateSchema } from "../schema";

export async function updateGreenhouse(params: { id: number; data: unknown }) {
  try {
    await requireSession();
    const id = parseInput(recordIdSchema, params?.id);
    const { OwnerPersonID, ...data } = parseInput(
      greenhouseUpdateSchema,
      params.data,
    );

    const greenhouse = await serializableTransaction(async (tx) => {
      if (OwnerPersonID === undefined) {
        const current = await tx.tbl_Greenhouses.findUniqueOrThrow({
          where: { ID: id },
          select: { OwnerID: true },
        });
        if (current.OwnerID == null)
          throw new InputValidationError({
            OwnerPersonID: ["مالک گلخانه را انتخاب کنید."],
          });
      }
      const OwnerID =
        OwnerPersonID === undefined
          ? undefined
          : await resolveRegistryReference(tx, OwnerPersonID, {
              kind: "both",
              field: "OwnerPersonID",
            });
      return tx.tbl_Greenhouses.update({
        where: { ID: id },
        data: { ...data, OwnerID },
      });
    });
    revalidatePath("/dashboard/greenhouse");
    return {
      status: "ok" as const,
      message: "ویرایش با موفقیت انجام شد",
      greenHouseId: greenhouse.ID,
    };
  } catch (error) {
    return actionError(error);
  }
}
