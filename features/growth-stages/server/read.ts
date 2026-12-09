"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import type { GrowthStageDetails, GrowthStageRecord } from "../types";
import { prisma } from "@/server/db/prisma";

const stageSelect = {
  ID: true,
  VarietyID: true,
  StageOrder: true,
  StageName: true,
  EntryCriteria: true,
  StartDay: true,
  ExitCriteria: true,
  EndDay: true,
  note: true,
} as const;

export async function getGrowthStages(): Promise<GrowthStageDetails[]> {
  try {
    await requireSession();
    const stages = await prisma.tbl_PlantGrowthStage.findMany({
      orderBy: { ID: "desc" },
      select: {
        ...stageSelect,
        Tbl_plantVariety: {
          select: {
            VarietyName: true,
          },
        },
      },
    });
    return stages.map(({ Tbl_plantVariety: variety, ...stage }) => ({
      ...stage,
      variety,
    }));
  } catch (error) {
    throw readError(error);
  }
}

export async function getGrowthStagesByVariety(
  varietyID: number,
): Promise<GrowthStageRecord[]> {
  try {
    await requireSession();
    return await prisma.tbl_PlantGrowthStage.findMany({
      where: { VarietyID: varietyID },
      select: stageSelect,
      orderBy: { StageOrder: "asc" },
    });
  } catch (error) {
    throw readError(error);
  }
}
