import "server-only";

import type { Prisma } from "@/app/generated/prisma";
import { InputValidationError } from "@/shared/validation/input";
import {
  MAX_SQL_INT,
  isProductionTrayCapacity,
  productionTrayRevision,
} from "../domain/production-choice";

export const productionTrayFieldsSelect = {
  ID: true,
  TrayTypeName: true,
  TrayMaterial: true,
  TrayHoleNumber: true,
  TrayHoleVolume: true,
  ProducerID: true,
} as const;

export async function resolveProductionTray(
  tx: Pick<Prisma.TransactionClient, "tbl_TrayTypes">,
  input: { TrayID: number; TrayRevision: string },
) {
  const tray = await tx.tbl_TrayTypes.findUnique({
    where: { ID: input.TrayID },
    select: productionTrayFieldsSelect,
  });
  if (!tray || productionTrayRevision(tray) !== input.TrayRevision) {
    throw new InputValidationError({
      TrayID: [
        "مشخصات نوع سینی تغییر کرده یا حذف شده است. دوباره نوع سینی را انتخاب کنید.",
      ],
    });
  }
  if (!isProductionTrayCapacity(tray.TrayHoleNumber)) {
    throw new InputValidationError({
      TrayID: ["تعداد حفرهٔ این نوع سینی باید عدد صحیح مثبت و معتبر باشد."],
    });
  }
  return { id: tray.ID, capacity: tray.TrayHoleNumber };
}

export function assertProductionTrayCount(count: number | null): number {
  if (
    count == null ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > MAX_SQL_INT
  ) {
    throw new InputValidationError({
      TrayID: ["تعداد سینی محاسبه‌شده خارج از محدودهٔ مجاز است."],
    });
  }
  return count;
}
