"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import { prisma } from "@/server/db/prisma";
import {
  displayLinkedPerson,
  hasPersonRegistryLink,
  linkedPersonNameSelect,
} from "@/features/people/server/registry";

import type { CycleGreenhouseOption, StartSeedlingCycle } from "../types";

const cycleFields = {
  ID: true,
  OrderID: true,
  SeedType: true,
  GerminationRoomExitDate: true,
  NumberOfLostSeedlingFromGermination: true,
  GreenhouseEntryDate: true,
  NumberOfTrays: true,
  GreenhouseID: true,
  SalonName: true,
  GreenhouseExitDate: true,
  NumberOfLostSeedlingFromGreenhouse: true,
} as const;

const seedPackageSelection = {
  select: {
    Tbl_plantVariety: {
      select: {
        VarietyName: true,
        Tbl_Plants: { select: { CommonName: true } },
      },
    },
  },
} as const;

const orderSeedPackages = {
  Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage: seedPackageSelection,
  Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage: seedPackageSelection,
};

function mapPackage(
  seedPackage: {
    Tbl_plantVariety: {
      VarietyName: string | null;
      Tbl_Plants: { CommonName: string | null } | null;
    } | null;
  } | null,
) {
  if (!seedPackage) return null;
  const variety = seedPackage.Tbl_plantVariety;
  return {
    variety: variety && {
      VarietyName: variety.VarietyName,
      plant: variety.Tbl_Plants,
    },
  };
}

export async function getStartSeedlingCycles(): Promise<StartSeedlingCycle[]> {
  try {
    await requireSession();
    const personName = linkedPersonNameSelect(await hasPersonRegistryLink());
    const cycles = await prisma.tbl_StartSeedlingCycle.findMany({
      select: {
        ...cycleFields,
        Tbl_Orders: {
          select: {
            OrderCode: true,
            Tbl_People_Tbl_Orders_CustomerIDToTbl_People: {
              select: personName,
            },
            ...orderSeedPackages,
          },
        },
        Tbl_Greenhouses: {
          select: { GreenhouseName: true },
        },
      },
      orderBy: { ID: "desc" },
    });
    return cycles.map(
      ({ Tbl_Orders, Tbl_Greenhouses: greenhouse, ...cycle }) => {
        const customer = displayLinkedPerson(
          Tbl_Orders?.Tbl_People_Tbl_Orders_CustomerIDToTbl_People ?? null,
        );
        return {
          ...cycle,
          greenhouse,
          order: Tbl_Orders && {
            OrderCode: Tbl_Orders.OrderCode,
            customerName:
              [customer?.FirstName, customer?.LastName]
                .map((part) => part?.trim())
                .filter(Boolean)
                .join(" ") || null,
            rootstockPackage: mapPackage(
              Tbl_Orders.Tbl_SeedPackage_Tbl_Orders_RootstockIDToTbl_SeedPackage,
            ),
            scionPackage: mapPackage(
              Tbl_Orders.Tbl_SeedPackage_Tbl_Orders_ScionIDToTbl_SeedPackage,
            ),
          },
        };
      },
    );
  } catch (error) {
    throw readError(error);
  }
}

export async function getGreenhousesForSelect(): Promise<
  CycleGreenhouseOption[]
> {
  try {
    await requireSession();
    const greenhouses = await prisma.tbl_Greenhouses.findMany({
      where: { IsActive: true },
      select: { ID: true, GreenhouseName: true },
    });

    return greenhouses.map((g) => ({
      value: g.ID,
      label: g.GreenhouseName,
    }));
  } catch (error) {
    throw readError(error);
  }
}
