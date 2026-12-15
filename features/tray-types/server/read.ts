"use server";

import { loadRegistryOptions } from "@/features/people/server/registry";
import type { PersonChoice } from "@/features/people/types/options";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { prisma } from "@/server/db/prisma";
import type { TrayTypeRecord } from "../types/record";
import { productionTraySelect, toTrayTypeRecord } from "./record";

export async function getTrayTypes(): Promise<TrayTypeRecord[]> {
  try {
    await requireSession();
    const rows = await prisma.tbl_TrayTypes.findMany({
      select: productionTraySelect,
      orderBy: { ID: "desc" },
    });
    return rows.map(toTrayTypeRecord);
  } catch (error) {
    throw readError(error);
  }
}

export async function getTrayProducerOptions(): Promise<PersonChoice[]> {
  try {
    await requireSession();
    return await loadRegistryOptions(prisma, "both");
  } catch (error) {
    throw readError(error);
  }
}
