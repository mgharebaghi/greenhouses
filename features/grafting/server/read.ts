"use server";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import {
  loadRegistryOptions,
  hasPersonRegistryLink,
  linkedPersonNameSelect,
  linkedPersonWithCodeSelect,
  displayLinkedPerson,
  displayLinkedPersonWithCode,
} from "@/features/people/server/registry";
import { prisma } from "@/server/db/prisma";
import { getProductionOrderOptions } from "@/features/orders/server/read";
import { GraftingFormData, GraftingListResponse } from "../types";
import { getQualifiedWorkerIds } from "./workers";

export async function getGraftingFormData(): Promise<GraftingFormData> {
  try {
    await requireSession();
    const [orders, people, workerIds] = await Promise.all([
      getProductionOrderOptions(),
      loadRegistryOptions(prisma, "natural", { includePersonCode: true }),
      getQualifiedWorkerIds(prisma),
    ]);
    return {
      orders,
      technicians: people.map(
        ({ id, label, nationalCode, legal, legacyId }) => ({
          id,
          label,
          nationalCode,
          legal,
          legacyId,
        }),
      ),
      workers: people.filter((person) => workerIds.has(person.id)),
    };
  } catch (error) {
    throw readError(error);
  }
}

const operationSelect = {
  ID: true,
  OrderID: true,
  ColdRoomExitDate: true,
  GraftingDate: true,
  TrayNumber: true,
  CellPerTrayNumber: true,
  CellHeight: true,
  TrayMaterial: true,
  PlantingBed: true,
  PlantingBedRatio: true,
  GraftingClamp: true,
  GraftingStick: true,
  GraftingTechnicianID: true,
} as const;

export async function getAllGraftingOperations(): Promise<GraftingListResponse> {
  try {
    await requireSession();
    const linked = await hasPersonRegistryLink();
    const personName = linkedPersonNameSelect(linked);
    const operations = await prisma.tbl_GraftingOperation.findMany({
      select: {
        ...operationSelect,
        Tbl_Orders: {
          select: {
            ID: true,
            OrderCode: true,
            CustomerID: true,
            SupplierID: true,
            ProjectManager: true,
            OrderDate: true,
            OrderCount: true,
            RootstockID: true,
            ScionID: true,
          },
        },
        Tbl_People: { select: personName },
        Tbl_GraftWorkers: {
          select: {
            ID: true,
            GraftingOperationID: true,
            GraftWorkerID: true,
            Tbl_People: {
              select: {
                ID: true,
                PersonCode: true,
                ...linkedPersonWithCodeSelect(linked),
              },
            },
          },
        },
      },
      orderBy: { ID: "desc" },
    });
    return {
      status: "ok",
      data: operations.map(
        ({
          Tbl_Orders: order,
          Tbl_People: technician,
          Tbl_GraftWorkers,
          ...operation
        }) => ({
          ...operation,
          order,
          technician: displayLinkedPerson(technician),
          workers: Tbl_GraftWorkers.map(
            ({ Tbl_People: person, ...worker }) => ({
              ...worker,
              person: displayLinkedPersonWithCode(person),
            }),
          ),
        }),
      ),
    };
  } catch (error) {
    return { status: "error", message: readError(error).message };
  }
}
