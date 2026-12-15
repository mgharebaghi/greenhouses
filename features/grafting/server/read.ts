"use server";
import { personDisplayName } from "@/features/people/domain/name";
import { readError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";

import {
  loadRegistryOptions,
  personNameSelect,
  personWithCodeSelect,
  toPersonNameDTO,
} from "@/features/people/server/registry";
import {
  productionTraySelect,
  toTrayTypeRecord,
} from "@/features/tray-types/server/record";
import { prisma } from "@/server/db/prisma";
import { getProductionOrderOptions } from "@/features/orders/server/read";
import type {
  GraftingFormData,
  GraftingListResponse,
  GraftingOperationWithDetails,
} from "../types";
import { readPlantedSeedCounts } from "./tray-count";
import { getQualifiedWorkerIds } from "./workers";

export async function getGraftingFormData(): Promise<GraftingFormData> {
  try {
    await requireSession();
    const [orders, people, workerIds, plantedCounts] = await Promise.all([
      getProductionOrderOptions(),
      loadRegistryOptions(prisma, "natural", { includePersonCode: true }),
      getQualifiedWorkerIds(prisma),
      readPlantedSeedCounts(prisma),
    ]);
    return {
      orders: orders.map((order) => ({
        ...order,
        plantedSeedCount: plantedCounts.get(order.ID) ?? null,
      })),
      technicians: people.map(({ id, label, nationalCode, legal }) => ({
        id,
        label,
        nationalCode,
        legal,
      })),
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
  TrayID: true,
  Tbl_TrayTypes: { select: productionTraySelect },
  PlantingBed: true,
  PlantingBedRatio: true,
  GraftingClamp: true,
  GraftingStick: true,
  GraftingTechnicianID: true,
} as const;

export async function getAllGraftingOperations(): Promise<GraftingListResponse> {
  try {
    await requireSession();

    const operations = await prisma.tbl_GraftingOperation.findMany({
      select: {
        ...operationSelect,
        Tbl_Orders: {
          select: {
            ID: true,
            OrderCode: true,
            CustomerID: true,
            Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies: {
              select: personNameSelect,
            },
            SupplierID: true,
            ProjectManager: true,
            OrderDate: true,
            OrderCount: true,
            RootstockID: true,
            ScionID: true,
          },
        },
        Tbl_People_Companies: { select: personNameSelect },
        Tbl_GraftWorkers: {
          select: {
            ID: true,
            GraftingOperationID: true,
            GraftWorkerID: true,
            Tbl_People_Companies: {
              select: {
                ID: true,
                PersonCode: true,
                ...personWithCodeSelect,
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
          Tbl_People_Companies: technician,
          Tbl_GraftWorkers,
          Tbl_TrayTypes,
          ...operation
        }) => {
          let orderFields: GraftingOperationWithDetails["order"] = null;
          let orderCustomerName: string | null = null;
          if (order) {
            const {
              Tbl_People_Companies_Tbl_Orders_CustomerIDToTbl_People_Companies:
                customer,
              ...fields
            } = order;
            orderFields = fields;
            orderCustomerName = personDisplayName(customer) || null;
          }
          return {
            ...operation,
            tray: Tbl_TrayTypes ? toTrayTypeRecord(Tbl_TrayTypes) : null,
            order: orderFields,
            orderCustomerName,
            technician: toPersonNameDTO(technician),
            workers: Tbl_GraftWorkers.map(
              ({ Tbl_People_Companies: person, ...worker }) => ({
                ...worker,
                person: toPersonNameDTO(person),
              }),
            ),
          };
        },
      ),
    };
  } catch (error) {
    return { status: "error", message: readError(error).message };
  }
}
