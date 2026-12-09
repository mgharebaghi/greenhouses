"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import type { GreenhouseDetails } from "../types";
import {
  hasPersonRegistryLink,
  linkedPersonNameSelect,
  displayLinkedPerson,
} from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";

const greenhouseSelect = {
  ID: true,
  OwnerID: true,
  GreenhouseName: true,
  GreenhouseType: true,
  AreaSqM: true,
  ConstructionDate: true,
  GreenhouseAddress: true,
  IsActive: true,
  Notes: true,
} as const;

export async function getGreenhouses(): Promise<GreenhouseDetails[]> {
  try {
    await requireSession();
    const personName = linkedPersonNameSelect(await hasPersonRegistryLink());
    const rows = await prisma.tbl_Greenhouses.findMany({
      select: {
        ...greenhouseSelect,
        Tbl_People: { select: personName },
      },
      orderBy: { ID: "desc" },
    });

    const plain = rows.map(({ Tbl_People: owner, ...g }) => ({
      ...g,
      owner: displayLinkedPerson(owner),
      AreaSqM: g.AreaSqM ? Number(g.AreaSqM.toString()) : null,
      ConstructionDate: g.ConstructionDate
        ? g.ConstructionDate.toISOString()
        : null,
    }));

    return plain;
  } catch (error) {
    throw readError(error);
  }
}

export async function getGreenhouseOptions(): Promise<
  Pick<GreenhouseDetails, "ID" | "GreenhouseName">[]
> {
  try {
    await requireSession();
    return await prisma.tbl_Greenhouses.findMany({
      select: { ID: true, GreenhouseName: true },
      orderBy: { ID: "desc" },
    });
  } catch (error) {
    throw readError(error);
  }
}
