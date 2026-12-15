import "server-only";

import type { Prisma } from "@/app/generated/prisma";
import { personDisplayName } from "@/features/people/domain/name";
import { personNameSelect } from "@/features/people/server/registry";
import type { TrayTypeRecord } from "../types/record";
import { productionTrayFieldsSelect } from "./production-choice";

export const productionTraySelect = {
  ...productionTrayFieldsSelect,
  Tbl_People_Companies: { select: personNameSelect },
} as const satisfies Prisma.Tbl_TrayTypesSelect;

export function toTrayTypeRecord({
  Tbl_People_Companies: producer,
  ...tray
}: Prisma.Tbl_TrayTypesGetPayload<{
  select: typeof productionTraySelect;
}>): TrayTypeRecord {
  return {
    ...tray,
    producerName: producer ? personDisplayName(producer) || "بدون نام" : null,
  };
}
