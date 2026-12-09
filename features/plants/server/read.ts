"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { prisma } from "@/server/db/prisma";

import type { PlantRecord } from "../types/record";

const recordSelect = {
  ID: true,
  CommonName: true,
  ScientificName: true,
  PlantFamily: true,
  Notes: true,
} as const;

export async function getPlants(): Promise<PlantRecord[]> {
  try {
    await requireSession();
    return await prisma.tbl_Plants.findMany({
      select: recordSelect,
      orderBy: { ID: "desc" },
    });
  } catch (error) {
    throw readError(error);
  }
}

export async function getPlantOptions(): Promise<
  Pick<PlantRecord, "ID" | "CommonName">[]
> {
  try {
    await requireSession();
    return await prisma.tbl_Plants.findMany({
      select: { ID: true, CommonName: true },
      orderBy: { ID: "desc" },
    });
  } catch (error) {
    throw readError(error);
  }
}
