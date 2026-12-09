"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import type { PlantVarietyDTO } from "../types";
import { prisma } from "@/server/db/prisma";

const varietySelect = {
  ID: true,
  PlantID: true,
  VarietyName: true,
  DaysToGermination: true,
  DaysToSprout: true,
  DaysToSeedling: true,
  DaysToMaturity: true,
  IdealTempMin: true,
  IdealTempMax: true,
  IdealHumidityMin: true,
  IdealHumidityMax: true,
  LightRequirement: true,
  Notes: true,
} as const;

export async function getPlantVarieties(): Promise<PlantVarietyDTO[]> {
  try {
    await requireSession();
    const data = await prisma.tbl_PlantVariety.findMany({
      select: {
        ...varietySelect,
        Tbl_Plants: {
          select: {
            ID: true,
            CommonName: true,
            ScientificName: true,
            PlantFamily: true,
            Notes: true,
          },
        },
      },
      orderBy: { ID: "desc" },
    });

    const formatDecimals = data.map(({ Tbl_Plants: plant, ...item }) => ({
      plant,
      ...item,
      IdealTempMin: item.IdealTempMin?.toNumber() ?? null,
      IdealTempMax: item.IdealTempMax?.toNumber() ?? null,
      IdealHumidityMin: item.IdealHumidityMin?.toNumber() ?? null,
      IdealHumidityMax: item.IdealHumidityMax?.toNumber() ?? null,
    }));

    return formatDecimals;
  } catch (error) {
    throw readError(error);
  }
}

export async function getVarietyOptions(): Promise<
  Pick<PlantVarietyDTO, "ID" | "VarietyName">[]
> {
  try {
    await requireSession();
    return await prisma.tbl_PlantVariety.findMany({
      select: { ID: true, VarietyName: true },
      orderBy: { ID: "desc" },
    });
  } catch (error) {
    throw readError(error);
  }
}
