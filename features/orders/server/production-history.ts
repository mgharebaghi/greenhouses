import "server-only";
import { prisma } from "@/server/db/prisma";
import { getTehranDay } from "@/shared/dates/calendar";
import { buildProductionHistory } from "../domain/production-history";
import type { OrderProductionVisit } from "../types/production-history";

const greenhouse = { select: { GreenhouseName: true } } as const;

function day(date: Date | null) {
  return date?.toISOString().slice(0, 10) ?? null;
}

function locationName(value?: string | null) {
  const name = value?.trim();
  return name && !/^[\s\-–—−]+$/u.test(name) ? name : null;
}

function salonLabel(value: string | null) {
  const name = locationName(value);
  return name && !/^سالن(?:[\s‌:–—-]|$)/u.test(name) ? `سالن ${name}` : name;
}

export async function queryOrderProductionHistory(id: number) {
  const order = await prisma.tbl_Orders.findUnique({
    where: { ID: id },
    select: {
      Tbl_SeedPlanting: {
        select: {
          SeedType: true,
          PlantingDate: true,
          GerminationDate: true,
          Tbl_Greenhouses: greenhouse,
        },
      },
      Tbl_StartSeedlingCycle: {
        select: {
          SeedType: true,
          GerminationRoomExitDate: true,
          GreenhouseEntryDate: true,
          GreenhouseExitDate: true,
          SalonName: true,
          Tbl_Greenhouses: greenhouse,
        },
      },
      Tbl_GraftingOperation: {
        select: { ColdRoomExitDate: true, GraftingDate: true },
      },
    },
  });
  if (!order) return null;

  const visits: OrderProductionVisit[] = [];
  for (const planting of order.Tbl_SeedPlanting) {
    visits.push({
      phase: "planting",
      seedType: planting.SeedType,
      location: locationName(planting.Tbl_Greenhouses?.GreenhouseName),
      entryDate: day(planting.PlantingDate),
      exitDate: null,
    });
    if (planting.GerminationDate) {
      visits.push({
        phase: "germination",
        seedType: planting.SeedType,
        location: null,
        entryDate: day(planting.GerminationDate),
        exitDate: null,
      });
    }
  }

  for (const cycle of order.Tbl_StartSeedlingCycle) {
    if (cycle.GerminationRoomExitDate) {
      visits.push({
        phase: "germination",
        seedType: cycle.SeedType,
        location: null,
        entryDate: null,
        exitDate: day(cycle.GerminationRoomExitDate),
      });
    }
    visits.push({
      phase: "greenhouse",
      seedType: cycle.SeedType,
      location:
        [
          locationName(cycle.Tbl_Greenhouses?.GreenhouseName),
          salonLabel(cycle.SalonName),
        ]
          .filter(Boolean)
          .join("، ") || null,
      entryDate: day(cycle.GreenhouseEntryDate),
      exitDate: day(cycle.GreenhouseExitDate),
    });
  }

  for (const grafting of order.Tbl_GraftingOperation) {
    if (grafting.ColdRoomExitDate) {
      visits.push({
        phase: "cold-room",
        location: null,
        entryDate: null,
        exitDate: day(grafting.ColdRoomExitDate),
      });
    }
    visits.push({
      phase: "grafting",
      location: null,
      entryDate: day(grafting.GraftingDate),
      exitDate: null,
    });
  }

  return buildProductionHistory(visits, getTehranDay(Date.now()));
}
